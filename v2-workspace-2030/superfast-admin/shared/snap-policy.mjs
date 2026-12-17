export const SNAP_ORIGIN = "http://127.0.0.1:39765";
export const SNAP_VERSION = "0.1.1";
export const SNAP_PACKAGE = "@superfast/native-wallet-snap";
export const SNAP_TARGETS = Object.freeze({
  stable: Object.freeze({
    id: `npm:${SNAP_PACKAGE}`,
    version: SNAP_VERSION,
    rdns: "io.metamask",
    label: "MetaMask SFAST（发布前候选）",
  }),
  flask: Object.freeze({
    id: "local:http://localhost:8080",
    version: SNAP_VERSION,
    rdns: "io.metamask.flask",
    label: "MetaMask 开发 Snap",
  }),
});
