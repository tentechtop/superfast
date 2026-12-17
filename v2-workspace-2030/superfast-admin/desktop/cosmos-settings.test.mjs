import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, unlink, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import test from "node:test";
import { NodeManager } from "./cosmos/manager.mjs";
import { inspectExistingNode } from "./cosmos/import.mjs";
import {
  findNodeDirectories,
  validateBundle,
  sha256,
  allocatePorts,
} from "./cosmos/setup.mjs";
const defaults = { comet: 26657, p2p: 26656, grpc: 9090, evm: 8545 };
async function stage() {
  return mkdtemp(
    resolve("../superfast-node/tmp/superfast-stage-cosmos-manager-"),
  );
}
async function homeAt(parent, name) {
  const home = join(parent, name);
  await mkdir(join(home, "config"), { recursive: true });
  await writeFile(
    join(home, "config/genesis.json"),
    JSON.stringify({ chain_id: "superfast-local-123" }),
  );
  const ports = await allocatePorts();
  await writeFile(
    join(home, "config/config.toml"),
    `[rpc]\nladdr = "tcp://127.0.0.1:${ports.comet}"\n[p2p]\nladdr = "tcp://127.0.0.1:${ports.p2p}"\n`,
  );
  await writeFile(
    join(home, "config/app.toml"),
    `[grpc]\naddress = "127.0.0.1:${ports.grpc}"\n[json-rpc]\naddress = "127.0.0.1:${ports.evm}"\n`,
  );
  return home;
}
test("import resolves config, root and parent folders without touching node identities or requiring preselected root", async () => {
  const parent = await stage();
  const a = await homeAt(parent, "a");
  assert.equal((await findNodeDirectories(join(a, "config")))[0].home, a);
  assert.equal((await findNodeDirectories(parent))[0].home, a);
  await homeAt(parent, "b");
  assert.equal((await findNodeDirectories(parent)).length, 2);
  const empty = join(parent, "empty");
  await mkdir(empty);
  assert.deepEqual(await findNodeDirectories(empty), []);
});
test("legacy single-node profile loads into the multi-node registry without relocating or starting it", async () => {
  const parent = await stage(),
    home = await homeAt(parent, "legacy");
  await writeFile(
    join(parent, "cosmos-profile.json"),
    JSON.stringify({ home, ports: defaults }),
  );
  const m = new NodeManager({ executable: "unused", dataDirectory: parent });
  await m.load();
  assert.equal(m.profile.nodes.length, 1);
  assert.equal(m.profile.nodes[0].home, home);
  assert.equal(m.controllers.size, 0);
  assert.equal(JSON.parse(await readFile(m.file, "utf8")).schema, undefined);
});
test("manager persists independent port sets and prevents running-node changes and cross-node collisions", async () => {
  const parent = await stage(),
    a = await homeAt(parent, "a"),
    b = await homeAt(parent, "b");
  const m = new NodeManager({
    executable: "unused",
    dataDirectory: parent,
    createController: () => ({
      owned: false,
      async status() {
        return { owned: this.owned };
      },
      async start() {
        this.owned = true;
      },
      async stop() {
        this.owned = false;
      },
    }),
  });
  await m.importHomes([a, b]);
  assert.equal(m.profile.nodes.length, 2);
  assert.equal(
    new Set(m.profile.nodes.flatMap((n) => Object.values(n.ports))).size,
    8,
  );
  const [first, second] = m.profile.nodes;
  await assert.rejects(
    m.savePorts(first.id, { ...first.ports, evm: second.ports.evm }),
    /另一个节点/,
  );
  await m.action(first.id, "start");
  await assert.rejects(m.savePorts(first.id, first.ports), /停止/);
  await m.stopAll();
  await m.savePorts(first.id, first.ports);
  assert.equal(await m.importHomes([a]), 0);
  const reopened = new NodeManager({
    executable: "unused",
    dataDirectory: parent,
  });
  await reopened.load();
  assert.deepEqual(reopened.profile.nodes, m.profile.nodes);
});
test("REST is opt-in per node, validates collisions, persists, and reaches the node controller", async () => {
  const parent = await stage(),
    a = await homeAt(parent, "rest-a"),
    b = await homeAt(parent, "rest-b");
  let lastStart;
  const m = new NodeManager({
    executable: "unused",
    dataDirectory: parent,
    createController: () => ({
      owned: false,
      async status() {
        return { owned: this.owned };
      },
      async start(...args) {
        lastStart = args;
        this.owned = true;
      },
      async stop() {
        this.owned = false;
      },
    }),
  });
  await m.importHomes([a, b]);
  const [first, second] = m.profile.nodes;
  assert.deepEqual((await m.snapshot()).nodes[0].rest, {
    enabled: false,
    port: 1317,
  });
  const restPort = (await allocatePorts(m.reserved())).evm;
  await assert.rejects(
    m.savePorts(first.id, first.ports, {
      enabled: true,
      port: first.ports.grpc,
    }),
    /REST.*重复/,
  );
  await assert.rejects(
    m.savePorts(first.id, first.ports, { enabled: "true", port: restPort }),
    /REST 设置无效/,
  );
  await m.savePorts(first.id, first.ports, { enabled: true, port: restPort });
  assert.ok(m.reserved().has(restPort));
  await assert.rejects(
    m.savePorts(second.id, second.ports, { enabled: true, port: restPort }),
    /另一个节点/,
  );
  await assert.rejects(
    m.savePorts(second.id, { ...second.ports, evm: restPort }),
    /另一个节点/,
  );
  await m.action(first.id, "start");
  assert.deepEqual(lastStart[3], { enabled: true, port: restPort });
  await assert.rejects(
    m.savePorts(first.id, first.ports, { enabled: false, port: restPort }),
    /停止/,
  );
  await m.action(first.id, "stop");
  const reopened = new NodeManager({
    executable: "unused",
    dataDirectory: parent,
  });
  await reopened.load();
  assert.deepEqual(reopened.node(first.id).rest, {
    enabled: true,
    port: restPort,
  });
  assert.deepEqual((await reopened.snapshot()).nodes[1].rest, {
    enabled: false,
    port: 1317,
  });
  await m.savePorts(first.id, first.ports, { enabled: false, port: restPort });
  assert.equal(m.reserved().has(restPort), false);
});
test("network groups distinguish genesis files, include imported nodes, and scope batch actions", async () => {
  const parent = await stage();
  const homes = await Promise.all([
    homeAt(parent, "group-a"),
    homeAt(parent, "group-b"),
    homeAt(parent, "group-c"),
  ]);
  const otherGenesis = JSON.stringify({
    chain_id: "superfast-local-123",
    app_hash: "other",
  });
  await writeFile(join(homes[2], "config/genesis.json"), otherGenesis);
  const started = [],
    stopped = [];
  const m = new NodeManager({
    executable: "unused",
    dataDirectory: parent,
    createController: () => ({
      owned: false,
      home: "",
      async status() {
        return { owned: this.owned };
      },
      async start(home, _ports, _logs, _rest, identity) {
        this.home = home;
        this.activeNetwork = identity;
        this.owned = true;
        started.push(home);
      },
      async stop() {
        this.owned = false;
        this.activeNetwork = undefined;
        stopped.push(this.home);
      },
    }),
  });
  await m.importHomes(homes);
  const groups = (await m.snapshot()).nodeGroups;
  assert.equal(
    groups.length,
    2,
    "same chain ID with different genesis must stay separate",
  );
  assert.equal(groups[0].nodeIds.length, 2);
  assert.equal(groups[1].nodeIds.length, 1);
  assert.equal(groups[0].kind, "本地开发网");
  await m.startNodeGroup(groups[0]);
  assert.deepEqual(started, homes.slice(0, 2));
  const original = await readFile(join(homes[0], "config/genesis.json"));
  await writeFile(join(homes[0], "config/genesis.json"), otherGenesis);
  assert.ok((await m.snapshot()).nodeGroups.some((g) => !g.verified && g.nodeIds.includes(m.profile.nodes[0].id)));
  await assert.rejects(m.stopNodeGroup(groups[0]), /归属已发生变化/);
  assert.equal(stopped.length, 0);
  await writeFile(join(homes[0], "config/genesis.json"), original);
  await m.stopNodeGroup(groups[0]);
  assert.deepEqual(stopped.sort(), homes.slice(0, 2).sort());
  assert.equal(m.controller(m.profile.nodes[2].id).owned, false);
  await writeFile(
    join(homes[2], "config/genesis.json"),
    await readFile(join(homes[0], "config/genesis.json")),
  );
  await assert.rejects(m.startNodeGroup(groups[0]), /归属已发生变化/);
  assert.equal(started.length, 2, "stale scope must not start any node");
  await unlink(join(homes[2], "config/genesis.json"));
  const unknown = (await m.snapshot()).nodeGroups.find((g) => !g.verified);
  assert.equal(unknown.nodeIds.length, 1);
  await assert.rejects(m.startNodeGroup(unknown), /范围无效/);
});
test("batch start rolls back only newly started children and preserves a previously running node", async () => {
  const parent = await stage();
  let count = 0;
  const m = new NodeManager({
    executable: "unused",
    dataDirectory: parent,
    createController: () => {
      const index = count++;
      return {
        owned: false,
        async status() {
          return { owned: this.owned };
        },
        async start() {
          if (index === 2) throw new Error("端口被占用");
          this.owned = true;
        },
        async stop() {
          this.owned = false;
        },
      };
    },
  });
  const homes = [];
  for (let i = 0; i < 3; i++) homes.push(await homeAt(parent, "node" + i));
  await m.importHomes(homes);
  const [a, b, c] = m.profile.nodes;
  await m.action(a.id, "start");
  await assert.rejects(m.startAll(), /本次已启动/);
  assert.equal(m.controller(a.id).owned, true);
  assert.equal(m.controller(b.id).owned, false);
  assert.equal(m.controller(c.id).owned, false);
  await m.stopAll();
});
test("network configuration is public, preserves exact genesis text and rejects remote peers or altered bytes", () => {
  const genesis =
    '{"chain_id":"superfast-local-123","amount":"999999999999999999999999999"}';
  const bundle = {
    format: "superfast-cosmos-network/v1",
    name: "网络",
    chainId: "superfast-local-123",
    genesis,
    genesisSHA256: sha256(genesis),
    peers: ["a".repeat(40) + "@127.0.0.1:26656"],
  };
  assert.equal(validateBundle(bundle).genesis, genesis);
  assert.throws(
    () => validateBundle({ ...bundle, genesis: genesis + " " }),
    /校验/,
  );
  assert.throws(
    () =>
      validateBundle({
        ...bundle,
        peers: ["a".repeat(40) + "@example.com:26656"],
      }),
    /本机/,
  );
  assert.equal(
    Object.hasOwn(
      validateBundle({ ...bundle, password: "not-exported" }),
      "password",
    ),
    false,
  );
});

test("external directory import preserves configured ports and data; rename/remove affect registry only", async () => {
  const parent = await stage(),
    home = await homeAt(parent, "external");
  const before = await Promise.all(
    ["config.toml", "app.toml", "genesis.json"].map((f) =>
      readFile(join(home, "config", f), "utf8"),
    ),
  );
  const info = await inspectExistingNode(home);
  const m = new NodeManager({ executable: "unused", dataDirectory: parent });
  await m.importHomes([home]);
  const node = m.profile.nodes[0];
  assert.deepEqual(node.ports, info.ports);
  assert.equal(m.controllers.size, 0, "import must not start or poll a node");
  await m.renameNode(node.id, "手动创建的节点");
  assert.equal(m.node(node.id).name, "手动创建的节点");
  await assert.rejects(m.renameNode(node.id, ""), /名称/);
  const changed = { ...node.ports, p2p: (await allocatePorts()).p2p };
  await m.savePorts(node.id, changed);
  assert.deepEqual(m.node(node.id).ports, changed);
  await m.removeNode(node.id);
  assert.equal(m.profile.nodes.length, 0);
  assert.deepEqual(
    await Promise.all(
      ["config.toml", "app.toml", "genesis.json"].map((f) =>
        readFile(join(home, "config", f), "utf8"),
      ),
    ),
    before,
  );
  assert.equal(await m.importHomes([home]), 1);
  assert.deepEqual(m.profile.nodes[0].ports, info.ports);
});
test("import preserves conflicting original ports so they can be resolved explicitly, and restores public metadata", async () => {
  const parent = await stage(),
    a = await homeAt(parent, "one"),
    b = await homeAt(parent, "two");
  await writeFile(
    join(parent, "panel-network.json"),
    JSON.stringify({
      nodes: [a, b].map((home) => ({
        home,
        chainId: "superfast-local-123",
        ports: defaults,
        peerId: "a".repeat(40),
        password: "must-not-copy",
      })),
    }),
  );
  const m = new NodeManager({ executable: "unused", dataDirectory: parent });
  await m.importHomes([a, b]);
  assert.deepEqual(
    m.profile.nodes.map((n) => n.ports),
    [defaults, defaults],
  );
  assert.ok(
    m.profile.nodes.every(
      (n) => n.peerId === "a".repeat(40) && !Object.hasOwn(n, "password"),
    ),
  );
});
test("external running nodes are observed but never stopped, restarted or included in batch startup", async () => {
  const parent = await stage(),
    home = await homeAt(parent, "external");
  let starts = 0,
    stops = 0;
  const m = new NodeManager({
    executable: "unused",
    dataDirectory: parent,
    createController: () => ({
      owned: false,
      async status() {
        return { external: true, owned: false, chain: "superfast-local-123" };
      },
      async start() {
        starts++;
      },
      async stop() {
        stops++;
      },
    }),
  });
  await m.importHomes([home]);
  const id = m.profile.nodes[0].id;
  await assert.rejects(m.action(id, "start"), /外部/);
  await assert.rejects(m.action(id, "stop"), /外部/);
  await assert.rejects(m.action(id, "restart"), /停止/);
  await assert.rejects(m.savePorts(id, m.node(id).ports), /外部/);
  await m.startAll();
  await m.stopAll();
  assert.equal(starts, 0);
  assert.equal(stops, 0);
  assert.equal((await m.snapshot()).nodes[0].external, true);
  await m.removeNode(id);
  assert.equal(stops, 0);
});
