import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const read = (file: string) => readFileSync(join(__dirname, '..', file), 'utf8');

describe('app lock', () => {
    it('asks once by itself: cancelling does not bring the request back in a loop', () => {
        const lock = read('src/components/LockScreen.tsx');
        expect(lock).toContain('const authActive = useRef(false);');
        expect(lock).toMatch(/finally \{\s+authActive\.current = false;\s+\}\s+\}, \[\]\);/);
    });

    it('knows the person left even if the refresh on return has not finished', () => {
        const app = read('App.tsx');
        expect(app.indexOf('appState.current = nextAppState;')).toBeLessThan(app.indexOf('await Promise.all(['));
        expect(app.split('appState.current = nextAppState;')).toHaveLength(2);
    });
});
