import { useEffect, useRef, useState } from "react";
import { api, record } from "./api";
import type { NodeEntry } from "./api";

export type NodeAction = "start" | "stop" | "restart";
export interface NodeControlState {
  pending?: NodeAction;
  error?: string;
  process?: NodeEntry["process"];
}

// Every operation captures its own node ID. Selection/navigation never changes
// a pending request's target, and different nodes can be controlled independently.
export function useNodeControls(nodes: NodeEntry[], refresh: () => void) {
  const [states, setStates] = useState<Record<string, NodeControlState>>({});
  const pending = useRef(new Set<string>());
  useEffect(() => {
    setStates((old) =>
      Object.fromEntries(
        Object.entries(old)
          .filter(([id]) => nodes.some((n) => n.id === id))
          .map(([id, state]) => [
            id,
            pending.current.has(id) ? state : { error: state.error },
          ]),
      ),
    );
  }, [nodes]);
  const control = async (node: NodeEntry, action: NodeAction) => {
    if (
      pending.current.has(node.id) ||
      !node.process.configurable ||
      (action !== "start" && !node.process.owned) ||
      (action === "start" && node.process.owned)
    )
      return;
    pending.current.add(node.id);
    setStates((old) => ({ ...old, [node.id]: { pending: action } }));
    try {
      const result = record(
        await api(`/api/nodes/${encodeURIComponent(node.id)}/${action}`, {
          method: "POST",
        }),
      );
      const process =
        typeof result.owned === "boolean" && typeof result.state === "string"
          ? {
              ...node.process,
              owned: result.owned,
              state: result.state,
              error:
                typeof result.error === "string" ? result.error : undefined,
            }
          : undefined;
      setStates((old) => ({ ...old, [node.id]: { process } }));
    } catch (error) {
      setStates((old) => ({
        ...old,
        [node.id]: { error: (error as Error).message },
      }));
    } finally {
      pending.current.delete(node.id);
      refresh();
    }
  };
  return {
    states,
    control,
    nodes: nodes.map((n) => ({
      ...n,
      process: states[n.id]?.process || n.process,
    })),
  };
}
