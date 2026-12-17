export class StabilityObserver {
  constructor(chainID, chainIdentity, now = Date.now()) {
    this.chainID = chainID;
    this.chainIdentity = chainIdentity;
    this.startedAt = now;
    this.nodes = new Map();
  }
  observe(samples, now = Date.now()) {
    const issues = [];
    const maximum = Math.max(
      0,
      ...samples
        .filter((s) => s.kind === "validator" && s.status)
        .map((s) => Number(s.status.finalized_height)),
    );
    for (const sample of samples) {
      let state = this.nodes.get(sample.id);
      if (!state) {
        state = { height: 0, lastProgress: now, lastOK: now, lagSince: now };
        this.nodes.set(sample.id, state);
      }
      if (sample.processExited)
        issues.push({ code: "owned_process_exited", node: sample.id });
      if (!sample.status) {
        if (now - state.lastOK >= 30000)
          issues.push({ code: "rpc_unavailable", node: sample.id });
        continue;
      }
      state.lastOK = now;
      const status = sample.status,
        height = Number(status.finalized_height);
      if (
        status.chain_id !== this.chainID ||
        status.chain_identity_hash !== this.chainIdentity
      )
        issues.push({
          code: "chain_identity_mismatch",
          node: sample.id,
          fatal: true,
        });
      if (!Number.isSafeInteger(height) || height < state.height)
        issues.push({
          code: "finalized_height_regressed",
          node: sample.id,
          fatal: true,
        });
      if (height > state.height) state.lastProgress = now;
      else if (now - state.lastProgress >= 90000)
        issues.push({ code: "finality_stalled_90s", node: sample.id });
      if (maximum - height <= 64) state.lagSince = now;
      else if (now - state.lagSince >= 60000)
        issues.push({
          code: "sync_lag_over_64_blocks",
          node: sample.id,
          lag: maximum - height,
        });
      state.height = height;
    }
    return issues;
  }
}

export function compareCanonical(blocks) {
  if (blocks.length < 2 || blocks.some((b) => !b?.blockhash || !b?.state_root))
    return { verified: false };
  const first = blocks[0];
  return {
    verified: true,
    consistent: blocks.every(
      (b) =>
        b.blockhash === first.blockhash &&
        b.state_root === first.state_root &&
        String(b.height) === String(first.height),
    ),
    blockhash: first.blockhash,
    stateRoot: first.state_root,
    height: String(first.height),
  };
}
