export function trustedSender(event, window, origin) {
  if (
    !window ||
    event.sender !== window.webContents ||
    event.senderFrame !== window.webContents.mainFrame
  )
    throw new Error("不允许的窗口来源");
  const url = new URL(event.senderFrame.url);
  if (url.origin !== origin) throw new Error("不允许的页面来源");
}
export function validateSettings(value) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some(
      (key) => !["closeToTray", "launchAtLogin"].includes(key),
    ) ||
    typeof value.closeToTray !== "boolean" ||
    typeof value.launchAtLogin !== "boolean"
  )
    throw new Error("设置格式无效");
  return { closeToTray: value.closeToTray, launchAtLogin: value.launchAtLogin };
}

// The portable wrapper extracts the real image into a temporary directory.
// Its outer executable remains stable after the application exits.
export function loginItemPath(
  executable,
  portableExecutable,
  appImageExecutable,
) {
  return appImageExecutable || portableExecutable || executable;
}
