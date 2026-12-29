import { beforeEach, describe, expect, it, vi } from 'vitest';
import vm from 'vm';

const { db, sendPush, broadcast } = vi.hoisted(() => ({
    db: { type: 'group' },
    sendPush: vi.fn(async (_messages: any) => ({ data: [] })),
    broadcast: vi.fn(async (..._args: any[]) => undefined),
}));
vi.mock('../src/lib/supabaseAdmin', () => ({
    supabaseAdmin: {
        from: (table: string) => {
            const query: any = {};
            for (const name of ['select', 'eq', 'neq', 'in', 'not', 'insert', 'single', 'maybeSingle']) query[name] = () => query;
            const data: any = {
                conversations: { conversation_type: db.type, name: 'Familia' },
                calls: { id: 'call-1' },
                profiles: null,
                conversation_participants: [
                    { user_id: 'beto', profiles: { full_name: 'Beto' } }, { user_id: 'caro', profiles: { full_name: 'Caro' } },
                ],
            };
            let one = false;
            query.single = () => { one = true; return query; };
            query.then = (ok: any, bad: any) => Promise.resolve({
                data: table === 'profiles'
                    ? (one ? { full_name: 'Ana' } : [{ id: 'beto', expo_push_token: 'ExponentPushToken[b]' }])
                    : data[table],
                error: null,
            }).then(ok, bad);
            return query;
        },
    },
}));
vi.mock('../src/services/notification.service', () => ({ NotificationService: { sendPushNotifications: sendPush } }));
vi.mock('../src/utils/realtimeBroadcast', () => ({ sendRealtimeBroadcast: broadcast }));
vi.mock('../src/utils/authz', async (original) => ({ ...(await original<any>()), assertConversationParticipant: vi.fn() }));
vi.mock('../src/services/accountSafety.service', async (original) => ({ ...(await original<any>()), assertDirectChatNotBlocked: vi.fn() }));
vi.mock('../src/services/agora.service', async (original) => ({ ...(await original<any>()), generateRtcToken: () => 'token' }));

import { getToken, notifyCall, renderCallPage } from '../src/controllers/agora.controller';
import { callUid } from '../src/services/agora.service';

class Element {
    children: Element[] = []; parent: Element | null = null;
    className = ''; textContent = ''; style: Record<string, string> = {}; plays = 0;
    appendChild(e: Element) { this.children.push(e); e.parent = this; }
    insertBefore(e: Element, before: Element) { this.children.splice(this.children.indexOf(before), 0, e); e.parent = this; }
    remove() { this.parent!.children = this.parent!.children.filter((c) => c !== this); }
    replaceChildren() { this.children = []; }
    querySelector(selector: string) { return this.children.find((c) => c.className === selector.slice(1)) ?? null; }
}

async function openPage(video = 'false', uid?: string) {
    let html = '';
    const res: any = { setHeader: () => res, status: () => res, type: () => res, send: (v: string) => { html = v; } };
    renderCallPage({ query: { appId: 'a', token: 't', channel: 'c', video, ...(uid ? { uid } : {}) } } as any, res);
    const script = [...html.matchAll(/<script nonce="[^"]+">([\s\S]*?)<\/script>/g)].pop()![1];
    const ids: Record<string, Element> = { stage: new Element(), 'local-video': new Element(), status: new Element() };
    ids.stage.appendChild(ids['local-video']);
    const posted: string[] = [];
    const on: Record<string, (...args: any[]) => any> = {};
    const published: string[] = [];
    const track = (kind = 'mic') => ({ kind, play: () => undefined, close: () => undefined, setMuted: async (m: boolean) => { published.push(`${kind}:${m ? 'off' : 'on'}`); }, getMediaStreamTrack: () => ({ readyState: 'live' }) });
    const phone = { cameraFails: false, inputs: ['Speakerphone', 'Headset earpiece'], opened: [] as string[], sent: 0, got: 0, users: [] as any[], timers: [] as any[], subscribeFails: 0 };
    const join = vi.fn(async () => 1);
    const sound = { beeps: 0, closed: 0 };
    const knob = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {} });
    class AudioContext {
        state = 'running'; currentTime = 0; destination = {};
        createOscillator() { return { frequency: knob(), connect() {}, start() { sound.beeps += 1; }, stop() {} }; }
        createGain() { return { gain: knob(), connect() {} }; }
        close() { sound.closed += 1; }
    }
    const window: any = { ReactNativeWebView: { postMessage: (m: string) => posted.push(m) }, AudioContext };
    const body = new Element();
    vm.runInNewContext(script, {
        window, setTimeout, clearInterval, setInterval: (fn: any, ms: number) => { if (ms === 3000) phone.timers.push(fn); return setInterval(fn, ms); },
        navigator: { mediaDevices: {
            enumerateDevices: async () => phone.inputs.map((label) => ({ kind: 'audioinput', label, deviceId: label })),
            getUserMedia: async (c: any) => { phone.opened.push(c.audio.deviceId.exact); return { getTracks: () => [{ stop() {} }] }; },
        } }, console: { log() {}, warn() {}, error() {} },
        document: { body, getElementById: (id: string) => ids[id], createElement: () => new Element() },
        AgoraRTC: {
            createClient: () => ({
                on: (name: string, fn: any) => { on[name] = fn; }, join,
                publish: async (tracks: any[]) => { published.push(tracks.map((t) => t.kind).join('+')); }, unpublish: async () => { published.push('unpublish'); },
                subscribe: async () => { if (phone.subscribeFails > 0) { phone.subscribeFails -= 1; throw new Error('lost'); } }, leave: async () => undefined,
                getLocalAudioStats: () => ({ sendPackets: phone.sent }), getRemoteAudioStats: () => ({ 1: { receivePackets: phone.got } }), get remoteUsers() { return phone.users; },
            }),
            createMicrophoneAudioTrack: async () => track(), createCameraVideoTrack: async () => { if (phone.cameraFails) throw new Error('busy'); return track('camera'); },
        },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const person = (id: number) => ({
        uid: id, audioTrack: { play: vi.fn() }, videoTrack: { play: vi.fn((e: Element) => { e.appendChild(new Element()); }) },
    });
    const frames = () => ids.stage.children.filter((c) => c.className === 'person');
    return { published, phone, window, sound, posted, on, ids, body, join, person, frames, ended: () => posted.includes('hangup') };
}

describe('Waiting for an answer', () => {
    it('the tone sounds once at a time, and stops when somebody answers', async () => {
        const page = await openPage();
        page.window.setRinging(true);
        page.window.setRinging(true);
        expect(page.sound).toEqual({ beeps: 1, closed: 0 });
        page.on['user-joined'](page.person(1));
        expect(page.sound.closed).toBe(1);
        page.window.setRinging(true); // a late request does not ring over the talk
        expect(page.sound.beeps).toBe(1);
    });

    it('stops when it is told to, also twice', async () => {
        const page = await openPage();
        page.window.setRinging(true);
        page.window.setRinging(false);
        page.window.setRinging(false);
        expect(page.sound).toEqual({ beeps: 1, closed: 1 });
    });

    it('without sound on the phone the call goes on', async () => {
        const page = await openPage();
        page.window.AudioContext = undefined;
        expect(() => page.window.setRinging(true)).not.toThrow();
        page.on['user-joined'](page.person(1));
        expect(page.frames()).toHaveLength(1);
    });

    it('one sees oneself whole until the other gets in, with no words over the picture', async () => {
        const page = await openPage('true');
        expect(page.ids.status.style.display).toBe('none');
        page.on['user-joined'](page.person(1));
        expect(page.body.className).toBe('');
        page.on['user-left'](page.person(1));
        expect(page.body.className).toBe('alone');
    });
});

describe('Group call page', () => {
    it('goes on when one of three leaves, and ends when nobody is left', async () => {
        const page = await openPage();
        const [a, b] = [page.person(1), page.person(2)];
        page.on['user-joined'](a);
        page.on['user-joined'](b);
        expect(page.frames()).toHaveLength(2);
        page.on['user-left'](a);
        expect(page.ended()).toBe(false);
        expect(page.frames()).toHaveLength(1);
        page.on['user-left'](b);
        expect(page.ended()).toBe(true);
        const counts = page.posted.filter((m) => m.includes('call-people')).map((m) => JSON.parse(m).count);
        expect(counts).toEqual([1, 2, 1, 0]);
    });

    it('gives each person a frame with their picture, or their name without camera', async () => {
        const page = await openPage('true', '77');
        expect(page.join).toHaveBeenCalledWith('a', 'c', 't', 77);
        const [a, b] = [page.person(1), page.person(2)];
        page.on['user-joined'](a);
        page.on['user-joined'](b);
        await page.on['user-published'](a, 'video');
        await page.on['user-published'](b, 'audio');
        page.window.setCallPeople({ 1: 'beto', 2: '<b>Caro' });
        const [first, second] = page.frames();
        expect(first.querySelector('.media')!.children).toHaveLength(1);
        expect(second.querySelector('.media')!.children).toHaveLength(0);
        expect(second.querySelector('.name')!.textContent).toBe('<b>Caro');
        expect(first.querySelector('.initial')!.textContent).toBe('B');
        expect(page.body.className).toBe('many');
        page.on['user-unpublished'](a, 'video');
        expect(first.querySelector('.media')!.children).toHaveLength(0);
        expect(page.ids.status.style.display).toBe('none');
    });

    it('between two people looks and ends as before', async () => {
        const page = await openPage('true');
        expect(page.join).toHaveBeenCalledWith('a', 'c', 't', null);
        const a = page.person(1);
        page.on['user-joined'](a);
        await page.on['user-published'](a, 'video');
        expect(page.body.className).toBe('');
        page.on['user-unpublished'](a, 'video');
        expect(page.ids.status.textContent).toBe('La otra persona pausó su cámara o micrófono');
        page.on['user-left'](a);
        expect(page.ended()).toBe(true);
    });
});

describe('Group call access and notice', () => {
    beforeEach(() => { db.type = 'group'; sendPush.mockClear(); broadcast.mockClear(); });
    const response = () => { const res: any = { status: () => res, json: vi.fn(() => res) }; return res; };

    it('tells the phone it is a group and who is who; not between two', async () => {
        const res = response();
        await getToken({ params: { channelName: 'c' }, user: { id: 'beto' } } as any, res);
        expect(res.json.mock.calls[0][0]).toMatchObject({
            isGroup: true, groupName: 'Familia', uid: callUid('beto'),
            people: { [callUid('beto')]: 'Beto', [callUid('caro')]: 'Caro' },
        });
        db.type = 'direct';
        const direct = response();
        await getToken({ params: { channelName: 'c' }, user: { id: 'beto' } } as any, direct);
        expect(Object.keys(direct.json.mock.calls[0][0]).sort()).toEqual(['appId', 'token']);
    });

    it('rings everyone with the group name', async () => {
        await notifyCall({ body: { conversationId: 'c', callType: 'voice' }, user: { id: 'ana' } } as any, response());
        expect(broadcast).toHaveBeenCalledTimes(2);
        expect(broadcast.mock.calls[0][2]).toMatchObject({ isGroup: true, groupName: 'Familia', callerName: 'Ana' });
        expect(sendPush.mock.calls[0][0][0].body).toBe('Ana llama al grupo Familia');
        db.type = 'direct';
        await notifyCall({ body: { conversationId: 'c', callType: 'voice' }, user: { id: 'ana' } } as any, response());
        expect(sendPush.mock.calls[1][0][0].body).toBe('Ana te está llamando');
    });

    it('gives each person a valid, steady number', () => {
        for (let i = 0; i < 500; i++) {
            const uid = callUid(`persona-${i}`);
            expect(uid).toBe(callUid(`persona-${i}`));
            expect(uid > 0 && uid <= 0x7fffffff).toBe(true);
        }
    });
});

describe('Sound and camera of a call', () => {
    const said = (page: any, type: string) => page.posted.map((m: string) => { try { return JSON.parse(m); } catch { return {}; } }).filter((m: any) => m.type === type);
    const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

    it('the voice goes out first, and a camera that fails does not silence it', async () => {
        const page = await openPage('true');
        await settle();
        expect(page.published).toEqual(['mic', 'camera']);
        const voice = await openPage('false');
        voice.phone.cameraFails = true;
        await voice.window.setCamera(true);
        expect(voice.published).toEqual(['mic']);
        expect(said(voice, 'call-camera')).toEqual([{ type: 'call-camera', on: false, ok: false }]);
        expect(voice.ids['local-video'].style.display).toBe('none');
    });

    it('a voice call can turn the camera on, off and on again', async () => {
        const page = await openPage('false');
        page.on['user-joined'](page.person(1));
        await page.window.setCamera(true);
        expect(page.ids['local-video'].style.display).toBe('block');
        await page.window.setCamera(false);
        expect(page.ids['local-video'].style.display).toBe('none');
        await page.window.setCamera(true);
        expect(page.published).toEqual(['mic', 'camera', 'camera:off', 'camera:on']);
        expect(said(page, 'call-camera').map((m: any) => m.on)).toEqual([true, false, true]);
    });

    it('tells the app when the other person shows or hides their camera', async () => {
        const page = await openPage('false');
        const other = page.person(1);
        await page.on['user-published'](other, 'audio');
        await page.on['user-published'](other, 'video');
        page.on['user-unpublished'](other, 'video');
        expect(said(page, 'call-videos').map((m: any) => m.count)).toEqual([0, 1, 0]);
        expect(page.ended()).toBe(false);
    });

    it('moves the sound through the device Android expects, headphones first', async () => {
        const page = await openPage('false');
        await page.window.setAudioRoute('speaker');
        await page.window.setAudioRoute('earpiece');
        page.phone.inputs.push('Bluetooth headset');
        await page.window.setAudioRoute('earpiece');
        expect(page.phone.opened).toEqual(['Speakerphone', 'Headset earpiece', 'Bluetooth headset']);
        page.phone.inputs = ['Default'];
        await page.window.setAudioRoute('speaker');
        expect(said(page, 'call-route').map((m: any) => m.ok)).toEqual([true, true, true, false]);
    });

    it('opens the microphone again when the voice stops going out, and not when it is muted', async () => {
        const page = await openPage('false');
        page.on['user-joined'](page.person(1));
        const look = async () => { await page.phone.timers[0](); };
        for (let i = 0; i < 4; i += 1) { page.phone.sent += 50; await look(); }
        expect(page.published).toEqual(['mic']);
        page.window.toggleMute(true);
        for (let i = 0; i < 4; i += 1) await look();
        expect(page.published).toEqual(['mic', 'mic:off']);
        page.window.toggleMute(false);
        for (let i = 0; i < 2; i += 1) await look();
        expect(page.published.slice(-2)).toEqual(['unpublish', 'mic']);
        expect(said(page, 'call-sound')).toEqual([{ type: 'call-sound', problem: 'mic_not_sending' }]);
    });

    it('starts the other voice again when it stops, and insists if it could not be brought', async () => {
        const page = await openPage('false');
        const other: any = { ...page.person(1), hasAudio: true };
        page.phone.subscribeFails = 1;
        await page.on['user-published'](other, 'audio');
        expect(other.audioTrack.play).toHaveBeenCalledTimes(1);
        page.phone.users = [other];
        other.audioTrack.isPlaying = false;
        page.phone.sent = 1; page.phone.got = 1;
        await page.phone.timers[0]();
        expect(other.audioTrack.play).toHaveBeenCalledTimes(2);
        other.audioTrack.isPlaying = true;
        for (let i = 0; i < 2; i += 1) { page.phone.sent += 1; await page.phone.timers[0](); }
        expect(said(page, 'call-sound').map((m: any) => m.problem)).toEqual(['not_playing', 'nothing_arrives']);
    });
});
