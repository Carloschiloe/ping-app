import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '..', relative), 'utf8');

describe('M8 live voice production surface', () => {
    it('uses the authenticated production broker and the existing Core boundary', () => {
        const source = read('src/components/agent/LiveVoiceSession.tsx');
        expect(source).toContain("/agent/voice/live/client");
        expect(source).toContain("config_requested");
        expect(source).toContain("native_ready");
        expect(source).toContain("protocolVersion: 1");
        expect(source).toContain("handshakeId");
        expect(source).toContain("message.type === 'retry'");
        expect(source).toContain("message.type === 'm8_diagnostic_error'");
        // The step and its code go to the log, never to the person.
        expect(source).not.toContain('en la etapa');
        expect(source).not.toContain("const LIVE_VOICE_HTML");
        expect(source).toContain("ping-config");
        expect(source).toContain("onLoadEnd={injectConfig}");
        expect(source).toContain("injectJavaScript(\"document.getElementById('stop')?.click();true;\")");
        expect(source).toContain("BackHandler.addEventListener('hardwareBackPress'");
        expect(source).not.toContain('<Modal');
        expect(source).toContain("if (message.type === 'closed') scheduleClose()");
        expect(source).toContain('originWhitelist={buildCallPageOriginWhitelist(API_URL)}');
        expect(source).toContain('getRecordingPermissionsAsync');
        expect(source).toContain('requestRecordingPermissionsAsync');
        expect(source).toContain('onPermissionRequest');
        expect(source).toContain('mediaCapturePermissionGrantType');
        expect(source).not.toContain('source={{ html:');
        expect(source).not.toContain("/agent/execute");
        expect(source).not.toContain("/agent/authorize");
    });

    it('enables the live surface only through an explicit build configuration flag', () => {
        const config = read('app.config.ts');
        const eas = read('eas.json');
        const packageJson = read('package.json');
        const updateScript = read('scripts/update-production.mjs');
        expect(config).toContain("const m8LiveVoiceEnabled = process.env.EXPO_PUBLIC_M8_LIVE_VOICE_ENABLED === 'true'");
        expect(config).toContain("'android.permission.RECORD_AUDIO'");
        expect(config).toContain("'android.permission.MODIFY_AUDIO_SETTINGS'");
        expect(eas).toContain('EXPO_PUBLIC_M8_LIVE_VOICE_ENABLED');
        expect(packageJson).toContain('"update:production": "node scripts/update-production.mjs"');
        expect(updateScript).toContain("EXPO_PUBLIC_M8_LIVE_VOICE_ENABLED: 'true'");
        expect(config).toContain('versionCode: 24');
        expect(config).toContain("version: '1.0.8'");
        expect(config).toContain("'./plugins/withRequiredMicrophonePermission'");
    });

    it('keeps a Hablar button beside the composer that opens Ping Voz', () => {
        const screen = read('src/screens/AgentPreviewScreen.tsx');
        expect(screen).toContain('testID="ping-voice-button"');
        expect(screen).toContain('accessibilityLabel="Abrir Vorian Voz"');
        expect(screen).toContain('<Text style={styles.talkText}>Hablar</Text>');
        expect(screen).not.toContain('<Ionicons name="radio"');
    });

    it('opens straight into voice from the Chats aura and can switch to text', () => {
        const screen = read('src/screens/AgentPreviewScreen.tsx');
        const session = read('src/components/agent/LiveVoiceSession.tsx');
        expect(screen).toContain("useState(() => route.params?.startWith === 'voice'");
        expect(screen).toContain('instant={voiceEntryRef.current}');
        expect(screen).toContain("if (reason === 'leave' && voiceEntryRef.current) navigation.goBack();");
        expect(session).toContain("if (message.type === 'write') closeReasonRef.current = 'write';");
        expect(session).toContain('canSwitchToText: true');
    });

    it('does not leave an error lighting the phone when nobody is there', () => {
        const session = read('src/components/agent/LiveVoiceSession.tsx');
        expect(session).toContain("setTimeout(() => onCloseRef.current('leave'), UNATTENDED_ERROR_MS)");
    });

    it('uses the canonical self conversation for the main voice entry point', () => {
        const screen = read('src/screens/AgentPreviewScreen.tsx');
        expect(screen).toContain('const historyConversationId = conversationId ?? selfConversationId;');
        expect(screen).toContain('conversationId={historyConversationId}');
        expect(screen).not.toContain('conversationId={conversationId}\n                onClose={() => setLiveVoiceVisible(false)}');
    });
});
