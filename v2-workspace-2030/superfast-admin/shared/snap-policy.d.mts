export const SNAP_ORIGIN: string;
export const SNAP_VERSION: string;
export const SNAP_PACKAGE: string;
export const SNAP_TARGETS: Readonly<
  Record<
    "stable" | "flask",
    Readonly<{ id: string; version: string; rdns: string; label: string }>
  >
>;
