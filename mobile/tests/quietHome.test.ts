import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';

const read = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf-8');

describe('The first screen belongs to the chats', () => {
    it('losing the connection never pushes the screen down', () => {
        const app = read('App.tsx');
        expect(app.indexOf('<ConnectionNotice />')).toBeGreaterThan(app.indexOf('<AppNavigator />'));
        const notice = read('src/components/ConnectionNotice.tsx');
        expect(notice).toContain("place: { position: 'absolute'");
        expect(notice).toContain('SETTLED_MS + SHOWN_MS');
    });

    it('the list keeps saying it in its own title', () => {
        expect(read('src/screens/ConversationsScreen.tsx')).toContain("connection === 'offline' ? 'Sin conexión'");
    });

    it('not knowing the network yet is not being offline', () => {
        expect(read('src/components/ConnectionNotice.tsx')).toContain('state.isConnected === false || state.isInternetReachable === false');
    });

    it('nothing sits between the search and the chats but one row of chips', () => {
        const chats = read('src/screens/ConversationsScreen.tsx');
        expect(chats).not.toMatch(/DayHero|HeroOrb/);
        expect(chats).toContain("orbButton: { position: 'absolute'");
        expect(chats).toContain('dayChip(figures)');
    });
});
