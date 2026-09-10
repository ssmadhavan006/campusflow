/**
 * Design tokens, transcribed from design-template.md.
 *
 * Every colour, size and radius used anywhere in the app should come from here — the
 * template's central rule is that there is exactly one accent colour and one type
 * ladder, and that only holds if nothing inlines its own hex.
 */

export const colors = {
  primary: '#0066cc',
  primaryFocus: '#0071e3',
  primaryOnDark: '#2997ff',

  ink: '#1d1d1f',
  body: '#1d1d1f',
  bodyOnDark: '#ffffff',
  bodyMuted: '#cccccc',
  inkMuted80: '#333333',
  inkMuted48: '#7a7a7a',

  dividerSoft: '#f0f0f0',
  hairline: '#e0e0e0',

  canvas: '#ffffff',
  canvasParchment: '#f5f5f7',
  surfacePearl: '#fafafc',
  surfaceTile1: '#272729',
  surfaceTile2: '#2a2a2c',
  surfaceTile3: '#252527',
  surfaceBlack: '#000000',
  surfaceChipTranslucent: '#d2d2d7',

  onPrimary: '#ffffff',
  onDark: '#ffffff',
} as const;

/**
 * Status colours. The template defines no second accent, so these are used only for
 * state semantics (a rejected payment, a full event) — never for navigation, never as
 * a call to action. They are muted deliberately so they read as information, not
 * decoration.
 */
export const status = {
  success: '#1d7a3e',
  successOnDark: '#4ccb7a',
  warning: '#8a5a00',
  warningOnDark: '#f0b429',
  danger: '#b3261e',
  dangerOnDark: '#ff6b60',
  info: colors.primary,
  infoOnDark: colors.primaryOnDark,
} as const;

export const radii = {
  none: 0,
  xs: 5,
  sm: 8,
  md: 11,
  lg: 18,
  pill: 9999,
} as const;

export const spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 17,
  lg: 24,
  xl: 32,
  xxl: 48,
  section: 80,
} as const;

/**
 * SF Pro is Apple-proprietary. `system-ui`/`-apple-system` resolves to the real face on
 * Apple platforms; Inter is the substitute everywhere else, with the template's
 * prescribed tracking and leading corrections already folded into the ladder below.
 */
export const fontStack =
  'system-ui, -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Inter", "Segoe UI", Roboto, sans-serif';

/** The full type ladder. Weights are 300 / 400 / 600 only — 500 and 700 do not exist. */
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

/**
 * The one shadow in the system. The template reserves it for imagery resting on a
 * surface — never cards, never buttons, never text.
 */
export const productShadow = 'rgba(0, 0, 0, 0.22) 3px 5px 30px 0px';

/** Frosted glass, used only on the sticky sub-nav and the floating action bar. */
export const frostedBackdrop = 'saturate(180%) blur(20px)';

/** Heights of the two fixed navigation strips. */
export const navHeights = {
  global: 44,
  sub: 52,
} as const;

/** The template's structural breakpoints. */
export const breakpoints = {
  smallPhone: 420,
  phone: 640,
  tabletPortrait: 736,
  tabletLandscape: 834,
  smallDesktop: 1068,
  desktop: 1440,
} as const;
