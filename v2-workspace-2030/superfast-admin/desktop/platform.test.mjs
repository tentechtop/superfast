import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { runtimeExecutable, defaultPreferences } from "./platform.mjs";
import { buildTarget } from "../tools/build-target.mjs";
import { configureLogin, loginDesktopEntry } from "./login.mjs";
import { resolveDataPaths } from "./data-paths.mjs";

test("Windows and Linux architectures select their own runtime without weakening an unknown target", () => {
  assert.equal(runtimeExecutable("win32"), "superfast-node.exe");
  assert.equal(runtimeExecutable("linux"), "superfast-node");
  assert.throws(() => runtimeExecutable("android"));
  assert.equal(buildTarget("linux", "x64").goarch, "amd64");
  assert.equal(buildTarget("linux", "arm64").directory, "linux-arm64/runtime");
  assert.throws(() => buildTarget("windows", "arm64"));
  assert.equal(defaultPreferences("linux").closeToTray, false);
  assert.equal(defaultPreferences("win32").closeToTray, true);
  const outer = resolve("portable/节点面板.AppImage");
  assert.equal(
    resolveDataPaths({
      packaged: true,
      executable: resolve("temporary/bin/app"),
      appImageExecutable: outer,
    }).dataDirectory,
    resolve("portable/data"),
  );
});

test("Linux login entry escapes its fixed executable and toggles only this application's file", async () => {
  const root = await mkdtemp(
    resolve("../superfast-node/tmp/superfast-stage-linux-login-"),
  );
  const executable = resolve(root, '程序 %value $name`quote"\\app');
  const content = loginDesktopEntry(executable);
  assert(content.includes("%%value"));
  assert.throws(() => loginDesktopEntry("/tmp/app\nExec=evil"));
  assert.throws(() => loginDesktopEntry("relative"));
  const options = {
    platform: "linux",
    enabled: true,
    executable,
    environment: { XDG_CONFIG_HOME: root },
  };
  await configureLogin({}, options);
  const path = join(root, "autostart/network.superfast.node.desktop");
  assert.equal(await readFile(path, "utf8"), content);
  await configureLogin({}, { ...options, enabled: false });
  assert.deepEqual(await readdir(join(root, "autostart")), []);
  await configureLogin({}, { ...options, enabled: false });
  let windows;
  await configureLogin(
    { setLoginItemSettings: (v) => (windows = v) },
    { ...options, platform: "win32" },
  );
  assert.deepEqual(windows, { openAtLogin: true, path: executable });
});
