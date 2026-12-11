import { createTheme, type Theme } from '@mui/material/styles';
import {
  colors,
  status,
  radii,
  type as type_,
  fontStack,
  frostedBackdrop,
  navHeights,
  breakpoints,
} from './tokens';

/**
 * Builds the MUI theme from the design tokens.
 *
 * Two rules from design-template.md drive most of what follows, and both are easy to
 * break by accident later:
 *
 *  1. There is exactly one accent colour. Every interactive affordance is Action Blue
 *     on light surfaces and Sky Link Blue on dark ones. Status colours exist, but only
 *     to describe state — never to invite a click.
 *  2. Chrome casts no shadow. Elevation comes from a surface changing colour, or from
 *     a backdrop blur on something that genuinely floats. The single drop shadow in the
 *     system is reserved for imagery.
 */
export function createAppTheme(mode: 'light' | 'dark'): Theme {
  const isDark = mode === 'dark';

  const accent = isDark ? colors.primaryOnDark : colors.primary;
  const canvas = isDark ? colors.surfaceTile3 : colors.canvasParchment;
  const paper = isDark ? colors.surfaceTile1 : colors.canvas;
  const textPrimary = isDark ? colors.bodyOnDark : colors.ink;
  const textSecondary = isDark ? colors.bodyMuted : colors.inkMuted48;
  const hairline = isDark ? colors.inkMuted80 : colors.hairline;

  return createTheme({
    breakpoints: {
      values: {
        xs: 0,
        sm: breakpoints.phone,
        md: breakpoints.tabletLandscape,
        lg: breakpoints.smallDesktop,
        xl: breakpoints.desktop,
      },
    },

    palette: {
      mode,
      primary: {
        main: accent,
        light: colors.primaryOnDark,
        dark: colors.primary,
        contrastText: colors.onPrimary,
      },
      // No second brand colour exists. "Secondary" is a neutral, so that any component
      // reaching for it lands on something quiet rather than inventing an accent.
      secondary: {
        main: isDark ? colors.bodyMuted : colors.inkMuted48,
        contrastText: isDark ? colors.ink : colors.onDark,
      },
      success: { main: isDark ? status.successOnDark : status.success },
      warning: { main: isDark ? status.warningOnDark : status.warning },
      error: { main: isDark ? status.dangerOnDark : status.danger },
      info: { main: accent },
      background: { default: canvas, paper },
      text: { primary: textPrimary, secondary: textSecondary },
      divider: hairline,
    },

    typography: {
      fontFamily: fontStack,
      // 17px body, not 16 — the template calls this out as defining the reading pace.
      fontSize: 17,
      htmlFontSize: 16,
      h1: { ...type_.heroDisplay, fontFamily: fontStack },
      h2: { ...type_.displayLg, fontFamily: fontStack },
      h3: { ...type_.displayMd, fontFamily: fontStack },
      h4: { ...type_.lead, fontFamily: fontStack },
      h5: { ...type_.tagline, fontFamily: fontStack },
      h6: { ...type_.bodyStrong, fontFamily: fontStack },
      subtitle1: { ...type_.leadAiry, fontFamily: fontStack },
      subtitle2: { ...type_.captionStrong, fontFamily: fontStack },
      body1: { ...type_.body, fontFamily: fontStack },
      body2: { ...type_.caption, fontFamily: fontStack },
      button: { ...type_.body, textTransform: 'none' },
      caption: { ...type_.finePrint, fontFamily: fontStack },
      overline: {
        ...type_.microLegal,
        fontFamily: fontStack,
        textTransform: 'uppercase',
        letterSpacing: '0.08em',
      },
    },

    shape: { borderRadius: radii.lg },

    // The template's elevation model is "no elevation". Flattening the whole MUI
    // shadow scale here means no component can quietly reintroduce a drop shadow.
    shadows: Array(25).fill('none') as unknown as Theme['shadows'],

    components: {
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            backgroundColor: canvas,
            color: textPrimary,
            WebkitFontSmoothing: 'antialiased',
            MozOsxFontSmoothing: 'grayscale',
          },
          '::selection': {
            backgroundColor: isDark ? 'rgba(41, 151, 255, 0.3)' : 'rgba(0, 102, 204, 0.15)',
          },
        },
      },

      MuiButton: {
        defaultProps: { disableElevation: true, disableRipple: true },
        styleOverrides: {
          root: {
            // The full pill IS the brand's action signal.
            borderRadius: radii.pill,
            textTransform: 'none',
            ...type_.body,
            padding: '11px 22px',
            boxShadow: 'none',
            transition: 'background-color 0.15s ease, opacity 0.15s ease, transform 0.1s ease',
            '&:hover': { boxShadow: 'none' },
            // The system-wide press micro-interaction.
            '&:active': { transform: 'scale(0.95)' },
            '&.Mui-focusVisible': {
              outline: `2px solid ${colors.primaryFocus}`,
              outlineOffset: 2,
            },
          },
          sizeSmall: { ...type_.buttonUtility, padding: '8px 15px' },
          sizeLarge: { ...type_.buttonLarge, padding: '14px 28px' },
          contained: {
            '&:hover': { backgroundColor: isDark ? colors.primaryOnDarkHover : colors.primaryFocus },
          },
          outlined: {
            borderColor: accent,
            color: accent,
            '&:hover': {
              borderColor: accent,
              backgroundColor: isDark ? 'rgba(41,151,255,0.08)' : 'rgba(0,102,204,0.04)',
            },
          },
          text: { color: accent },
        },
      },

      MuiIconButton: {
        defaultProps: { disableRipple: true },
        styleOverrides: {
          root: {
            borderRadius: radii.pill,
            color: textPrimary,
            '&:active': { transform: 'scale(0.95)' },
            '&.Mui-focusVisible': {
              outline: `2px solid ${colors.primaryFocus}`,
              outlineOffset: 2,
            },
          },
        },
      },

      MuiLink: {
        defaultProps: { underline: 'none' },
        styleOverrides: {
          root: {
            color: accent,
            cursor: 'pointer',
            '&:hover': { textDecoration: 'underline' },
          },
        },
      },

      // The store-utility-card grammar: hairline border, 18px radius, no shadow, and
      // deliberately no hover lift — the template's cards do not move.
      MuiCard: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: {
            backgroundColor: paper,
            backgroundImage: 'none',
            border: `1px solid ${hairline}`,
            borderRadius: radii.lg,
            boxShadow: 'none',
          },
        },
      },
      MuiCardContent: {
        styleOverrides: { root: { padding: 24, '&:last-child': { paddingBottom: 24 } } },
      },

      MuiPaper: {
        defaultProps: { elevation: 0 },
        styleOverrides: {
          root: { backgroundImage: 'none' },
          outlined: { border: `1px solid ${hairline}` },
        },
      },

      // The frosted sub-nav. The global (black) nav opts out via its own sx.
      MuiAppBar: {
        defaultProps: { elevation: 0, color: 'transparent' },
        styleOverrides: {
          root: {
            backgroundColor: isDark ? 'rgba(37, 37, 39, 0.8)' : 'rgba(245, 245, 247, 0.8)',
            backdropFilter: frostedBackdrop,
            WebkitBackdropFilter: frostedBackdrop,
            borderBottom: `1px solid ${hairline}`,
            boxShadow: 'none',
            color: textPrimary,
            minHeight: navHeights.sub,
          },
        },
      },
      MuiToolbar: {
        styleOverrides: {
          root: {
            minHeight: navHeights.sub,
            '@media (min-width:600px)': { minHeight: navHeights.sub },
          },
        },
      },

      MuiDrawer: {
        styleOverrides: {
          paper: {
            backgroundColor: isDark ? colors.surfaceTile2 : colors.canvas,
            backgroundImage: 'none',
            borderRight: `1px solid ${hairline}`,
          },
        },
      },

      MuiDialog: {
        styleOverrides: {
          paper: {
            borderRadius: radii.lg,
            backgroundColor: paper,
            backgroundImage: 'none',
            border: `1px solid ${hairline}`,
            boxShadow: 'none',
          },
        },
      },
      MuiDialogTitle: {
        styleOverrides: { root: { ...type_.displayMd, fontSize: 24, padding: '24px 24px 8px' } },
      },
      MuiDialogContent: { styleOverrides: { root: { padding: '8px 24px' } } },
      MuiDialogActions: { styleOverrides: { root: { padding: 24, gap: 8 } } },

      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: radii.md,
            backgroundColor: paper,
            '& .MuiOutlinedInput-notchedOutline': { borderColor: hairline },
            '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: accent },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
              borderColor: accent,
              borderWidth: 2,
            },
          },
          input: { ...type_.body },
        },
      },
      MuiInputLabel: { styleOverrides: { root: { ...type_.caption } } },
      MuiFormHelperText: { styleOverrides: { root: { ...type_.finePrint, marginLeft: 2 } } },

      MuiChip: {
        styleOverrides: {
          root: { borderRadius: radii.pill, ...type_.buttonUtility, height: 28 },
          outlined: { borderColor: hairline },
          label: { paddingLeft: 12, paddingRight: 12 },
        },
      },

      MuiTab: {
        styleOverrides: {
          root: {
            textTransform: 'none',
            ...type_.captionStrong,
            minHeight: 44,
            color: textSecondary,
            '&.Mui-selected': { color: textPrimary },
          },
        },
      },
      MuiTabs: { styleOverrides: { indicator: { backgroundColor: accent, height: 2 } } },

      MuiTableCell: {
        styleOverrides: {
          root: {
            borderBottom: `1px solid ${hairline}`,
            ...type_.caption,
            padding: '14px 16px',
          },
          head: { ...type_.captionStrong, color: textSecondary, backgroundColor: 'transparent' },
        },
      },

      MuiAlert: {
        styleOverrides: {
          root: { borderRadius: radii.md, ...type_.caption, border: `1px solid ${hairline}` },
          standardSuccess: {
            backgroundColor: isDark ? 'rgba(76,203,122,0.1)' : 'rgba(29,122,62,0.06)',
          },
          standardError: {
            backgroundColor: isDark ? 'rgba(255,107,96,0.1)' : 'rgba(179,38,30,0.06)',
          },
          standardWarning: {
            backgroundColor: isDark ? 'rgba(240,180,41,0.1)' : 'rgba(138,90,0,0.06)',
          },
          standardInfo: {
            backgroundColor: isDark ? 'rgba(41,151,255,0.1)' : 'rgba(0,102,204,0.06)',
          },
        },
      },

      MuiTooltip: {
        styleOverrides: {
          tooltip: {
            backgroundColor: isDark ? colors.canvasParchment : colors.ink,
            color: isDark ? colors.ink : colors.onDark,
            ...type_.finePrint,
            borderRadius: radii.sm,
            padding: '8px 10px',
          },
        },
      },

      MuiDivider: { styleOverrides: { root: { borderColor: hairline } } },
      MuiLinearProgress: {
        styleOverrides: {
          root: { borderRadius: radii.pill, height: 4, backgroundColor: hairline },
          bar: { borderRadius: radii.pill, backgroundColor: accent },
        },
      },
      MuiSkeleton: { styleOverrides: { root: { borderRadius: radii.sm } } },
      MuiMenu: {
        styleOverrides: {
          paper: { border: `1px solid ${hairline}`, borderRadius: radii.md, boxShadow: 'none' },
        },
      },
      MuiMenuItem: { styleOverrides: { root: { ...type_.caption } } },
      MuiListItemButton: { styleOverrides: { root: { borderRadius: radii.sm } } },
      MuiSelect: { styleOverrides: { select: { ...type_.body } } },
      MuiSwitch: {
        styleOverrides: {
          root: { '& .Mui-checked': { color: accent } },
          track: { backgroundColor: textSecondary },
        },
      },
    },
  });
}
