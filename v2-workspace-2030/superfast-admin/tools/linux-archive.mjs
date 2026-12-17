import { readdir, open, rename } from "node:fs/promises";
import { join, relative, basename } from "node:path";
import { create } from "tar";

// Windows does not preserve Unix execute bits. Normalize the Linux archive's
// modes explicitly; never set the setuid bit or disable Chromium's sandbox.
export async function createLinuxArchive(directory, destination) {
  const executables = new Set();
  async function walk(path) {
    for (const item of await readdir(path, { withFileTypes: true })) {
      const file = join(path, item.name);
      if (item.isDirectory()) await walk(file);
      else if (item.isFile()) {
        const handle = await open(file, "r");
        try {
          const buffer = Buffer.alloc(4);
          await handle.read(buffer, 0, 4, 0);
          if (
            buffer.toString("hex") === "7f454c46" ||
            buffer.subarray(0, 2).toString() === "#!"
          )
            executables.add(relative(directory, file).replaceAll("\\", "/"));
        } finally {
          await handle.close();
        }
      } else
        throw new Error(
          "Linux payload contains an unexpected link or special file",
        );
    }
  }
  await walk(directory);
  const temporary = destination + ".verified";
  await create(
    {
      file: temporary,
      gzip: true,
      portable: true,
      cwd: directory,
      prefix: basename(destination, ".tar.gz"),
      onWriteEntry(entry) {
        const path = entry.path.replace(/^\.\//, "").replaceAll("\\", "/");
        entry.stat.mode =
          (entry.stat.mode & ~0o7777) |
          (entry.type === "Directory" || executables.has(path) ? 0o755 : 0o644);
      },
    },
    ["."],
  );
  await rename(temporary, destination);
}
