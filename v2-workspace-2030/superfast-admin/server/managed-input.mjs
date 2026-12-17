import { mkdtemp, rm, chmod } from "node:fs/promises";
import {
  openSync,
  closeSync,
  unlinkSync,
  rmdirSync,
  constants,
  createWriteStream,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

// Node's Unix stdio:"pipe" is a socketpair. The core deliberately requires an
// actual private pipe for -managed; preserve that boundary with a mode-600 FIFO
// in a mode-700 directory. Both names are removed while the descriptors live.
export async function managedInput() {
  if (process.platform !== "linux") return undefined;
  const directory = await mkdtemp(join(tmpdir(), "superfast-managed-"));
  let anchor, reader, writer;
  const path = join(directory, "stdin");
  try {
    await chmod(directory, 0o700);
    await promisify(execFile)("/usr/bin/mkfifo", ["-m", "600", path]);
    anchor = openSync(path, constants.O_RDWR);
    reader = openSync(path, constants.O_RDONLY);
    writer = openSync(path, constants.O_WRONLY);
    closeSync(anchor);
    anchor = undefined;
    unlinkSync(path);
    rmdirSync(directory);
    const input = createWriteStream(path, { fd: writer, autoClose: true });
    writer = undefined;
    return {
      descriptor: reader,
      input,
      releaseReader() {
        if (reader !== undefined) {
          closeSync(reader);
          reader = undefined;
        }
      },
    };
  } catch (error) {
    for (const descriptor of [anchor, reader, writer])
      if (descriptor !== undefined) closeSync(descriptor);
    // Only this freshly-created directory can be removed; no recursive walk.
    await rm(path, { force: true }).catch(() => {});
    try {
      rmdirSync(directory);
    } catch {}
    throw error;
  }
}
