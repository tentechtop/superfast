import { readFile, writeFile, mkdir, open, unlink } from "node:fs/promises";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { packagingOptions } from "./packaging-options.mjs";
import { createLinuxArchive } from "./linux-archive.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);
const pkg = JSON.parse(await readFile("package.json", "utf8"));
const lock = JSON.parse(await readFile("package-lock.json", "utf8"));
if (pkg.version !== lock.version || pkg.version !== lock.packages[""].version)
  throw new Error("package.json 和 package-lock.json 版本不一致");
const target = packagingOptions(process.argv.slice(2), pkg.version, root);
if (!process.env.npm_execpath)
  throw new Error(
    "请通过 npm run package、package:windows 或 package:linux 调用",
  );
await mkdir(".local", { recursive: true });
const lockPath = join(root, ".local/packaging.lock");
const guard = await open(lockPath, "wx").catch(() => {
  throw new Error(
    "已有打包任务或中断后遗留 packaging.lock；确认旧任务已结束后重试，不会覆盖产物",
  );
});
let reserved = false;
const record = {
  version: pkg.version,
  platform: target.platform,
  architectures: target.architectures,
  startedAt: new Date().toISOString(),
  status: "building",
};
const run = (script, args = []) =>
  execFileSync(process.execPath, [resolve(root, script), ...args], {
    cwd: root,
    stdio: "inherit",
  });
try {
  await guard.writeFile(JSON.stringify({ pid: process.pid, ...record }));
  await mkdir(dirname(target.output), { recursive: true });
  await mkdir(target.output); // fail if any prior build owns the directory
  reserved = true;
  await writeFile(
    join(target.output, "BUILD_STATUS.json"),
    JSON.stringify(record, null, 2),
  );
  for (const command of ["check", "test", "build"])
    run(process.env.npm_execpath, ["run", command]);
  if (target.platform === "windows")
    run("tools/build-desktop.mjs", ["--platform=windows", "--arch=x64"]);
  run("node_modules/electron-builder/cli.js", [
    "--config",
    target.platform === "windows"
      ? "electron-builder.json"
      : "electron-builder.linux.mjs",
    target.platform === "windows" ? "--win" : "--linux",
    ...(target.platform === "linux" ? ["--dir"] : []),
    ...target.architectures.map((arch) => `--${arch}`),
    `--config.directories.output=${target.output}`,
  ]);
  const inspection = join(
    root,
    ".local",
    `package-inspection-${pkg.version}-${target.platform}-${randomUUID()}`,
  );
  if (target.platform === "linux")
    for (const arch of target.architectures) {
      await createLinuxArchive(
        join(
          target.output,
          arch === "arm64" ? "linux-arm64-unpacked" : "linux-unpacked",
        ),
        join(
          target.output,
          `superfast-Node-${pkg.version}-Linux-${arch}.tar.gz`,
        ),
      );
    }
  run(
    target.platform === "windows"
      ? "tools/verify-desktop-packages.mjs"
      : "tools/verify-linux-packages.mjs",
    [target.output, inspection],
  );
  await writeFile(
    join(target.output, "verification.json"),
    await readFile(join(inspection, "package-inspection.json")),
  );
  record.status = "verified";
  console.log(
    `已完成 ${pkg.version} ${target.platform}/${target.arch}：${target.output}`,
  );
} catch (error) {
  record.status = "failed";
  throw error;
} finally {
  record.finishedAt = new Date().toISOString();
  if (reserved)
    await writeFile(
      join(target.output, "BUILD_STATUS.json"),
      JSON.stringify(record, null, 2),
    );
  await guard.close();
  await unlink(lockPath);
}
