/** Design v3: approved light iris material finish with assets on the homepage. */
export const designBaseline = {
  version: 3,
  id: 'home-material-finish',
  approvedOn: '2026-10-11',
  appearance: 'light',
  status: 'approved',
  referenceImage: 'design/reference/home-iris-material-4x.png',
} as const;

export const colors = {
  background: '#FDFDFF',
  backgroundTop: '#FFFFFF',
  backgroundBottom: '#F4F6FC',
  surface: '#FEFEFF',
  surfaceRaised: '#FCFDFF',
  surfaceSecondary: '#F0F0FA',
  composer: '#FEFEFF',
  sheet: '#F8F9FE',
  field: '#FFFFFF',
  textPrimary: '#24273D',
  textSecondary: '#6B7082',
  textHero: '#25283F',
  textAmount: '#262A41',
  textDescription: '#6C7285',
  textLabel: '#62697C',
  textMeta: '#70768B',
  textFooter: '#6C7386',
  textLink: '#555CA7',
  textEyebrow: '#585FAD',
  textPlaceholder: '#6E768A',
  secondaryText: '#515789',
  icon: '#565B71',
  iconMuted: '#656D85',
  accent: '#545BD0',
  onAccent: '#FFFFFF',
  accentPressed: '#4C53C3',
  secondaryPressed: '#E5E7F6',
  border: 'rgba(152,159,193,0.27)',
  cardHighlight: '#FFFFFF',
  fieldBorder: 'rgba(147,158,198,0.30)',
  focusBorder: 'rgba(84,91,208,0.55)',
  disabledSurface: '#E8EBF2',
  disabledText: '#6E768A',
  success: '#257054',
  warning: '#8B651E',
  danger: '#AC3F56',
  dangerSurface: '#FBEFF2',
  overlay: 'rgba(14,29,44,0.16)',
  handle: '#BEC5D5',
  transparent: 'transparent',
} as const;

export const spacing = {
  tiny: 4,
  small: 8,
  control: 12,
  regular: 16,
  card: 20,
  page: 24,
  section: 24,
  loose: 28,
  large: 32,
} as const;

export const radii = {
  card: 22,
  asset: 22,
  compactCard: 20,
  button: 24,
  input: 16,
  composer: 28,
  sheet: 28,
  taskAction: 20,
  circle: 999,
} as const;

export const sizes = {
  touchTarget: 44,
  buttonMinHeight: 48,
  inputMinHeight: 52,
  headerMinHeight: 44,
  assetMinHeight: 128,
  assetPaddingTop: 10,
  assetHeaderMinHeight: 44,
  assetBalanceMinHeight: 40,
  assetMetaMinHeight: 22,
  heroMinHeight: 260,
  utilityMinHeight: 44,
  modelMinHeight: 44,
  composerMinHeight: 112,
  composerPadding: 12,
  composerPaddingTop: 12,
  composerPaddingRight: 10,
  composerPaddingBottom: 8,
  composerPaddingLeft: 14,
  composerGap: 4,
  rowMinHeight: 54,
  icon: 20,
  iconSmall: 16,
  taskIcon: 25,
  assistant: 76,
  assistantCompact: 76,
  assistantStageWidth: 112,
  assistantStageHeight: 88,
  sheetHandleWidth: 32,
  sheetHandleHeight: 4,
  taskInputMinHeight: 96,
} as const;

export const layout = {
  compactBelow: 360,
  pagePadding: spacing.page,
  compactPagePadding: 20,
  toolbarPadding: spacing.page,
  homeGap: 8,
  cardGap: 12,
  actionGap: 10,
  assetMetaGap: 26,
  maxContentWidth: 640,
  referenceWidth: 390,
  referenceHeight: 844,
} as const;

export const motion = {
  press: 120,
  state: 180,
  sheet: 220,
  pressScale: 0.975,
  assistantFloat: 8000,
  assistantFloatDistance: 5,
} as const;

/** Renderer-independent recipes. These are not props for View or StyleSheet. */
export const materialRecipes = {
  background: {
    angleDegrees: 160,
    stops: [
      {position: 0, color: colors.backgroundTop},
      {position: 0.39, color: colors.background},
      {position: 1, color: colors.backgroundBottom},
    ],
    glows: [
      {x: 0.79, y: 0.30, color: 'rgba(224,224,250,0.36)', fadeAt: 0.39},
      {x: 0.16, y: 0.93, color: 'rgba(209,230,245,0.45)', fadeAt: 0.41},
    ],
  },
  asset: {
    angleDegrees: 125,
    stops: [
      {position: 0, color: 'rgba(255,255,255,0.97)'},
      {position: 0.63, color: 'rgba(252,253,255,0.84)'},
      {position: 1, color: 'rgba(235,240,253,0.70)'},
    ],
    edgeWidth: 0.5,
    edgeColor: colors.border,
    backdropBlur: 24,
    highlightColor: colors.cardHighlight,
    shadows: [
      {x: 0, y: 2, blur: 4, spread: 0, color: 'rgba(53,62,105,0.025)'},
      {x: 0, y: 12, blur: 28, spread: -13, color: 'rgba(70,82,130,0.13)'},
    ],
  },
  primaryButton: {
    angleDegrees: 168,
    stops: [
      {position: 0, color: '#686DD8'},
      {position: 0.37, color: '#5D63D3'},
      {position: 0.73, color: colors.accent},
      {position: 1, color: colors.accentPressed},
    ],
    edgeColor: 'rgba(76,83,185,0.20)',
    highlightColor: 'rgba(255,255,255,0.26)',
    shadows: [
      {x: 0, y: 2, blur: 3, spread: 0, color: 'rgba(85,89,179,0.07)'},
      {x: 0, y: 9, blur: 18, spread: -7, color: 'rgba(77,82,184,0.23)'},
    ],
  },
  secondaryButton: {
    angleDegrees: 170,
    stops: [
      {position: 0, color: 'rgba(255,255,255,0.94)'},
      {position: 1, color: 'rgba(239,240,250,0.76)'},
    ],
    edgeColor: 'rgba(152,159,193,0.30)',
    highlightColor: colors.cardHighlight,
  },
  composer: {
    angleDegrees: 135,
    stops: [
      {position: 0, color: 'rgba(255,255,255,0.95)'},
      {position: 0.64, color: 'rgba(254,254,255,0.86)'},
      {position: 1, color: 'rgba(246,249,255,0.83)'},
    ],
    edgeWidth: 0.5,
    edgeColor: colors.fieldBorder,
    backdropBlur: 24,
    highlightColor: colors.cardHighlight,
    shadows: [
      {x: 0, y: 2, blur: 5, spread: 0, color: 'rgba(41,53,88,0.025)'},
      {x: 0, y: 15, blur: 35, spread: -15, color: 'rgba(53,70,115,0.19)'},
    ],
  },
  voice: {
    angleDegrees: 155,
    stops: [
      {position: 0, color: colors.backgroundTop},
      {position: 1, color: '#EBECFA'},
    ],
    iconColor: '#5D65BE',
  },
  sheet: {
    angleDegrees: 135,
    stops: [
      {position: 0, color: colors.backgroundTop},
      {position: 1, color: colors.sheet},
    ],
  },
} as const;

/** Solid native fallback shadows; fine layered/reflection rendering is separate. */
export const shadows = {
  surface: {shadowColor: '#465282', shadowOffset: {width: 0, height: 6}, shadowOpacity: 0.065, shadowRadius: 12, elevation: 2},
  button: {shadowColor: '#4D52B8', shadowOffset: {width: 0, height: 4}, shadowOpacity: 0.12, shadowRadius: 8, elevation: 2},
  composer: {shadowColor: '#354673', shadowOffset: {width: 0, height: 8}, shadowOpacity: 0.08, shadowRadius: 14, elevation: 2},
  voice: {shadowColor: '#48538A', shadowOffset: {width: 0, height: 2}, shadowOpacity: 0.065, shadowRadius: 4, elevation: 1},
  sheet: {shadowColor: '#354165', shadowOffset: {width: 0, height: -6}, shadowOpacity: 0.14, shadowRadius: 20, elevation: 4},
} as const;

/** Artwork colors describe decoration, not connection or execution state. */
export const illustrationPalette = {
  heroGlow: '#E0E0FA',
  orbHighlight: '#F2F7FF',
  orbMidtone: '#CED3F2',
  orbShadow: '#5D74AD',
  orbEdge: '#324274',
  orbGroundShadow: '#777DAE',
  newsGlow: '#D1E6F5',
  newsMidtone: '#EBF0FD',
} as const;

export type ThemeColors = typeof colors;
