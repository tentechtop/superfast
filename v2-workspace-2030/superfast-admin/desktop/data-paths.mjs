import { mkdirSync, writeFileSync, unlinkSync } from "node:fs";
import { dirname, join, resolve, isAbsolute, basename } from "node:path";
import { randomUUID } from "node:crypto";

// No AppData lookup or migration: a different install starts with its own data.
// The portable wrapper's executable lives outside its temporary extraction.
export function resolveDataPaths({
  packaged,
  executable,
  portableExecutable,
  appImageExecutable,
  developmentDirectory,
  dataScope,
  smokeRoot,
}) {
  let installationDirectory, dataDirectory;
  if (smokeRoot !== undefined) {
    if (
      !isAbsolute(smokeRoot) ||
      !basename(smokeRoot).startsWith("superfast-stage-")
    )
      throw new Error("smoke requires an isolated stage output directory");
    dataDirectory = resolve(smokeRoot);
    installationDirectory = dirname(dataDirectory);
  } else if (packaged) {
    const stableExecutable =
      appImageExecutable || portableExecutable || executable;
    if (!stableExecutable || !isAbsolute(stableExecutable))
      throw new Error("程序位置无效，无法确定管理端数据目录");
    installationDirectory = dirname(stableExecutable);
    dataDirectory = join(installationDirectory, "data", dataScope || "");
  } else {
    if (!developmentDirectory || !isAbsolute(developmentDirectory))
      throw new Error("开发目录无效");
    installationDirectory = developmentDirectory;
    dataDirectory = join(developmentDirectory, ".local", "desktop", "data");
  }
  return {
    installationDirectory,
    dataDirectory,
    sessionDirectory: join(dataDirectory, "session"),
    logsDirectory: join(dataDirectory, "logs"),
    crashDirectory: join(dataDirectory, "crashes"),
  };
}

export function configureDataPaths(app, options) {
  const paths = resolveDataPaths(options);
  // Must finish before Electron becomes ready or creates its default session.
  try {
    for (const directory of [
      paths.dataDirectory,
      paths.sessionDirectory,
      paths.logsDirectory,
      paths.crashDirectory,
    ]) {
      mkdirSync(directory, { recursive: true, mode: 0o700 });
      const probe = join(directory, `.write-${randomUUID()}.tmp`);
      writeFileSync(probe, "", { flag: "wx", mode: 0o600 });
      unlinkSync(probe);
    }
  } catch {
    throw new Error(
      `无法写入管理端数据目录：${paths.dataDirectory}。请将程序安装或放在当前用户可写的文件夹。`,
    );
  }
  app.setPath("userData", paths.dataDirectory);
  app.setPath("sessionData", paths.sessionDirectory);
  app.setPath("crashDumps", paths.crashDirectory);
  app.setAppLogsPath(paths.logsDirectory);
  return paths;
}
