import assert from "node:assert/strict";
import { readFile, writeFile, mkdir, readdir, stat } from "node:fs/promises";
import { resolve, join, basename, relative, sep } from "node:path";
import { createHash } from "node:crypto";
import { t, x } from "tar";
import { extractFile, listPackage } from "@electron/asar";
import { programFilesManifest } from "./nsis-program-files.mjs";

const [out, scratch] = process.argv.slice(2);
assert(
  out && scratch,
  "Usage: verify-linux-packages.mjs <output> <new inspection directory>",
);
const output = resolve(out),
  inspection = resolve(scratch);
await mkdir(inspection);
const pkg = JSON.parse(await readFile("package.json", "utf8"));
const hash = (value) => createHash("sha256").update(value).digest("hex");
const hashFile = async (path) => hash(await readFile(path));
const sources = [];
for (const directory of ["desktop", "server", "dist", "shared"])
  for (const item of await readdir(directory, {
    recursive: true,
    withFileTypes: true,
  }))
    if (
      item.isFile() &&
      !resolve(item.parentPath, item.name).startsWith(
        resolve("desktop/cosmos") + sep,
      ) &&
      !/\.test\.mjs$/.test(item.name) &&
      (directory !== "shared" || item.name.endsWith(".mjs"))
    )
      sources.push(relative(resolve("."), join(item.parentPath, item.name)));
const artifacts = [];
for (const name of await readdir(output)) {
  if (!name.endsWith(".tar.gz")) continue;
  const arch = name.includes("-arm64.") ? "arm64" : "x64";
  assert.equal(name, `superfast-Node-${pkg.version}-Linux-${arch}.tar.gz`);
  const file = join(output, name),
    prefix = basename(name, ".tar.gz"),
    modes = new Map();
  await t({
    file,
    strict: true,
    onentry(entry) {
      assert(
        !entry.path.startsWith("/") &&
          !entry.path.includes("\\") &&
          !entry.path.split("/").includes(".."),
      );
      assert(["File", "Directory"].includes(entry.type));
      assert.equal(entry.mode & 0o7000, 0, "No setuid/setgid/sticky payloads");
      modes.set(entry.path.replace(/\/$/, ""), entry.mode);
    },
  });
  for (const executable of [
    "superfast-node-desktop",
    "chrome_crashpad_handler",
    "resources/runtime/superfast-node",
  ])
    assert.equal(
      modes.get(`${prefix}/${executable}`) & 0o111,
      0o111,
      executable,
    );
  const destination = join(inspection, arch);
  await mkdir(destination);
  await x({ file, cwd: destination, strict: true });
  const payload = join(destination, prefix),
    unpacked = join(
      output,
      arch === "arm64" ? "linux-arm64-unpacked" : "linux-unpacked",
    );
  const manifest = await programFilesManifest(payload);
  assert.deepEqual(
    manifest.files,
    (await programFilesManifest(unpacked)).files,
  );
  for (const path of manifest.files)
    assert.equal(
      await hashFile(join(payload, path)),
      await hashFile(join(unpacked, path)),
      path,
    );
  const core = await readFile(
    join(payload, "resources/runtime/superfast-node"),
  );
  const app = await readFile(join(payload, "superfast-node-desktop"));
  for (const bytes of [core, app]) {
    assert.equal(bytes.subarray(0, 4).toString("hex"), "7f454c46");
    assert.equal(bytes.readUInt16LE(18), arch === "x64" ? 62 : 183);
  }
  const asar = join(payload, "resources/app.asar");
  assert.equal(
    JSON.parse(extractFile(asar, "package.json")).version,
    pkg.version,
  );
  for (const path of sources)
    assert.equal(hash(extractFile(asar, path)), await hashFile(path), path);
  const names = listPackage(asar).map((s) =>
    s.replaceAll("\\", "/").replace(/^\/+/, ""),
  );
  assert(
    !names.some((s) =>
      /(^|\/)(data|wallets|profiles|\.local|tmp|\.git)(\/|$)|\.test\.mjs$/.test(
        s,
      ),
    ),
  );
  const dependencies = {};
  for (const [name, version] of Object.entries(pkg.dependencies)) {
    assert.equal(
      JSON.parse(extractFile(asar, join("node_modules", name, "package.json")))
        .version,
      version,
    );
    dependencies[name] = version;
  }
  const info = JSON.parse(
    await readFile(join(payload, "resources/runtime/build-info.json"), "utf8"),
  );
  assert.equal(info.sha256, hash(core));
  assert.equal(info.platform, `linux/${arch === "x64" ? "amd64" : "arm64"}`);
  assert.equal(
    await hashFile(join(payload, "resources/network/default-network.json")),
    await hashFile(".local/desktop/network/default-network.json"),
  );
  artifacts.push({
    arch,
    path: file,
    bytes: (await stat(file)).size,
    sha256: await hashFile(file),
    coreSHA256: hash(core),
    asarSHA256: await hashFile(asar),
    payloadFiles: manifest.files.length,
    executablePermissionsVerified: true,
    sourceFilesCompared: sources.length,
    dependencies,
    noRuntimeDataIncluded: true,
  });
}
assert(artifacts.length > 0);
const report = {
  version: pkg.version,
  platform: "linux",
  checkedAt: new Date().toISOString(),
  actualDesktopStartupVerified: false,
  artifacts,
};
await writeFile(
  join(inspection, "package-inspection.json"),
  JSON.stringify(report, null, 2) + "\n",
);
await writeFile(
  join(output, "SHA256SUMS.txt"),
  artifacts.map((a) => `${a.sha256}  ${basename(a.path)}`).join("\n") + "\n",
);
console.log(JSON.stringify(report, null, 2));
