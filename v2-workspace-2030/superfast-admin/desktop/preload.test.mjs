import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

test("desktop bridge removes IPC error wrappers and preserves successful results and arguments", async () => {
  let bridge;
  let failure = new Error(
    "Error invoking remote method 'desktop:run-node': Error: 网络尚未开放，配置完成后即可运行节点。",
  );
  const calls = [];
  const source = await readFile(
    new URL("./preload.cjs", import.meta.url),
    "utf8",
  );
  runInNewContext(source, {
    require: (name) => {
      assert.equal(name, "electron");
      return {
        contextBridge: {
          exposeInMainWorld(name, value) {
            assert.equal(name, "superfastDesktop");
            bridge = value;
          },
        },
        ipcRenderer: {
          async invoke(...args) {
            calls.push(args);
            if (failure) throw failure;
            return { ok: true };
          },
        },
      };
    },
  });
  await assert.rejects(
    bridge.runNode(),
    (error) => error.message === "网络尚未开放，配置完成后即可运行节点。",
  );
  failure = new Error("端口已被其他程序占用");
  await assert.rejects(
    bridge.checkConfig("one"),
    (error) => error.message === "端口已被其他程序占用",
  );
  failure = undefined;
  assert.deepEqual(await bridge.checkConfig("two"), { ok: true });
  assert.deepEqual(calls, [
    ["desktop:run-node"],
    ["desktop:check-config", "one"],
    ["desktop:check-config", "two"],
  ]);
});
