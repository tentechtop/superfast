import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { createServer } from "node:http";
import { mkdtemp, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { Processes } from "./processes.mjs";
import { freePort } from "../desktop/profiles.mjs";

test("managed start waits for RPC, failures stay per node, restart serializes EOF before respawn", async () => {
  const stage = await mkdtemp(
    resolve("../superfast-node/tmp/superfast-stage-supervisor-"),
  );
  const port = await freePort(),
    p2p = await freePort([port]);
  const path = join(stage, "配置 带空格.json");
  await writeFile(
    path,
    JSON.stringify({ rpc_port: port, listen_port: p2p, chain_id: "synthetic" }),
  );
  const node = {
    id: "one",
    executable: process.execPath,
    configPath: path,
    rpc: `http://127.0.0.1:${port}`,
    chainID: "synthetic",
    logsDirectory: stage,
  };
  const children = [];
  let online = false;
  const server = createServer((_req, res) =>
    res.end(
      JSON.stringify({
        id: 1,
        result: online ? { chain_id: "synthetic" } : {},
      }),
    ),
  );
  const manager = new Processes({
    managed: true,
    execute: async () => {},
    inputFactory: async () => undefined,
    spawnProcess: (_exe, args, options) => {
      assert(args.includes("-managed"));
      assert.equal(options.shell, false);
      const child = new EventEmitter();
      child.pid = 100 + children.length;
      child.stderr = new PassThrough();
      child.stdin = new PassThrough();
      child.kill = () => assert.fail("managed nodes must never be killed");
      child.stdin.on("finish", () => {
        server.closeAllConnections();
        server.close(() => child.emit("exit", 0, null));
      });
      children.push(child);
      server.listen(port, "127.0.0.1", () => child.emit("spawn"));
      return child;
    },
  });
  try {
    const start = manager.start(node);
    assert.equal(manager.status(node).state, "starting");
    await assert.rejects(manager.start(node), /正在启动/);
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(manager.status(node).state, "starting");
    online = true;
    assert.equal((await start).state, "running");
    const restart = manager.restart(node);
    await assert.rejects(manager.restart(node), /正在操作/);
    await assert.rejects(manager.start(node), /正在启动/);
    assert.equal((await restart).state, "running");
    assert(children[0].stdin.writableEnded);
    assert.equal(children.length, 2);
    children[1].emit("exit", 0, null);
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    assert.equal(manager.status(node).state, "failed");
    assert.match(manager.status(node).error, /意外退出/);
    assert.equal(manager.status({ ...node, id: "two" }).state, "stopped");
    await assert.rejects(
      manager.start({ ...node, id: "two", configPath: join(stage, "missing") }),
    );
    assert.equal(manager.status({ ...node, id: "two" }).state, "failed");
  } finally {
    await manager.close([node]);
    server.closeAllConnections();
    server.close();
  }
});
