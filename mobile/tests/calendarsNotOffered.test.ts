import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

describe('calendars, while the server keeps them off', () => {
    it('never puts the session key in a web address', () => {
        expect(read('components/perfil/CalendarsSheet.tsx')).not.toMatch(/token=|access_token|openURL/);
    });

    it('shows the row only to someone who already connected one', () => {
        expect(read('screens/SettingsScreen.tsx')).toMatch(/cloudAccounts\.length > 0 && \(\s*<Row divider icon="calendar-outline"/);
    });
});
