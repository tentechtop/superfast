import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { extractFile, listPackage } from "@electron/asar";
import { build as bundle } from "rolldown";
import { programFilesManifest } from "./nsis-program-files.mjs";

assert.equal(process.platform, "win32", "此打包入口需要 Windows");
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cosmos = resolve(root, "../super-fast-cosmos");
const release = {
  name: "superfast-cosmos-node",
  productName: "superfast Cosmos Node",
  version: "0.3.0-preview.17",
  main: "desktop/cosmos/main.mjs",
  type: "module",
  private: true,
  author: "superfast",
  description: "superfast Cosmos EVM node and Windows control panel",
};
const output = join(root, "release/cosmos", release.version, "windows-x64");
const appId = "network.superfast.cosmos.node";
const appFiles = [
  "desktop/cosmos/main.mjs",
  "desktop/cosmos/appearance-store.mjs",
  "desktop/cosmos/appearance-panel.mjs",
  "desktop/cosmos/node.mjs",
  "desktop/cosmos/logs.mjs",
  "desktop/cosmos/manager.mjs",
  "desktop/cosmos/deletion.mjs",
  "desktop/cosmos/delete-panel.mjs",
  "desktop/cosmos/import.mjs",
  "desktop/cosmos/remote.mjs",
  "desktop/cosmos/ssh.mjs",
  "desktop/cosmos/remote-panel.mjs",
  "desktop/cosmos/wallet-panel.mjs",
  "desktop/cosmos/finance-panel.mjs",
  "desktop/cosmos/setup.mjs",
  "desktop/cosmos/preload.cjs",
  "desktop/cosmos/index.html",
  "desktop/cosmos/panel.mjs",
  "desktop/cosmos/panel.css",
  "desktop/cosmos/brand.css",
  "desktop/cosmos/brand.mjs",
  "desktop/cosmos/governance-panel.mjs",
  "desktop/data-paths.mjs",
  "desktop/lifecycle.mjs",
  "desktop/policy.mjs",
  "public/brand.png",
];
const local = join(root, ".local");
const json = (value) => JSON.stringify(value, null, 2) + "\n";
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const hashFile = async (path) => sha256(await readFile(path));
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const lock = JSON.parse(
  await readFile(join(root, "package-lock.json"), "utf8"),
);
const electronVersion = lock.packages["node_modules/electron"].version;
assert.equal(electronVersion, pkg.devDependencies.electron);
const node = join(cosmos, "bin/superfastd.exe");

async function build(stage) {
  async function stageFile(source, destination) {
    const target = join(stage, destination);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(source, target);
  }
  const electron = join(root, "node_modules/electron");
  await stat(join(electron, "dist/electron.exe")).catch(() => {
    execFileSync(process.execPath, [join(electron, "install.js")], {
      cwd: root,
      stdio: "inherit",
    });
  });
  assert.equal(
    (await readFile(join(electron, "dist/version"), "utf8"))
      .trim()
      .replace(/^v/, ""),
    electronVersion,
  );
  for (const file of appFiles) {
    if (/\.(mjs|cjs)$/.test(file))
      execFileSync(process.execPath, ["--check", join(root, file)], {
        stdio: "inherit",
      });
    await stageFile(join(root, file), file);
  }
  await stageFile(join(root, "build/icon.ico"), "build/icon.ico");
  await stageFile(
    join(root, "tools/nsis-program-files.mjs"),
    "tools/nsis-program-files.mjs",
  );
  await writeFile(
    join(stage, "build/installer.nsh"),
    (await readFile(join(root, "build/installer.nsh"), "utf8")).replace(
      "Close superfast Node using Exit and safely stop nodes in its tray",
      "Close superfast Cosmos Node and wait for its nodes to stop",
    ),
  );
  execFileSync(
    "pwsh",
    ["-NoProfile", "-File", join(cosmos, "tools/build-windows.ps1")],
    { stdio: "inherit" },
  );
  const nodeVersion = execFileSync(node, ["version"], {
    encoding: "utf8",
    windowsHide: true,
  }).trim();
  assert.match(nodeVersion, /^0\.3\.0-dev$/);
  await stageFile(node, "runtime/superfastd.exe");
  const linuxNode = join(stage, "runtime/superfastd-linux");
  execFileSync(
    "go",
    [
      "build",
      "-mod=readonly",
      "-trimpath",
      "-o",
      linuxNode,
      "./cmd/superfastd",
    ],
    {
      cwd: cosmos,
      stdio: "inherit",
      windowsHide: true,
      env: {
        ...process.env,
        GOTOOLCHAIN: "go1.25.12",
        CGO_ENABLED: "0",
        GOOS: "linux",
        GOARCH: "amd64",
      },
    },
  );
  const linuxSHA256 = await hashFile(linuxNode);
  assert.equal(
    (await readFile(linuxNode)).subarray(0, 4).toString("hex"),
    "7f454c46",
  );
  // Vendor only the pinned pure-JS SSH runtime and required dependencies; no
  // optional native add-ons, examples, key fixtures or user SSH configuration.
  for (const name of [
    "ssh2",
    "asn1",
    "bcrypt-pbkdf",
    "tweetnacl",
    "safer-buffer",
  ]) {
    const source = join(root, "node_modules", name);
    const destination =
      name === "ssh2" ? "runtime/ssh2" : `runtime/ssh2/node_modules/${name}`;
    async function copyRuntime(relative = "") {
      for (const entry of await readdir(join(source, relative), {
        withFileTypes: true,
      })) {
        const child = relative ? relative + "/" + entry.name : entry.name;
        if (
          entry.isDirectory() &&
          (child === "lib" || child.startsWith("lib/"))
        )
          await copyRuntime(child);
        else if (
          entry.isFile() &&
          (/\.js$/.test(child) ||
            child === "package.json" ||
            child === "LICENSE")
        )
          await stageFile(join(source, child), destination + "/" + child);
      }
    }
    await copyRuntime();
  }
  const bundled = await bundle({
    input: join(root, "desktop/cosmos/wallet-runtime.mjs"),
    platform: "node",
    output: { file: join(stage, "runtime/wallet-runtime.mjs"), format: "esm" },
  });
  const walletRuntimeSHA256 = await hashFile(
    join(stage, "runtime/wallet-runtime.mjs"),
  );
  const walletSources = {};
  const thirdParty = new Map();
  for (const chunk of bundled.output)
    for (const module of Object.keys(chunk.modules || {})) {
      if (!module.includes("node_modules")) {
        if (
          module.startsWith(root.replaceAll("\\", "/")) ||
          module.startsWith(root)
        )
          walletSources[module.slice(root.length + 1).replaceAll("\\", "/")] =
            await hashFile(module);
        continue;
      }
      let folder = dirname(module);
      while (folder.includes("node_modules")) {
        const metadata = await readFile(
          join(folder, "package.json"),
          "utf8",
        ).then(JSON.parse, () => null);
        if (metadata?.name) {
          const key = metadata.name + "@" + metadata.version;
          if (!thirdParty.has(key)) {
            thirdParty.set(key, {
              name: metadata.name,
              version: metadata.version,
              license: metadata.license,
              repository: metadata.repository,
            });
            for (const name of (await readdir(folder)).filter((n) =>
              /^(LICENSE|COPYING|NOTICE)(\.|$)/i.test(n),
            ))
              await stageFile(
                join(folder, name),
                `notices/wallet/${key.replaceAll("/", "_")}-${name}`,
              );
          }
          break;
        }
        folder = dirname(folder);
      }
    }
  await mkdir(join(stage, "notices/wallet"), { recursive: true });
  await writeFile(
    join(stage, "notices/wallet/packages.json"),
    json([...thirdParty.values()]),
  );
  const coreSHA256 = await hashFile(node);
  await writeFile(
    join(stage, "runtime/build-info.json"),
    json({
      nodeVersion,
      coreSHA256,
      platform: "windows/amd64",
      linuxSHA256,
      ssh2Version: "1.17.0",
      walletRuntimeSHA256,
      walletSources,
      dependencyLockSHA256: await hashFile(join(root, "package-lock.json")),
    }),
  );
  await stageFile(
    join(cosmos, "THIRD_PARTY_NOTICES.md"),
    "notices/THIRD_PARTY_NOTICES.md",
  );
  for (const name of [
    "COSMOS-EVM-APACHE-2.0.txt",
    "COSMOS-SDK-APACHE-2.0.txt",
    "GO-ETHEREUM-LGPL-3.0.txt",
  ])
    await stageFile(join(cosmos, "licenses", name), `notices/licenses/${name}`);
  for (const name of [
    "ssh2",
    "asn1",
    "bcrypt-pbkdf",
    "tweetnacl",
    "safer-buffer",
  ])
    await stageFile(
      join(root, "node_modules", name, "LICENSE"),
      `notices/licenses/${name}.txt`,
    );

  await writeFile(join(stage, "package.json"), json(release));
  await writeFile(
    join(stage, "electron-builder.json"),
    json({
      appId,
      electronVersion,
      electronDist: join(electron, "dist"),
      npmRebuild: false,
      asar: true,
      afterSign: "tools/nsis-program-files.mjs",
      directories: { output: "packed", buildResources: "build" },
      files: [...appFiles, "package.json"],
      extraResources: [
        { from: "runtime", to: "runtime" },
        { from: "notices", to: "notices" },
      ],
      win: {
        target: [{ target: "nsis", arch: ["x64"] }],
        icon: "build/icon.ico",
        signExecutable: false,
      },
      nsis: {
        artifactName: "superfast-Cosmos-Node-${version}-Setup-${arch}.${ext}",
        oneClick: false,
        perMachine: false,
        packElevateHelper: true,
        allowToChangeInstallationDirectory: true,
        deleteAppDataOnUninstall: false,
        include: "build/installer.nsh",
        runAfterFinish: true,
        createDesktopShortcut: true,
        createStartMenuShortcut: true,
        shortcutName: "superfast Cosmos Node",
        installerLanguages: ["zh_CN", "en_US"],
      },
    }),
  );
  execFileSync(
    process.execPath,
    [
      join(root, "node_modules/electron-builder/cli.js"),
      "--win",
      "--x64",
      "--publish",
      "never",
    ],
    { cwd: stage, stdio: "inherit" },
  );
}

export async function verifyCosmosInstaller(stage) {
  const {
    nodeVersion,
    coreSHA256,
    platform,
    linuxSHA256,
    walletRuntimeSHA256,
  } = JSON.parse(
    await readFile(join(stage, "runtime/build-info.json"), "utf8"),
  );
  assert.match(nodeVersion, /^0\.3\.0-dev$/);
  assert.equal(platform, "windows/amd64");
  assert.equal(coreSHA256, await hashFile(node));
  const name = `superfast-Cosmos-Node-${release.version}-Setup-x64.exe`;
  const artifact = join(stage, "packed", name);
  const scratch = await mkdtemp(join(stage, "inspection-"));
  const seven = join(scratch, "7z.exe");
  // Works after npm ci --ignore-scripts too: the bundled exe needs 7z.dll
  // beside it, not the architecture-suffixed DLL name in the npm archive.
  for (const ext of ["exe", "dll"])
    await copyFile(
      join(root, `node_modules/electron-winstaller/vendor/7z-x64.${ext}`),
      join(scratch, `7z.${ext}`),
    );
  const extracted = join(scratch, "payload");
  await mkdir(extracted, { recursive: true });
  for (const args of [
    ["e", artifact, `-o${scratch}`, "$PLUGINSDIR\\app-64.7z"],
    ["x", join(scratch, "app-64.7z"), `-o${extracted}`],
  ])
    execFileSync(seven, [...args, "-bso0", "-y"], { windowsHide: true });
  const expected = await programFilesManifest(
    join(stage, "packed/win-unpacked"),
  );
  const actual = await programFilesManifest(extracted);
  assert.deepEqual(actual.hashes, expected.hashes);
  assert.deepEqual(actual.directories, expected.directories);
  const removal = await readFile(
    join(stage, "build/program-files.nsh"),
    "utf8",
  );
  const install = await readFile(
    join(stage, "build/program-install.nsh"),
    "utf8",
  );
  for (const file of actual.files)
    assert(removal.includes(`$INSTDIR\\${file}`), file);
  assert(!/RMDir\s+\/r/i.test(removal + install));
  assert(!removal.includes("$INSTDIR\\data"));
  assert(
    install.includes("superfastBackupFailed") &&
      install.includes("superfastDeployFailed"),
  );
  const resources = join(extracted, "resources");
  assert.deepEqual((await readdir(join(resources, "runtime"))).sort(), [
    "build-info.json",
    "ssh2",
    "superfastd-linux",
    "superfastd.exe",
    "wallet-runtime.mjs",
  ]);
  assert.equal(
    await hashFile(join(resources, "runtime/wallet-runtime.mjs")),
    walletRuntimeSHA256,
  );
  execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `const m=await import(process.argv[1]);if(typeof m.CosmosWallets!=='function'||typeof m.Governance!=='function'||typeof m.WalletTransactions!=='function')process.exit(1);`,
      pathToFileURL(join(resources, "runtime/wallet-runtime.mjs")).href,
    ],
    { windowsHide: true },
  );
  assert.equal(
    await hashFile(join(resources, "runtime/superfastd-linux")),
    linuxSHA256,
  );
  assert.deepEqual(
    (await programFilesManifest(join(resources, "runtime/ssh2"))).hashes,
    (await programFilesManifest(join(stage, "runtime/ssh2"))).hashes,
  );
  execFileSync(
    process.execPath,
    [
      "-e",
      "const {Client}=require(process.argv[1]);if(typeof Client!=='function')process.exit(1)",
      join(resources, "runtime/ssh2"),
    ],
    { windowsHide: true },
  );
  assert.equal(
    await hashFile(join(resources, "runtime/build-info.json")),
    await hashFile(join(stage, "runtime/build-info.json")),
  );
  assert.equal(
    await hashFile(join(resources, "runtime/superfastd.exe")),
    coreSHA256,
  );
  const asar = join(resources, "app.asar");
  const metadata = JSON.parse(extractFile(asar, "package.json"));
  for (const key of ["name", "version", "main"])
    assert.equal(metadata[key], release[key]);
  const entries = listPackage(asar).map((path) =>
    path.replaceAll("\\", "/").replace(/^\/+/, ""),
  );
  const allowed = new Set([
    "package.json",
    ...appFiles,
    "desktop",
    "desktop/cosmos",
    "public",
  ]);
  assert(entries.every((path) => allowed.has(path)));
  for (const file of appFiles)
    assert.equal(
      sha256(extractFile(asar, join(...file.split("/")))),
      await hashFile(join(root, file)),
      file,
    );

  const report = {
    version: release.version,
    appId,
    electronVersion,
    nodeVersion,
    coreSHA256,
    linuxSHA256,
    walletRuntimeSHA256,
    artifact: name,
    bytes: (await stat(artifact)).size,
    sha256: await hashFile(artifact),
    payloadFiles: actual.files.length,
    asarSHA256: await hashFile(asar),
    unsignedPreview: true,
    installerExecuted: false,
    preservesDataByManifest: true,
  };
  const deliverable = await mkdtemp(join(stage, "deliverable-"));
  await copyFile(artifact, join(deliverable, name));
  await writeFile(join(deliverable, "verification.json"), json(report));
  await writeFile(
    join(deliverable, "SHA256SUMS.txt"),
    `${report.sha256}  ${name}\n`,
  );
  await mkdir(dirname(output), { recursive: true });
  await rename(deliverable, output);
  console.log(json({ ...report, output }));
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await stat(output).then(
    () => {
      throw new Error(`该版本输出目录已存在：${output}`);
    },
    (error) => {
      if (error.code !== "ENOENT") throw error;
    },
  );
  await mkdir(local, { recursive: true });
  const stage = await mkdtemp(join(local, "cosmos-package-"));
  await build(stage);
  await verifyCosmosInstaller(stage);
}
