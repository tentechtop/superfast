export function runtimeExecutable(platform = process.platform) {
  if (platform === "win32") return "superfast-node.exe";
  if (platform === "linux") return "superfast-node";
  throw new Error("目前仅支持 Windows 和 Linux 桌面运行时");
}

export function defaultPreferences(platform = process.platform) {
  // Some Linux desktops have no tray host. Closing the window must remain an
  // accessible way to stop the application on those desktops.
  return { closeToTray: platform === "win32", launchAtLogin: false };
}
