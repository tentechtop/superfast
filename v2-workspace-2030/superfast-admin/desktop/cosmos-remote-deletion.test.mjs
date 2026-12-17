import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { resolve } from "node:path";
import { RemoteManager } from "./cosmos/remote.mjs";
async function fixture() {
  const dataDirectory = await mkdtemp(
    resolve("../superfast-node/tmp/superfast-stage-cosmos-remote-delete-"),
  );
  const c = {
    id: "a".repeat(64),
    serverId: "s",
    name: "test-node",
    token: "temporary-token",
    volume: "superfast-temporary-token",
    phase: "empty",
  };
  const runtime = {
    container: true,
    volume: true,
    shared: false,
    failVolume: false,
    calls: [],
  };
  const run = async (_session, args) => {
    runtime.calls.push(args);
    if (args[0] === "inspect")
      return JSON.stringify({
        Id: c.id,
        Config: { Labels: { "network.superfast.panel": c.token } },
        Mounts: [{ Type: "volume", Name: c.volume, Destination: "/data" }],
        State: { Status: "created" },
      });
    if (args[0] === "ps") {
      if (args.includes("{{json .}}")) return "";
      return runtime.container
        ? c.id + (runtime.shared ? "\n" + "b".repeat(64) : "")
        : "";
    }
    if (args[0] === "volume" && args[1] === "inspect")
      return JSON.stringify({
        Driver: "local",
        Options: null,
        CreatedAt: "fixture-volume-created",
      });
    if (args[0] === "volume" && args[1] === "ls")
      return runtime.volume ? c.volume : "";
    if (args[0] === "stop") return c.id;
    if (args[0] === "rm") {
      assert.equal(args[1], c.id);
      runtime.container = false;
      return c.id;
    }
    if (args[0] === "volume" && args[1] === "rm") {
      assert.equal(args[2], c.volume);
      if (runtime.failVolume) throw new Error("simulated volume busy");
      runtime.volume = false;
      return c.volume;
    }
    throw new Error("unexpected fixed command " + args[0]);
  };
  const m = new RemoteManager({ dataDirectory, run });
  m.profile = {
    schema: 1,
    servers: [{ id: "s", host: "192.0.2.1", os: "linux" }],
    containers: [c],
  };
  m.sessions.set("s", {});
  await m.save(m.profile);
  return { m, c, runtime };
}
test("remote deletion refuses shared volumes and never clears foreign containers", async () => {
  const f = await fixture();
  f.runtime.shared = true;
  await assert.rejects(
    f.m.deleteContainer({ id: f.c.id, mode: "data", name: f.c.name }),
    /共用/,
  );
  assert.equal(
    f.runtime.calls.some((a) => a[0] === "stop" || a[0] === "rm"),
    false,
  );
  assert.equal(f.runtime.volume, true);
  await assert.rejects(
    f.m.deleteContainer({ id: "b".repeat(64), mode: "data", name: "foreign" }),
    /容器/,
  );
});
test("remote record removal performs no SSH command and keeps remote resources", async () => {
  const f = await fixture();
  f.m.sessions.clear();
  await f.m.deleteContainer({ id: f.c.id, mode: "record" });
  assert.deepEqual(f.runtime.calls, []);
  assert.equal(f.runtime.container, true);
  assert.equal(f.m.profile.containers.length, 0);
});
test("remote partial deletion stays visible and retries only the original dedicated volume", async () => {
  const f = await fixture();
  f.runtime.failVolume = true;
  await assert.rejects(
    f.m.deleteContainer({ id: f.c.id, mode: "data", name: f.c.name }),
    /删除未完成/,
  );
  assert.equal(f.runtime.container, false);
  assert.equal(f.runtime.volume, true);
  assert.equal(f.m.container(f.c.id).deletion.stage, "container-removed");
  assert.equal((await f.m.inventory("s"))[0].state, "missing");
  f.runtime.failVolume = false;
  await f.m.deleteContainer({ id: f.c.id, mode: "data", name: f.c.name });
  assert.equal(f.runtime.volume, false);
  assert.equal(f.m.profile.containers.length, 0);
  assert.equal(f.m.profile.servers.length, 1);
  assert.equal(f.runtime.calls.filter((a) => a[0] === "rm").length, 1);
});
