// Ping's visual language: frosted glass over brushed silver waves, with one
// electric-blue accent. Every redesigned screen reads its colors, radii and
// spacing from here, never from literal values.

// The dark look. Voice, calls, driving, photos and the way in always use it,
// whatever the person chose for the rest of the app.
export const night = {
    ink: '#08090B',
    glassTint: 'rgba(14,20,34,0.50)',
    // The conversation list: a thin veil that lets the waves show through.
    glassTintLight: 'rgba(14,20,34,0.36)',
    // Controls that sit on the waves (filters, secondary buttons): dark enough
    // that their labels always read.
    glassDim: 'rgba(10,12,18,0.50)',
    // Where real blur isn't available the glass turns almost solid.
    glassFallback: 'rgba(26,28,34,0.94)',
    glassBorder: 'rgba(255,255,255,0.16)',
    glassPressed: 'rgba(255,255,255,0.08)',
    glassRaised: 'rgba(255,255,255,0.10)',
    separator: 'rgba(255,255,255,0.07)',
    // The tab bar: solid, so the list never shows through it.
    tabBar: 'rgba(32,42,62,0.98)',
    // Menus and sheets that float over content: a soft graphite, solid
    // enough to read but lighter than the screen behind it.
    surfaceSolid: 'rgba(50,54,64,0.97)',
    // The lit top edge of a sheet.
    glassEdge: 'rgba(255,255,255,0.30)',

    // Inside a conversation the waves sit behind a light veil, so the
    // messages stay the main thing on screen.
    chatVeil: 'rgba(10,14,24,0.22)',
    bubbleThem: 'rgba(44,54,74,0.88)',

    text: '#F4F6F9',
    textSoft: 'rgba(244,246,249,0.88)',
    textFaint: 'rgba(244,246,249,0.74)',
    silver: '#D3D8E0',
    silverTint: 'rgba(211,216,224,0.20)',
    // Track of a switch that is off: solid, since Android dims it on its own.
    switchOff: '#6B7484',

    accent: '#3B82F6',
    accentBright: '#7DB2FF',
    accentDeep: '#1D4ED8',
    accentTint: 'rgba(59,130,246,0.20)',
    onAccent: '#FFFFFF',
    onAccentSoft: 'rgba(255,255,255,0.74)',
    onAccentTint: 'rgba(255,255,255,0.16)',
    // Read ticks sit on a blue bubble, so they are a light cyan, not blue.
    readTick: '#9BE7FF',

    online: '#4ADE80',
    danger: '#F2735F',
    dangerTint: 'rgba(242,115,95,0.16)',
    warning: '#FBBF24',
    warningTint: 'rgba(251,191,36,0.16)',
    success: '#4ADE80',
    successTint: 'rgba(74,222,128,0.16)',
    // Dims the screen behind a sheet or menu.
    scrim: 'rgba(8,9,11,0.40)',
    // Provider logos keep their own colors.
    brandGoogle: '#4285F4',
    brandMicrosoft: '#00A4EF',

    // Initials over an avatar's metallic tones.
    avatarInk: '#D3D8E0',
    avatarIcon: '#7DB2FF',
    // A letter or icon on one of the pale tints above.
    onTint: '#FFFFFF',
    // Behind white text that sits on a photo: always dark.
    mediaVeil: 'rgba(14,20,34,0.50)',
    shadow: '#08090B',
    switchThumb: '#D3D8E0',
    // Ticks on a list, outside a blue bubble.
    listTick: 'rgba(255,255,255,0.74)',
    listTickRead: '#9BE7FF',
};

export type Palette = typeof night;

// The light look: soft silver paper, white glass, navy text, the same blue.
export const day: Palette = {
    ink: '#E8EDF6',
    glassTint: 'rgba(250,252,255,0.80)',
    glassTintLight: 'rgba(255,255,255,0.74)',
    glassDim: 'rgba(255,255,255,0.80)',
    glassFallback: 'rgba(250,252,255,0.97)',
    glassBorder: 'rgba(28,48,84,0.15)',
    glassPressed: 'rgba(28,48,84,0.07)',
    glassRaised: 'rgba(40,66,112,0.09)',
    separator: 'rgba(28,48,84,0.11)',
    tabBar: 'rgba(255,255,255,0.98)',
    surfaceSolid: 'rgba(248,250,254,0.99)',
    glassEdge: 'rgba(255,255,255,0.95)',

    chatVeil: 'rgba(222,231,244,0.45)',
    bubbleThem: 'rgba(255,255,255,0.97)',

    text: '#14223C',
    textSoft: 'rgba(20,34,60,0.84)',
    textFaint: 'rgba(20,34,60,0.70)',
    silver: '#4C5D7B',
    silverTint: 'rgba(76,93,123,0.14)',
    switchOff: '#AEBACD',

    accent: '#2F74EE',
    accentBright: '#1B57C8',
    accentDeep: '#1D4ED8',
    accentTint: 'rgba(37,99,235,0.12)',
    onAccent: '#FFFFFF',
    onAccentSoft: 'rgba(255,255,255,0.82)',
    onAccentTint: 'rgba(255,255,255,0.18)',
    readTick: '#A9ECFF',

    online: '#22B45A',
    danger: '#B23220',
    dangerTint: 'rgba(178,50,32,0.11)',
    warning: '#8A5200',
    warningTint: 'rgba(217,139,0,0.17)',
    success: '#146C35',
    successTint: 'rgba(21,128,61,0.13)',
    scrim: 'rgba(20,32,56,0.42)',
    brandGoogle: '#4285F4',
    brandMicrosoft: '#00A4EF',

    avatarInk: '#FFFFFF',
    avatarIcon: '#FFFFFF',
    onTint: '#14223C',
    mediaVeil: 'rgba(14,20,34,0.55)',
    shadow: '#3B4F74',
    switchThumb: '#FFFFFF',
    listTick: 'rgba(20,34,60,0.55)',
    listTickRead: '#1B6FD0',
};

type Pair = readonly [string, string];
type Trio = readonly [string, string, string];

export const nightGradients = {
    accent: ['#5B9BFF', '#2563EB'] as Pair,
    // My messages: a steel blue, so the bright one is left for what you tap.
    bubbleMe: ['#3D63A3', '#2C4B82'] as Pair,
    // The list melts away before it reaches the tab bar.
    tabFade: ['rgba(21,29,46,0)', 'rgba(21,29,46,0.94)', 'rgba(21,29,46,1)'] as Trio,
    // Sheets: light graphite at the top falling into a deeper one.
    sheet: ['rgba(70,76,92,0.98)', 'rgba(36,40,50,0.98)'] as Pair,
    sheetGlow: ['rgba(91,155,255,0.20)', 'rgba(91,155,255,0)'] as Pair,
    // Glass cards and fields lit from above with a silver sheen.
    cardSheen: ['rgba(211,216,224,0.16)', 'rgba(211,216,224,0.04)'] as Pair,
    fieldSheen: ['rgba(255,255,255,0.11)', 'rgba(255,255,255,0.05)'] as Pair,
    // Over a cover photo: light at the top, darker where the name sits.
    coverShade: ['rgba(8,9,11,0.15)', 'rgba(8,9,11,0.80)'] as Pair,
    // Avatars without a photo: cool metallic tones.
    avatar: [
        ['#4A5263', '#262B35'],
        ['#50545C', '#2A2C31'],
        ['#3A4A66', '#1E2738'],
        ['#4B5059', '#272A30'],
        ['#40505F', '#222A33'],
        ['#585C65', '#2E3036'],
    ] as readonly Pair[],
};

export const dayGradients: typeof nightGradients = {
    accent: ['#5B9BFF', '#2563EB'],
    bubbleMe: ['#426FBB', '#315896'],
    tabFade: ['rgba(219,228,241,0)', 'rgba(219,228,241,0.94)', 'rgba(219,228,241,1)'],
    sheet: ['rgba(255,255,255,0.99)', 'rgba(236,241,249,0.99)'],
    sheetGlow: ['rgba(91,155,255,0.12)', 'rgba(91,155,255,0)'],
    cardSheen: ['rgba(255,255,255,0.80)', 'rgba(255,255,255,0.48)'],
    fieldSheen: ['rgba(255,255,255,0.92)', 'rgba(255,255,255,0.72)'],
    coverShade: ['rgba(8,9,11,0.15)', 'rgba(8,9,11,0.80)'],
    avatar: [
        ['#7A91BC', '#566D96'],
        ['#7F90AC', '#5B6B87'],
        ['#6A8AC2', '#4A6799'],
        ['#7489A6', '#526783'],
        ['#658BA8', '#476A85'],
        ['#8590B4', '#616B8E'],
    ],
};

export type Look = 'light' | 'dark';

// What every screen reads. They hold whichever look is on, and change in
// place when the person switches, along with everything built by `themed`.
export const colors: Palette = { ...night };
export const gradients: typeof nightGradients = { ...nightGradients };

let look: Look = 'dark';
const rebuilds: (() => void)[] = [];

export const currentLook = (): Look => look;

/** Builds a set of styles from the colors above, and builds it again when the look changes. */
export function themed<T extends object>(build: () => T): T {
    const first = build();
    const live = (Array.isArray(first) ? [...first] : { ...first }) as T;
    rebuilds.push(() => { Object.assign(live, build()); });
    return live;
}

/** Repaints the palette and every style made from it. Returns whether it changed. */
export function applyLook(next: Look): boolean {
    if (next === look) return false;
    look = next;
    Object.assign(colors, next === 'light' ? day : night);
    Object.assign(gradients, next === 'light' ? dayGradients : nightGradients);
    // In the order they were made, so shared pieces are ready before who uses them.
    rebuilds.forEach((rebuild) => rebuild());
    return true;
}

export const radius = {
    sm: 10,
    md: 14,
    lg: 20,
    xl: 26,
    full: 999,
} as const;

export const space = {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    xxl: 28,
} as const;
