
import { Request, Response } from 'express';
import { assertDirectChatNotBlocked } from '../services/accountSafety.service';
import { randomBytes } from 'crypto';
import * as agoraService from '../services/agora.service';
import { supabaseAdmin } from '../lib/supabaseAdmin';
import { NotificationService } from '../services/notification.service';
import { processCallRecording } from '../services/ai.service';
import { AppError } from '../utils/AppError';
import { assertCallConversationParticipant, assertCallInConversation, assertConversationParticipant } from '../utils/authz';
import { groupOf } from '../services/groupName.service';
import { serializeForInlineScript } from '../utils/inlineScript';
import { sendRealtimeBroadcast } from '../utils/realtimeBroadcast';
import { ringsByItself } from '../utils/appVersion';

/** Names by call number. Without them the call still works, only unlabelled. */
async function callPeople(conversationId: string): Promise<Record<string, string>> {
    const { data, error } = await supabaseAdmin
        .from('conversation_participants').select('user_id, profiles!inner(full_name)').eq('conversation_id', conversationId);
    if (error) {
        console.warn('[Agora Controller] Could not read the names for the call', { code: error.code });
        return {};
    }
    return Object.fromEntries((data || [])
        .filter((row: any) => row.profiles?.full_name)
        .map((row: any) => [String(agoraService.callUid(row.user_id)), row.profiles.full_name]));
}

export const getToken = async (req: Request, res: Response): Promise<void> => {
    try {
        const channelName = req.params.channelName as string;
        const userId = req.user!.id;

        if (!channelName) {
            res.status(400).json({ error: 'Channel name is required' });
            return;
        }

        await assertConversationParticipant(userId, channelName);

        const token = agoraService.generateRtcToken(channelName, userId);
        const group = await groupOf(channelName);
        if (!group) {
            res.status(200).json({ token, appId: process.env.AGORA_APP_ID });
            return;
        }
        // In a group everyone joins with a number of their own, so each phone
        // knows whose picture and voice it is getting.
        res.status(200).json({
            token,
            appId: process.env.AGORA_APP_ID,
            isGroup: true,
            groupName: group.name,
            uid: agoraService.callUid(userId),
            people: await callPeople(channelName),
        });
    } catch (error: any) {
        console.error('[Agora Controller] Failed to get token:', error);
        const statusCode = error instanceof AppError ? error.statusCode : 500;
        res.status(statusCode).json({
            error: statusCode === 500 ? 'Unable to create call access' : error.message,
        });
    }
};

export const startRecording = async (req: Request, res: Response): Promise<void> => {
    try {
        const { channelName, conversationId, callId } = req.body;
        const userId = req.user!.id;

        if (!channelName || !conversationId) {
            res.status(400).json({ error: 'channelName and conversationId are required' });
            return;
        }

        if (channelName !== conversationId) {
            throw new AppError('channelName must match conversationId', 400);
        }

        await assertConversationParticipant(userId, conversationId);
        if (callId) {
            await assertCallInConversation(callId, conversationId);
        }

        // 1. Acquire Resource
        const recorderUid = Math.floor(Math.random() * 1000000);
        const resourceId = await agoraService.acquireResource(channelName, recorderUid);

        // 2. Generate token for recorder
        const token = agoraService.generateRtcToken(channelName, recorderUid.toString());

        // 3. Start Recording
        const sid = await agoraService.startRecording(resourceId, channelName, recorderUid, token);

        // 4. Persistence - Update existing call record if callId provided, otherwise insert
        let finalCallId = callId;
        if (callId) {
            const { error: updateError } = await supabaseAdmin.from('calls').update({
                resource_id: resourceId,
                sid: sid,
                recorder_uid: recorderUid,
                status: 'recording',
            }).eq('id', callId).eq('conversation_id', conversationId);
            if (updateError) throw updateError;
        } else {
            const { data, error } = await supabaseAdmin.from('calls').insert({
                conversation_id: conversationId,
                resource_id: resourceId,
                sid: sid,
                recorder_uid: recorderUid,
                status: 'recording',
                meta: { channelName }
            }).select().single();
            if (error) throw error;
            finalCallId = data.id;
        }

        res.status(200).json({ ok: true, callId: finalCallId, sid });
    } catch (error: any) {
        console.error('[Agora Controller] startRecording failed:', error);
        const statusCode = error instanceof AppError ? error.statusCode : 500;
        res.status(statusCode).json({ error: statusCode === 500 ? 'Unable to start recording' : error.message });
    }
};

export const stopRecording = async (req: Request, res: Response): Promise<void> => {
    try {
        const callId = req.params.callId as string;
        const userId = req.user!.id;

        await assertCallConversationParticipant(userId, callId);

        // 1. Fetch call info
        const { data: call, error: fetchErr } = await supabaseAdmin
            .from('calls')
            .select('*')
            .eq('id', callId)
            .single();

        if (fetchErr || !call) {
            res.status(404).json({ error: 'Call not found' });
            return;
        }

        const { channelName } = (call.meta as any) || {};

        // 2. Stop Agora Recording - Defensive check: Only stop if it actually started
        if (call.resource_id && call.sid && call.recorder_uid && channelName) {
            try {
                await agoraService.stopRecording(call.resource_id, call.sid, channelName, call.recorder_uid);
            } catch (agoraErr: any) {
                console.warn('[Agora Controller] stopRecording Agora API warning:', agoraErr.message);
                // We keep going to update the database state even if the Agora call fails
                // (e.g. if the recording already stopped automatically)
            }
        } else {
            console.log('[Agora Controller] stopRecording skipped: Missing recording metadata (likely never started)');
        }

        // 3. Update Status
        await supabaseAdmin.from('calls').update({ status: 'stopped' }).eq('id', callId);

        res.status(200).json({ ok: true, message: 'Recording stopped and ready for processing' });

        // Trigger AI processing in background (deferred)
        processCallRecording(callId as string); 

    } catch (error: any) {
        console.error('[Agora Controller] stopRecording failed:', error);
        const statusCode = error instanceof AppError ? error.statusCode : 500;
        res.status(statusCode).json({ error: statusCode === 500 ? 'Unable to stop call recording' : error.message });
    }
};

/**
 * Notify call - called when a user starts a call.
 * Sends push notifications to other participants & saves call record.
 * Uses correct schema: conversation_participants table, profiles.expo_push_token
 */
export const notifyCall = async (req: Request, res: Response): Promise<void> => {
    try {
        const { conversationId, callType = 'voice' } = req.body;
        const callerId = req.user!.id;

        if (!conversationId) {
            res.status(400).json({ error: 'conversationId is required' });
            return;
        }

        await assertConversationParticipant(callerId, conversationId);
        await assertDirectChatNotBlocked(callerId, conversationId);

        // 1. Get caller's profile
        const { data: callerProfile } = await supabaseAdmin
            .from('profiles')
            .select('full_name, email, avatar_url')
            .eq('id', callerId)
            .single();

        const callerName = callerProfile?.full_name || callerProfile?.email?.split('@')[0] || 'Alguien';
        const callerAvatar = callerProfile?.avatar_url || null;

        // 2. Get other participants (correct table name)
        const { data: members, error: membersError } = await supabaseAdmin
            .from('conversation_participants')
            .select('user_id')
            .eq('conversation_id', conversationId)
            .neq('user_id', callerId);

        if (membersError) {
            console.error('[notifyCall] Error fetching participants:', membersError);
        }

        if (!members || members.length === 0) {
            // Still log the call even if no one to notify
            await supabaseAdmin.from('calls').insert({
                conversation_id: conversationId,
                status: 'started',
                meta: { channelName: conversationId, callType, callerId }
            });
            res.status(200).json({ ok: true, notified: 0 });
            return;
        }

        const otherUserIds = members.map((m: any) => m.user_id);
        const group = await groupOf(conversationId);
        const groupData = group ? { isGroup: true, groupName: group.name } : {};

        // 3. Get push tokens from profiles (correct column: expo_push_token)
        const { data: profileRows, error: profileErr } = await supabaseAdmin
            .from('profiles')
            .select('id, expo_push_token')
            .in('id', otherUserIds)
            .not('expo_push_token', 'is', null);

        if (profileErr) {
            console.error('[notifyCall] Error fetching push tokens:', profileErr);
        }

        const tokens = (profileRows || [])
            .map((p: any) => p.expo_push_token)
            .filter((t: string) => t && t.startsWith('ExponentPushToken'));

        console.log(`[notifyCall] Found ${tokens.length} valid push tokens for ${otherUserIds.length} participants`);

        // 4. Log the call
        const { data: callRecord } = await supabaseAdmin.from('calls').insert({
            conversation_id: conversationId,
            status: 'started',
            meta: { channelName: conversationId, callType, callerId }
        }).select().single();

        // 5. Send push notifications
        if (tokens.length > 0) {
            const callIcon = callType === 'video' ? '📹' : '📞';
            const messages = tokens.map((token: string) => ({
                to: token,
                title: `${callIcon} Llamada entrante`,
                body: group ? `${callerName} llama al grupo ${group.name}` : `${callerName} te está llamando`,
                sound: 'default' as const,
                priority: 'high' as const,
                // A phone that was off must not ring for a call that already ended.
                ttl: 45,
                channelId: 'calls',
                categoryId: 'incoming_call',
                data: {
                    type: 'incoming_call',
                    conversationId,
                    callType,
                    callerName,
                    callerAvatar,
                    callId: callRecord?.id,
                    ...groupData,
                },
            }));

            try {
                await NotificationService.sendPushNotifications(messages);
            } catch {
                // The notice service is down: phones with the app open still ring below.
                console.warn('[notifyCall] Push delivery failed');
            }
        }

        // 6. Supabase Realtime broadcast to each participant (instant signal when app is open)
        const realtimePayload = {
            type: 'incoming_call',
            conversationId,
            callType,
            callerName,
            callerAvatar,
            callId: callRecord?.id,
            ...groupData,
        };
        for (const userId of otherUserIds) {
            try {
                await sendRealtimeBroadcast(`calls:user:${userId}`, 'incoming_call', realtimePayload);
            } catch (e: any) {
                console.warn(`[notifyCall] Realtime broadcast to ${userId} failed`);
            }
        }

        res.status(200).json({ ok: true, notified: tokens.length, callId: callRecord?.id });
    } catch (error: any) {
        console.error('[Agora Controller] notifyCall failed:', error);
        const statusCode = error instanceof AppError ? error.statusCode : 500;
        res.status(statusCode).json({ error: statusCode === 500 ? 'Unable to notify call participants' : error.message });
    }
};

/**
 * The caller hung up before anyone answered: the phones that ring by
 * themselves (app 1.0.10 and later) stop and show «Llamada perdida». Older
 * apps are not told: they only showed a notice, and would not understand this.
 */
export const endCall = async (req: Request, res: Response): Promise<void> => {
    try {
        const callerId = req.user!.id;
        const callId = req.body?.callId;
        if (typeof callId !== 'string' || !/^[0-9a-f-]{36}$/i.test(callId)) {
            res.status(400).json({ error: 'callId is required' });
            return;
        }
        const { data: call } = await supabaseAdmin
            .from('calls').select('id, conversation_id, meta').eq('id', callId).maybeSingle();
        const meta = (call?.meta ?? {}) as { callerId?: string; callType?: string };
        if (!call || meta.callerId !== callerId) {
            res.status(404).json({ error: 'Call not found' });
            return;
        }
        await assertConversationParticipant(callerId, call.conversation_id);

        const [{ data: members }, { data: caller }, group] = await Promise.all([
            supabaseAdmin.from('conversation_participants').select('user_id').eq('conversation_id', call.conversation_id).neq('user_id', callerId),
            supabaseAdmin.from('profiles').select('full_name, email').eq('id', callerId).single(),
            groupOf(call.conversation_id),
        ]);
        const others = (members || []).map((member: any) => member.user_id as string);
        const [{ data: profiles }, { data: installs }] = others.length === 0 ? [{ data: [] }, { data: [] }] : await Promise.all([
            supabaseAdmin.from('profiles').select('id, expo_push_token').in('id', others).not('expo_push_token', 'is', null),
            supabaseAdmin.from('app_installs').select('user_id, app_version, last_seen').in('user_id', others).order('last_seen', { ascending: false }),
        ]);
        const versions = new Map<string, string | null>();
        for (const install of (installs || []) as Array<{ user_id: string; app_version: string | null }>) {
            if (!versions.has(install.user_id)) versions.set(install.user_id, install.app_version);
        }
        const messages = (profiles || [])
            .filter((profile: any) => ringsByItself(versions.get(profile.id)))
            .map((profile: any) => ({
                to: profile.expo_push_token as string,
                priority: 'high' as const,
                // A phone that was off still learns that someone called.
                ttl: 24 * 60 * 60,
                data: {
                    type: 'call_ended',
                    conversationId: call.conversation_id,
                    callId,
                    callType: meta.callType === 'video' ? 'video' : 'voice',
                    callerName: caller?.full_name || caller?.email?.split('@')[0] || 'Alguien',
                    ...(group ? { isGroup: true, groupName: group.name } : {}),
                },
            }));
        if (messages.length > 0) await NotificationService.sendPushNotifications(messages);
        res.status(200).json({ ok: true, notified: messages.length });
    } catch (error: any) {
        console.error('[Agora Controller] endCall failed', { code: error?.code });
        const statusCode = error instanceof AppError ? error.statusCode : 500;
        res.status(statusCode).json({ error: statusCode === 500 ? 'Unable to end the call' : error.message });
    }
};

export const renderCallPage = (req: Request, res: Response): void => {
    const { token, appId, channel, video } = req.query as Record<string, string>;
    if (!token || !appId || !channel) {
        res.status(400).type('text/plain').send('Missing call access parameters');
        return;
    }

    const withVideo = video === 'true';
    const uid = Number((req.query as Record<string, string>).uid);
    const joinUid = Number.isInteger(uid) && uid > 0 && uid <= 0x7fffffff ? uid : null;
    const scriptNonce = randomBytes(18).toString('base64url');
    const serializedAppId = serializeForInlineScript(appId || '');
    const serializedToken = serializeForInlineScript(token || '');
    const serializedChannel = serializeForInlineScript(channel || '');

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no"/>
<title>Vorian Call</title>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { background:#091540; width:100vw; height:100vh; overflow:hidden; font-family:-apple-system,sans-serif; }
  #stage { position:fixed; inset:0; background:radial-gradient(90% 42% at 50% -4%,#5a5060 0%,rgba(90,80,96,0) 100%),radial-gradient(75% 46% at 102% 40%,#1a47b0 0%,rgba(26,71,176,0) 100%),radial-gradient(70% 40% at -8% 66%,#403b5e 0%,rgba(64,59,94,0) 100%),radial-gradient(80% 34% at 84% 104%,#1a3c9c 0%,rgba(26,60,156,0) 100%),#0b1746; }
  .person { position:absolute; inset:0; overflow:hidden; }
  .person .media { position:absolute; inset:0; }
  .person video { width:100%; height:100%; object-fit:cover; }
  .person .initial, .person .name { display:none; }
  /* Several people: one frame each, clear of the app's bar and buttons. */
  .many #stage { display:grid; gap:8px; padding:88px 10px 300px; grid-auto-rows:minmax(0,1fr); }
  .many .person { position:relative; inset:auto; min-width:0; border-radius:18px; border:1px solid rgba(214,226,245,0.28); background:linear-gradient(150deg,#33507f,#1c2f52); display:flex; align-items:center; justify-content:center; }
  .many .person .initial { display:flex; align-items:center; justify-content:center; width:64px; height:64px; border-radius:50%; background:linear-gradient(145deg,#e4ebf6,#8fa6c9); color:#1c2f52; font-size:28px; font-weight:700; }
  .many .person .name { display:block; position:absolute; left:8px; bottom:8px; max-width:calc(100% - 16px); padding:4px 10px; border-radius:12px; background:rgba(15,27,51,0.62); color:#f3f7ff; font-size:13px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .many #local-video { position:relative; top:auto; right:auto; width:auto; height:auto; min-width:0; border-radius:18px; border:1px solid rgba(214,226,245,0.28); }
  #local-video  { position:fixed; top:96px; right:16px; width:110px; height:165px; border-radius:14px; overflow:hidden; border:2px solid rgba(255,255,255,0.2); background:#000; z-index:10; display:${withVideo ? 'block' : 'none'}; }
  /* Older apps show this page only in the top half, with no buttons on it. */
  @media (max-height:520px) { .many #stage { padding:48px 10px 12px; } #local-video { top:60px; } }
  /* Nobody else yet: one sees oneself, whole. */
  .alone #local-video { inset:0; width:100%; height:100%; border:0; border-radius:0; }
  #local-video video { width:100%; height:100%; object-fit:cover; }
  #status { position:fixed; top:50%; left:24px; right:24px; transform:translateY(-50%); z-index:5; color:white; font-size:18px; font-weight:600; text-align:center; }
</style>
</head>
<body class="alone">
<div id="stage"><div id="local-video"></div></div>
<div id="status"></div>
<script nonce="${scriptNonce}" src="https://download.agora.io/sdk/release/AgoraRTC_N-4.20.2.js"></script>
<script nonce="${scriptNonce}">
const APP_ID  = ${serializedAppId};
const TOKEN   = ${serializedToken};
const CHANNEL = ${serializedChannel};
const WITH_VIDEO = ${withVideo};
const MY_UID = ${joinUid};

const client = AgoraRTC.createClient({ mode:"rtc", codec:"vp8" });
let localAudioTrack=null, localVideoTrack=null;
let activeCameraIndex=0;
// Whether this phone shows its camera: a voice call can turn it on later.
let cameraOn = WITH_VIDEO, micMuted = false;
const remoteMedia = new Map();
// Who else is in the call: uid -> their frame.
const people = new Map();
let names = {};

function arrange() {
  const many = people.size > 1;
  document.body.className = many ? "many" : people.size === 0 ? "alone" : "";
  const stage = document.getElementById("stage");
  const frames = Array.from(people.values());
  frames.forEach((frame) => { frame.style.gridColumn = ""; });
  if(!many) { stage.style.gridTemplateColumns = ""; return; }
  const total = people.size + (cameraOn ? 1 : 0);
  const columns = total <= 2 ? 1 : total <= 8 ? 2 : 3;
  stage.style.gridTemplateColumns = "repeat(" + columns + ", minmax(0,1fr))";
  // With an odd number, the first one takes the whole row: no empty hole.
  if(columns === 2 && total % 2 === 1) frames[0].style.gridColumn = "span 2";
}

function label(uid) {
  const frame = people.get(uid);
  if(!frame) return;
  const name = names[String(uid)] || "Invitado";
  frame.querySelector(".name").textContent = name;
  frame.querySelector(".initial").textContent = name.charAt(0).toUpperCase();
}

function postPeople() {
  if(window.ReactNativeWebView) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: "call-people", count: people.size }));
  }
}

function addPerson(uid) {
  if(people.has(uid)) return people.get(uid);
  const frame = document.createElement("div");
  frame.className = "person";
  for(const part of ["initial", "media", "name"]) {
    const element = document.createElement("div");
    element.className = part;
    frame.appendChild(element);
  }
  people.set(uid, frame);
  label(uid);
  window.setRinging(false);
  document.getElementById("stage").insertBefore(frame, document.getElementById("local-video"));
  arrange();
  postPeople();
  return frame;
}

function removePerson(uid) {
  const frame = people.get(uid);
  if(!frame) return;
  frame.remove();
  people.delete(uid);
  remoteMedia.delete(uid + ":audio");
  remoteMedia.delete(uid + ":video");
  arrange();
  postPeople();
  postVideos();
}

// The app sends the group's names once the page is up.
window.setCallPeople = (value) => {
  names = value || {};
  for(const uid of people.keys()) label(uid);
};

// The tone the caller hears while the other phone rings: one second yes, three no.
let ring = null;
window.setRinging = (on) => {
  if(!on) {
    if(ring) { clearInterval(ring.timer); try { ring.ctx.close(); } catch(e) {} ring = null; }
    return;
  }
  if(ring || people.size > 0) return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const beep = () => {
      const tone = ctx.createOscillator(), volume = ctx.createGain(), t = ctx.currentTime + 0.05;
      tone.frequency.value = 425;
      volume.gain.setValueAtTime(0, t);
      volume.gain.linearRampToValueAtTime(0.14, t + 0.04);
      volume.gain.setValueAtTime(0.14, t + 0.96);
      volume.gain.linearRampToValueAtTime(0, t + 1);
      tone.connect(volume); volume.connect(ctx.destination);
      tone.start(t); tone.stop(t + 1.05);
    };
    ring = { ctx, timer: setInterval(beep, 4000) };
    if(ctx.state !== "running") ctx.resume().catch(() => {});
    beep();
  } catch(e) {
    ring = null;
  }
};

function postStatus(status) {
  if(window.ReactNativeWebView) {
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: "call-status",
      status
    }));
  }
}

// Inside the app the same words are already under the name; only what the
// app does not say ("onlyHere") is written over the picture.
function setStatus(text, status, onlyHere) {
  const element = document.getElementById("status");
  element.style.display = window.ReactNativeWebView && !onlyHere ? "none" : "block";
  element.textContent = text;
  postStatus(status);
}

async function joinCall() {
  try {
    setStatus("Conectando...", "joining");
    await client.join(APP_ID, CHANNEL, TOKEN, MY_UID);
    // The voice goes first and on its own: a camera that is slow or fails
    // must not leave the other person without hearing anything.
    localAudioTrack = await AgoraRTC.createMicrophoneAudioTrack();
    await client.publish([localAudioTrack]);
    setInterval(watchSound, 3000);
    if(wantedRoute) window.setAudioRoute(wantedRoute);
    if(WITH_VIDEO) await window.setCamera(true);
    // In a group the others may already be talking when this phone gets in.
    if(people.size === 0) setStatus("Esperando respuesta...", "waiting");
  } catch(e) {
    setStatus("No se pudo conectar", "error");
    console.error(e);
  }
}

client.on("user-joined", (user) => {
  addPerson(user.uid);
  if(people.size === 1) setStatus("Llamada aceptada · conectando...", "accepted");
});

// The camera, also in the middle of a voice call.
let cameraWork = Promise.resolve();
window.setCamera = (on) => {
  cameraWork = cameraWork.then(async () => {
    let ok = true;
    try {
      if(on && !localVideoTrack) {
        const fresh = await AgoraRTC.createCameraVideoTrack();
        try { await client.publish([fresh]); } catch(e) { fresh.close(); throw e; }
        localVideoTrack = fresh;
        fresh.play("local-video");
      } else if(localVideoTrack) {
        await localVideoTrack.setMuted(!on);
      }
      cameraOn = !!on;
    } catch(e) {
      ok = false;
      cameraOn = false;
      console.error(e);
    }
    document.getElementById("local-video").style.display = cameraOn ? "block" : "none";
    arrange();
    postToApp({ type: "call-camera", on: cameraOn, ok });
  });
  return cameraWork;
};

function postToApp(message) {
  if(window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(message));
}
// How many of the others show their camera: with none, the app shows who it is.
function postVideos() {
  let count = 0;
  for(const key of remoteMedia.keys()) if(key.endsWith(":video")) count += 1;
  postToApp({ type: "call-videos", count });
}

// Speaker or earpiece, chosen the way Android's web engine expects: opening the
// microphone "of" that device moves the whole call there and keeps the phone in
// call mode, which is what removes the echo. (Moving it from the app took the
// phone out of call mode: the other person then heard themselves.)
let wantedRoute = null, routeWork = Promise.resolve();
window.setAudioRoute = (route) => {
  wantedRoute = route;
  if(!localAudioTrack) return routeWork;
  routeWork = routeWork.then(async () => {
    let ok = false;
    try {
      const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput");
      const named = (pattern) => inputs.find((d) => pattern.test(d.label));
      // With headphones on, "not the speaker" means the headphones.
      const device = route === "speaker" ? named(/speakerphone/i)
        : named(/wired|usb/i) || named(/bluetooth/i) || named(/earpiece/i);
      if(device) {
        const probe = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: device.deviceId }, echoCancellation: true } });
        await new Promise((resolve) => setTimeout(resolve, 300));
        probe.getTracks().forEach((t) => t.stop());
        ok = true;
      }
    } catch(e) { console.error(e); }
    postToApp({ type: "call-route", route, ok });
  });
  return routeWork;
};

// Every 3 seconds: is my voice going out, and is theirs coming in? What stops
// is started again, and the app notes the reason (never what was said).
let sentBefore = -1, micStuck = 0, micReopened = 0, watching = false;
const heardBefore = new Map();
function reportSound(problem) { postToApp({ type: "call-sound", problem }); }
async function reopenMicrophone() {
  micReopened += 1;
  const old = localAudioTrack;
  const fresh = await AgoraRTC.createMicrophoneAudioTrack();
  await client.unpublish([old]);
  localAudioTrack = fresh;
  if(micMuted) await fresh.setMuted(true);
  await client.publish([fresh]);
  old.close();
  if(wantedRoute) window.setAudioRoute(wantedRoute);
}
async function watchSound() {
  if(watching || !localAudioTrack || people.size === 0) return;
  watching = true;
  try {
    const track = localAudioTrack.getMediaStreamTrack();
    const sent = client.getLocalAudioStats().sendPackets;
    const stuck = !micMuted && (track.readyState === "ended" || (typeof sent === "number" && sent === sentBefore));
    micStuck = stuck ? micStuck + 1 : 0;
    sentBefore = sent;
    // Not while recording: the recording holds this same microphone.
    if(micStuck >= 2 && micReopened < 3 && !meetingRecorder) {
      reportSound(track.readyState === "ended" ? "mic_ended" : "mic_not_sending");
      micStuck = 0;
      await reopenMicrophone();
    }
    const stats = client.getRemoteAudioStats();
    for(const user of client.remoteUsers) {
      if(!user.hasAudio) { heardBefore.delete(user.uid); continue; }
      const got = stats[user.uid] ? stats[user.uid].receivePackets : 0;
      const before = heardBefore.get(user.uid) || { got: -1, still: 0 };
      const still = !user.audioTrack || got === before.got ? before.still + 1 : 0;
      heardBefore.set(user.uid, { got, still });
      if(user.audioTrack && !user.audioTrack.isPlaying) { reportSound("not_playing"); user.audioTrack.play(); }
      if(still === 2 || still === 6) {
        reportSound("nothing_arrives");
        await client.subscribe(user, "audio");
        user.audioTrack.play();
      }
    }
  } catch(e) { console.error(e); }
  watching = false;
}
// The phone paused the sound (a notice, another app): it goes on by itself.
try { AgoraRTC.resumeAudioContext && AgoraRTC.resumeAudioContext(); } catch(e) {}

async function subscribeSurely(user, mediaType) {
  for(let tries = 1; ; tries++) {
    try { await client.subscribe(user, mediaType); return; } catch(e) {
      if(tries >= 3 || !people.has(user.uid)) throw e;
      await new Promise((resolve) => setTimeout(resolve, 500 * tries));
    }
  }
}

client.on("user-published", async (user, mediaType) => {
  try {
    addPerson(user.uid);
    await subscribeSurely(user, mediaType);
    // They left while their sound or picture was on its way.
    if(!people.has(user.uid)) return;
    remoteMedia.set(user.uid + ":" + mediaType, true);
    document.getElementById("status").style.display="none";
    if(mediaType==="video") user.videoTrack.play(people.get(user.uid).querySelector(".media"));
    if(mediaType==="audio") user.audioTrack.play();
    postStatus("connected");
    postVideos();
  } catch(e) {
    reportSound("subscribe_failed_" + mediaType);
    // One person failing does not spoil a call with several.
    if(people.size === 1) setStatus("No se pudo reproducir la llamada", "error");
    console.error(e);
  }
});

client.on("user-unpublished", (user, mediaType) => {
  remoteMedia.delete(user.uid + ":" + mediaType);
  const frame = people.get(user.uid);
  if(mediaType === "video" && frame) frame.querySelector(".media").replaceChildren();
  postVideos();
  if(remoteMedia.size === 0 && people.size === 1) {
    setStatus("La otra persona pausó su cámara o micrófono", "accepted", true);
  }
});

client.on("user-left", (user) => {
  removePerson(user.uid);
  // The call ends only when nobody else is left in it.
  if(people.size > 0) return;
  const s = document.getElementById("status");
  s.style.display="block";
  s.textContent="Llamada finalizada";
  if(window.ReactNativeWebView) {
    console.log("Sending hangup message to native WebView");
    window.ReactNativeWebView.postMessage('hangup');
  } else {
    console.warn("ReactNativeWebView NOT detected in window");
  }
});

window.toggleMute  = (m) => { micMuted = !!m; return localAudioTrack && localAudioTrack.setMuted(micMuted); };
window.toggleVideo = (o) => localVideoTrack && window.setCamera(!o);
window.switchCamera = async () => {
  if(!localVideoTrack) return false;
  try {
    const cameras = await AgoraRTC.getCameras();
    if(cameras.length < 2) return false;

    const mediaTrack = localVideoTrack.getMediaStreamTrack();
    const activeDeviceId = mediaTrack && mediaTrack.getSettings
      ? mediaTrack.getSettings().deviceId
      : null;
    const activeIndex = cameras.findIndex((camera) => camera.deviceId === activeDeviceId);
    activeCameraIndex = ((activeIndex >= 0 ? activeIndex : activeCameraIndex) + 1) % cameras.length;
    await localVideoTrack.setDevice(cameras[activeCameraIndex].deviceId);
    return true;
  } catch(e) {
    console.error("Could not switch camera", e);
    return false;
  }
};
// Meeting summaries: this phone records only its own microphone, and only
// after everyone in the call said yes (the app asks the server first).
let meetingRecorder=null, meetingChunks=[], meetingStartedAt=null, meetingUploadUrl=null, meetingTimer=null;
// Silences are not recorded: Google bills every second sent. The recorder
// pauses while this person is quiet, and each kept piece notes where it sits
// in the call (at) and in the file (from), so the server can put it back.
let vad=null;
const VAD_HANGOVER_MS = 900;
function vadStop() {
  if(!vad) return null;
  clearInterval(vad.timer);
  if(vad.speaking) vadClosePiece(performance.now());
  try { vad.ctx.close(); } catch(e) {}
  const pieces = vad.active ? vad.pieces : null;
  vad = null;
  return pieces;
}
function vadClosePiece(now) {
  const len = (now - vad.pieceStartPerf) / 1000;
  vad.pieces.push({ at: Math.round(vad.pieceAt * 1000) / 1000, from: Math.round(vad.recorded * 1000) / 1000, len: Math.round(len * 1000) / 1000 });
  vad.recorded += len;
  vad.speaking = false;
}
function vadStart(stream) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if(!Ctx) return;
    const ctx = new Ctx();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    const begin = performance.now();
    vad = { ctx, active: false, speaking: false, pieces: [], recorded: 0, floor: 0.01, lastVoice: 0, pieceAt: 0, pieceStartPerf: 0, timer: null };
    if(ctx.state !== "running") ctx.resume().catch(() => {});
    vad.timer = setInterval(() => {
      if(!vad || !meetingRecorder) return;
      if(!vad.active) {
        // Only once the sound can be measured does the recorder start pausing;
        // until then (or if it never can) it keeps everything.
        if(ctx.state !== "running") return;
        vad.active = true;
        if(meetingRecorder.state === "recording") {
          // What was recorded until now is the first piece, from the start.
          vad.speaking = true;
          vad.pieceAt = 0;
          vad.pieceStartPerf = begin;
          vad.lastVoice = performance.now();
        }
      }
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for(let i = 0; i < data.length; i++) sum += data[i] * data[i];
      const level = Math.sqrt(sum / data.length);
      // Background noise is followed slowly; speech is a clear rise above it.
      vad.floor = level < vad.floor ? level : vad.floor * 1.002;
      const now = performance.now();
      if(level > Math.max(0.008, vad.floor * 3)) {
        vad.lastVoice = now;
        if(!vad.speaking) {
          vad.speaking = true;
          vad.pieceAt = (now - begin) / 1000;
          vad.pieceStartPerf = now;
          if(meetingRecorder.state === "paused") meetingRecorder.resume();
        }
      } else if(vad.speaking && now - vad.lastVoice > VAD_HANGOVER_MS) {
        vadClosePiece(now);
        if(meetingRecorder.state === "recording") meetingRecorder.pause();
      }
    }, 50);
  } catch(e) {
    vad = null;
  }
}
function postMeeting(state, extra) {
  if(window.ReactNativeWebView) {
    window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({ type: "meeting-recording", state }, extra || {})));
  }
}
window.startMeetingRecording = (uploadUrl, maxSeconds) => {
  try {
    if(meetingRecorder || !localAudioTrack || typeof MediaRecorder === "undefined") { postMeeting("unavailable"); return false; }
    const stream = new MediaStream([localAudioTrack.getMediaStreamTrack()]);
    const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm";
    meetingChunks = [];
    meetingUploadUrl = uploadUrl;
    meetingRecorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 16000 });
    meetingRecorder.ondataavailable = (e) => { if(e.data && e.data.size) meetingChunks.push(e.data); };
    meetingRecorder.start(10000);
    meetingStartedAt = new Date();
    vadStart(stream);
    meetingTimer = setTimeout(() => { window.finishMeetingRecording(); }, Math.max(60, Number(maxSeconds) || 5400) * 1000);
    postMeeting("recording", { startedAt: meetingStartedAt.toISOString() });
    return true;
  } catch(e) {
    meetingRecorder = null;
    postMeeting("unavailable");
    return false;
  }
};
function stopMeetingRecorder() {
  return new Promise((resolve) => {
    if(!meetingRecorder || meetingRecorder.state === "inactive") { resolve(); return; }
    meetingRecorder.onstop = () => resolve();
    try { meetingRecorder.stop(); } catch(e) { resolve(); }
  });
}
window.finishMeetingRecording = async () => {
  if(!meetingRecorder) return false;
  clearTimeout(meetingTimer);
  const pieces = vadStop();
  await stopMeetingRecorder();
  const startedAt = meetingStartedAt ? meetingStartedAt.toISOString() : new Date().toISOString();
  const seconds = meetingStartedAt ? (Date.now() - meetingStartedAt.getTime()) / 1000 : 0;
  const blob = new Blob(meetingChunks, { type: "audio/webm" });
  meetingRecorder = null; meetingChunks = [];
  postMeeting("uploading");
  try {
    const response = await fetch(meetingUploadUrl, { method: "PUT", headers: { "Content-Type": "audio/webm", "x-upsert": "true" }, body: blob });
    postMeeting(response.ok ? "uploaded" : "upload-failed", { startedAt, seconds, pieces });
  } catch(e) {
    postMeeting("upload-failed", { startedAt, seconds });
  }
  return true;
};
window.cancelMeetingRecording = async () => {
  clearTimeout(meetingTimer);
  vadStop();
  await stopMeetingRecorder();
  meetingRecorder = null; meetingChunks = [];
  postMeeting("cancelled");
};
window.leaveCall   = async () => {
  localAudioTrack && localAudioTrack.close();
  localVideoTrack && localVideoTrack.close();
  await client.leave();
};

joinCall();
</script>
</body>
</html>`;
    res.setHeader(
        'Content-Security-Policy',
        [
            "default-src 'none'",
            "base-uri 'none'",
            "frame-ancestors 'none'",
            "form-action 'none'",
            `script-src 'nonce-${scriptNonce}' https://download.agora.io`,
            "style-src 'unsafe-inline'",
            'connect-src https: wss:',
            'media-src blob:',
            'img-src data: blob:',
            'worker-src blob:',
        ].join('; ')
    );
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Type', 'text/html');
    res.send(html);
};
