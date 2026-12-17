export function buildTarget(platform, arch) {
  if (
    !["windows", "linux"].includes(platform) ||
    !["x64", "arm64"].includes(arch) ||
    (platform === "windows" && arch !== "x64")
  )
    throw new Error("Supported targets: windows/x64, linux/x64, linux/arm64");
  return {
    platform,
    arch,
    goarch: arch === "x64" ? "amd64" : "arm64",
    filename: platform === "windows" ? "superfast-node.exe" : "superfast-node",
    directory: platform === "windows" ? "bin" : `linux-${arch}/runtime`,
  };
}
