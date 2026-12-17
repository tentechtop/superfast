import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  validateSnapManifest,
  manifestChecksum,
} from "../tools/snap-release.mjs";
test("release preflight pins fixed origin/key path, rejects extra permissions, and verifies all manifest source files", async () => {
  const root = new URL("../external-wallet/snap/", import.meta.url),
    m = JSON.parse(await readFile(new URL("snap.manifest.json", root))),
    p = JSON.parse(await readFile(new URL("package.json", root)));
  validateSnapManifest(m, p);
  for (const mutate of [
    (v) => (v.initialPermissions["endowment:network-access"] = {}),
    (v) =>
      v.initialPermissions["endowment:rpc"].allowedOrigins.push(
        "https://untrusted.invalid",
      ),
    (v) => (v.initialPermissions.snap_getBip32Entropy[0].path[2] = "1'"),
    (v) => (v.source.location.npm.registry = "https://untrusted.invalid/"),
  ]) {
    const bad = structuredClone(m);
    mutate(bad);
    assert.throws(() => validateSnapManifest(bad, p));
  }
  assert.equal(await manifestChecksum(root, m), m.source.shasum);
});
