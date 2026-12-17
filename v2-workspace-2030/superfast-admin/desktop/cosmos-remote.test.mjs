import assert from "node:assert/strict";
import test from "node:test";
import { EventEmitter } from "node:events";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import ssh2 from "ssh2";
const { Client, Server } = ssh2;
import {
  connectSSH,
  dockerCommand,
  execDocker,
  serverInput,
} from "./cosmos/ssh.mjs";
import { RemoteManager, remotePeers } from "./cosmos/remote.mjs";

test("SSH pins host identity before password authentication and executes bounded fixed commands", async (t) => {
  const key = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  }).privateKey.export({ type: "pkcs1", format: "pem" });
  const password = randomBytes(24).toString("hex");
  let authenticated = 0,
    confirmed = 0;
  const clients = new Set();
  const server = new Server({ hostKeys: [key] }, (client) => {
    clients.add(client);
    client.on("error", () => {});
    client.on("close", () => clients.delete(client));
    client.on("authentication", (ctx) => {
      if (
        ctx.method === "password" &&
        ctx.username === "test" &&
        ctx.password === password
      ) {
        authenticated++;
        ctx.accept();
      } else ctx.reject();
    });
    client.on("ready", () =>
      client.on("session", (accept) =>
        accept().on("exec", (accept, _, info) => {
          const channel = accept();
          if (
            info.command ===
            dockerCommand("linux", ["info", "--format", "{{json .}}"])
          ) {
            channel.write(
              JSON.stringify({ OSType: "linux", Architecture: "x86_64" }),
            );
            channel.exit(0);
            channel.end();
          } else if (
            info.command === dockerCommand("linux", ["logs", "test"])
          ) {
            channel.stderr.write("stderr node log");
            channel.exit(0);
            channel.end();
          } else if (info.command === dockerCommand("linux", ["hang"])) {
          } else {
            channel.exit(1);
            channel.end();
          }
        }),
      ),
    );
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(async () => {
    for (const c of clients) c.end();
    await new Promise((r) => server.close(r));
  });
  const input = {
    name: "fixture",
    host: "127.0.0.1",
    port: server.address().port,
    username: "test",
    os: "linux",
  };
  const first = await connectSSH(Client, input, password, async () => {
    confirmed++;
    return true;
  });
  t.after(() => first.client.end());
  const session = { client: first.client, os: "linux" };
  assert.equal(
    JSON.parse(await execDocker(session, ["info", "--format", "{{json .}}"]))
      .OSType,
    "linux",
  );
  assert.equal(
    await execDocker(session, ["logs", "test"], { captureStderr: true }),
    "stderr node log",
  );
  await assert.rejects(execDocker(session, ["hang"], { timeout: 30 }), /超时/);
  await assert.rejects(
    connectSSH(
      Client,
      { ...input, fingerprint: "SHA256:wrong" },
      password,
      () => true,
    ),
    /指纹/,
  );
  assert.equal(authenticated, 1);
  assert.equal(confirmed, 1);
  const parent = await mkdtemp(
    resolve("../superfast-node/tmp/superfast-stage-cosmos-ssh-"),
  );
  const manager = new RemoteManager({
    dataDirectory: parent,
    Client,
    confirmHost: () => true,
    encrypt: () => "opaque-encrypted-by-platform",
    decrypt: () => password,
  });
  const request = { ...input, password, remember: true };
  await manager.addServer(request);
  t.after(() => manager.close());
  assert.equal(request.password, "");
  assert.equal(
    JSON.stringify(manager.snapshot()).includes("opaque-encrypted"),
    false,
  );
  assert.equal(
    (await readFile(manager.file, "utf8")).includes(password),
    false,
  );
  assert.equal(manager.snapshot().servers[0].connected, true);
  manager.close();
  const reopened = new RemoteManager({ dataDirectory: parent });
  await reopened.load();
  assert.equal(reopened.snapshot().servers[0].connected, false);
});
test("Linux and Windows commands quote arguments; input rejects invalid server fields and unreachable loopback peers", () => {
  const args = [
    "cp",
    "/home/test/a'b;$(x)",
    "container:/data/config/genesis.json",
  ];
  assert.ok(dockerCommand("linux", args).includes("'\\''"));
  const encoded = dockerCommand("windows", args).split(" ").at(-1),
    script = Buffer.from(encoded, "base64").toString("utf16le");
  assert.ok(script.includes("'/home/test/a''b;$(x)'"));
  assert.throws(
    () =>
      serverInput({
        name: "test",
        host: "x;evil",
        port: 22,
        os: "linux",
        username: "root",
      }),
    /IP/,
  );
  assert.throws(() => remotePeers("a".repeat(40) + "@127.0.0.1:26656"), /127/);
  assert.throws(() => remotePeers("a".repeat(40) + "@host;evil:26656"), /引导/);
  assert.equal(
    remotePeers("a".repeat(40) + "@192.168.1.10:26656"),
    "a".repeat(40) + "@192.168.1.10:26656",
  );
});
async function fixture() {
  const directory = await mkdtemp(
    resolve("../superfast-node/tmp/superfast-stage-cosmos-remote-"),
  );
  const executable = join(directory, "fixture-elf");
  await writeFile(executable, Buffer.from("7f454c46", "hex"));
  const calls = [],
    files = new Map(),
    id = "a".repeat(64),
    initId = "b".repeat(64);
  const client = Object.assign(new EventEmitter(), { end() {} });
  const server = {
    id: "server",
    name: "server",
    host: "192.0.2.1",
    port: 22,
    username: "node",
    os: "linux",
    fingerprint: "test",
  };
  let inspect;
  const run = async (_, args) => {
    calls.push(args);
    if (args[0] === "image") return "image-present";
    if (args[0] === "create") return args.includes("init") ? initId : id;
    if (args[0] === "inspect") return JSON.stringify(inspect);
    if (args[0] === "ps")
      return JSON.stringify({
        ID: id,
        Names: "node-1",
        State: "created",
        Status: "Created",
      });
    if (
      args[0] === "cp" &&
      args[1].startsWith(id + ":") &&
      args[1].endsWith("config.toml")
    )
      files.set(
        "/workspace/config.toml",
        Buffer.from('[p2p]\npersistent_peers = ""\n'),
      );
    return "";
  };
  const manager = new RemoteManager({
    dataDirectory: directory,
    linuxExecutable: executable,
    run,
    source: async () => ({
      chainId: "superfast-local-123",
      genesis: '{"chain_id":"superfast-local-123"}',
      genesisSHA256: "public-hash",
    }),
  });
  manager.profile.servers.push(server);
  manager.sessions.set(server.id, { client, os: "linux" });
  const sftp = {
    end() {},
    writeFile(file, value, callback) {
      files.set(file, Buffer.from(value));
      callback();
    },
    readFile(file, callback) {
      callback(null, files.get(file));
    },
    stat(_, callback) {
      callback(null, { size: 100 });
    },
  };
  manager.workspace = async () => ({
    sftp,
    path: "/workspace",
    commandPath: "/workspace",
  });
  await manager.reserve({ serverId: server.id, name: "node-1", port: 26656 });
  const record = manager.container(id);
  inspect = {
    Id: id,
    Config: { Labels: { "network.superfast.panel": record.token } },
    Mounts: [{ Type: "volume", Name: record.volume, Destination: "/data" }],
    State: { Status: "created" },
  };
  return {
    manager,
    calls,
    files,
    id,
    setInspect: (v) => {
      inspect = v;
    },
  };
}
test("deployment selects a reserved container, generates identity in its own volume, and never overwrites a deployed node", async () => {
  const { manager, calls, files, id } = await fixture();
  const create = calls[1];
  assert.ok(create.includes("--cap-drop"));
  assert.ok(create.includes("0.0.0.0:26656:26656"));
  assert.equal((await manager.inventory("server"))[0].deployable, true);
  await manager.deploy({
    containerId: id,
    sourceId: "source",
    peers: "c".repeat(40) + "@192.168.1.1:26656",
  });
  assert.equal(manager.container(id).phase, "deployed");
  assert.ok(calls.some((a) => a.includes("init")));
  assert.ok(calls.some((a) => a.includes("validate-genesis")));
  assert.ok([...files.keys()].every((p) => !p.includes("key")));
  assert.match(files.get("/workspace/config.toml").toString(), /192.168.1.1/);
  await assert.rejects(
    manager.deploy({
      containerId: id,
      sourceId: "source",
      peers: "c".repeat(40) + "@192.168.1.1:26656",
    }),
    /空节点容器/,
  );
  await manager.action({ id, action: "restart" });
  assert.deepEqual(calls.slice(-2), [
    ["stop", "--timeout", "-1", id],
    ["start", id],
  ]);
  assert.ok(!calls.flat().includes("--force"));
  await assert.rejects(
    manager.action({ id: "d".repeat(64), action: "stop" }),
    /选择/,
  );
});
test("changed container identity and incomplete initialization fail closed and keep persistent data", async () => {
  const a = await fixture();
  a.setInspect({ Id: a.id, Config: { Labels: {} }, Mounts: [] });
  await assert.rejects(a.manager.action({ id: a.id, action: "start" }), /身份/);
  const b = await fixture(),
    run = b.manager.run;
  b.manager.run = async (session, args) => {
    if (args[0] === "start") throw new Error("fixture init failure");
    return run(session, args);
  };
  await assert.rejects(
    b.manager.deploy({
      containerId: b.id,
      peers: "c".repeat(40) + "@192.168.1.1:26656",
    }),
    /数据保留/,
  );
  assert.equal(b.manager.container(b.id).phase, "incomplete");
  assert.ok(!b.calls.some((a) => a[0] === "volume" || a.includes("--volumes")));
});
