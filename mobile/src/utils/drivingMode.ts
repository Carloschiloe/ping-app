import { AppState, Platform } from 'react-native';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import { drivingNative, hasDrivingMode, type DrivingRoute } from '../../modules/vorian-alarm';
import { Directory, File, Paths } from 'expo-file-system';
import { API_URL, apiClient, getAuthHeaders } from '../api/client';
import { supabase, setSessionKeptAlive } from '../lib/supabase';
import { resolveAttachmentUrl, resolvePrivateFileUrl } from '../lib/privateFiles';
import { resolveMessageAttachmentPresentation, resolveMessageContent, resolvableAttachmentId } from './messageCompat';
import { isMicBusyBesides, onMicBusyChange, setMicBusy } from './micBusy';
import { clearRequest, messageFrom, namedExactly, readCallRequest, readDecision, readSendRequest, readWho, type Contact } from './drivingSend';
import { placeHandsFreeCall } from './handsFreeCall';
import { drivingHolds } from './callInBackground';
import { reportAppError } from './appTelemetry';
import { createNameListener } from './nameListener';
import { createDrivingHealth, TROUBLE_LINE, type DrivingTrouble } from './drivingHealth';
import { createNewsCheck } from './newsCheck';
import { createClientMessageId } from './synchronization';
import { WAKE_HINTS } from './wakeWord';
import { isDrivingAccount, onDrivingAccountExit } from './drivingAccount';
import { createDrivingClock, type ClockHandle } from './drivingClock';
import { getDeviceTimeZone } from './timeZone';
import {
    accepts, announcement, ASK_WHAT_TO_SAY, asksToSchedule, CALLED, commitmentCheckNote, declines, DONE, END_LINE, expectsAnswer, firstName, ONE_MOMENT,
    forSpeech, hasTimeCue, heardText, LEAVE_FOR_LATER, NOT_HEARD, onlyMedia, readAnswer, readDictation, readMessage, readOut, readRequest, readTranscript, replyInstruction, replyQuestion, replyRequest,
    ownReplyCheckNote, saidNothingToSchedule, saysReplySent, scheduleRequest, START_LINE, START_LINE_BLUETOOTH_MUSIC, type DrivingAnswer, type DrivingMessage,
} from './drivingScript';

// Driving mode. Turned on before driving; then the phone goes away with the
// screen locked. When someone writes in Vorian, Vorian says who it is,
// offers to read the message or play the audio, proposes to schedule what
// can become a commitment and offers to reply. Every change (a reply sent,
// a commitment created) goes through Vorian's own brain, which proposes it
// and runs it only after the person's "sí". "Después" leaves it for later.

export type DrivingPhase = 'off' | 'idle' | 'speaking' | 'listening' | 'thinking' | 'playing' | 'calling';

export type DrivingState = {
    phase: DrivingPhase;
    /** What Vorian said or is saying. */
    line: string;
    /** What Vorian last understood from the person. */
    heard: string;
    route: DrivingRoute;
    /** People whose messages were left for later. */
    later: string[];
    error: string | null;
};

const initial: DrivingState = { phase: 'off', line: '', heard: '', route: 'phone', later: [], error: null };
let state: DrivingState = initial;
const listeners = new Set<(next: DrivingState) => void>();

let changes = 0;
function update(patch: Partial<DrivingState>): void {
    changes += 1;
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener(state));
}

export const getDrivingState = () => state;
export function onDrivingState(listener: (next: DrivingState) => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}
export const drivingModeAvailable = () => hasDrivingMode();

// Every wait in driving mode uses this clock: the app's own timers stop while
// the screen is locked, and this one keeps going (see drivingClock.ts).
const clock = createDrivingClock(drivingNative);

// --- Saying, playing and hearing, one at a time ---

let sequence = 0;
const nextId = (prefix: string) => `${prefix}-${Date.now()}-${++sequence}`;

function waitFor(event: 'onDrivingSpeechDone' | 'onDrivingPlaybackDone', id: string, timeoutMs: number): Promise<boolean> {
    return new Promise((resolve) => {
        let finished = false;
        const finish = (ok: boolean) => {
            if (finished) return;
            finished = true;
            clock.cancel(timer);
            off();
            resolve(ok);
        };
        const off = drivingNative.on(event, (body) => { if (body?.id === id) finish(body?.ok !== false); });
        const timer = clock.later(() => finish(false), timeoutMs);
        cancelCurrent = () => finish(false);
    });
}
let cancelCurrent: (() => void) | null = null;

// --- Vorian's own voice ---
// Every phrase is spoken with the same voice as the assistant: the server
// makes it and the phone keeps it, so a fixed phrase is asked for once.
// Without internet, or if it takes too long, the phone's reader says it.

const VOICE_WAIT_MS = 7000;
/** Waiting to be called needs the long, silent listening of Android 13; before that the phone beeps each time. */
export const canBeCalled = () => Platform.OS === 'android' && Number(Platform.Version) >= 33;
const FIXED_PHRASES = [START_LINE, START_LINE_BLUETOOTH_MUSIC, END_LINE, ASK_WHAT_TO_SAY, LEAVE_FOR_LATER, DONE, 'Bueno.'];

function voiceFolder(): Directory {
    const folder = new Directory(Paths.cache, 'vorian-voz');
    if (!folder.exists) folder.create({ intermediates: true });
    return folder;
}

function phraseKey(text: string): string {
    let a = 5381;
    let b = 52711;
    for (let i = 0; i < text.length; i += 1) {
        const c = text.charCodeAt(i);
        a = ((a << 5) + a) ^ c;
        b = ((b << 5) + b) ^ c;
    }
    return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${text.length}`;
}

// Phrases being fetched now: asking twice for the same one waits for the first.
const voicesComing = new Map<string, Promise<string | null>>();

/** The phrase in Vorian's voice, as a file on the phone; null when not available. */
function vorianVoice(spoken: string): Promise<string | null> {
    const key = phraseKey(spoken);
    const coming = voicesComing.get(key);
    if (coming) return coming;
    const fetched = fetchVorianVoice(spoken).finally(() => voicesComing.delete(key));
    voicesComing.set(key, fetched);
    return fetched;
}

/**
 * Starts making a phrase that is about to be said (the message's text while
 * Vorian asks whether to read it, the reply question while an audio plays),
 * so it sounds at once when its turn comes instead of about 3 s later.
 */
function prepare(text: string): void {
    if (running && text.trim()) void vorianVoice(forSpeech(text));
}

async function fetchVorianVoice(spoken: string): Promise<string | null> {
    const drive = generation;
    try {
        const folder = voiceFolder();
        const clip = new File(folder, `${phraseKey(spoken)}.wav`);
        if (clip.exists && (clip.size ?? 0) > 100) return clip.uri;
        const controller = new AbortController();
        const timer = clock.later(() => controller.abort(), VOICE_WAIT_MS);
        try {
            const headers = await getAuthHeaders();
            if (!running || generation !== drive) return null;
            const res = await fetch(`${API_URL.replace(/\/$/, '')}/agent/voice/say`, {
                method: 'POST',
                headers,
                body: JSON.stringify({ text: spoken }),
                signal: controller.signal,
            });
            if (!res.ok) return null;
            // When the owner picks another voice in the panel, the kept phrases go.
            const voice = res.headers.get('x-vorian-voice') ?? '';
            const marker = new File(folder, 'voz.txt');
            const keptVoice = marker.exists ? marker.textSync() : '';
            if (voice && keptVoice !== voice) {
                for (const entry of folder.list()) entry.delete();
                const fresh = new File(folder, 'voz.txt');
                fresh.create();
                fresh.write(voice);
            }
            const bytes = new Uint8Array(await res.arrayBuffer());
            if (bytes.length < 100) return null;
            const target = new File(folder, `${phraseKey(spoken)}.wav`);
            if (target.exists) target.delete();
            target.create();
            target.write(bytes);
            return target.uri;
        } finally {
            clock.cancel(timer);
        }
    } catch {
        return null;
    }
}

/** The fixed phrases are fetched once, quietly, when driving starts. */
async function keepFixedPhrases(): Promise<void> {
    const drive = generation;
    for (const phrase of FIXED_PHRASES) {
        if (!running || drive !== generation) return;
        await vorianVoice(forSpeech(phrase));
    }
}

/**
 * A new phrase, played while it still arrives from the server (app 1.0.7 and
 * later): Vorian starts talking about 2 s sooner than waiting for the whole
 * phrase. It is also kept on the phone. Says whether it was heard.
 */
async function streamVoice(spoken: string): Promise<'played' | 'heard' | 'failed'> {
    const drive = generation;
    if (!drivingNative.canPlayStream()) return 'failed';
    try {
        const folder = voiceFolder();
        const keepAt = new File(folder, `${phraseKey(spoken)}.wav`).uri;
        const headers = await getAuthHeaders() as Record<string, string>;
        if (!running || drive !== generation) return 'failed';
        const id = nextId('stream');
        const done = new Promise<any>((resolve) => {
            let finished = false;
            const finish = (body: any) => {
                if (finished) return;
                finished = true;
                clock.cancel(timer);
                off();
                resolve(body);
            };
            const off = drivingNative.on('onDrivingPlaybackDone', (body) => { if (body?.id === id) finish(body); });
            const timer = clock.later(() => { drivingNative.stopSpeaking(); finish({ ok: false, heard: true }); }, 60_000);
            cancelCurrent = () => { drivingNative.stopSpeaking(); finish({ ok: false, heard: true }); };
        });
        if (!drivingNative.playStream(`${API_URL.replace(/\/$/, '')}/agent/voice/say-stream`, headers, JSON.stringify({ text: spoken }), keepAt, id)) return 'failed';
        const body = await done;
        // When the owner picks another voice in the panel, the kept phrases go.
        const voice = String(body?.voice ?? '');
        if (voice) {
            const marker = new File(folder, 'voz.txt');
            if ((marker.exists ? marker.textSync() : '') !== voice) {
                const fresh = `${phraseKey(spoken)}.wav`;
                for (const entry of folder.list()) if (entry.name !== fresh) entry.delete();
                const next = new File(folder, 'voz.txt');
                next.create();
                next.write(voice);
            }
        }
        return body?.ok ? 'played' : body?.heard ? 'heard' : 'failed';
    } catch {
        return 'failed';
    }
}

/** While the person asks for something, the phone's own reader talks: it starts at once and costs nothing. */
let phoneVoice = false;
const say = (text: string) => (phoneVoice ? sayFree(text) : sayAsVorian(text));

async function sayFree(text: string): Promise<void> {
    if (!running || !text.trim()) return;
    update({ phase: 'speaking', line: text });
    const drive = generation;
    const startedAt = Date.now();
    const id = nextId('say');
    const done = waitFor('onDrivingSpeechDone', id, 15000 + text.length * 120);
    drivingNative.speak(forSpeech(text), id);
    // The phone's reader refused at once: better Vorian's voice than silence.
    if (!(await done) && running && drive === generation && Date.now() - startedAt < 2000) await sayAsVorian(text);
}

async function sayAsVorian(text: string): Promise<void> {
    if (!running || !text.trim()) return;
    update({ phase: 'speaking', line: text });
    const drive = generation;
    const spoken = forSpeech(text);
    // Not kept and not already coming: played while it arrives.
    const kept = new File(voiceFolder(), `${phraseKey(spoken)}.wav`);
    if (!(kept.exists && (kept.size ?? 0) > 100) && !voicesComing.has(phraseKey(spoken)) && drivingNative.canPlayStream()) {
        const result = await streamVoice(spoken);
        if (drive !== generation) return;
        if (result !== 'failed' || !running) return;
    }
    const clip = await vorianVoice(spoken);
    if (drive !== generation) return;
    if (clip && running) {
        const playId = nextId('say');
        const played = waitFor('onDrivingPlaybackDone', playId, 60_000);
        drivingNative.play(clip, playId);
        if (await played) return;
    }
    if (!running || drive !== generation) return;
    const id = nextId('say');
    const done = waitFor('onDrivingSpeechDone', id, 15000 + text.length * 120);
    drivingNative.speak(forSpeech(text), id);
    await done;
}

async function play(url: string): Promise<boolean> {
    if (!running) return false;
    update({ phase: 'playing' });
    const id = nextId('play');
    const done = waitFor('onDrivingPlaybackDone', id, 6 * 60 * 1000);
    drivingNative.play(url, id);
    return done;
}

let listening = false;
/**
 * Whether this phone keeps one listening session open the whole time
 * (Android 13 and newer). When it does not, the listener is opened again
 * each time it gives up. Learned on the first try.
 */
let longListeningWorks: boolean | null = null;
/** After the person stops talking, how long Vorian waits in case they go on. */
const QUIET_AFTER_SPEECH_MS = 1300;
/** However long the person talks, Vorian stops listening after this much extra time. */
const MAX_EXTRA_WHILE_TALKING_MS = 20_000;

/**
 * Listens to one answer. Returns what was heard ('' for silence).
 * The person has the whole time to start talking, and once they talk,
 * Vorian does not cut them in the middle: it waits until they stop.
 */
function hear(maxMs: number): Promise<string> {
    if (!running) return Promise.resolve('');
    update({ phase: 'listening', heard: '' });
    return new Promise((resolve) => {
        let said = '';      // finished pieces of what the person said
        let partial = '';   // the piece being said right now
        let finished = false;
        let openedAt = 0;
        let lastWordsAt = 0;
        let long = longListeningWorks !== false && Platform.OS === 'android' && Number(Platform.Version) >= 33;
        const startedAt = Date.now();
        const subscriptions: { remove(): void }[] = [];
        let restartTimer: ClockHandle | null = null;
        let quietTimer: ClockHandle | null = null;
        let deadline: ClockHandle | null = null;
        const current = () => `${said} ${partial}`.trim();
        const finish = () => {
            if (finished) return;
            finished = true;
            listening = false;
            for (const t of [restartTimer, quietTimer, deadline]) if (t) clock.cancel(t);
            subscriptions.forEach((s) => s.remove());
            try { ExpoSpeechRecognitionModule.abort(); } catch { /* already stopped */ }
            const heard = current();
            update({ heard });
            resolve(heard);
        };
        // Time is up: unless the person is talking right now.
        const timeUp = () => {
            deadline = null;
            if (partial && Date.now() - lastWordsAt < QUIET_AFTER_SPEECH_MS && Date.now() - startedAt < maxMs + MAX_EXTRA_WHILE_TALKING_MS) {
                deadline = clock.later(timeUp, 1000);
                return;
            }
            finish();
        };
        const waitForMore = () => {
            if (quietTimer) clock.cancel(quietTimer);
            quietTimer = clock.later(finish, QUIET_AFTER_SPEECH_MS);
        };
        subscriptions.push(
            ExpoSpeechRecognitionModule.addListener('result', (event: any) => {
                const text = String((event?.results ?? [])[0]?.transcript ?? '').trim();
                if (event?.isFinal) {
                    if (text) said = `${said} ${text}`.trim();
                    partial = '';
                    if (said) { if (long) longListeningWorks = true; waitForMore(); }
                } else if (text && text !== partial) {
                    // The phone may never mark a short answer ("Sí") as finished:
                    // once the words stop changing for a moment, it is the answer.
                    partial = text;
                    lastWordsAt = Date.now();
                    waitForMore();
                }
                if (current()) update({ heard: current() });
            }),
            ExpoSpeechRecognitionModule.addListener('end', () => ended()),
            ExpoSpeechRecognitionModule.addListener('error', () => ended()),
        );
        // The listener closed. A long session that closes right away does not
        // work on this phone: from now on, open the short one again and again.
        const ended = () => {
            if (finished) return;
            if (long && !said && Date.now() - openedAt < 1500) { long = false; longListeningWorks = false; }
            if (partial) { said = current(); partial = ''; }
            if (said) { waitForMore(); listenAgain(); return; }
            listenAgain();
        };
        deadline = clock.later(timeUp, maxMs);
        cancelCurrent = finish;
        listening = true;
        const listenAgain = () => {
            if (finished || restartTimer) return;
            if (!running) { finish(); return; }
            if (!said && Date.now() - startedAt > maxMs - 800) { finish(); return; }
            restartTimer = clock.later(() => { restartTimer = null; if (!finished) open(); }, 150);
        };
        const open = () => {
            openedAt = Date.now();
            try {
                ExpoSpeechRecognitionModule.start({
                    lang: 'es-CL',
                    interimResults: true,
                    continuous: long,
                    addsPunctuation: true,
                    androidIntentOptions: {
                        EXTRA_LANGUAGE_MODEL: 'free_form',
                        // A dictated reply may have a breath in the middle.
                        EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 2000,
                        EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 2000,
                    },
                });
            } catch {
                if (long) { long = false; longListeningWorks = false; listenAgain(); return; }
                finish();
            }
        };
        open();
    });
}

/** Asks and listens; one more try after silence. */
async function ask(question: string, maxMs = 12000, read = readAnswer): Promise<DrivingAnswer> {
    await say(question);
    let answer = read(await hear(maxMs));
    if (answer.kind === 'silence' && running) {
        await say(NOT_HEARD + question);
        answer = read(await hear(maxMs));
    }
    return answer;
}

// --- Vorian's brain (the same as the chat) ---

type BrainAnswer = { text: string; pending: string[] };
/** Vorian's last answer, to know whether a reply went out. */
let lastBrainText = '';

async function brain(input: string, decision?: { action: string; decision: 'confirm' | 'discard' }): Promise<BrainAnswer> {
    if (!running) return { text: '', pending: [] };
    const drive = generation;
    update({ phase: 'thinking' });
    try {
        // A plain "sí" or "no" to a proposal is a decision, like tapping its
        // button: nothing for the brain to interpret, and it is faster.
        const body = decision
            ? { input, actionDecision: decision, timezone: getDeviceTimeZone(), locale: 'es-CL' }
            : { input: input.slice(0, 2000), channel: 'mobile_voice', voiceInputSource: 'transcript', timezone: getDeviceTimeZone(), locale: 'es-CL' };
        const result: any = await apiClient.post('/agent/turn', body, { 'Idempotency-Key': nextId('driving') }, { timeoutMs: 25000 });
        if (!running || drive !== generation) return { text: '', pending: [] };
        const text = String(result?.response?.answer ?? result?.response?.message ?? '').trim();
        const pending = Array.isArray(result?.pendingActions) ? result.pendingActions.map((action: any) => String(action.ref)) : [];
        lastBrainText = text;
        return { text, pending };
    } catch {
        if (!running || drive !== generation) return { text: '', pending: [] };
        return { text: 'No pude conectarme con Vorian. Lo dejamos para después.', pending: [] };
    }
}

/** A proposal the person does not want now: it is dropped, nothing changes. */
async function dropPending(pending: string[]): Promise<void> {
    for (const action of pending) {
        if (!running) return;
        try {
            await apiClient.post('/agent/turn', {
                input: 'Después',
                actionDecision: { action, decision: 'discard' },
                timezone: getDeviceTimeZone(),
            }, { 'Idempotency-Key': nextId('driving-drop') }, { timeoutMs: 15000 });
        } catch { /* it expires on its own */ }
    }
}

/**
 * Talks with the brain until it has nothing left to ask: each answer the
 * person gives goes back to it, which confirms, corrects or discards the
 * proposal. Returns false when the person said "después".
 */
type ConverseOutcome = { end: 'done' | 'later' | 'stop'; reply?: string };

async function converse(first: BrainAnswer, about?: string): Promise<ConverseOutcome> {
    const outcome = await converseSteps(first, about);
    return typeof outcome === 'string' ? { end: outcome } : outcome;
}

async function converseSteps(first: BrainAnswer, about?: string): Promise<'done' | 'later' | 'stop' | ConverseOutcome> {
    let current = first;
    for (let turn = 0; turn < 6 && running; turn += 1) {
        if (!expectsAnswer(current.text, current.pending.length > 0)) {
            await say(current.text);
            return 'done';
        }
        // With nothing proposed yet, the answer may be the message itself.
        const answer = await ask(current.text, 15000, current.pending.length > 0 ? readAnswer : readDictation);
        if (answer.kind === 'silence' || answer.kind === 'later') {
            await dropPending(current.pending);
            return 'later';
        }
        if (answer.kind === 'stop_mode') {
            await dropPending(current.pending);
            return 'stop';
        }
        const only = current.pending.length === 1 ? current.pending[0] : null;
        if (only && (answer.kind === 'yes' || answer.kind === 'no')) {
            current = await brain(answer.kind === 'yes' ? 'Sí' : 'No', { action: only, decision: answer.kind === 'yes' ? 'confirm' : 'discard' });
            continue;
        }
        // "Sí, y dile que ahí voy a estar": yes to the proposal, and the rest is a reply.
        // Only when there is someone who just wrote; otherwise the brain sorts it out.
        const replyPart = about && answer.kind === 'yes_with_content' ? replyInstruction(answer.content) : null;
        if (only && replyPart) {
            const done = await brain('Sí', { action: only, decision: 'confirm' });
            if (done.text) await say(done.text);
            return { end: 'done', reply: replyPart };
        }
        const said = answer.kind === 'other' ? answer.text
            : answer.kind === 'yes_with_content' ? `Sí, ${answer.content}`
                : answer.kind === 'yes' ? 'Sí' : 'No';
        current = await brain(about && asksToSchedule(said) ? scheduleRequest(about, said) : said);
    }
    return 'done';
}

// --- One person's messages, start to end ---

async function handle(items: DrivingMessage[]): Promise<'done' | 'stop'> {
    const drive = generation;
    const who = firstName(items[0].senderName);
    const leaveForLater = async () => {
        await say(LEAVE_FOR_LATER);
        if (running && !state.later.includes(who)) update({ later: [...state.later, who] });
        return 'done' as const;
    };

    // Audios: the server writes out what they say; it is fetched meanwhile.
    const audioWords = Promise.all(items.map(async (item) => {
        if (item.kind === 'audio' && !item.transcript) item.transcript = (await transcriptOf(item)) ?? '';
    }));

    if (!onlyMedia(items)) {
        // The audio's address is fetched while Vorian asks, so it plays right after the "sí".
        const audioAddresses = items.map((item) => (item.kind === 'audio' ? audioOnPhone(item) : Promise.resolve(null)));
        // What Vorian will say next is made while it asks and listens.
        items.forEach((item, index) => { if (item.kind === 'text') prepare(readOut(item, index === 0)); });
        if (!items[0].groupName) prepare(replyQuestion(items));
        const answer = await ask(announcement(items));
        if (answer.kind === 'stop_mode') return 'stop';
        if (answer.kind === 'silence' || answer.kind === 'later') return leaveForLater();
        if (declines(answer)) {
            await say('Bueno.');
            markRead(items);
            return 'done';
        }
        // The brain looks for something to schedule while Vorian reads or plays:
        // in the texts, and in the audios once their words are ready.
        const check = (async () => {
            await audioWords;
            if (!running || drive !== generation) return null;
            if (!items.some((item) => heardText(item))) return null;
            const found = await brain(commitmentCheckNote(items));
            // Its proposal is made in Vorian's voice while the message still plays.
            if (!saidNothingToSchedule(found.text, found.pending.length > 0)) prepare(found.text);
            return found;
        })();
        for (const [index, item] of items.entries()) {
            if (!running) return 'done';
            if (item.kind === 'audio') {
                const url = (await audioAddresses[index]) ?? await audioUrl(item);
                const played = url ? await play(url) : false;
                if (!played) {
                    await audioWords;
                    await say(item.transcript ? readTranscript(item) : 'No pude poner el audio.');
                }
            } else {
                await say(readOut(item, index === 0));
            }
        }
        markRead(items);
        const proposal = await check;
        if (proposal) {
            if (!saidNothingToSchedule(proposal.text, proposal.pending.length > 0)) {
                const outcome = await converse(proposal, items[0].senderName);
                if (outcome.end === 'stop') return 'stop';
                if (outcome.end === 'later') return leaveForLater();
                if (outcome.reply && !items[0].groupName) return dictateReply(items, { kind: 'other', text: outcome.reply });
            }
        }
        if (items[0].groupName) {
            await say(DONE);
            return 'done';
        }
        const reply = await ask(replyQuestion(items), 12000, readDictation);
        if (reply.kind === 'stop_mode') return 'stop';
        if (reply.kind === 'silence' || reply.kind === 'later') return leaveForLater();
        if (reply.kind === 'no') { await say(DONE); return 'done'; }
        return dictateReply(items, reply);
    }

    // Only a photo, a video or a file: nothing to read; just the offer to reply.
    if (items[0].groupName) {
        await say(announcement(items).replace(' ¿Quieres responderle?', ''));
        return 'done';
    }
    const reply = await ask(announcement(items), 12000, readDictation);
    if (reply.kind === 'stop_mode') return 'stop';
    if (reply.kind === 'silence' || reply.kind === 'later') return leaveForLater();
    if (reply.kind === 'no') { await say(DONE); return 'done'; }
    return dictateReply(items, reply);
}

async function dictateReply(items: DrivingMessage[], reply: DrivingAnswer): Promise<'done' | 'stop'> {
    let content = reply.kind === 'yes_with_content' ? reply.content : reply.kind === 'other' ? reply.text : '';
    if (!content) {
        const dictated = await ask(ASK_WHAT_TO_SAY, 20000, readMessage);
        if (dictated.kind === 'stop_mode') return 'stop';
        if (dictated.kind === 'silence' || dictated.kind === 'later' || dictated.kind === 'no') {
            await say(LEAVE_FOR_LATER);
            return 'done';
        }
        content = dictated.kind === 'other' ? dictated.text : dictated.kind === 'yes_with_content' ? dictated.content : '';
        if (!content) { await say(DONE); return 'done'; }
    }
    lastBrainText = '';
    const outcome = await converse(await brain(replyRequest(items, content)), items[0].senderName);
    if (outcome.end === 'stop') return 'stop';
    if (outcome.end === 'later') { await say(LEAVE_FOR_LATER); return 'done'; }
    // "¿Nos juntamos a las 16:00?" went out: offer to schedule it, as the chat does.
    if (running && saysReplySent(lastBrainText) && hasTimeCue(content) && !items[0].groupName) {
        const found = await brain(ownReplyCheckNote(items, content));
        if (!saidNothingToSchedule(found.text, found.pending.length > 0)) {
            const next = await converse(found, items[0].senderName);
            if (next.end === 'stop') return 'stop';
            if (next.end === 'later') await say(LEAVE_FOR_LATER);
        }
    }
    return 'done';
}

// --- The person starts: "Hola Vorian, dile a Ana que voy atrasado" ---

/** After an answer the talk goes on: "dile a Ana que…" needs no name for a moment. */
const FOLLOW_UP_MS = 30_000;
let lastTalkAt = 0;

const nameListener = createNameListener({
    recognizer: ExpoSpeechRecognitionModule as any,
    clock,
    free: () => !isMicBusyBesides('driving'),
    hints: WAKE_HINTS,
    onCalled: (request, byName) => { void ownRequest(request, byName); },
    clearRequest: (words) => clearRequest(words, contacts(), Date.now() - lastTalkAt < FOLLOW_UP_MS),
    onHearing: (words) => { if (running && !busy) update({ line: '', heard: words.split(/\s+/).slice(-8).join(' ') }); },
    onProblem: (code) => {
        if (!running) return;
        health.hearing(code);
        update({ error: code ? `No logro escucharte (${code}). Sigo intentando.` : null });
        // So the reason is known without asking the person: only the code, never words.
        if (code) reportAppError(new Error(`No se pudo esperar el nombre: ${code}`), 'Modo conducir');
    },
});

function waitToBeCalled(): void {
    if (running && !busy && !closing && canBeCalled()) nameListener.start();
}

async function ownRequest(request: string, byName: boolean): Promise<void> {
    if (!running || busy) return;
    busy = true;
    const drive = generation;
    // Seen at once on the screen: the car's sound takes a second to open.
    update({ phase: 'thinking', heard: request || state.heard });
    try {
        const outcome = await dialog(() => attend(request, byName));
        if (outcome === 'stop' && drive === generation) await stopDriving('voice');
    } finally {
        busy = false;
        lastTalkAt = Date.now();
        // Someone may have written meanwhile.
        if (running) { if (waiting.length > 0) void drain(); else waitToBeCalled(); }
    }
}

/** Anything that is not a message to send: the agenda, a reminder, a question. This part uses AI. */
async function askBrain(content: string): Promise<'done' | 'stop'> {
    phoneVoice = true;
    try {
        // The brain takes some seconds: the person knows meanwhile that they were heard.
        const answer = brain(content);
        await say(ONE_MOMENT);
        update({ phase: 'thinking' });
        const outcome = await converse(await answer);
        if (outcome.end === 'stop') return 'stop';
        if (outcome.end === 'later') await say(LEAVE_FOR_LATER);
        return 'done';
    } finally {
        phoneVoice = false;
    }
}

// Sending a message uses no AI, so it costs nothing: the phone listens, the
// request is understood on the phone, and the phone's own reader does the talking.

async function askFree(question: string, maxMs = 12000, read = readDictation): Promise<DrivingAnswer> {
    await sayFree(question);
    let answer = read(await hear(maxMs));
    if (answer.kind === 'silence' && running) {
        await sayFree(NOT_HEARD + question);
        answer = read(await hear(maxMs));
    }
    return answer;
}

const wordsOf = (answer: DrivingAnswer) => (answer.kind === 'other' ? answer.text : answer.kind === 'yes_with_content' ? answer.content : '');

function contacts(): Contact[] {
    return [...conversations].filter(([, c]) => !c.isSelf)
        .map(([conversationId, c]) => ({ conversationId, name: (c.isGroup ? c.groupName : c.otherName) ?? '' }))
        .filter((c) => c.name.trim());
}

async function attend(request: string, byName: boolean): Promise<'done' | 'stop'> {
    let content = request;
    if (!content) {
        await sayFree(CALLED);
        content = await hear(12000);
    }
    const asked = readRequest(content);
    if (asked.kind === 'stop_mode') return 'stop';
    // Nothing said: it was not for Vorian (the radio, someone in the car).
    if (asked.kind === 'silence') return 'done';
    if (asked.kind === 'no' || asked.kind === 'later') { await sayFree('Bueno.'); return 'done'; }
    if (conversations.size === 0) await loadConversations();
    const known = contacts();
    const call = readCallRequest(content, known);
    if (call.kind !== 'none') return attendCall(call, known, byName);
    const wanted = readSendRequest(content, known);
    if (wanted.kind === 'none') return askBrain(content);

    let to = wanted.kind === 'to' ? wanted.contact : null;
    let options = wanted.kind === 'which' ? wanted.options : [];
    for (let tries = 0; !to && tries < 2 && running; tries += 1) {
        const question = options.length > 1 ? `¿A cuál? ${options.slice(0, 3).map((c) => c.name).join(', o ')}.`
            : tries === 0 && !wanted.text ? '¿A quién?' : 'No encontré ese nombre en tus chats. ¿A quién le escribo?';
        const answer = await askFree(question);
        if (answer.kind === 'stop_mode') return 'stop';
        const said = wordsOf(answer);
        if (!said) { await sayFree('Bueno.'); return 'done'; }
        const found = readWho(said, options.length > 1 ? options : known);
        if (found.length === 1) to = found[0]; else options = found;
    }
    if (!to) { await sayFree('No encontré a esa persona. No envié nada.'); return 'done'; }

    let text = wanted.text;
    if (!text) {
        const answer = await askFree(ASK_WHAT_TO_SAY, 20000, readMessage);
        if (answer.kind === 'stop_mode') return 'stop';
        text = messageFrom(wordsOf(answer));
        if (!text) { await sayFree('Bueno, no envié nada.'); return 'done'; }
    }
    for (let turn = 0; turn < 4 && running; turn += 1) {
        const decision = readDecision(await askFree(`Para ${to.name}: ${text}. ¿Lo envío?`));
        if (decision.kind === 'stop') return 'stop';
        if (decision.kind === 'change') { text = decision.text; continue; }
        if (decision.kind === 'add') { text = `${text.replace(/[.\s]+$/, '')}. ${decision.text}`; continue; }
        if (decision.kind === 'send') await sayFree(await sendTo(to, text) ? 'Listo, enviado.' : 'No pude enviarlo. Revisa la conexión y vuelve a pedírmelo.');
        else await sayFree('Bueno, no envié nada.');
        return 'done';
    }
    await sayFree('No envié nada.');
    return 'done';
}

/** "Llama a Ana", "haz una videollamada a Ana": also without AI. */
async function attendCall(call: Exclude<ReturnType<typeof readCallRequest>, { kind: 'none' }>, known: Contact[], byName: boolean): Promise<'done' | 'stop'> {
    let to = call.kind === 'to' ? call.contact : null;
    let sure = byName && call.kind === 'to' && call.sure;
    let options = call.kind === 'which' ? call.options : [];
    for (let tries = 0; !to && tries < 2 && running; tries += 1) {
        const choosing = options.length > 1;
        const question = choosing ? `¿A cuál? ${options.slice(0, 3).map((c) => c.name).join(', o ')}.`
            : tries === 0 && call.kind === 'who' && !call.named ? '¿A quién llamo?' : 'No encontré ese nombre en tus chats. ¿A quién llamo?';
        const answer = await askFree(question);
        if (answer.kind === 'stop_mode') return 'stop';
        const said = wordsOf(answer);
        if (!said) { await sayFree('Bueno, no llamé.'); return 'done'; }
        const found = readWho(said, choosing ? options : known);
        if (found.length === 1) { to = found[0]; sure = choosing || namedExactly(said, to); } else options = found;
    }
    if (!to) { await sayFree('No encontré a esa persona. No llamé a nadie.'); return 'done'; }
    const info = conversations.get(to.conversationId);
    if (!info) { await sayFree('No pude llamar. Vuelve a pedírmelo.'); return 'done'; }
    // A name heard only more or less, a whole group, or Vorian was not named: asked first.
    if (!sure || info.isGroup) {
        const answer = await askFree(`¿Llamo a ${to.name}?`, 12000, readAnswer);
        if (answer.kind === 'stop_mode') return 'stop';
        if (!accepts(answer)) { await sayFree('Bueno, no llamé.'); return 'done'; }
    }
    // Android only opens a call with Vorian on the screen.
    if (AppState.currentState !== 'active') {
        const seen = untilOnScreen(45_000);
        await sayFree(`Para llamar a ${to.name}, deja Vorian en la pantalla. Te espero.`);
        if (!(await seen)) { await sayFree('No pude llamar porque Vorian no está en la pantalla.'); return 'done'; }
    }
    await sayFree(`${call.video ? 'Videollamada' : 'Llamando'} a ${to.name}.`);
    if (!running) return 'done';
    update({ phase: 'calling' });
    const outcome = await placeHandsFreeCall({
        conversationId: to.conversationId, otherUser: info.otherUser, isGroup: info.isGroup, groupName: info.groupName,
        type: call.video ? 'video' : 'voice', handsFree: true, throughCar: state.route === 'bluetooth',
    }, clock);
    if (outcome === 'no_answer') await sayFree(`${to.name} no contestó.`);
    else if (outcome === 'not_opened') await sayFree('No pude abrir la llamada.');
    return 'done';
}

/** Whether Vorian gets to the front of the screen in that time. */
function untilOnScreen(ms: number): Promise<boolean> {
    return new Promise((resolve) => {
        const finish = (ok: boolean) => { clock.cancel(timer); change.remove(); resolve(ok && running); };
        const change = AppState.addEventListener('change', (next) => { if (next === 'active') finish(true); });
        const timer = clock.later(() => finish(false), ms);
    });
}

/** Like a message typed in the chat. A second try is safe: the server knows it by its id. */
async function sendTo(to: Contact, text: string): Promise<boolean> {
    const userId = currentUserId;
    const drive = generation;
    if (!userId) return false;
    update({ phase: 'thinking' });
    const clientMessageId = createClientMessageId();
    for (let tries = 0; tries < 2 && running && drive === generation; tries += 1) {
        try {
            await apiClient.post(`/conversations/${to.conversationId}/messages`, { text, client_message_id: clientMessageId }, {}, { expectedUserId: userId, timeoutMs: 15000 });
            return true;
        } catch { /* once more */ }
    }
    return false;
}

/**
 * The audio brought to the phone while Vorian asks, so it plays at once:
 * played from the internet it took about ten seconds to start.
 */
async function audioOnPhone(item: DrivingMessage): Promise<string | null> {
    const drive = generation;
    const url = await audioUrl(item);
    if (!url || !running || drive !== generation) return null;
    try {
        const folder = new Directory(Paths.cache, 'vorian-audios');
        if (!folder.exists) folder.create({ intermediates: true });
        const target = new File(folder, `${item.id.replace(/[^a-zA-Z0-9-]/g, '')}.m4a`);
        if (target.exists && (target.size ?? 0) > 0) return target.uri;
        const saved = await File.downloadFileAsync(url, target, { idempotent: true });
        return typeof saved === 'string' ? saved : (saved as any)?.uri ?? target.uri;
    } catch {
        return url;
    }
}

async function audioUrl(item: DrivingMessage): Promise<string | null> {
    if (!running) return null;
    try {
        if (item.attachmentId) return (await resolveAttachmentUrl(item.attachmentId, { forceRefresh: true })).signedUrl;
        if (item.hasLegacyMedia) return (await resolvePrivateFileUrl('message', item.id, { forceRefresh: true })).signedUrl;
    } catch { /* not available */ }
    return null;
}

/**
 * What an audio says. A new audio is written out by the server a few seconds
 * after it arrives; Vorian waits a little for it while it is still pending.
 */
async function transcriptOf(item: DrivingMessage): Promise<string | null> {
    if (item.transcript) return item.transcript;
    if (!item.attachmentId) return null;
    const until = Date.now() + 20_000;
    const drive = generation;
    while (running && drive === generation && Date.now() < until) {
        try {
            const data: any = await apiClient.get(`/attachments/${item.attachmentId}/transcript`, { timeoutMs: 8000 });
            const text = String(data?.text ?? '').trim();
            if (data?.status === 'completed' && text) return text;
            if (data?.status === 'unavailable') return null;
        } catch { /* try again */ }
        await clock.sleep(1500);
    }
    return null;
}

function markRead(items: DrivingMessage[]): void {
    if (!running) return;
    void apiClient.patch(`/conversations/${items[0].conversationId}/read`, {}).catch(() => undefined);
}

// --- Messages arriving ---

type ConversationInfo = { isSelf: boolean; isGroup: boolean; groupName: string | null; otherName: string | null; otherUser: any };
let conversations = new Map<string, ConversationInfo>();

async function loadConversations(): Promise<any[]> {
    const drive = generation;
    try {
        const data: any = await apiClient.get('/conversations');
        health.server(true);
        if (!running || drive !== generation) return [];
        const next = new Map<string, ConversationInfo>();
        for (const c of data?.conversations ?? []) {
            next.set(c.id, {
                isSelf: Boolean(c.isSelf),
                isGroup: Boolean(c.isGroup),
                groupName: c.isGroup ? (c.groupMetadata?.name ?? 'el grupo') : null,
                otherName: c.otherUser?.full_name || c.otherUser?.email?.split('@')[0] || null,
                otherUser: c.otherUser ?? null,
            });
        }
        conversations = next;
        return data?.conversations ?? [];
    } catch { health.server(false); return []; /* keep what was known */ }
}

/** The full message as the chat shows it (sender, attachment). */
async function describe(row: any): Promise<DrivingMessage | null> {
    if (!conversations.has(row.conversation_id)) await loadConversations();
    const conversation = conversations.get(row.conversation_id);
    if (!conversation || conversation.isSelf) return null;
    let message: any = row;
    try {
        const page: any = await apiClient.get(`/conversations/${row.conversation_id}/messages`);
        message = (page?.messages ?? []).find((m: any) => m.id === row.id) ?? row;
    } catch { /* the raw row is enough for text */ }
    if (message.deleted_at) return null;
    const profile = Array.isArray(message.profiles) ? message.profiles[0] : message.profiles;
    const senderName = profile?.full_name || conversation.otherName || 'Alguien';
    const presentation = resolveMessageAttachmentPresentation(message);
    const text = presentation.kind ? '' : String(resolveMessageContent(message) ?? '').trim();
    const kind: DrivingMessage['kind'] = presentation.kind ?? (text ? 'text' : 'other');
    return {
        id: row.id,
        conversationId: row.conversation_id,
        senderName,
        groupName: conversation.groupName,
        kind,
        text,
        attachmentId: resolvableAttachmentId(message),
        hasLegacyMedia: Boolean(message.media_bucket && message.media_object_path),
        transcript: kind === 'audio' ? String(message.metadata?.transcript ?? '').trim() : undefined,
    };
}

const waiting: any[] = [];
let gatherTimer: ClockHandle | null = null;
let busy = false;

const seen = new Set<string>();

function arrived(row: any): void {
    if (!running || !row?.id || row.sender_id === currentUserId || !row.sender_id) return;
    if (row.created_at && Date.parse(row.created_at) < startedAt - 5000) return;
    if (row.metadata?.isSystem || row.system_event_type) return;
    // The live line and the regular check can both bring the same message.
    if (seen.has(row.id)) return;
    seen.add(row.id);
    waiting.push(row);
    // Messages sent one after another are told together.
    if (gatherTimer) clock.cancel(gatherTimer);
    gatherTimer = clock.later(() => { gatherTimer = null; void drain(); }, 2500);
}

async function drain(): Promise<void> {
    if (busy || !running || closing) return;
    // In a call: nobody talks over it. The messages are told when it ends.
    if (isMicBusyBesides('driving')) return;
    // The person is asking for something right now: their words go first.
    if (nameListener.inRequest()) {
        if (!gatherTimer) gatherTimer = clock.later(() => { gatherTimer = null; void drain(); }, 1500);
        return;
    }
    busy = true;
    nameListener.stop();
    try {
        while (running && waiting.length > 0) {
            const firstConversation = waiting[0].conversation_id;
            const rows = waiting.filter((row) => row.conversation_id === firstConversation);
            for (const row of rows) waiting.splice(waiting.indexOf(row), 1);
            const items = (await Promise.all(rows.map(describe))).filter((item): item is DrivingMessage => item != null);
            if (!running || items.length === 0) continue;
            const outcome = await dialog(() => handle(items));
            if (outcome === 'stop') { await stopDriving('voice'); return; }
        }
    } finally {
        busy = false;
        if (running) { update({ phase: 'idle' }); waitToBeCalled(); }
    }
}

/** One exchange: the car's music pauses and its microphone is used, then everything is given back. */
const ROUTE_WAIT_MS = 10_000;

async function dialog<T>(run: () => Promise<T>): Promise<T | undefined> {
    const drive = generation;
    // A car that never answers must not leave Vorian waiting forever.
    const route = await Promise.race([drivingNative.beginDialog(true), clock.sleep(ROUTE_WAIT_MS).then(() => state.route)]);
    if (!running || drive !== generation) return undefined;
    update({ route });
    try {
        return await run();
    } catch (error) {
        // Never a silent cut: the person hears it, and the reason is kept.
        reportAppError(error, 'Modo conducir');
        if (running && drive === generation) await sayFree('Algo falló. Vuelve a pedírmelo.').catch(() => undefined);
        return undefined;
    } finally {
        if (drive === generation) {
            drivingNative.endDialog();
            if (running) update({ phase: 'idle' });
        }
    }
}

// --- Not missing a message with the screen locked ---
// After a while locked, the phone can quietly cut the live line to the
// server. So, while driving, Vorian also looks at the chats every few
// seconds, and opens the live line again when it closes.

const CHECK_EVERY_MS = 15_000;
let checkTimer: { cancel(): void } | null = null;
let reopenTimer: ClockHandle | null = null;
let checking = false;
const news = createNewsCheck(async () => {
    const answer: any = await apiClient.get('/conversations/latest');
    health.server(true);
    return typeof answer?.latest === 'string' ? answer.latest : null;
});
const health = createDrivingHealth();

/** Each check: is driving mode still of any use? If not, it says so and turns itself off. */
function lookAfterItself(): void {
    if (!running || closing) return;
    const trouble = health.check({ busy, phase: state.phase, change: changes, micTaken: isMicBusyBesides('driving') });
    if (trouble) void giveUp(trouble);
}

let closing = false;
async function giveUp(trouble: DrivingTrouble): Promise<void> {
    closing = true;
    const drive = generation;
    const line = TROUBLE_LINE[trouble];
    reportAppError(new Error(`Se apagó solo: ${trouble}`), 'Modo conducir');
    try {
        nameListener.stop();
        // Said aloud, but turning off never depends on being able to say it.
        await Promise.race([dialog(() => sayFree(line)), clock.sleep(20_000)]);
    } finally {
        closing = false;
        if (running && drive === generation) {
            await stopDriving();
            // Read on the screen on coming back to it.
            update({ error: line });
        }
    }
}

async function checkForNew(): Promise<void> {
    if (!running || checking) return;
    const drive = generation;
    checking = true;
    try {
        const { look, done } = await news.worthLooking();
        if (!look || !running || drive !== generation) return;
        const list = await loadConversations();
        if (!running || drive !== generation) return;
        done(list.length > 0);
        for (const c of list) {
            const last = c?.lastMessage;
            if (!running || !last?.id || seen.has(last.id) || !last.sender_id || last.sender_id === currentUserId) continue;
            if (!last.created_at || Date.parse(last.created_at) < startedAt - 5000) continue;
            // Something new here: bring every new message of this chat, in order.
            let rows: any[] = [last];
            try {
                const page: any = await apiClient.get(`/conversations/${c.id}/messages`);
                const recent = (page?.messages ?? []).filter((m: any) => m?.id && m.created_at && Date.parse(m.created_at) >= startedAt - 5000);
                if (recent.length > 0) rows = recent.sort((a: any, b: any) => Date.parse(a.created_at) - Date.parse(b.created_at));
            } catch { /* the last one is enough */ }
            if (drive !== generation) return;
            for (const row of rows) arrived({ ...row, conversation_id: row.conversation_id ?? c.id });
        }
    } finally {
        checking = false;
    }
}

function openLiveLine(userId: string): void {
    if (channel) { void supabase.removeChannel(channel); channel = null; }
    const opened = supabase
        .channel(`driving-${userId}-${Date.now()}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
            if (channel === opened) arrived(payload.new);
        })
        .subscribe((status) => {
            if (!running || channel !== opened) return;
            if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
                if (reopenTimer) clock.cancel(reopenTimer);
                reopenTimer = clock.later(() => {
                    reopenTimer = null;
                    if (running && channel === opened) { openLiveLine(userId); void checkForNew(); }
                }, 5000);
            }
        });
    channel = opened;
}

// --- On and off ---

let running = false;
let generation = 0;
let offAccount: (() => void) | null = null;
let currentUserId: string | null = null;
let startedAt = 0;
let channel: ReturnType<typeof supabase.channel> | null = null;
let offStopped: (() => void) | null = null;
let offMic: (() => void) | null = null;

export async function startDriving(userId: string): Promise<boolean> {
    if (!isDrivingAccount(userId)) return false;
    if (running) return currentUserId === userId;
    // A cancelled conversation must unwind before another account can use the mic.
    if (busy) {
        update({ error: 'Terminando la sesión anterior. Vuelve a intentarlo en unos segundos.' });
        return false;
    }
    if (!hasDrivingMode()) {
        update({ error: 'Esta versión de la app aún no tiene el modo conducir.' });
        return false;
    }
    if (!drivingNative.start()) {
        update({ error: 'Android no dejó activar el modo conducir. Revisa el permiso del micrófono.' });
        return false;
    }
    running = true;
    const drive = ++generation;
    offAccount = onDrivingAccountExit(() => { void stopDriving(); });
    currentUserId = userId;
    startedAt = Date.now();
    drivingHolds(true);
    setMicBusy('driving', true);
    setSessionKeptAlive(true);
    update({ ...initial, phase: 'idle', route: drivingNative.route() });
    offStopped = drivingNative.on('onDrivingStopped', () => {
        if (drive === generation) void stopDriving('notification');
    });
    offMic = onMicBusyChange(() => {
        nameListener.micChanged();
        if (waiting.length > 0 && !isMicBusyBesides('driving')) void drain();
    });
    seen.clear();
    news.reset();
    health.reset();
    nameListener.forget();
    void loadConversations();
    openLiveLine(userId);
    checkTimer = clock.every(() => { lookAfterItself(); void checkForNew(); }, CHECK_EVERY_MS);
    void dialog(async () => {
        const route = drivingNative.route();
        await say(route === 'bluetooth_music' ? START_LINE_BLUETOOTH_MUSIC : START_LINE);
    }).then(() => {
        if (drive !== generation) return undefined;
        waitToBeCalled();
        return keepFixedPhrases();
    });
    return true;
}

export async function stopDriving(by: 'screen' | 'notification' | 'voice' = 'screen'): Promise<void> {
    if (!running) return;
    const drive = generation;
    if (by === 'voice') await say(END_LINE);
    if (!running || drive !== generation) return;
    running = false;
    generation++;
    nameListener.stop();
    offMic?.();
    offMic = null;
    offAccount?.();
    offAccount = null;
    currentUserId = null;
    conversations.clear();
    seen.clear();
    cancelCurrent?.();
    cancelCurrent = null;
    if (listening) { try { ExpoSpeechRecognitionModule.abort(); } catch { /* stopped */ } }
    waiting.length = 0;
    if (gatherTimer) { clock.cancel(gatherTimer); gatherTimer = null; }
    if (checkTimer) { checkTimer.cancel(); checkTimer = null; }
    if (reopenTimer) { clock.cancel(reopenTimer); reopenTimer = null; }
    if (channel) { void supabase.removeChannel(channel); channel = null; }
    offStopped?.();
    offStopped = null;
    drivingNative.stop();
    drivingHolds(false);
    setMicBusy('driving', false);
    setSessionKeptAlive(false);
    update(initial);
}

export const isDriving = () => running;

/** For testing on the phone: Vorian acts as if this message had just arrived. */
export async function simulateIncoming(item: DrivingMessage): Promise<void> {
    if (!running || busy) return;
    busy = true;
    nameListener.stop();
    try {
        await dialog(() => handle([item]));
    } finally {
        busy = false;
        if (running) { if (waiting.length) void drain(); else waitToBeCalled(); }
    }
}
