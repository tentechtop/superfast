import { mkdir, writeFile, rename, unlink } from "node:fs/promises";
import { join, isAbsolute } from "node:path";
import { randomUUID } from "node:crypto";

// Desktop Entry Exec quoting is not shell quoting. Escape percent field codes,
// then the quoted-argument characters and the desktop-entry backslash layer.
export function loginDesktopEntry(executable) {
  if (
    typeof executable !== "string" ||
    !isAbsolute(executable) ||
    /[\x00-\x1f\x7f]/.test(executable)
  )
    throw new Error("登录启动程序路径无效");
  const argument = executable
    .replaceAll("%", "%%")
    .replace(/[\\"`$]/g, "\\$&")
    .replaceAll("\\", "\\\\");
  return `[Desktop Entry]\nType=Application\nName=superfast Node\nExec="${argument}"\nTerminal=false\nX-GNOME-Autostart-enabled=true\n`;
}

export async function configureLogin(
  app,
  {
    enabled,
    executable,
    platform = process.platform,
    environment = process.env,
  },
) {
  if (platform === "win32") {
    app.setLoginItemSettings({ openAtLogin: enabled, path: executable });
    return;
  }
  if (platform !== "linux") throw new Error("此平台尚未支持登录启动");
  const config =
    environment.XDG_CONFIG_HOME && isAbsolute(environment.XDG_CONFIG_HOME)
      ? environment.XDG_CONFIG_HOME
      : environment.HOME && isAbsolute(environment.HOME)
        ? join(environment.HOME, ".config")
        : undefined;
  if (!config) throw new Error("无法确定 Linux 用户登录启动目录");
  const directory = join(config, "autostart"),
    file = join(directory, "network.superfast.node.desktop");
  if (!enabled) {
    await unlink(file).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    return;
  }
  const content = loginDesktopEntry(executable);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const temporary = join(directory, `.superfast-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, content, {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(() => {});
  }
}
