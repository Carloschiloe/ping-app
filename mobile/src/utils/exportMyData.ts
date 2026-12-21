import { File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { apiClient } from '../api/client';

// "Descargar mis datos": a copy of what the person put into Ping, as a JSON
// file handed to the system share sheet (save to Files, Drive, mail…).
export async function exportMyData(owner: string, canShare: () => boolean): Promise<void> {
    if (!owner || !canShare()) return;
    if (!(await isAvailableAsync())) throw new Error('Sharing is not available');
    if (!canShare()) return;
    const data = await apiClient.get('/user/data-export', { timeoutMs: 60_000, expectedUserId: owner });
    if (!canShare()) return;
    // Never reuse a URI granted to a previous export, even on a shared device.
    const stamp = new Date().toISOString().replace(/:/g, '-');
    const file = new File(Paths.cache, `mis-datos-vorian-${stamp}-${Math.random().toString(36).slice(2)}.json`);
    const remove = () => {
        try { if (file.exists) file.delete(); } catch { /* OS-managed cache */ }
    };
    file.create();
    try {
        file.write(JSON.stringify(data, null, 2));
        await shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: 'Mis datos de Vorian' });
    } catch (error) {
        remove();
        throw error;
    }
    // Android's chooser can finish before the receiving app has read the file.
    setTimeout(remove, 10 * 60_000);
}
