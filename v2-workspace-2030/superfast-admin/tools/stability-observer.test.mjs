import test from "node:test";
import assert from "node:assert/strict";
import { StabilityObserver, compareCanonical } from "./stability-observer.mjs";
const sample = (height, extra = {}) => ({
  id: "node1",
  kind: "validator",
  status: {
    chain_id: "test",
    chain_identity_hash: "identity",
    finalized_height: height,
  },
  ...extra,
});
test("stability observation distinguishes transient RPC loss, stalls and irreversible regressions", () => {
  const observer = new StabilityObserver("test", "identity", 0);
  assert.deepEqual(observer.observe([sample(10)], 0), []);
  assert.deepEqual(observer.observe([sample(11)], 10000), []);
  assert.deepEqual(
    observer.observe([sample(0, { status: undefined })], 20000),
    [],
  );
  assert.equal(
    observer.observe([sample(0, { status: undefined })], 45000)[0].code,
    "rpc_unavailable",
  );
  assert.deepEqual(observer.observe([sample(12)], 50000), []);
  assert.equal(
    observer.observe([sample(12)], 150000)[0].code,
    "finality_stalled_90s",
  );
  assert(
    observer
      .observe([sample(11)], 160000)
      .some((i) => i.code === "finalized_height_regressed" && i.fatal),
  );
  assert(
    observer
      .observe(
        [
          sample(13, {
            status: { ...sample(13).status, chain_identity_hash: "other" },
          }),
        ],
        170000,
      )
      .some((i) => i.code === "chain_identity_mismatch" && i.fatal),
  );
});
test("canonical comparison rejects inconsistent roots and missing data is never a pass", () => {
  const block = { height: 12, blockhash: "hash", state_root: "root" };
  assert.equal(compareCanonical([block, { ...block }]).consistent, true);
  assert.equal(
    compareCanonical([block, { ...block, state_root: "other" }]).consistent,
    false,
  );
  assert.deepEqual(compareCanonical([block, {}]), { verified: false });
});
