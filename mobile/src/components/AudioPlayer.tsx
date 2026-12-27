import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getAudioMessagePalette } from '../utils/messagePresentation';
import { shouldRestartAudioPlayback } from '../utils/audioPlayback';
import { formatRecordingDuration } from '../utils/audioRecording';
import { fonts } from '../design/typography';

interface AudioPlayerProps {
    url: string;
    isMe?: boolean;
    style?: any;
    transcript?: string;
    durationMs?: number | null;
    onLongPress?: () => void;
    delayLongPress?: number;
}

// Keep the decorative waveform stable across renders. Generating heights with
// Math.random() during render made every playback-status update redraw the
// message with a different waveform and violated React's render purity rule.
const AUDIO_WAVEFORM_HEIGHTS = [5, 9, 14, 8, 18, 12, 22, 15, 9, 19, 24, 14, 8, 16, 11, 20, 13, 7, 17, 23, 12, 9, 15, 6, 10, 5] as const;

// SDK 57 hotfix: migrado de expo-av (Audio.Sound, retirado de Expo Go en SDK
// 57) a expo-audio. `useAudioPlayer` libera el player automáticamente al
// desmontar (antes requería un useEffect manual con unloadAsync) y
// `useAudioPlayerStatus` refleja `playing` de forma reactiva -- ya no hace
// falta un listener manual para saber cuándo terminó la reproducción.
export default function AudioPlayer({ url, isMe = false, style, transcript, durationMs, onLongPress, delayLongPress }: AudioPlayerProps) {
    const palette = getAudioMessagePalette(isMe);
    const player = useAudioPlayer(url);
    const status = useAudioPlayerStatus(player);
    // Older messages may not have duration metadata. expo-audio knows the
    // real duration after loading the source, so use it as a fallback.
    const resolvedDurationMs = Number.isFinite(durationMs) && Number(durationMs) > 0
        ? Number(durationMs)
        : Number.isFinite(status.duration) && Number(status.duration) > 0
            ? Math.round(Number(status.duration) * 1000)
            : null;

    // How much has been heard, painted on the bars.
    const total = Number(status.duration) || (resolvedDurationMs ?? 0) / 1000;
    const heard = total > 0 ? Math.min(1, (Number(status.currentTime) || 0) / total) : 0;

    const toggle = async () => {
        if (status.playing) {
            player.pause();
            return;
        }

        try {
            // Fix: ensure audio plays through speaker and ignores silent switch
            await setAudioModeAsync({
                allowsRecording: false,
                playsInSilentMode: true,
                shouldPlayInBackground: false,
                interruptionMode: 'duckOthers',
                shouldRouteThroughEarpiece: false,
            });

            // expo-audio leaves a finished player at the end of its source.
            // Rewind only after a real finish; a paused player must resume from
            // its current position. The existing player/source is preserved,
            // which also keeps signed attachment URLs intact.
            if (shouldRestartAudioPlayback(status)) {
                await player.seekTo(0);
            }

            player.play();
        } catch (error) {
            console.error('[AudioPlayer] play error:', error);
        }
    };

    return (
        <View style={style}>
            <TouchableOpacity style={styles.audioPlayer} onPress={toggle} onLongPress={onLongPress} delayLongPress={delayLongPress} accessibilityRole="button" accessibilityLabel={status.playing ? 'Pausar audio' : 'Escuchar audio'}>
                <View style={[styles.play, { backgroundColor: palette.iconColor }]}>
                    <Ionicons name={status.playing ? 'pause' : 'play'} size={19} color={palette.onIconColor} style={!status.playing && styles.playNudge} />
                </View>
                <View style={styles.audioBody}>
                <View style={styles.audioWave}>
                    {AUDIO_WAVEFORM_HEIGHTS.map((height, i) => (
                        <View key={i} style={[
                            styles.audioBar,
                            {
                                backgroundColor: palette.waveColor,
                                height,
                                opacity: heard > 0 && i / AUDIO_WAVEFORM_HEIGHTS.length <= heard ? 1 : 0.42,
                            },
                        ]} />
                    ))}
                </View>
                <Text style={[styles.audioDuration, { color: palette.labelColor }]}>
                    {heard > 0 && heard < 1
                        ? formatRecordingDuration(Number(status.currentTime) * 1000)
                        : resolvedDurationMs !== null ? formatRecordingDuration(resolvedDurationMs) : ' '}
                </Text>
                </View>
            </TouchableOpacity>
            {transcript && (
                <Text style={[styles.transcriptText, { color: palette.transcriptColor }]}>
                    &quot;{transcript}&quot;
                </Text>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    audioPlayer: { flexDirection: 'row', alignItems: 'center', gap: 11, minWidth: 214 },
    play: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
    // A triangle looks off-center in a circle unless it leans right.
    playNudge: { marginLeft: 2 },
    audioBody: { flex: 1, paddingTop: 3 },
    audioWave: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 25 },
    audioBar: { width: 3, borderRadius: 2 },
    audioDuration: { marginTop: 2, fontFamily: fonts.medium, fontSize: 11, fontVariant: ['tabular-nums'], opacity: 0.78 },
    transcriptText: {
        fontFamily: fonts.regular,
        fontSize: 12,
        fontStyle: 'italic',
        marginTop: 4,
        paddingHorizontal: 8,
        opacity: 0.82,
    },
});
