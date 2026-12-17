import { randomUUID } from "node:crypto";
import {
  lstat,
  mkdir,
  open,
  readdir,
  realpath,
  unlink,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

export const defaultLogSettings = Object.freeze({
  fileMB: 10,
  days: 7,
  totalMB: 100,
});
export function validateLogSettings(value = defaultLogSettings) {
  const result = Object.fromEntries(
    Object.keys(defaultLogSettings).map((k) => [k, value?.[k]]),
  );
  if (
    !Number.isInteger(result.fileMB) ||
    result.fileMB < 1 ||
    result.fileMB > 1024
  )
    throw new Error("单文件大小请输入 1–1024 MB 的整数。");
  if (!Number.isInteger(result.days) || result.days < 1 || result.days > 365)
    throw new Error("保留天数请输入 1–365 的整数。");
  if (
    !Number.isInteger(result.totalMB) ||
    result.totalMB < result.fileMB ||
    result.totalMB > 102400
  )
    throw new Error("总空间上限必须不小于单文件大小，且不超过 102400 MB。");
  return result;
}
const ownedName = /^run-\d{13}-[0-9a-f-]{36}\.log$/;
const MB = 1024 * 1024;

// Only this panel's dedicated directory and names are ever pruned. No node files.
export class RollingLogs {
  constructor(directory, settings, { now = Date.now } = {}) {
    this.directory = resolve(directory);
    this.settings = validateLogSettings(settings);
    this.now = now;
    this.queue = Promise.resolve();
    this.active = null;
  }
  serial(fn) {
    const operation = this.queue.then(fn);
    this.queue = operation.catch(() => {});
    return operation;
  }
  async guard() {
    await mkdir(this.directory, { recursive: true });
    // Reject a replaced logs directory, including junctions in its parent.
    if (
      (await realpath(this.directory)).toLowerCase() !==
      this.directory.toLowerCase()
    )
      throw new Error("日志目录不能指向其他位置。");
    const parent = await lstat(dirname(this.directory));
    if (!parent.isDirectory() || parent.isSymbolicLink())
      throw new Error("日志目录无效。");
  }
  async entries() {
    await this.guard();
    const files = [];
    for (const name of await readdir(this.directory)) {
      if (!ownedName.test(name)) continue;
      const path = join(this.directory, name),
        info = await lstat(path);
      if (info.isFile() && !info.isSymbolicLink() && info.nlink === 1)
        files.push({ path, size: info.size, time: info.mtimeMs });
    }
    return files.sort(
      (a, b) => a.time - b.time || a.path.localeCompare(b.path),
    );
  }
  async closeActive() {
    if (this.active) await this.active.handle.close();
    this.active = null;
  }
  async prune(reserve = 0) {
    let files = await this.entries();
    let total = files.reduce((sum, f) => sum + f.size, 0);
    for (const file of files) {
      if (file.path === this.active?.path) continue;
      if (
        file.time < this.now() - this.settings.days * 86400000 ||
        total + reserve > this.settings.totalMB * MB ||
        file.size > this.settings.fileMB * MB
      ) {
        // Recheck immediately before unlink, never follow a link or recurse.
        const info = await lstat(file.path);
        if (!info.isFile() || info.isSymbolicLink() || info.nlink !== 1)
          continue;
        await unlink(file.path);
        total -= file.size;
      }
    }
  }
  configure(settings) {
    settings = validateLogSettings(settings);
    return this.serial(async () => {
      await this.guard();
      await this.closeActive();
      this.settings = settings;
      await this.prune();
    });
  }
  sweep() {
    return this.serial(async () => {
      if (
        this.active &&
        this.active.time < this.now() - this.settings.days * 86400000
      )
        await this.closeActive();
      await this.prune();
    });
  }
  write(text) {
    return this.serial(async () => {
      let data = Buffer.from(text, "utf8");
      while (data.length) {
        if (
          this.active &&
          (this.active.size >= this.settings.fileMB * MB ||
            this.active.time < this.now() - this.settings.days * 86400000)
        )
          await this.closeActive();
        if (!this.active) {
          await this.prune();
          const path = join(
            this.directory,
            `run-${this.now()}-${randomUUID()}.log`,
          );
          this.active = {
            path,
            handle: await open(path, "wx", 0o600),
            size: 0,
            time: this.now(),
          };
        }
        let size = Math.min(
          data.length,
          this.settings.fileMB * MB - this.active.size,
        );
        while (size > 0 && size < data.length && (data[size] & 0xc0) === 0x80)
          size--;
        if (!size) {
          await this.closeActive();
          continue;
        }
        await this.prune(size);
        const part = data.subarray(0, size);
        await this.active.handle.writeFile(part);
        this.active.size += size;
        this.active.time = this.now();
        data = data.subarray(size);
      }
    });
  }
  close() {
    return this.serial(() => this.closeActive());
  }
}
