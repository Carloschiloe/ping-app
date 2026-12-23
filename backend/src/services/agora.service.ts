import { createHash } from 'crypto';
import { RtcTokenBuilder, RtcRole } from 'agora-token';
import axios from 'axios';

const APP_ID = (process.env.AGORA_APP_ID || '').trim();
const APP_CERTIFICATE = (process.env.AGORA_APP_CERTIFICATE || '').trim();
const AGORA_REST_ID = (process.env.AGORA_REST_ID || '').trim();
const AGORA_REST_SECRET = (process.env.AGORA_REST_SECRET || '').trim();

const getAuthHeader = () => {
    return {
        Authorization: `Basic ${Buffer.from(`${AGORA_REST_ID}:${AGORA_REST_SECRET}`).toString('base64')}`,
    };
};

/** Always the same number for a person: 1 to 2^31-1, never 0 (0 means «any»). */
export const callUid = (userId: string): number =>
    (createHash('sha256').update(userId).digest().readUInt32BE(0) % 0x7fffffff) + 1;

export const generateRtcToken = (channelName: string, userId: string): string => {
    if (!APP_ID || !APP_CERTIFICATE) {
        throw new Error('AGORA_APP_ID or AGORA_APP_CERTIFICATE is missing');
    }

    // Longer than any call: when it runs out, the call is cut.
    const expirationTimeInSeconds = 6 * 3600;
    const currentTimestamp = Math.floor(Date.now() / 1000);
    const privilegeExpiredTs = currentTimestamp + expirationTimeInSeconds;

    const uid = 0;

    const token = RtcTokenBuilder.buildTokenWithUid(
        APP_ID,
        APP_CERTIFICATE,
        channelName,
        uid,
        RtcRole.PUBLISHER,
        privilegeExpiredTs,
        privilegeExpiredTs
    );

    return token;
};

/**
 * Stage 1: Acquire Resource ID
 */
export const acquireResource = async (channelName: string, uid: number): Promise<string> => {
    try {
        const url = `https://api.agora.io/v1/apps/${APP_ID}/cloud_recording/acquire`;
        const response = await axios.post(
            url,
            {
                cname: channelName,
                uid: uid.toString(),
                clientRequest: { resourceExpiredHour: 24 },
            },
            { headers: getAuthHeader() }
        );
        return response.data.resourceId;
    } catch (error: any) {
        if (error.response) {
            console.error('[Agora Service] acquireResource failed:', error.response.status, error.response.data);
            throw new Error(`Agora Acquire Error [${error.response.status}]: ${JSON.stringify(error.response.data)}`);
        }
        throw error;
    }
};

/**
 * Stage 2: Start Recording
 */
export const startRecording = async (
    resourceId: string,
    channelName: string,
    uid: number,
    token: string
): Promise<string> => {
    try {
        const url = `https://api.agora.io/v1/apps/${APP_ID}/cloud_recording/resourceid/${resourceId}/mode/mix/start`;

        // Supabase S3 Config
        const regionNum = 0; // Standard for S3-compatible (S3 proxy)

        const storageConfig = {
            vendor: 11, // S3-compatible
            region: regionNum,
            bucket: process.env.SUPABASE_S3_BUCKET || 'recordings',
            accessKey: process.env.SUPABASE_S3_ACCESS_KEY,
            secretKey: process.env.SUPABASE_S3_SECRET_KEY,
            fileNamePrefix: `calls/${channelName.replace(/-/g, '')}`,
            extensionParams: {
                endpoint: (process.env.SUPABASE_S3_ENDPOINT || '').replace(/^https?:\/\//, ''),
            }
        };

        console.log('[Agora Service] Starting recording with storageConfig:', {
            ...storageConfig,
            accessKey: '***',
            secretKey: '***'
        });

        const response = await axios.post(
            url,
            {
                cname: channelName,
                uid: uid.toString(),
                clientRequest: {
                    token,
                    recordingConfig: {
                        maxIdleTime: 30,
                        streamTypes: 1, // Audio only
                        channelType: 0,
                    },
                    storageConfig,
                },
            },
            { headers: getAuthHeader() }
        );
        return response.data.sid;
    } catch (error: any) {
        if (error.response) {
            console.error('[Agora Service] startRecording failed:', error.response.status, error.response.data);
            throw new Error(`Agora Start Error [${error.response.status}]: ${JSON.stringify(error.response.data)}`);
        }
        throw error;
    }
};

/**
 * Stage 3: Stop Recording
 */
export const stopRecording = async (
    resourceId: string,
    sid: string,
    channelName: string,
    uid: number
): Promise<any> => {
    const url = `https://api.agora.io/v1/apps/${APP_ID}/cloud_recording/resourceid/${resourceId}/sid/${sid}/mode/mix/stop`;
    const response = await axios.post(
        url,
        {
            cname: channelName,
            uid: uid.toString(),
            clientRequest: {},
        },
        { headers: getAuthHeader() }
    );
    return response.data;
};
