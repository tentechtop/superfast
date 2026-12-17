import { useEffect, useState } from "react";
import { record, rpc } from "./api";
import type { Data } from "./api";

const methods = [
  "getNodeStatus",
  "getHealth",
  "getConsensusStatus",
  "getMetrics",
  "getPeerNetwork",
  "getValidatorSet",
] as const;
export interface Snapshot {
  data: Partial<Record<(typeof methods)[number], Data>>;
  errors: string[];
  updated?: number;
  loading: boolean;
  samples: number[];
}
const emptySnapshot: Snapshot = {
  data: {},
  errors: [],
  loading: true,
  samples: [],
};
export function useSnapshot(id: string, revision: number) {
  const [snapshot, setSnapshot] = useState<Snapshot & { nodeID: string }>(
    () => ({ ...emptySnapshot, nodeID: id }),
  );
  useEffect(() => {
    setSnapshot((old) =>
      old.nodeID === id ? old : { ...emptySnapshot, nodeID: id },
    );
    if (!id) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const results = await Promise.allSettled(
        methods.map((method) => rpc(id, method, [], abort.signal)),
      );
      if (abort.signal.aborted) return;
      setSnapshot((old) => {
        const data = { ...old.data };
        const errors: string[] = [];
        results.forEach((result, index) => {
          if (result.status === "fulfilled")
            data[methods[index]] = record(result.value);
          else
            errors.push(
              `${methods[index]}：${result.reason instanceof Error ? result.reason.message : "读取失败"}`,
            );
        });
        const successful = results[0].status === "fulfilled";
        const latency = record(
          data.getConsensusStatus?.finality_latency,
        ).last_millis;
        return {
          nodeID: id,
          data,
          errors,
          loading: false,
          updated: successful ? Date.now() : old.updated,
          samples:
            successful && typeof latency === "number"
              ? [...old.samples, latency].slice(-40)
              : old.samples,
        };
      });
      timer = setTimeout(() => void poll(), 3000);
    };
    void poll();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [id, revision]);
  return snapshot.nodeID === id ? snapshot : emptySnapshot;
}
