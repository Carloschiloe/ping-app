import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { showPlanRequired } from '../utils/planGate';

export const API_REQUEST_TIMEOUT_MS = 15_000;
// Agent turns may include durable admission, retrieval, semantic fallback and
// response synthesis. They remain bounded on the backend, but must not share
// the short budget used by ordinary CRUD calls; otherwise a valid answer can
// be cancelled on the device while the server is still processing it.
export const AGENT_TURN_REQUEST_TIMEOUT_MS = 45_000;

export interface ApiRequestOptions {
    timeoutMs?: number;
    expectedUserId?: string;
}

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}, timeoutMs = API_REQUEST_TIMEOUT_MS) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
        return await fetch(input, { ...init, signal: controller.signal });
    } catch (error) {
        if (controller.signal.aborted) {
            throw new Error('Network request timed out');
        }
        throw error;
    } finally {
        clearTimeout(timeout);
    }
}

const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL;

if (!configuredApiUrl && !__DEV__) {
    throw new Error('EXPO_PUBLIC_API_URL is required in production');
}

export const API_URL = configuredApiUrl || 'http://localhost:3000/api';

// Screens can mount and revalidate at the same time (for example after a
// realtime event and a navigation focus). Share the same GET promise instead
// of sending duplicate authenticated requests to the API.
const inFlightGetRequests = new Map<string, Promise<unknown>>();

export class ApiError extends Error {
    constructor(
        message: string,
        public readonly status: number | null,
        public readonly resultUnknown: boolean,
        public readonly code?: string,
        public readonly retryAfterSeconds?: number,
    ) {
        super(message);
        this.name = 'ApiError';
    }
}

function parseRetryAfterSeconds(response: Response): number | undefined {
    const retryAfter = response.headers?.get('retry-after')?.trim();
    if (retryAfter) {
        const seconds = Number(retryAfter);
        if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
        const retryAt = Date.parse(retryAfter);
        if (Number.isFinite(retryAt)) return Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
    }

    // express-rate-limit's standard headers expose the reset as seconds until
    // the bucket opens again. Never guess a delay when the header is absent.
    const rateLimitReset = Number(response.headers?.get('ratelimit-reset'));
    return Number.isFinite(rateLimitReset) && rateLimitReset >= 0
        ? Math.ceil(rateLimitReset)
        : undefined;
}

export const getAuthHeaders = async (expectedUserId?: string) => {
    const { data: { session }, error } = await supabase.auth.getSession();
    // Without internet the session cannot be renewed. That is a lost
    // connection, not another account, so what was being sent is tried again.
    if (!session && error && isAuthRetryableFetchError(error)) throw new Error('Network request failed');
    if (expectedUserId !== undefined && (!expectedUserId || session?.user?.id !== expectedUserId)) {
        throw new ApiError('La cuenta activa cambió. Se canceló la solicitud.', 409, false, 'ACCOUNT_CHANGED');
    }
    return {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session?.access_token}`,
    };
};

export const apiClient = {
    get: async (endpoint: string, options: ApiRequestOptions = {}) => {
        const headers = await getAuthHeaders(options.expectedUserId);
        const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
        const url = `${API_URL.replace(/\/$/, '')}${cleanEndpoint}`;
        const key = `${url}|${headers.Authorization || ''}`;
        const existingRequest = inFlightGetRequests.get(key);
        if (existingRequest) return existingRequest;

        const request = (async () => {
            const response = await fetchWithTimeout(url, { headers }, options.timeoutMs);
            const responseText = await response.text();
            if (!response.ok) {
                throw new Error(`Error GET ${url} (${response.status})`);
            }
            try {
                return JSON.parse(responseText);
            } catch {
                throw new Error('El servidor devolvió un formato inválido (no JSON).');
            }
        })();

        inFlightGetRequests.set(key, request);
        try {
            return await request;
        } finally {
            if (inFlightGetRequests.get(key) === request) {
                inFlightGetRequests.delete(key);
            }
        }
    },
    delete: async (endpoint: string, options: ApiRequestOptions = {}) => {
        const headers = await getAuthHeaders();
        const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
        const url = `${API_URL.replace(/\/$/, '')}${cleanEndpoint}`;
        const response = await fetchWithTimeout(url, { method: 'DELETE', headers }, options.timeoutMs);
        if (!response.ok) {
            throw new Error(`Error DELETE ${url} (${response.status})`);
        }
        return response.json().catch(() => ({ ok: true }));
    },
    post: async (
        endpoint: string,
        body: any,
        extraHeaders: Record<string, string> = {},
        options: ApiRequestOptions = {},
    ) => {
        const headers = await getAuthHeaders(options.expectedUserId);
        const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
        const url = `${API_URL.replace(/\/$/, '')}${cleanEndpoint}`;
        const response = await fetchWithTimeout(url, {
            method: 'POST',
            headers: { ...headers, ...extraHeaders },
            body: JSON.stringify(body),
        }, options.timeoutMs);

        const responseText = await response.text();

        if (!response.ok) {
            let errorMsg = `Error POST ${url} (${response.status})`;
            let errorCode: string | undefined;
            try {
                const errorJson = JSON.parse(responseText);
                // Two response shapes exist across the backend: some
                // controllers respond directly with { error: '...' }, while
                // requests that flow through validateRequest/AppError/
                // globalErrorHandler (e.g. Zod validation failures, most
                // AppError throws) respond with { status, message, requestId,
                // errors? }. Only reading `error` silently discarded the
                // second shape's real message/validation detail, collapsing
                // every such failure into the generic fallback below —
                // preserve whichever field the backend actually sent.
                errorMsg = errorJson.message || errorJson.error || errorMsg;
                errorCode = typeof errorJson.failureCode === 'string' ? errorJson.failureCode
                    : typeof errorJson.code === 'string' ? errorJson.code : undefined;
            } catch { }
            if (response.status === 402) showPlanRequired();
            throw new ApiError(errorMsg, response.status, false, errorCode, parseRetryAfterSeconds(response));
        }

        try {
            return JSON.parse(responseText);
        } catch {
            throw new Error('El servidor devolvió un formato inválido (no JSON).');
        }
    },
    patch: async (endpoint: string, body: any, options: ApiRequestOptions = {}) => {
        const headers = await getAuthHeaders();
        const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
        const url = `${API_URL.replace(/\/$/, '')}${cleanEndpoint}`;
        const response = await fetchWithTimeout(url, {
            method: 'PATCH',
            headers,
            body: JSON.stringify(body),
        }, options.timeoutMs);
        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            throw new ApiError(error.error || `Error PATCH ${url}`, response.status, false);
        }
        return response.json();
    },
};
