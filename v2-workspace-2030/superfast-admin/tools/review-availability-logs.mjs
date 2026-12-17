// Read retained logs and publish detached, public diagnostic evidence. Never
// opens a ledger/config/keystore or changes an earlier acceptance report.
import assert from "node:assert/strict";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { resolve, dirname, basename, join } from "node:path";
import { createHash } from "node:crypto";
const root = resolve(process.argv[2] || "");
assert.equal(dirname(root), resolve("../superfast-node/tmp"));
assert(basename(root).startsWith("superfast-stage-"));
const wire = await readFile(join(root, "availability-report.json"));
const report = JSON.parse(wire);
const from = Date.parse(report.healthyWindow.from), to = Date.parse(report.healthyWindow.to);
assert(Number.isFinite(from) && to > from);
const result = { schema: 1, coreSHA256: report.coreSHA256, acceptanceComplete: report.complete, acceptanceSHA256: createHash("sha256").update(wire).digest("hex"), window: report.healthyWindow, counts: {}, groups: {}, protocols: {}, dialPeers: {}, files: [], parseFailures: 0, warnings: [] };
for (const node of await readdir(join(root, "logs"))) {
  const directory = join(root, "logs", node);
  for (const file of await readdir(directory)) {
    if (!file.startsWith("node.log")) continue;
    const bytes = await readFile(join(directory, file));
    result.files.push({ path: `logs/${node}/${file}`, sha256: createHash("sha256").update(bytes).digest("hex") });
    for (const line of bytes.toString("utf8").split("\n")) {
      if (!line.trim()) continue;
      let entry;
      try { entry = JSON.parse(line); } catch { result.parseFailures++; continue; }
      if (Date.parse(entry.time) < from || Date.parse(entry.time) > to || !["WARN", "ERROR"].includes(entry.level)) continue;
      const category = entry.error?.includes("recent blockhash") ? "gossip_recent_blockhash_rejected" : entry.msg;
      result.counts[entry.level] = (result.counts[entry.level] || 0) + 1;
      result.groups[category] = (result.groups[category] || 0) + 1;
      if (entry.protocol_id !== undefined) result.protocols[entry.protocol_id] = (result.protocols[entry.protocol_id] || 0) + 1;
      if (entry.msg === "p2p peer dial backoff updated") result.dialPeers[entry.peer_id] = (result.dialPeers[entry.peer_id] || 0) + 1;
      result.warnings.push({ node, ...entry });
    }
  }
}
await writeFile(join(root, "availability-log-review.json"), JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ complete: report.complete, window: result.window, counts: result.counts, groups: result.groups, dialPeers: result.dialPeers, parseFailures: result.parseFailures }, null, 2));
