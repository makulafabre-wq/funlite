import Svg, { Circle, Path, Rect } from 'react-native-svg';

/**
 * Coloured icons drawn as pictures (SVG) instead of font letters.
 * Android's "High contrast text" setting turns font icons white; it can't change these.
 */
type P = { size?: number; color: string; fill?: string; strokeWidth?: number };

const base = (size: number, color: string, fill: string, strokeWidth: number) => ({
  width: size, height: size, viewBox: '0 0 24 24', fill, stroke: color, strokeWidth,
  strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const,
});

export function FlameIcon({ size = 16, color, fill = 'none', strokeWidth = 2.2 }: P) {
  return <Svg {...base(size, color, fill, strokeWidth)}><Path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" /></Svg>;
}

export function HeartIcon({ size = 30, color, fill = 'none', strokeWidth = 2 }: P) {
  return <Svg {...base(size, color, fill, strokeWidth)}><Path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" /></Svg>;
}

export function StoreIcon({ size = 24, color, strokeWidth = 2 }: P) {
  return <Svg {...base(size, color, 'none', strokeWidth)}>
    <Path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7" />
    <Path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
    <Path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4" />
    <Path d="M2 7h20" />
    <Path d="M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7" />
  </Svg>;
}

export function ShuffleIcon({ size = 24, color, strokeWidth = 2 }: P) {
  return <Svg {...base(size, color, 'none', strokeWidth)}>
    <Path d="m18 14 4 4-4 4" /><Path d="m18 2 4 4-4 4" />
    <Path d="M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-7.6a4 4 0 0 1 3.3-1.7H22" />
    <Path d="M2 6h1.972a4 4 0 0 1 3.04 1.4l.359.42" />
    <Path d="M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45" />
  </Svg>;
}

export function UsersIcon({ size = 24, color, strokeWidth = 2 }: P) {
  return <Svg {...base(size, color, 'none', strokeWidth)}>
    <Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><Path d="M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" />
    <Path d="M22 21v-2a4 4 0 0 0-3-3.87" /><Path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </Svg>;
}

/** Streamy "Glow": a solid little sun. White normally, orange once you glow a video. */
export function GlowIcon({ size = 24, color, fill = 'none', strokeWidth = 2 }: P) {
  return <Svg {...base(size, color, 'none', strokeWidth)}>
    <Circle cx={12} cy={12} r={4.2} fill={fill} />
    <Path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" />
  </Svg>;
}

/**
 * Streamy "Big up": a solid raised fist. White normally, orange once you give a Big up.
 * `gap` is the thin line between fingers; it matches the dark card behind it.
 */
export function FistIcon({ size = 24, color, gap = '#0D0D0F' }: { size?: number; color: string; gap?: string }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24">
    <Rect x={5.2} y={5.4} width={3.6} height={7} rx={1.8} fill={color} />
    <Rect x={8.8} y={4.6} width={3.6} height={7.6} rx={1.8} fill={color} />
    <Rect x={12.4} y={4.9} width={3.6} height={7.3} rx={1.8} fill={color} />
    <Rect x={16} y={6} width={3.2} height={6.4} rx={1.6} fill={color} />
    <Rect x={5.2} y={9} width={14} height={8.6} rx={3} fill={color} />
    <Rect x={8.2} y={16.4} width={8.6} height={4.4} rx={1} fill={color} />
    <Path d="M8.8 6.6v4.6M12.4 6v4.8M16 6.6v4.6" stroke={gap} strokeWidth={0.9} strokeLinecap="round" fill="none" />
    <Rect x={3.9} y={11.4} width={9.8} height={3.6} rx={1.8} fill={color} stroke={gap} strokeWidth={0.9} />
  </Svg>;
}
