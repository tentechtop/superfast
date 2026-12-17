// Extract only. Never execute Setup, Portable, Electron or an uninstaller.
import assert from "node:assert/strict";
import { readFile, writeFile, mkdir, readdir, stat } from "node:fs/promises";
import { resolve, join, relative, sep } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { extractFile, listPackage } from "@electron/asar";
import {
  programFilesManifest,
  installManifest,
} from "./nsis-program-files.mjs";

const [outputArg, inspectionArg] = process.argv.slice(2);
assert(
  outputArg && inspectionArg,
  "Usage: node tools/verify-desktop-packages.mjs <output> <new inspection directory>",
);
const output = resolve(outputArg),
  inspection = resolve(inspectionArg);
const pkg = JSON.parse(await readFile("package.json", "utf8"));
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const hashFile = async (path) => hash(await readFile(path));
const seven = resolve("node_modules/electron-winstaller/vendor/7z-x64.exe");
await mkdir(inspection); // refuse reuse of a prior extraction
const payloadManifest = await programFilesManifest(
  join(output, "win-unpacked"),
  ["resources\\elevate.exe"],
);
assert.equal(
  await readFile("build/program-files.nsh", "utf8"),
  payloadManifest.source,
);
assert.equal(
  await readFile("build/program-install.nsh", "utf8"),
  installManifest(payloadManifest),
);
const source = [];
for (const directory of ["desktop", "server", "dist", "shared"]) {
  for (const entry of await readdir(directory, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (
      entry.isFile() &&
      !resolve(entry.parentPath, entry.name).startsWith(
        resolve("desktop/cosmos") + sep,
      ) &&
      !/\.test\.mjs$/.test(entry.name) &&
      (directory !== "shared" || entry.name.endsWith(".mjs"))
    )
      source.push(relative(resolve("."), join(entry.parentPath, entry.name)));
  }
}
const artifacts = [];
for (const kind of ["Setup", "Portable"]) {
  const file = join(output, `superfast-Node-${pkg.version}-${kind}-x64.exe`);
  const scratch = join(inspection, kind),
    payload = join(scratch, "payload");
  await mkdir(payload, { recursive: true });
  execFileSync(
    seven,
    ["e", file, `-o${scratch}`, "$PLUGINSDIR\\app-64.7z", "-bso0", "-y"],
    { windowsHide: true },
  );
  execFileSync(
    seven,
    ["x", join(scratch, "app-64.7z"), `-o${payload}`, "-bso0", "-y"],
    { windowsHide: true },
  );
  const manifest = await programFilesManifest(payload);
  assert.deepEqual(manifest.files, payloadManifest.files);
  for (const path of manifest.files)
    assert.equal(
      await hashFile(join(payload, path)),
      await hashFile(join(output, "win-unpacked", path)),
      path,
    );
  const asar = join(payload, "resources", "app.asar");
  assert.equal(
    JSON.parse(extractFile(asar, "package.json")).version,
    pkg.version,
  );
  for (const path of source)
    assert.equal(hash(extractFile(asar, path)), await hashFile(path), path);
  const names = listPackage(asar).map((path) =>
    path.replaceAll("\\", "/").replace(/^\/+/, ""),
  );
  assert(
    !names.some((path) =>
      /(^|\/)(data|wallets|profiles|\.local|tmp|\.git)(\/|$)|(^|\/)(nodes|settings|bootstrap-networks)\.json$|\.test\.mjs$/.test(
        path,
      ),
    ),
  );
  const dependencies = {};
  for (const [name, version] of Object.entries(pkg.dependencies)) {
    const path = join("node_modules", name, "package.json");
    const dependency = JSON.parse(extractFile(asar, path));
    assert.equal(dependency.version, version);
    dependencies[name] = version;
  }
  assert(
    !names.some((path) =>
      /^node_modules\/(electron|vite|vitest|typescript)\//.test(path),
    ),
  );
  const core = join(payload, "resources", "runtime", "superfast-node.exe");
  const coreSHA256 = await hashFile(core);
  const info = JSON.parse(
    await readFile(join(payload, "resources/runtime/build-info.json"), "utf8"),
  );
  assert.equal(info.sha256, coreSHA256);
  assert.equal(
    (
      await readFile(
        join(payload, "resources/network/default-network.json"),
        "utf8",
      )
    ).trim(),
    '{"ready":false}',
  );
  artifacts.push({
    kind,
    path: file,
    bytes: (await stat(file)).size,
    sha256: await hashFile(file),
    asarSHA256: await hashFile(asar),
    coreSHA256,
    payloadFiles: manifest.files.length,
    sourceFilesCompared: source.length,
    dependencies,
    defaultNetworkUnconfigured: true,
    noRuntimeDataIncluded: true,
  });
}
assert.equal(artifacts[0].asarSHA256, artifacts[1].asarSHA256);
assert.equal(artifacts[0].coreSHA256, artifacts[1].coreSHA256);
const report = {
  version: pkg.version,
  checkedAt: new Date().toISOString(),
  unsignedPreview: true,
  installedApplicationExecuted: false,
  manifestMatchesPayload: true,
  artifacts,
};
await writeFile(
  join(inspection, "package-inspection.json"),
  JSON.stringify(report, null, 2) + "\n",
);
await writeFile(
  join(output, "SHA256SUMS.txt"),
  artifacts
    .map((a) => `${a.sha256}  ${a.path.slice(output.length + 1)}`)
    .join("\n") + "\n",
);
console.log(JSON.stringify(report, null, 2));
