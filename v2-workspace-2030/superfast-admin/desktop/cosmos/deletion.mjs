import { lstat, realpath, readdir, rm } from "node:fs/promises";
import { resolve, dirname, parse, relative, isAbsolute, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const exec = promisify(execFile);
const key = (p) => resolve(p).toLowerCase();
const contains = (parent, child) => {
  const r = relative(key(parent), key(child));
  return r === "" || (!r.startsWith("..") && !isAbsolute(r));
};

export async function deletionPath(
  home,
  { protectedPaths = [], otherHomes = [] } = {},
) {
  const target = resolve(home);
  if (
    !isAbsolute(home) ||
    key(target) === key(parse(target).root) ||
    dirname(target) === parse(target).root
  )
    throw new Error("不能删除磁盘根目录或顶层目录。");
  for (const p of protectedPaths)
    if (contains(target, p) || contains(p, target))
      throw new Error("节点目录与程序或面板数据目录重叠，禁止删除。");
  for (const p of otherHomes)
    if (contains(target, p) || contains(p, target))
      throw new Error("此目录与其他节点共用，禁止删除。");
  let at = target;
  while (at !== dirname(at)) {
    if ((await lstat(at)).isSymbolicLink())
      throw new Error("目录路径包含链接或联接，禁止删除。");
    at = dirname(at);
  }
  if (key(await realpath(target)) !== key(target))
    throw new Error("节点真实路径发生变化，禁止删除。");
  let count = 0;
  async function scan(p) {
    const s = await lstat(p);
    if (
      s.isSymbolicLink() ||
      (!s.isDirectory() && (!s.isFile() || s.nlink > 1))
    )
      throw new Error("节点内包含链接、共享硬链接或特殊文件，禁止删除。");
    if (++count > 1000000)
      throw new Error("节点文件数量过大，无法完成删除预检。");
    if (s.isDirectory())
      for (const f of await readdir(p)) await scan(join(p, f));
  }
  await scan(target);
  return target;
}
export async function assertNoNodeProcess(home) {
  if (process.platform !== "win32")
    throw new Error("此删除入口仅支持 Windows 本机节点。");
  const script =
    '$ErrorActionPreference="Stop"; $target=$env:SUPERFAST_DELETE_HOME.ToLowerInvariant().Replace([char]47,[char]92); $processes=Get-CimInstance Win32_Process -Filter "Name=\'superfastd.exe\'"; foreach($p in $processes) { if(-not $p.CommandLine -or $p.CommandLine.ToLowerInvariant().Replace([char]47,[char]92).Contains($target)) { throw "Node process is running or its home cannot be verified" } }; Write-Output "clear"';
  try {
    const { stdout } = await exec(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", script],
      {
        windowsHide: true,
        timeout: 15000,
        maxBuffer: 20000,
        env: { ...process.env, SUPERFAST_DELETE_HOME: resolve(home) },
      },
    );
    if (stdout.trim() !== "clear") throw new Error();
  } catch {
    throw new Error(
      "无法确认节点进程已退出。请在原程序中安全停止节点，再重试删除。",
    );
  }
}
export async function eraseNodeHome(home, options) {
  // Resolve and inspect the exact target immediately before the sole recursive removal.
  const target = await deletionPath(home, options);
  await assertNoNodeProcess(target);
  await rm(target, { recursive: true, force: false, maxRetries: 0 });
}
