import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { comets, silkThreads } from '../src/design/sphere';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');

describe('Silver and blue design', () => {
    const chats = read('screens/ConversationsScreen.tsx');
    const row = read('components/ConversationRow.tsx');
    const nav = read('navigation/index.tsx');

    it('Chats and its rows read every color from the design tokens', () => {
        for (const source of [chats, row]) {
            expect(source).not.toContain('useAppTheme');
            expect(source).not.toMatch(/['"]#[0-9a-fA-F]{3,8}['"]/);
            expect(source).toContain("from '../design/tokens'");
        }
    });

    it('the tab bar is the floating frosted bar', () => {
        expect(nav).toContain('<GlassStage over={<FloatingTabBar ');
        expect(nav).toContain('tabBar={() => null}');
        expect(nav).not.toContain('tabBarStyle');
    });

    it('the app waits for its font before drawing', () => {
        expect(fs.readFileSync(path.join(__dirname, '../App.tsx'), 'utf8')).toContain('if (!fontsLoaded) return null;');
    });
});

describe('Conversation in the new design', () => {
    const files = [
        'screens/ChatScreen.tsx',
        'components/ChatHeader.tsx',
        'components/ChatInput.tsx',
        'components/MessageItem.tsx',
        'components/AudioPlayer.tsx',
        'components/PingActivityCard.tsx',
        'components/chat/DeliveryTicks.tsx',
        'components/GroupTaskCard.tsx',
        'components/OperationPanel.tsx',
        'components/MessageActionsModal.tsx',
        'components/ReactionsModal.tsx',
        'components/AISuggestionModal.tsx',
        'components/SummaryModal.tsx',
        'components/ChatInput.tsx',
        'components/ForwardMessagesModal.tsx',
        'components/MentionPopup.tsx',
        'components/LocationConfirmModal.tsx',
    ];

    it('the conversation reads every color from the design tokens', () => {
        for (const file of files) {
            const source = read(file);
            expect(source, file).not.toContain('useAppTheme');
            expect(source, file).not.toContain("theme/theme'");
            expect(source, file).not.toMatch(/['"]#[0-9a-fA-F]{3,8}['"]/);
        }
    });

    it('draws its own glass header over the waves', () => {
        const chat = read('screens/ChatScreen.tsx');
        expect(chat).toContain('<GlassBackdrop>');
        expect(chat).toContain('<ChatHeader');
        expect(chat).not.toContain('navigation.setOptions');
    });

    it('my bubbles are steel blue: the bright one is only for what you tap', () => {
        const source = read('components/MessageItem.tsx');
        expect(source).toContain('{isMe && !flat && <BubbleLight />}');
        expect(read('components/chat/BubbleLight.tsx')).toContain('colors={gradients.bubbleMe}');
        expect(source).not.toContain('colors={gradients.accent}');
    });
});

describe('Hoy in the new design', () => {
    const files = [
        'screens/HoyScreen.tsx',
        'components/compromisos/CommitmentRow.tsx',
        'components/compromisos/CommitmentDetailSheet.tsx',
        'components/compromisos/ConfirmCommitmentModal.tsx',
        'components/compromisos/RescheduleModal.tsx',
        'components/hoy/WeekStrip.tsx',
    ];

    it('reads every color from the design tokens', () => {
        for (const file of files) {
            const source = read(file);
            expect(source, file).not.toContain('useAppTheme');
            expect(source, file).not.toMatch(/['"]#[0-9a-fA-F]{3,8}['"]/);
            expect(source, file).not.toMatch(/rgba\(/);
        }
    });

    it('sits on the waves with glass rows and clears the floating tab bar', () => {
        const hoy = read('screens/HoyScreen.tsx');
        expect(hoy).toContain("<SafeAreaView edges={['top']} style={styles.container}>");
        expect(hoy).toContain('<Glass style={[StyleSheet.absoluteFill, styles.bandGlass]}');
        expect(hoy).toContain('TAB_BAR_CLEARANCE');
    });
});

describe('Perfil in the new design', () => {
    const files = [
        'screens/ProfileScreen.tsx',
        'screens/SettingsScreen.tsx',
        'components/perfil/SettingsKit.tsx',
        'components/perfil/CalendarsSheet.tsx',
        'components/perfil/EditProfileSheet.tsx',
        'components/perfil/FocusModeSheet.tsx',
        'components/perfil/MemorySheet.tsx',
    ];

    it('reads every color from the design tokens', () => {
        for (const file of files) {
            const source = read(file);
            expect(source, file).not.toContain('useAppTheme');
            expect(source, file).not.toMatch(/['"]#[0-9a-fA-F]{3,8}['"]/);
            expect(source, file).not.toMatch(/rgba\(/);
        }
    });

    it('groups its settings in glass cards and shows its sheets as lit glass', () => {
        expect(read('components/perfil/SettingsKit.tsx')).toContain('<Glass style={[StyleSheet.absoluteFill, kit.cardGlass]}');
        expect(read('screens/ProfileScreen.tsx')).toContain('TAB_BAR_CLEARANCE');
        expect(read('screens/SettingsScreen.tsx')).toContain('TAB_BAR_CLEARANCE');
        for (const file of files.slice(3)) {
            expect(read(file), file).toContain('<SheetFill />');
        }
    });
});

describe('New chat and new group in the new design', () => {
    const files = ['screens/NewChatScreen.tsx', 'screens/NewGroupScreen.tsx'];

    it('read every color from the design tokens and use the glass header', () => {
        for (const file of files) {
            const source = read(file);
            expect(source, file).not.toMatch(/['"]#[0-9a-fA-F]{3,8}['"]/);
            expect(source, file).not.toMatch(/rgba\(/);
            expect(source, file).not.toContain("'white'");
            expect(source, file).toContain('<ScreenHeader');
        }
    });
});

describe('Chat info and add participants in the new design', () => {
    const files = [
        'screens/ChatInfoScreen.tsx',
        'screens/AddParticipantsScreen.tsx',
        'components/chat-info/GroupMembersSection.tsx',
        'components/shared-content/SharedContentThumbnail.tsx',
    ];

    it('read every color from the design tokens', () => {
        for (const file of files) {
            const source = read(file);
            expect(source, file).not.toContain('useAppTheme');
            expect(source, file).not.toMatch(/['"]#[0-9a-fA-F]{3,8}['"]/);
            expect(source, file).not.toMatch(/rgba\(/);
        }
        expect(read('screens/ChatInfoScreen.tsx')).toContain('<ScreenHeader');
        expect(read('screens/AddParticipantsScreen.tsx')).toContain('<ScreenHeader');
    });

    it('reads the people list out of the search answer', () => {
        expect(read('screens/AddParticipantsScreen.tsx')).toContain('searchResults?.users || []');
    });
});

describe('Shared content in the new design', () => {
    const files = [
        'screens/SharedContentScreen.tsx',
        'screens/SharedVisualContentScreen.tsx',
        'components/shared-content/SharedContentActionSheet.tsx',
        'components/shared-content/SharedMediaViewer.tsx',
    ];

    it('reads every color from the design tokens', () => {
        for (const file of files) {
            const source = read(file);
            expect(source, file).not.toContain('useAppTheme');
            expect(source, file).not.toMatch(/['"]#[0-9a-fA-F]{3,8}['"]/);
            expect(source, file).not.toMatch(/rgba\(/);
        }
        expect(read('screens/SharedContentScreen.tsx')).toContain('<ScreenHeader');
        expect(read('screens/SharedVisualContentScreen.tsx')).toContain('<ScreenHeader');
        expect(read('components/shared-content/SharedContentActionSheet.tsx')).toContain('<SheetFill />');
    });
});

describe('Task history and the Ping screen in the new design', () => {
    const screens = ['screens/TaskHistoryScreen.tsx', 'screens/AgentPreviewScreen.tsx'];
    for (const file of screens) {
        const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf-8');
        it(`${file} uses the design tokens only`, () => {
            expect(source).not.toContain('useAppTheme');
            expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}/);
            expect(source).not.toContain('rgba(');
        });
    }

    it('Ping draws its own frosted bar and keeps measuring it for the keyboard', () => {
        const source = fs.readFileSync(path.join(__dirname, '../src/screens/AgentPreviewScreen.tsx'), 'utf-8');
        expect(source).toContain('<PingOrb');
        expect(source).toContain('<SheetFill />');
        expect(source).not.toContain('SafeAreaView');
    });
});

describe('The old light/dark theme is gone', () => {
    it('no separate palette is left, not even for sign-in', () => {
        expect(fs.existsSync(path.join(__dirname, '../src/theme'))).toBe(false);
    });

    for (const file of ['navigation/index.tsx', 'components/AgreementParticipantsList.tsx']) {
        it(`${file} uses the design tokens only`, () => {
            const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf-8');
            expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
            expect(source).not.toContain("'white'");
        });
    }
});

describe('Lock screen, Ping Voz and calls in the new design', () => {
    for (const file of ['components/LockScreen.tsx', 'components/agent/LiveVoiceSession.tsx', 'screens/CallScreen.tsx', 'screens/IncomingCallScreen.tsx']) {
        it(`${file} uses the design tokens only`, () => {
            const source = fs.readFileSync(path.join(__dirname, '../src', file), 'utf-8');
            expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
            expect(source).not.toContain('rgba(');
            expect(source).not.toContain('"white"');
        });
    }
});

describe("Vorian's sphere", () => {
    const orb = read('design/PingOrb.tsx');
    const ping = read('screens/AgentPreviewScreen.tsx');

    it('is made of silk: calm at rest, rippling with a voice, quick while thinking', () => {
        expect(orb).toContain('useFrameCallback');
        expect(orb).toContain('idle: 0.3, listening: 0.55, thinking: 1.8, speaking: 0.8');
        expect(orb).toContain('idle: 0.004, listening: 0.03, thinking: 0.01, speaking: 0.055');
        expect(orb).not.toContain('PEARL');
        expect(read('screens/DrivingScreen.tsx')).toContain("state.phase === 'speaking' ? state.phase : 'idle'");
    });

    it('redraws only what moves, few times a second, so the phone never loses a tap', () => {
        expect(orb).toContain('if (since.value >= every)');
        expect(orb.match(/<AnimatedPath/g)).toHaveLength(4);
        for (const still of ['Glow', 'Body', 'Rim']) expect(orb).toContain(`const ${still} = memo(`);
        expect(orb).toContain('Math.min(50, gap)');
    });

    it('the voice screen moves at the same pace as the app', () => {
        const voice = fs.readFileSync(path.join(__dirname, '../../backend/src/services/m8LiveVoiceClient.service.ts'), 'utf-8');
        expect(voice).toContain('SP={idle:.3,listening:.55,thinking:1.8,speaking:.8}');
        expect(voice).toContain('WV={idle:.004,listening:.03,thinking:.01,speaking:.055}');
    });

    it('keeps every thread and comet inside its square, so Android never trims it', () => {
        const size = 100, c = size / 2, R = size * 0.36;
        for (let turn = 0; turn < 12; turn += 0.37) {
            const { front, back } = comets(c, R, turn);
            const all = [...silkThreads(c, R, turn, turn * 2, 0.055, 26, 24), front.tail, front.heads, back.tail, back.heads].filter((d) => d !== 'M0 0');
            const numbers = all.join(' ').match(/-?\d+(\.\d+)? -?\d+(\.\d+)?/g)!.flatMap((pair) => pair.split(' ').map(Number));
            expect(numbers.every((n) => n > 1 && n < size - 1)).toBe(true);
        }
    });

    it('has six comets, each on one side of the sphere at a time', () => {
        for (let turn = 0; turn < 12; turn += 0.37) {
            const { front, back } = comets(50, 36, turn);
            expect(((front.heads + back.heads).match(/h0\.01/g) ?? []).length).toBe(6);
        }
    });

    it('rests while its screen is covered by another one', () => {
        expect(orb).toContain('useReducedMotion() || paused');
        expect(orb).toContain('frames.setActive(!still)');
        expect(ping).toContain('paused={liveVoiceVisible}');
        expect(read('screens/ConversationsScreen.tsx')).toContain('<PingOrb size={ORB} paused={!isFocused} />');
    });
});

describe('The moving light behind driving mode', () => {
    const silk = read('design/Depth.tsx');

    it('move in small steps from one clock, so the glass is not blurred on every frame', () => {
        expect(silk).toContain('const STEP_MS = 100;');
        expect(silk).toContain('if (since.value < STEP_MS) return;');
        expect(silk.match(/useFrameCallback\(/g)).toHaveLength(1);
        expect(silk).not.toContain('withRepeat');
    });

    it('stay still for whoever asked the phone for less movement', () => {
        expect(silk).toContain('}, !useReducedMotion());');
    });

    it('no step is big enough to be seen as a jump', () => {
        const sways = [...silk.matchAll(/duration: (\d+), x: (-?\d+), y: (-?\d+)/g)].map((m) => m.slice(1).map(Number));
        expect(sways).toHaveLength(1);
        for (const [duration, x, y] of sways) {
            // The fastest moment of a sway, in points per step.
            expect(Math.PI * (Math.hypot(x, y) / duration) * 100).toBeLessThan(1.5);
        }
    });
});

describe('Sign-in screens in the glass design', () => {
    const files = ['components/auth/AuthKit.tsx', 'screens/AuthScreen.tsx', 'screens/CompleteProfileScreen.tsx', 'screens/PasswordRecoveryScreen.tsx'];
    for (const file of files) {
        it(`${file} reads every color from the design tokens`, () => {
            const source = read(file);
            expect(source).not.toContain('authColors');
            expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}/);
            expect(source).not.toContain('rgba(');
            expect(source).not.toContain('fontWeight');
        });
    }

    it('shows the aura, the glass backdrop and what Ping does', () => {
        const kit = read('components/auth/AuthKit.tsx');
        expect(kit).toContain('<GlassBackdrop night moving>');
        expect(kit).toContain("require('../../../assets/images/vorian-mark.png')");
        expect(kit).toContain('Conversaciones que se convierten en compromisos cumplidos.');
        expect(read('screens/AuthScreen.tsx')).toContain('<PingOrb size={132} />');
    });

    it('a failed profile read retries instead of asking for the name again', () => {
        const auth = read('context/AuthContext.tsx');
        expect(auth).toContain('void loadProfile(userId);');
        expect(auth).not.toContain('setProfileComplete(false)');
    });
});

describe('Photos stay cached across signed-link renewals', () => {
    const read = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

    it('keys the image cache on the file, not on its one-minute link', () => {
        const src = read('src/design/CachedImage.tsx');
        expect(src).toContain("uri.split('?')[0]");
        expect(src).toContain('cachePolicy="memory-disk"');
    });

    it('chat media is not renewed on a timer', () => {
        expect(read('src/components/MessageItem.tsx')).not.toContain('getPrivateFileRefreshDelay');
        expect(read('src/hooks/useSharedContentUrl.ts')).not.toContain('getPrivateFileRefreshDelay');
    });
});
