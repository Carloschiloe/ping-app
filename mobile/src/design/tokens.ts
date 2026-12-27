// Ping's visual language: clear glass over deep, soft pools of light, with one
// electric-blue accent. Every redesigned screen reads its colors, radii and
// spacing from here, never from literal values.

// The dark look. Voice, calls, driving, photos and the way in always use it,
// whatever the person chose for the rest of the app.
export const night = {
    ink: '#0C1A48',
    glassTint: 'rgba(150,172,240,0.11)',
    // The conversation list: a thin veil that lets the light show through.
    glassTintLight: 'rgba(150,172,240,0.11)',
    // Controls that sit on the page (filters, secondary buttons): dark enough
    // that their labels always read.
    glassDim: 'rgba(165,185,245,0.16)',
    // Where real blur isn't available the glass turns almost solid.
    glassFallback: 'rgba(38,48,94,0.97)',
    glassBorder: 'rgba(214,224,255,0.20)',
    glassPressed: 'rgba(255,255,255,0.08)',
    glassRaised: 'rgba(190,205,255,0.15)',
    separator: 'rgba(214,224,255,0.12)',
    // Over blurred content that passes behind.
    frostTint: 'rgba(24,36,88,0.46)',
    // The thin bright edge of every pane.
    paneEdge: 'rgba(214,224,255,0.24)',
    // Menus and sheets that float over content: navy glass, solid
    // enough to read but lighter than the screen behind it.
    surfaceSolid: 'rgba(40,50,98,0.98)',
    // The lit top edge of a sheet.
    glassEdge: 'rgba(255,255,255,0.30)',

    // A bubble is a pane of glass: the light behind shows through it, and a
    // thin bright edge draws it.
    bubbleThem: 'rgba(160,180,245,0.11)',
    // What is cut out of a light icon on the glass.
    bubbleSolid: '#1C2A5E',
    bubbleEdge: 'rgba(214,224,255,0.24)',
    bubbleMeEdge: 'rgba(190,212,255,0.50)',
    floatShadow: 'rgba(2,8,34,0.42)',

    text: '#F4F6F9',
    textSoft: 'rgba(244,246,249,0.93)',
    textFaint: 'rgba(244,246,249,0.86)',
    silver: '#DEE3EB',
    silverTint: 'rgba(211,216,224,0.20)',
    // Track of a switch that is off: solid, since Android dims it on its own.
    switchOff: '#6B7484',

    accent: '#3B82F6',
    accentBright: '#C0D7FF',
    accentDeep: '#1D4ED8',
    accentTint: 'rgba(59,130,246,0.20)',
    onAccent: '#FFFFFF',
    onAccentSoft: 'rgba(255,255,255,0.74)',
    onAccentTint: 'rgba(255,255,255,0.16)',
    // Read ticks sit on a blue bubble, so they are a light cyan, not blue.
    readTick: '#7DF0FF',

    online: '#4ADE80',
    danger: '#FFB2A4',
    // Buttons with a white sign on them: hang up, delete, accept a call.
    dangerFill: '#CF3A28',
    successFill: '#1B7F49',
    dangerTint: 'rgba(255,140,120,0.18)',
    warning: '#FFD166',
    warningTint: 'rgba(251,191,36,0.16)',
    success: '#7CEBA5',
    successTint: 'rgba(74,222,128,0.16)',
    // Dims the screen behind a sheet or menu.
    scrim: 'rgba(6,12,38,0.52)',
    // What a search found, and the one being looked at.
    found: 'rgba(255,209,102,0.40)',
    foundNow: '#FFD166',
    foundInk: '#1B1A10',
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
    segmentOn: 'rgba(200,214,255,0.26)',
    // Delivery marks on a list, outside a blue bubble.
    listTick: 'rgba(255,255,255,0.74)',
    listTickRead: '#8FBCFF',
};

export type Palette = typeof night;

// The light look: soft silver paper, white glass, navy text, the same blue.
export const day: Palette = {
    ink: '#D5E2FA',
    glassTint: 'rgba(255,255,255,0.46)',
    glassTintLight: 'rgba(255,255,255,0.46)',
    glassDim: 'rgba(255,255,255,0.42)',
    glassFallback: 'rgba(240,245,255,0.97)',
    glassBorder: 'rgba(28,48,84,0.08)',
    glassPressed: 'rgba(28,48,84,0.07)',
    glassRaised: 'rgba(255,255,255,0.50)',
    separator: 'rgba(28,48,84,0.07)',
    frostTint: 'rgba(255,255,255,0.40)',
    paneEdge: 'rgba(255,255,255,0.90)',
    surfaceSolid: 'rgba(244,247,255,0.99)',
    glassEdge: 'rgba(255,255,255,0.95)',

    bubbleThem: 'rgba(255,255,255,0.52)',
    bubbleSolid: '#FFFFFF',
    bubbleEdge: 'rgba(255,255,255,0.92)',
    bubbleMeEdge: 'rgba(255,255,255,0.55)',
    floatShadow: 'rgba(44,76,140,0.20)',

    text: '#0F1B33',
    textSoft: 'rgba(20,34,60,0.84)',
    textFaint: 'rgba(20,34,60,0.80)',
    silver: '#3C4C69',
    silverTint: 'rgba(76,93,123,0.14)',
    switchOff: '#AEBACD',

    accent: '#2F74EE',
    accentBright: '#0F3D99',
    accentDeep: '#1D4ED8',
    accentTint: 'rgba(37,99,235,0.12)',
    onAccent: '#FFFFFF',
    onAccentSoft: 'rgba(255,255,255,0.82)',
    onAccentTint: 'rgba(255,255,255,0.18)',
    readTick: '#7DF0FF',

    online: '#22B45A',
    danger: '#861B0C',
    dangerFill: '#C2301D',
    successFill: '#1B7F49',
    dangerTint: 'rgba(178,50,32,0.11)',
    warning: '#6E4000',
    warningTint: 'rgba(217,139,0,0.17)',
    success: '#0D5528',
    successTint: 'rgba(21,128,61,0.13)',
    scrim: 'rgba(20,32,56,0.42)',
    found: 'rgba(255,196,61,0.48)',
    foundNow: '#FFD166',
    foundInk: '#1B1A10',
    brandGoogle: '#4285F4',
    brandMicrosoft: '#00A4EF',

    avatarInk: '#FFFFFF',
    avatarIcon: '#FFFFFF',
    onTint: '#14223C',
    mediaVeil: 'rgba(14,20,34,0.55)',
    shadow: '#3B4F74',
    switchThumb: '#FFFFFF',
    segmentOn: '#FFFFFF',
    listTick: 'rgba(20,34,60,0.62)',
    listTickRead: '#2F6BF2',
};

type Pair = readonly [string, string];
type Trio = readonly [string, string, string];

export const nightGradients = {
    accent: ['#3B7BFA', '#2F6BF2'] as Pair,
    // My messages, from the top of the screen to its bottom (see BubbleLight).
    bubbleMe: ['rgba(20,116,214,0.74)', 'rgba(52,84,240,0.68)', 'rgba(128,66,232,0.70)'] as Trio,
    // What is chosen, and the one button to press: blue turning violet.
    pill: ['#2F6BF2', '#5A48E0'] as Pair,
    // The sphere lights up the card it leans out of.
    heroGlow: ['rgba(84,140,255,0.42)', 'rgba(84,140,255,0)'] as Pair,
    // The light that falls on a pane from above.
    paneSheen: ['rgba(224,232,255,0.13)', 'rgba(224,232,255,0.01)'] as Pair,
    // Sheets: navy glass, lighter at the top.
    sheet: ['rgba(62,72,126,0.98)', 'rgba(20,30,78,0.99)'] as Pair,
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
    bubbleMe: ['rgba(8,98,190,0.92)', 'rgba(36,82,232,0.92)', 'rgba(112,52,216,0.90)'],
    pill: ['#2F6BF2', '#5A48E0'],
    heroGlow: ['rgba(92,146,255,0.38)', 'rgba(92,146,255,0)'],
    paneSheen: ['rgba(255,255,255,0.46)', 'rgba(255,255,255,0.04)'],
    sheet: ['rgba(252,253,255,1)', 'rgba(226,235,254,1)'],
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
