import { redactSensitiveText } from './safeError';

// Reports are kept for the stated 12 months; erasure.service removes older ones.
export function reportCutoff(now: number) {
    const cutoff = new Date(now);
    const day = cutoff.getUTCDate();
    const month = cutoff.getUTCMonth();
    const year = cutoff.getUTCFullYear() - 1;
    // Match PostgreSQL's calendar-month subtraction by clamping leap-day
    // cutoffs to the last valid day of February.
    cutoff.setUTCDate(1);
    cutoff.setUTCFullYear(year);
    cutoff.setUTCMonth(month);
    cutoff.setUTCDate(Math.min(day, new Date(Date.UTC(year, month + 1, 0)).getUTCDate()));
    return cutoff.toISOString();
}

// Apply before truncation, both on ingest and when displaying older records.
export function diagnosticText(value: string, length: number): string {
    return redactSensitiveText(value, Number.MAX_SAFE_INTEGER)
        .replace(/\S+/g, word => word.includes('@') ? ':email' : word)
        .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
        .slice(0, length);
}
