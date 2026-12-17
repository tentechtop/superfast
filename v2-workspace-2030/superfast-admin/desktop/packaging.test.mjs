import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve, join } from "node:path";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { t } from "tar";
import { packagingOptions } from "../tools/packaging-options.mjs";
import { createLinuxArchive } from "../tools/linux-archive.mjs";

test("packaging commands reject duplicate arguments, unsafe outputs and unsupported combinations", () => {
  const root = resolve("project");
  assert.equal(
    packagingOptions(["--platform=linux"], "1.2.3", root).architectures.join(),
    "x64,arm64",
  );
  assert.equal(
    packagingOptions(
      ["--platform=windows", "--config.directories.output=release/custom"],
      "1.2.3",
      root,
    ).output,
    join(root, "release/custom"),
  );
  for (const args of [
    ["--platform=linux", "--platform=windows"],
    ["--platform=windows", "--arch=arm64"],
    ["--platform=linux", "--out=../outside"],
    ["--platform=linux", "--out=src"],
    ["--platform=linux", "--unknown"],
    ["--platform=linux", "--out"],
  ])
    assert.throws(() => packagingOptions(args, "1.2.3", root));
});

test("Linux archive preserves executable modes on a Windows build host without setuid files", async () => {
  const root = await mkdtemp(
    resolve("../superfast-node/tmp/superfast-stage-linux-archive-"),
  );
  const payload = join(root, "payload");
  await mkdir(payload);
  await writeFile(join(payload, "app"), Buffer.from("7f454c46", "hex"));
  await writeFile(join(payload, "start"), "#!/bin/sh\nexit 0\n");
  await writeFile(join(payload, "content.txt"), "plain data");
  const archive = join(root, "release.tar.gz");
  await createLinuxArchive(payload, archive);
  const modes = new Map();
  await t({
    file: archive,
    onentry: (entry) => modes.set(entry.path, entry.mode),
  });
  assert.equal(modes.get("release/app"), 0o755);
  assert.equal(modes.get("release/start"), 0o755);
  assert.equal(modes.get("release/content.txt"), 0o644);
});
