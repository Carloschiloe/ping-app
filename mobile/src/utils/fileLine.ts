/** «PDF · 1,9 MB»: what a file is and how much it weighs. */
export function fileLine(name: string, bytes?: number | null): string {
    const ending = /\.([a-z0-9]{1,5})$/i.exec(name || '')?.[1]?.toUpperCase() ?? 'Documento';
    const size = Number(bytes);
    if (!Number.isFinite(size) || size <= 0) return ending;
    const weight = size >= 1e6 ? `${(size / 1e6).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(size / 1e3))} KB`;
    return `${ending} · ${weight}`;
}
