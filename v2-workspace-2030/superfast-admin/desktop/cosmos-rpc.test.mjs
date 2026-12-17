import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { CosmosNode, readComet } from "./cosmos/node.mjs";

async function serve(t, handler, port = 0) {
  const server = createServer(handler);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  t.after(() => {
    server.closeAllConnections();
    return new Promise((r) => server.close(r));
  });
  return server.address().port;
}
const result = {
  node_info: { network: "superfast-local-123", id: "a".repeat(40) },
  sync_info: {
    latest_block_height: "18446744073709551615",
    catching_up: false,
  },
};
test("native loopback RPC reads a Fetch-blocked port without changing it", async (t) => {
  let port;
  // Never disturb the user's occupied 4190 port; reserve a free fixture port.
  for (const candidate of [6000, 6666, 6667, 6697, 10080]) {
    try {
      port = await serve(
        t,
        (_, res) => res.end(JSON.stringify({ result })),
        candidate,
      );
      break;
    } catch (error) {
      if (error.code !== "EADDRINUSE" && error.code !== "EACCES") throw error;
    }
  }
  assert.ok(port, "a Fetch-blocked fixture port is available");
  await assert.rejects(
    fetch(`http://127.0.0.1:${port}/status`),
    (error) => error.cause?.message === "bad port",
  );
  assert.deepEqual(await readComet(port, "status"), result);
});
test("RPC is restricted to loopback status/net_info with deadlines and response limits", async (t) => {
  let calls = 0;
  const port = await serve(t, (req, res) => {
    calls++;
    if (req.url === "/status") {
      res.writeHead(302, { Location: "http://example.com/" });
      res.end();
    } else res.end("x".repeat(100));
  });
  await assert.rejects(readComet(port, "../status"), /不允许/);
  await assert.rejects(readComet("4190", "status"), /不允许/);
  await assert.rejects(readComet(port, "status"), /HTTP 302/);
  await assert.rejects(readComet(port, "net_info", { maxBytes: 32 }), /过大/);
  assert.equal(calls, 2);
  const slow = await serve(t, () => {});
  await assert.rejects(readComet(slow, "status", { timeout: 50 }), /超时/);
});
test("RPC rejects malformed and error envelopes instead of claiming readiness", async (t) => {
  let body = "not json";
  const port = await serve(t, (_, res) => res.end(body));
  await assert.rejects(readComet(port, "status"), /无效/);
  body = JSON.stringify({
    error: { message: "sensitive body must not escape" },
  });
  await assert.rejects(readComet(port, "status"), /无效/);
});
test("external RPC observation does not acquire ownership or stop the external server", async (t) => {
  let status = result;
  const port = await serve(t, (req, res) =>
    res.end(
      JSON.stringify({
        result: req.url === "/status" ? status : { n_peers: "3" },
      }),
    ),
  );
  const controller = new CosmosNode("unused");
  const node = {
    chainId: "superfast-local-123",
    peerId: "a".repeat(40),
    ports: { comet: port },
  };
  const observed = await controller.status(node);
  assert.equal(observed.external, true);
  assert.equal(observed.owned, false);
  assert.equal(observed.height, "18446744073709551615");
  await controller.stop();
  assert.deepEqual(await readComet(port, "status"), result);
  status = { ...result, node_info: { network: "superfast-local-999" } };
  assert.match((await controller.status(node)).rpc, /链 ID/);
  status = {
    ...result,
    node_info: { ...result.node_info, id: "b".repeat(40) },
  };
  assert.match((await controller.status(node)).rpc, /另一个节点/);
});
