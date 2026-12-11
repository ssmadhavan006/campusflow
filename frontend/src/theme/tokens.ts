/**
 * Design tokens from design-template.md.
 *
 * Every colour, size, and radius used across the app should come from here so the
 * single accent colour and type ladder hold everywhere.
 */

export const colors = {
  primary: '#0066cc',
  primaryFocus: '#0071e3',
  primaryOnDark: '#2997ff',
  primaryOnDarkHover: '#4aa8ff',

  ink: '#1d1d1f',
  bodyOnDark: '#ffffff',
  bodyMuted: '#cccccc',
  inkMuted80: '#333333',
  inkMuted48: '#7a7a7a',

  hairline: '#e0e0e0',

  canvas: '#ffffff',
  canvasParchment: '#f5f5f7',
  surfaceTile1: '#272729',
  surfaceTile2: '#2a2a2c',
  surfaceTile3: '#252527',
  surfaceBlack: '#000000',

  onPrimary: '#ffffff',
  onDark: '#ffffff',
} as const;

/**
 * Muted semantic status colours — used strictly for state indicators, never for
 * navigation or calls to action.
 */
export const status = {
  success: '#1d7a3e',
  successOnDark: '#4ccb7a',
  warning: '#8a5a00',
  warningOnDark: '#f0b429',
  danger: '#b3261e',
  dangerOnDark: '#ff6b60',
} as const;

export const radii = {
  sm: 8,
  md: 11,
  lg: 18,
  pill: 9999,
} as const;

export const spacing = {
  section: 80,
} as const;

/**
 * SF Pro is Apple-proprietary; `system-ui`/`-apple-system` resolves to it on Apple
 * platforms, falling back to Inter/system faces elsewhere.
 */
export const fontStack =
  'system-ui, -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Inter", "Segoe UI", Roboto, sans-serif';

export const type = {
  heroDisplay: { fontSize: 56, fontWeight: 600, lineHeight: 1.07, letterSpacing: '-0.28px' },
  displayLg: { fontSize: 40, fontWeight: 600, lineHeight: 1.1, letterSpacing: '-0.3px' },
  displayMd: { fontSize: 34, fontWeight: 600, lineHeight: 1.2, letterSpacing: '-0.374px' },
  lead: { fontSize: 28, fontWeight: 400, lineHeight: 1.14, letterSpacing: '0.196px' },
  leadAiry: { fontSize: 24, fontWeight: 300, lineHeight: 1.5, letterSpacing: 0 },
  tagline: { fontSize: 21, fontWeight: 600, lineHeight: 1.19, letterSpacing: '0.231px' },
  bodyStrong: { fontSize: 17, fontWeight: 600, lineHeight: 1.24, letterSpacing: '-0.374px' },
  body: { fontSize: 17, fontWeight: 400, lineHeight: 1.47, letterSpacing: '-0.374px' },
  caption: { fontSize: 14, fontWeight: 400, lineHeight: 1.43, letterSpacing: '-0.224px' },
  captionStrong: { fontSize: 14, fontWeight: 600, lineHeight: 1.29, letterSpacing: '-0.224px' },
  buttonLarge: { fontSize: 18, fontWeight: 300, lineHeight: 1, letterSpacing: 0 },
  buttonUtility: { fontSize: 14, fontWeight: 400, lineHeight: 1.29, letterSpacing: '-0.224px' },
  finePrint: { fontSize: 12, fontWeight: 400, lineHeight: 1.35, letterSpacing: '-0.12px' },
  microLegal: { fontSize: 10, fontWeight: 400, lineHeight: 1.3, letterSpacing: '-0.08px' },
  navLink: { fontSize: 12, fontWeight: 400, lineHeight: 1, letterSpacing: '-0.12px' },
} as const;

/** The single shadow in the system, reserved for imagery resting on a surface. */
export const productShadow = 'rgba(0, 0, 0, 0.22) 3px 5px 30px 0px';

/** Frosted glass, used only on the sticky sub-nav. */
export const frostedBackdrop = 'saturate(180%) blur(20px)';

export const navHeights = {
  global: 44,
  sub: 52,
} as const;

export const breakpoints = {
  phone: 640,
  tabletLandscape: 834,
  smallDesktop: 1068,
  desktop: 1440,
} as const;
