import { resolve, isAbsolute, relative, sep } from "node:path";

export function packagingOptions(argv, version, root) {
  const values = {};
  for (let i = 0; i < argv.length; i++) {
    const match =
      /^--(platform|arch|out|config\.directories\.output)(?:=(.*))?$/.exec(
        argv[i],
      );
    if (!match) throw new Error(`未知打包参数：${argv[i]}`);
    const key = match[1] === "config.directories.output" ? "out" : match[1];
    const value = match[2] ?? argv[++i];
    if (!value || value.startsWith("--") || values[key])
      throw new Error(`打包参数缺失或重复：${key}`);
    values[key] = value;
  }
  if (!["windows", "linux"].includes(values.platform))
    throw new Error("请指定 --platform=windows 或 --platform=linux");
  const arch = values.arch || (values.platform === "linux" ? "all" : "x64");
  if (
    !["x64", "arm64", "all"].includes(arch) ||
    (values.platform === "windows" && arch !== "x64")
  )
    throw new Error("Windows 仅支持 x64；Linux 支持 x64、arm64、all");
  const output = resolve(
    root,
    values.out || `release/${version}/${values.platform}-${arch}`,
  );
  const subpath = relative(root, output);
  if (
    !subpath ||
    subpath === ".." ||
    subpath.startsWith(".." + sep) ||
    isAbsolute(subpath) ||
    subpath.split(sep)[0] !== "release"
  )
    throw new Error("打包输出必须是本项目 release 下的新目录");
  return {
    platform: values.platform,
    arch,
    output,
    architectures: arch === "all" ? ["x64", "arm64"] : [arch],
  };
}
