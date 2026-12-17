/** Renderer-neutral design records, not React Native styles or implemented components. */
export const studioMaterial = {
  metadata: {
    id: 'superfast-studio', revisedOn: '2026-10-11',
    status: 'design-approved', approvedOn: '2026-10-11', nativeImplemented: false,
    supersedesPalette: ['financial-precision', 'financial-glass'],
    styleReferences: { wallet: 'revolut', admin: 'user-pc-manager-reference', adminComponents: 'linear.app' },
    walletLayout: 'asset-assistant', adminLayout: 'pc-manager-monitoring-grid',
    adminWorkspaces: ['node', 'wallet'], adminIncludesWallet: true, sharedWalletModuleImplemented: false,
    buttonMaterial: { revision: 'glass-controls', status: 'design-approved', reference: 'user-coloros-controls' },
  },
  color: {
    light: {
      background: '#EEF0F3', surface: '#FFFFFF', text: '#20242B',
      secondaryText: '#606673', border: '#ADB4C5', soft: '#E5E8EE',
      action: '#20242A', onAction: '#FFFFFF', accent: '#FF854A', onAccent: '#24180E',
    },
    dark: {
      background: '#171A20', surface: '#252A32', text: '#F1F2F5',
      secondaryText: '#B9BEC9', border: '#C3C8D2', soft: '#303640',
      action: '#E8ECF2', onAction: '#1E2632', accent: '#FF854A', onAccent: '#24180E',
    },
    asset: { fallback: '#272E3A', text: '#F6F7FA', secondaryText: '#C5C9D2' },
  },
  surface: {
    glass: { tint: '#FFFFFF', opacity: 0.72, referenceBlurRadius: 22, saturation: 1.05, edgeOpacity: 0.86, fallback: '#FFFFFF' },
    graphite: { opacity: 0.94, referenceBlurRadius: 22, edgeOpacity: 0.21, fallback: '#272E3A' },
    authorization: { opaque: true, animatedValues: false },
  },
  geometry: {
    walletGutter: 24, walletAssetRadius: 24, walletInputRadius: 24,
    adminPanelRadius: 14, adminDockWidth: 76, minimumTouchTarget: 44,
  },
  spacing: [4, 8, 12, 16, 20, 24, 32],
  component: {
    walletAction: { radius: 'pill', minimumHeight: 48 },
    adminAction: { radius: 12, minimumHeight: 40, touchMinimumHeight: 44 },
    buttonMaterial: {
      families: ['silver-glass', 'graphite', 'warm-orange'], referenceBlurRadius: 18,
      innerHighlightWidth: 1, outerShadow: { offsetY: 3, blur: 8 },
      pressedShadow: { inset: true, offsetY: 2, blur: 5 },
      iconShape: 'circle', navigationRadius: 13, selectedEdge: true,
      loadingRequiresRealRequest: true, reduceTransparencyFallback: 'opaque',
      previewSource: 'design-system/prototype-button-material.css',
    },
    adminPanel: { padding: 20, compactPadding: 16, gap: 20, compactGap: 16 },
    focus: 'visible-platform-focus', authorizationSurface: 'opaque',
  },
  type: {
    wallet: { title: 29, compactTitle: 26, amount: 46, body: 16, secondary: 12 },
    admin: { title: 34, compactTitle: 26, panelTitle: 14, body: 13, secondary: 11 },
    preserveSystemTextScaling: true, previewFontSubsetIsNotProductionFont: true,
  },
  motion: {
    assetTilt: { maxDegrees: 3, stiffness: 220, damping: 23, scrollCompatible: true },
    button: { pressedScale: 0.96, maxReleaseScale: 1.012, stiffness: 420, damping: 28 },
    drawer: { anchorFractions: [0.47, 0.77], velocityProjectionMs: 130 },
    menuStagger: { intervalMs: 24, durationMs: 280 },
    reducedMotion: 'settle-immediately', reducedTransparency: 'opaque-fallback',
    nativeHapticsImplemented: false,
  },
  assets: {
    wallet: 'superfast-wallet/design/assets/assistant-studio-v1.png',
    admin: null,
    meaning: 'wallet-assistant-decoration-not-runtime-status',
  },
} as const;
