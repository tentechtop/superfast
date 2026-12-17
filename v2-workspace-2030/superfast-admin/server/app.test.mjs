import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, request as httpRequest } from "node:http";
import { mkdtemp, writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAdminServer } from "./app.mjs";
import { validateNodes, loadNodes, regularFileInDirectory } from "./config.mjs";
import { Processes } from "./processes.mjs";
import { listenLoopback } from "./ports.mjs";

async function listen(server) {
  await listenLoopback(server);
  return `http://127.0.0.1:${server.address().port}`;
}
async function fixture(t, handler) {
  const upstream = createServer(handler);
  const rpc = await listen(upstream);
  const root = await mkdtemp(join(tmpdir(), "superfast-admin-"));
  await writeFile(
    join(root, "node.log"),
    Array.from(
      { length: 230 },
      (_, n) => `{"level":"INFO","n":${n},"amount":18446744073709551615}\n`,
    ).join(""),
  );
  const app = createAdminServer(
    validateNodes({
      nodes: [
        {
          id: "n1",
          name: "Test",
          rpc,
          logsDirectory: root,
          pairingImage: join(root, "pairing-qr.png"),
        },
      ],
    }),
    { staticRoot: root },
  );
  const base = await listen(app.server);
  t.after(async () => {
    await app.close();
    upstream.closeAllConnections();
    await new Promise((resolve) => upstream.close(resolve));
    await rm(root, { recursive: true, force: true });
  });
  const request = (path, options = {}) =>
    fetch(base + path, {
      ...options,
      headers: { Authorization: `Bearer ${app.token}`, ...options.headers },
    });
  return { app, base, root, request };
}
const echo = async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const input = JSON.parse(body);
  res.setHeader("X-Request-ID", "server-trace");
  res.end(
    `{"jsonrpc":"2.0","id":${input.id},"result":{"amount":18446744073709551615}}`,
  );
};

test("session, Origin and Host guard all API routes", async (t) => {
  const f = await fixture(t, echo);
  assert.equal((await fetch(f.base + "/api/nodes")).status, 401);
  assert.equal(
    (
      await f.request("/api/nodes", {
        headers: { Origin: "http://evil.example" },
      })
    ).status,
    403,
  );
  const hostStatus = await new Promise((resolve, reject) => {
    const req = httpRequest(
      f.base + "/api/nodes",
      {
        headers: {
          Host: "evil.example",
          Authorization: `Bearer ${f.app.token}`,
        },
      },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    );
    req.on("error", reject);
    req.end();
  });
  assert.equal(hostStatus, 403);
  const reply = await f.request("/api/nodes");
  assert.equal(reply.status, 200);
  assert.match(
    reply.headers.get("content-security-policy"),
    /frame-ancestors 'none'/,
  );
  const body = await reply.text();
  assert.ok(!body.includes(f.root));
  assert.ok(!body.includes(f.app.token));
  assert.throws(
    () => createAdminServer([], { devOrigin: "https://evil.example" }),
    /本机/,
  );
});

test("RPC forwards exact uint64 request and response bytes and server trace", async (t) => {
  let captured;
  const f = await fixture(t, async (req, res) => {
    captured = "";
    for await (const chunk of req) captured += chunk;
    res.setHeader("X-Request-ID", "trace-1");
    res.end('{"jsonrpc":"2.0","id":9,"result":{"fee":18446744073709551615}}');
  });
  const body =
    '{"jsonrpc":"2.0","id":9,"method":"getBlock","params":[18446744073709551615]}';
  const reply = await f.request("/api/nodes/n1/rpc", { method: "POST", body });
  assert.equal(reply.status, 200);
  assert.equal(captured, body);
  assert.equal(reply.headers.get("x-request-id"), "trace-1");
  assert.match(await reply.text(), /18446744073709551615/);
});

test("RPC rejects unlisted mutations, secrets, malformed envelopes and redirects", async (t) => {
  let calls = 0;
  const f = await fixture(t, (req, res) => {
    calls++;
    res.end('{"jsonrpc":"2.0","id":999,"result":null}');
  });
  const call = (method, params = []) =>
    f.request("/api/nodes/n1/rpc", {
      method: "POST",
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
  assert.equal((await call("sendTransaction")).status, 400);
  assert.equal(
    (await call("completeValidatorPairing", [{ private_key: "do-not-send" }]))
      .status,
    400,
  );
  assert.equal(calls, 0);
  assert.equal((await call("getHealth")).status, 400);
  assert.equal(calls, 1);
  const redirect = await fixture(t, (req, res) => {
    res.writeHead(302, { Location: "http://example.com" });
    res.end();
  });
  assert.equal(
    (
      await redirect.request("/api/nodes/n1/rpc", {
        method: "POST",
        body: '{"jsonrpc":"2.0","id":1,"method":"getHealth","params":[]}',
      })
    ).status,
    400,
  );
});

test("logs are bounded, preserve integers and cannot select arbitrary files", async (t) => {
  const f = await fixture(t, echo);
  const result = await (
    await f.request("/api/nodes/n1/logs?file=../../secret")
  ).json();
  assert.equal(result.entries.length, 200);
  assert.equal(JSON.parse(result.entries[0]).n, 30);
  assert.match(result.entries[199], /18446744073709551615/);
  await mkdir(join(f.root, "nested"));
  await writeFile(join(f.root, "private.txt"), "secret");
  await assert.rejects(
    regularFileInDirectory(join(f.root, "nested"), "../private.txt"),
    /目录外/,
  );
});

test("expired pairing session never returns an image", async (t) => {
  const f = await fixture(t, (req, res) =>
    res.end(
      '{"jsonrpc":"2.0","id":1,"result":{"enabled":true,"state":"pending","expires_at_unix_millis":1}}',
    ),
  );
  await writeFile(
    join(f.root, "pairing-qr.png"),
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  );
  assert.equal((await f.request("/api/nodes/n1/pairing-code")).status, 409);
});

test("static delivery has CSP and no directory escape", async (t) => {
  const f = await fixture(t, echo);
  await writeFile(join(f.root, "index.html"), "<main>admin</main>");
  assert.equal((await fetch(f.base)).status, 200);
  assert.equal((await f.request("/server/app.mjs")).status, 404);
  assert.equal(
    (await f.request("/api/nodes/n1/logs", { method: "POST" })).status,
    405,
  );
});

test("node inventory rejects remote URLs, duplicate IDs and partial process configuration", async () => {
  const node = { id: "n", name: "Node", rpc: "http://127.0.0.1:1" };
  for (const rpc of [
    "http://example.com",
    "file:///tmp/a",
    "http://user:pass@localhost:1",
    "http://localhost:1?token=x",
  ])
    assert.throws(() => validateNodes({ nodes: [{ ...node, rpc }] }));
  assert.throws(() => validateNodes({ nodes: [node, node] }));
  assert.throws(() =>
    validateNodes({ nodes: [{ ...node, executable: process.execPath }] }),
  );
  assert.deepEqual(
    await loadNodes(join(tmpdir(), "missing-superfast-nodes-file.json")),
    [],
  );
});

test("process ownership and concurrent-start gate survive failure and closing", async () => {
  const manager = new Processes();
  const node = {
    id: "n",
    executable: "missing-executable",
    configPath: "missing-config",
  };
  const first = manager.start(node);
  await assert.rejects(manager.start(node), /正在启动/);
  await assert.rejects(first);
  await assert.rejects(manager.stop(node), /本服务/);
  await manager.close([node]);
  await assert.rejects(manager.start(node), /关闭/);
});
