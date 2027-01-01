import { forwardRef } from 'react';
import { StyleSheet, Text as RNText, TextInput as RNTextInput, type TextInputProps, type TextProps, type TextStyle } from 'react-native';

/**
 * Streamy's text, in the same fonts as the web app: DM Sans for normal text and
 * Unbounded for headings (give a style `fontFamily: 'display'`). The fonts are
 * built into the APK, so they work offline and on old phones.
 */
const SANS: Record<string, string> = {
  '400': 'DMSans_400Regular', '500': 'DMSans_500Medium', '600': 'DMSans_600SemiBold',
  '700': 'DMSans_700Bold', '800': 'DMSans_800ExtraBold', '900': 'DMSans_800ExtraBold',
};
const DISPLAY: Record<string, string> = {
  '400': 'Unbounded_400Regular', '500': 'Unbounded_500Medium', '600': 'Unbounded_600SemiBold',
  '700': 'Unbounded_700Bold', '800': 'Unbounded_800ExtraBold', '900': 'Unbounded_800ExtraBold',
};

function weightKey(weight: TextStyle['fontWeight']): string {
  if (weight == null || weight === 'normal') return '400';
  if (weight === 'bold') return '700';
  const n = Math.round(Number(weight) / 100) * 100;
  if (!Number.isFinite(n)) return '400';
  return String(Math.min(900, Math.max(400, n)));
}

/** The font file to use for a style; Android needs one file per weight. */
export function funtokFont(style: TextProps['style']): TextStyle | null {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const family = flat.fontFamily;
  if (family && family !== 'display') return null; // icon fonts and other set fonts stay as they are
  const table = family === 'display' ? DISPLAY : SANS;
  return { fontFamily: table[weightKey(flat.fontWeight)], fontWeight: 'normal' };
}

export const Text = forwardRef<RNText, TextProps>(function FuntokText(props, ref) {
  return <RNText ref={ref} {...props} style={[props.style, funtokFont(props.style)]} />;
});

export const TextInput = forwardRef<RNTextInput, TextInputProps>(function FuntokTextInput(props, ref) {
  return <RNTextInput ref={ref} {...props} style={[props.style, funtokFont(props.style)]} />;
});
