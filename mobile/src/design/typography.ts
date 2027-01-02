// One by one: the package's own index brings every weight into the app, used or not.
import { useFonts } from 'expo-font';
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold';
import { colors, night, themed, type Palette } from './tokens';

export const fonts = {
    regular: 'PlusJakartaSans_400Regular',
    medium: 'PlusJakartaSans_500Medium',
    semibold: 'PlusJakartaSans_600SemiBold',
    bold: 'PlusJakartaSans_700Bold',
    extrabold: 'PlusJakartaSans_800ExtraBold',
} as const;

// One type scale for the whole app. Weight comes from the font family, so
// these styles never set fontWeight.
const scale = (colors: Palette) => ({
    display: { fontFamily: fonts.extrabold, fontSize: 36, letterSpacing: -1.5, color: colors.text },
    title: { fontFamily: fonts.semibold, fontSize: 19, letterSpacing: -0.3, color: colors.text },
    headline: { fontFamily: fonts.semibold, fontSize: 16, letterSpacing: -0.2, color: colors.text },
    body: { fontFamily: fonts.regular, fontSize: 15, color: colors.text },
    subhead: { fontFamily: fonts.regular, fontSize: 14, color: colors.textSoft },
    caption: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSoft },
    overline: { fontFamily: fonts.medium, fontSize: 13.5, letterSpacing: 0, color: colors.textFaint },
});

export const type = themed(() => scale(colors));
// For the places that are always dark.
export const nightType = scale(night);

export function useDesignFonts() {
    const [loaded, error] = useFonts({
        PlusJakartaSans_400Regular,
        PlusJakartaSans_500Medium,
        PlusJakartaSans_600SemiBold,
        PlusJakartaSans_700Bold,
        PlusJakartaSans_800ExtraBold,
    });
    // Without its letters Vorian opens with the phone's own: never a blank screen.
    return loaded || !!error;
}
