// Ping's visual language: frosted glass over brushed silver waves, with one
// electric-blue accent. Every redesigned screen reads its colors, radii and
// spacing from here, never from literal values.

// The dark look. Voice, calls, driving, photos and the way in always use it,
// whatever the person chose for the rest of the app.
export const night = {
    ink: '#08090B',
    glassTint: 'rgba(14,20,34,0.50)',
    // The conversation list: a thin veil that lets the waves show through.
    glassTintLight: 'rgba(150,174,220,0.11)',
    // Controls that sit on the waves (filters, secondary buttons): dark enough
    // that their labels always read.
    glassDim: 'rgba(150,174,220,0.12)',
    // Where real blur isn't available the glass turns almost solid.
    glassFallback: 'rgba(26,28,34,0.94)',
    glassBorder: 'rgba(255,255,255,0.09)',
    glassPressed: 'rgba(255,255,255,0.08)',
    glassRaised: 'rgba(255,255,255,0.10)',
    separator: 'rgba(255,255,255,0.07)',
    // The tab bar: solid, so the list never shows through it.
    tabBar: 'rgba(27,37,58,0.98)',
    // Menus and sheets that float over content: a soft graphite, solid
    // enough to read but lighter than the screen behind it.
    surfaceSolid: 'rgba(50,54,64,0.97)',
    // The lit top edge of a sheet.
    glassEdge: 'rgba(255,255,255,0.30)',

    // Inside a conversation the waves sit behind a light veil, so the
    // messages stay the main thing on screen.
    chatVeil: 'rgba(10,14,24,0)',
    // A bubble is a pane of glass: the light behind shows through it, and a
    // thin bright edge draws it.
    bubbleThem: 'rgba(72,94,146,0.42)',
    // What is cut out of a light icon on the glass.
    bubbleSolid: '#1B2A4E',
    bubbleEdge: 'rgba(255,255,255,0.13)',
    bubbleMeEdge: 'rgba(255,255,255,0.22)',
    floatShadow: 'rgba(0,4,16,0.38)',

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
    readTick: '#7DF0FF',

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
    avatarInk: '#FFFFFF',
    avatarIcon: '#FFFFFF',
    // A letter or icon on one of the pale tints above.
    onTint: '#FFFFFF',
    // Behind white text that sits on a photo: always dark.
    mediaVeil: 'rgba(14,20,34,0.50)',
    shadow: '#08090B',
    switchThumb: '#D3D8E0',
    // The chosen half of a two-way switch.
    segmentOn: 'rgba(150,174,220,0.24)',
    // Delivery marks on a list, outside a blue bubble.
    listTick: 'rgba(255,255,255,0.74)',
    listTickRead: '#7DB2FF',
};

export type Palette = typeof night;

// The light look: soft silver paper, white glass, navy text, the same blue.
export const day: Palette = {
    ink: '#F4F7FC',
    glassTint: 'rgba(250,252,255,0.80)',
    glassTintLight: 'rgba(255,255,255,0.92)',
    glassDim: 'rgba(40,66,112,0.07)',
    glassFallback: 'rgba(250,252,255,0.97)',
    glassBorder: 'rgba(28,48,84,0.08)',
    glassPressed: 'rgba(28,48,84,0.07)',
    glassRaised: 'rgba(40,82,160,0.055)',
    separator: 'rgba(28,48,84,0.07)',
    tabBar: 'rgba(255,255,255,0.98)',
    surfaceSolid: 'rgba(248,250,254,0.99)',
    glassEdge: 'rgba(255,255,255,0.95)',

    chatVeil: 'rgba(222,231,244,0)',
    bubbleThem: 'rgba(255,255,255,0.72)',
    bubbleSolid: '#FFFFFF',
    bubbleEdge: 'rgba(255,255,255,0.95)',
    bubbleMeEdge: 'rgba(255,255,255,0.34)',
    floatShadow: 'rgba(44,76,140,0.16)',

    text: '#0F1B33',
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
    readTick: '#7DF0FF',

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
    segmentOn: '#FFFFFF',
    listTick: 'rgba(20,34,60,0.45)',
    listTickRead: '#2F6BF2',
};

type Pair = readonly [string, string];
type Trio = readonly [string, string, string];

export const nightGradients = {
    accent: ['#3B7BFA', '#2F6BF2'] as Pair,
    // My messages: the brand's blue, almost flat.
    bubbleMe: ['#2C6BF0', '#3656E2'] as Pair,
    // Messages melt away before they reach the header of the chat.
    chatFade: ['rgba(19,32,64,1)', 'rgba(19,32,64,0)'] as Pair,
    // The list melts away before it reaches the tab bar.
    tabFade: ['rgba(13,20,36,0)', 'rgba(13,20,36,0.92)', 'rgba(13,20,36,1)'] as Trio,
    // Sheets: light graphite at the top falling into a deeper one.
    sheet: ['rgba(70,76,92,0.98)', 'rgba(36,40,50,0.98)'] as Pair,
    sheetGlow: ['rgba(91,155,255,0.20)', 'rgba(91,155,255,0)'] as Pair,
    // Glass cards and fields lit from above with a silver sheen.
    cardSheen: ['rgba(211,216,224,0.16)', 'rgba(211,216,224,0.04)'] as Pair,
    fieldSheen: ['rgba(255,255,255,0.11)', 'rgba(255,255,255,0.05)'] as Pair,
    // Over a cover photo: light at the top, darker where the name sits.
    coverShade: ['rgba(8,9,11,0.15)', 'rgba(8,9,11,0.80)'] as Pair,
    // Under the buttons of a call: starts from nothing, so no edge shows.
    callShade: ['rgba(10,18,36,0)', 'rgba(10,18,36,0.78)'] as Pair,
    // Avatars without a photo: clear, cool tones.
    avatar: [
        ['#4A6FC4', '#3856A6'],
        ['#6A63C0', '#514A9F'],
        ['#2F7FA8', '#23658A'],
        ['#5A7396', '#43597A'],
        ['#2C8583', '#216A6B'],
        ['#7C6AA8', '#61528B'],
    ] as readonly Pair[],
};

export const dayGradients: typeof nightGradients = {
    accent: ['#3B7BFA', '#2F6BF2'],
    bubbleMe: ['#2C6BF0', '#3656E2'],
    chatFade: ['rgba(222,233,252,0.96)', 'rgba(222,233,252,0)'],
    tabFade: ['rgba(238,242,249,0)', 'rgba(238,242,249,0.92)', 'rgba(238,242,249,1)'],
    sheet: ['rgba(255,255,255,1)', 'rgba(251,252,255,1)'],
    sheetGlow: ['rgba(91,155,255,0.07)', 'rgba(91,155,255,0)'],
    cardSheen: ['rgba(255,255,255,0.80)', 'rgba(255,255,255,0.48)'],
    fieldSheen: ['rgba(255,255,255,0.92)', 'rgba(255,255,255,0.72)'],
    coverShade: ['rgba(8,9,11,0.15)', 'rgba(8,9,11,0.80)'],
    // Under the buttons of a call: starts from nothing, so no edge shows.
    callShade: ['rgba(10,18,36,0)', 'rgba(10,18,36,0.78)'],
    avatar: [
        ['#5C86E6', '#4169CB'],
        ['#8078DC', '#625AC0'],
        ['#3D97C4', '#2C7AA5'],
        ['#6F8BB3', '#536E96'],
        ['#3A9D9A', '#2A7F7E'],
        ['#9580C6', '#7764A9'],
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
