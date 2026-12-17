/** Renderer-neutral material recipes. Native blur strengths require calibration. */
export const financialGlass = {
  metadata: {
    id: 'financial-glass', base: 'financial-precision',
    status: 'historical-palette-superseded', walletRevision: '4.1', adminRevision: '2.1',
    revisedOn: '2026-10-11', nativeImplemented: false,
  },
  backdrop: {
    wallet: { base: '#FAFCF7', mint: '#DCECDC', citrus: '#ECF5CB', mist: '#E1EEE9' },
    admin: { base: '#F7FAF4', mint: '#DCEBD8', citrus: '#EDF5CE', mist: '#E5F0EC' },
    opaque: true,
  },
  text: { walletSecondary: '#58675D', adminSecondary: '#54665A', assetSecondary: '#DEE8D9', sidebarSecondary: '#C5D6C7' },
  surface: {
    white: {
      tint: '#FFFFFF', walletOpacity: 0.72, adminOpacity: 0.74,
      referenceBlurRadius: 22, saturation: 1.2,
      edgeColor: '#FFFFFF', walletEdgeOpacity: 0.74, adminEdgeOpacity: 0.78,
      innerHighlightOpacity: 0.85, fallbackColor: '#FFFFFF',
    },
    asset: {
      stops: [
        { offset: 0, color: '#294A36', opacity: 0.87 },
        { offset: 0.6, color: '#1B3829', opacity: 0.94 },
        { offset: 1, color: '#325B3A', opacity: 0.9 },
      ],
      referenceBlurRadius: 22, saturation: 1.15,
      edgeColor: '#E7F5D9', edgeOpacity: 0.41, fallbackColor: '#294A36',
    },
    sidebar: {
      stops: [
        { offset: 0, color: '#2E4B36', opacity: 0.94 },
        { offset: 0.47, color: '#142C20', opacity: 0.96 },
        { offset: 1, color: '#24432B', opacity: 0.94 },
      ],
      referenceBlurRadius: 26, saturation: 1.1, fallbackColor: '#17271E',
    },
    confirmation: { color: '#FFFFFF', opacity: 1, blurRadius: 0 },
  },
  shadow: {
    soft: { color: '#315B38', opacity: 0.07, offsetY: 10, referenceBlurRadius: 28 },
    raised: { color: '#46664C', opacity: 0.09, offsetY: 12, referenceBlurRadius: 32 },
  },
  fallback: {
    onUnsupportedBlur: 'opaque-same-layout',
    onReducedTransparency: 'opaque-same-layout',
    onInsufficientPerformance: 'opaque-same-layout',
    textOpacity: 1, textBlurRadius: 0, respectReducedMotion: true,
  },
  darkMode: { status: 'candidate-not-visually-reviewed', nativeImplemented: false },
} as const;
