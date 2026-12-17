import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { chmod, readFile } from "node:fs/promises";
const directory = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(
  readFileSync(resolve(directory, "electron-builder.json"), "utf8"),
);
delete config.win;
delete config.nsis;
delete config.portable;
delete config.afterSign;
config.linux = {
  executableName: "superfast-node-desktop",
  target: [{ target: "dir", arch: ["x64", "arm64"] }],
  category: "Network",
  icon: "public/brand.png",
  artifactName: "superfast-Node-${version}-Linux-${arch}.${ext}",
};
config.extraResources[0] = {
  from: ".local/desktop/linux-${arch}/runtime",
  to: "runtime",
  filter: ["superfast-node", "build-info.json"],
};
config.beforePack = async ({ arch, electronPlatformName }) => {
  if (electronPlatformName !== "linux")
    throw new Error("Linux configuration requires --linux");
  const targetArch = arch === 1 ? "x64" : arch === 3 ? "arm64" : undefined;
  if (!targetArch) throw new Error("Unsupported Linux architecture");
  execFileSync(
    process.execPath,
    [
      resolve(directory, "tools/build-desktop.mjs"),
      "--platform=linux",
      `--arch=${targetArch}`,
    ],
    { cwd: directory, stdio: "inherit" },
  );
};
config.afterPack = async ({ appOutDir, arch }) => {
  const path = resolve(appOutDir, "resources/runtime/superfast-node");
  const bytes = await readFile(path);
  if (
    bytes.subarray(0, 4).toString("hex") !== "7f454c46" ||
    bytes.readUInt16LE(18) !== (arch === 1 ? 62 : 183)
  )
    throw new Error("Packaged core ELF architecture mismatch");
  await chmod(path, 0o755);
};
export default config;
