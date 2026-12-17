import { resolve } from "node:path";
import { loadNodes } from "./config.mjs";
import { createAdminServer } from "./app.mjs";
import { NativeWallet } from "../desktop/native-wallet.mjs";

const port = Number(process.env.PORT || 39765);
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error("PORT 无效");
const nodes = await loadNodes(
  resolve(process.env.SUPERFAST_NODES || "nodes.local.json"),
);
const app = createAdminServer(nodes, {
  nativeWallet: new NativeWallet(
    resolve(process.env.SUPERFAST_WALLET_HISTORY || ".local/browser-wallet"),
    { nodes },
    undefined,
  ),
  devOrigin: process.env.ADMIN_DEV_ORIGIN,
});
await new Promise((resolve, reject) => {
  app.server.once("error", reject);
  app.server.listen(port, "127.0.0.1", resolve);
});
const origin = process.env.ADMIN_DEV_ORIGIN || `http://127.0.0.1:${port}`;
// Fragment is a private, ephemeral local session credential. Never persist it.
console.log(`superfast Admin: ${origin}/#${app.token}`);
let closing = false;
for (const event of ["SIGINT", "SIGTERM"])
  process.on(event, async () => {
    if (closing) return;
    closing = true;
    await app.close();
  });
