import { StrictMode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import App from "./App";
import { authorize } from "./api";
import { useSnapshot } from "./useSnapshot";

afterEach(() => {
  cleanup();
  authorize("");
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
  delete window.superfastDesktop;
});
const syntheticNode = (id: string, owned = false) => ({
  id,
  name: "Node " + id,
  rpc: "http://127.0.0.1:2100" + id + "/",
  chainID: "superfast-stage-panel",
  dataDirectory: "D:/synthetic-" + id,
  process: { configurable: true, owned, state: owned ? "running" : "stopped" },
});
const rpcReply = (init: RequestInit, result: unknown) => {
  const input = JSON.parse(String(init.body));
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: input.id, result }));
};

test("restart targets its own node and refresh preserves stopping state after request completes", async () => {
  authorize("local");
  let finish: (r: Response) => void = () => {};
  const mutations: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    if (url === "/api/nodes")
      return new Response(
        JSON.stringify({
          nodes: [syntheticNode("1", true), syntheticNode("2", true)],
        }),
      );
    if (url.endsWith("/restart")) {
      mutations.push(url);
      return new Promise<Response>((r) => {
        finish = r;
      });
    }
    return rpcReply(init, {});
  });
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "重启 Node 1" }));
  await waitFor(() => expect(mutations).toEqual(["/api/nodes/1/restart"]));
  fireEvent.click(screen.getByRole("button", { name: "重启 Node 1" }));
  expect(mutations.length).toBe(1);
  expect(
    (screen.getByRole("button", { name: "重启 Node 2" }) as HTMLButtonElement)
      .disabled,
  ).toBe(false);
  finish(new Response('{"error":"节点仍在安全关闭"}', { status: 400 }));
  await within(screen.getByRole("article", { name: "Node 1" })).findByRole(
    "alert",
  );
  expect(
    within(screen.getByRole("article", { name: "Node 2" })).queryByRole(
      "alert",
    ),
  ).toBeNull();
});

test("empty inventory has one management entry and no fabricated dashboard", async () => {
  history.replaceState(null, "", "/#" + "b".repeat(64));
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(url);
    return new Response('{"nodes":[]}');
  });
  render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  await screen.findByRole("heading", { name: "节点列表" });
  expect(screen.getByText("还没有配置节点")).toBeTruthy();
  expect(screen.queryByText("最终确认高度")).toBeNull();
  expect(screen.queryByText("节点控制")).toBeNull();
  expect(calls.every((u) => u === "/api/nodes")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "添加节点" }));
  await screen.findByRole("button", { name: "创建新网络" });
  expect(screen.queryByRole("heading", { name: "节点列表" })).toBeNull();
});

test("invalid session error can return to login", async () => {
  authorize("expired");
  vi.stubGlobal(
    "fetch",
    async () => new Response('{"error":"会话无效"}', { status: 401 }),
  );
  render(<App />);
  await screen.findByRole("alert");
  fireEvent.click(screen.getByText("重新登录"));
  expect(screen.getByLabelText("会话令牌")).toBeTruthy();
});

test("import returns to node management and waits for the card Start button", async () => {
  authorize("local");
  let imported = false;
  const mutations: string[] = [];
  window.superfastDesktop = {
    importConfig: vi.fn(async () => {
      imported = true;
      return { id: "1" };
    }),
  } as unknown as NonNullable<Window["superfastDesktop"]>;
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "/api/nodes")
      return new Response(
        JSON.stringify({ nodes: imported ? [syntheticNode("1")] : [] }),
      );
    mutations.push(url);
    return new Response("{}");
  });
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "创建与加入" }));
  fireEvent.click(await screen.findByRole("button", { name: "加入已有网络" }));
  fireEvent.click(screen.getByRole("button", { name: "从文件导入网络清单" }));
  await screen.findByRole("button", { name: "开始 Node 1" });
  expect(mutations).toEqual([]);
  expect(window.superfastDesktop.importConfig).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "开始 Node 1" }));
  await waitFor(() => expect(mutations).toEqual(["/api/nodes/1/start"]));
});

test("a configured default network joins only after the explicit empty-state action", async () => {
  authorize("local");
  let created = false;
  const runNode = vi.fn(async () => {
    created = true;
    return { id: "1" };
  });
  const importConfig = vi.fn();
  window.superfastDesktop = {
    info: async () => ({ defaultNetwork: { available: true } }),
    runNode,
    importConfig,
  } as unknown as NonNullable<Window["superfastDesktop"]>;
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response(
        JSON.stringify({ nodes: created ? [syntheticNode("1", true)] : [] }),
      ),
  );
  render(<App />);
  const run = await screen.findByRole("button", { name: "加入默认网络并开始" });
  expect(runNode).not.toHaveBeenCalled();
  fireEvent.click(run);
  await screen.findByRole("button", { name: "停止 Node 1" });
  await waitFor(() =>
    expect(
      (screen.getByRole("button", { name: "停止 Node 1" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false),
  );
  expect(runNode).toHaveBeenCalledOnce();
  expect(importConfig).not.toHaveBeenCalled();
});

test("an unassigned network offers creation instead of a dead Run control", async () => {
  authorize("local");
  const runNode = vi.fn();
  window.superfastDesktop = {
    info: async () => ({ defaultNetwork: { available: false } }),
    runNode,
  } as unknown as NonNullable<Window["superfastDesktop"]>;
  vi.stubGlobal("fetch", async () => new Response('{"nodes":[]}'));
  render(<App />);
  await screen.findByText("还没有配置节点");
  expect(
    screen.queryByRole("button", { name: "加入默认网络并开始" }),
  ).toBeNull();
  expect(screen.getByRole("button", { name: "添加节点" })).toBeTruthy();
  expect(runNode).not.toHaveBeenCalled();
});

test("default-network action appears only after availability is confirmed", async () => {
  authorize("local");
  let ready!: (v: unknown) => void;
  window.superfastDesktop = {
    info: () =>
      new Promise((r) => {
        ready = r;
      }),
    runNode: vi.fn(),
  } as unknown as NonNullable<Window["superfastDesktop"]>;
  vi.stubGlobal("fetch", async () => new Response('{"nodes":[]}'));
  render(<App />);
  await screen.findByText("还没有配置节点");
  expect(
    screen.queryByRole("button", { name: "加入默认网络并开始" }),
  ).toBeNull();
  ready({ defaultNetwork: { available: true } });
  await screen.findByRole("button", { name: "加入默认网络并开始" });
  expect(window.superfastDesktop.runNode).not.toHaveBeenCalled();
});

test("details and network views read the selected node and refresh its live data", async () => {
  authorize("local");
  let statusCalls = 0;
  const node = syntheticNode("1", true);
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === "/api/nodes")
      return new Response(JSON.stringify({ nodes: [node] }));
    const input = JSON.parse(String(init.body));
    if (input.method === "getNodeStatus") statusCalls++;
    return rpcReply(
      init,
      input.method === "getNodeStatus"
        ? { finalized_height: "18446744073709551614", known_peer_count: 3 }
        : input.method === "getHealth"
          ? { ok: true }
          : input.method === "getConsensusStatus"
            ? { finality_latency: { last_millis: 125 } }
            : input.method === "getPeerNetwork"
              ? {
                  peers: [
                    {
                      peer_id: "real-peer",
                      connected: true,
                      role: "full",
                      best_address: "127.0.0.1:21002",
                      block_height: 99,
                    },
                  ],
                }
              : {},
    );
  });
  render(<App />);
  fireEvent.click(
    await screen.findByRole("button", { name: "查看节点 Node 1" }),
  );
  await screen.findByText("18446744073709551614");
  expect(screen.getByText("125 ms")).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "节点列表" })).toBeNull();
  expect(screen.queryByRole("button", { name: "开始 Node 1" })).toBeNull();
  const previous = statusCalls;
  fireEvent.click(screen.getByRole("button", { name: "刷新节点数据" }));
  await waitFor(() => expect(statusCalls).toBeGreaterThan(previous));
  fireEvent.click(screen.getByRole("button", { name: "网络连接" }));
  await screen.findByText("real-peer");
  expect(screen.getByRole("button", { name: "切换节点" })).toBeTruthy();
});

test("desktop autostart changes only through explicit settings", async () => {
  authorize("local");
  const save = vi.fn(async (v) => v);
  window.superfastDesktop = {
    info: async () => ({ version: "test", dataDirectory: "C:/test" }),
    settings: async () => ({ closeToTray: true, launchAtLogin: false }),
    updateSettings: save,
  } as unknown as NonNullable<Window["superfastDesktop"]>;
  vi.stubGlobal("fetch", async () => new Response('{"nodes":[]}'));
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "设置" }));
  const toggle = await screen.findByRole("switch", { name: "开机启动面板" });
  await waitFor(() => expect(toggle.hasAttribute("disabled")).toBe(false));
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(toggle);
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith({
      closeToTray: true,
      launchAtLogin: true,
    }),
  );
});

test("settings shows install-local management storage and separately chosen ledger storage", async () => {
  authorize("local");
  let directory: string | undefined;
  window.superfastDesktop = {
    info: async () => ({
      version: "test",
      installationDirectory: "F:/Apps/superfast",
      dataDirectory: "F:/Apps/superfast/data",
      walletDirectory: "F:/Apps/superfast/data/wallets",
      ledgerDirectory: directory,
    }),
    settings: async () => ({ closeToTray: true, launchAtLogin: false }),
    chooseLedgerDirectory: vi.fn(async () => {
      directory = "F:/我的账本";
      return { directory };
    }),
  } as unknown as NonNullable<Window["superfastDesktop"]>;
  vi.stubGlobal("fetch", async () => new Response('{"nodes":[]}'));
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "设置" }));
  await screen.findByText("F:/Apps/superfast/data");
  expect(screen.getByText("F:/Apps/superfast")).toBeTruthy();
  expect(screen.getByText("F:/Apps/superfast/data/wallets")).toBeTruthy();
  expect(screen.getByText(/旧版 AppData 数据不会自动载入/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "选择账本位置" }));
  await screen.findByText("F:/我的账本");
  expect(screen.getByText("F:/Apps/superfast/data")).toBeTruthy();
});

test("card controls are direct, per-node, survive navigation, and show retryable errors inline", async () => {
  authorize("local");
  let oneOwned = true,
    threeOwned = false;
  let finishTwo!: (v: Response) => void, finishStop!: (v: Response) => void;
  let attemptsTwo = 0;
  const mutations: string[] = [];
  const confirm = vi.fn();
  vi.stubGlobal("confirm", confirm);
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === "/api/nodes")
      return new Response(
        JSON.stringify({
          nodes: [
            syntheticNode("1", oneOwned),
            syntheticNode("2"),
            syntheticNode("3", threeOwned),
          ],
        }),
      );
    if (url.endsWith("/start") || url.endsWith("/stop")) {
      mutations.push(url);
      if (url === "/api/nodes/2/start") {
        attemptsTwo++;
        if (attemptsTwo === 1)
          return new Promise<Response>((r) => {
            finishTwo = r;
          });
        return new Response('{"owned":true,"state":"running"}');
      }
      if (url === "/api/nodes/1/stop")
        return new Promise<Response>((r) => {
          finishStop = r;
        });
      threeOwned = true;
      return new Response('{"owned":true,"state":"running"}');
    }
    return rpcReply(init, {});
  });
  render(<App />);
  await screen.findByRole("button", { name: "开始 Node 2" });
  expect(screen.getAllByText("superfast-stage-panel")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "开始 Node 2" }));
  await waitFor(() => expect(mutations).toEqual(["/api/nodes/2/start"]));
  expect(
    (screen.getByRole("button", { name: "开始 Node 2" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "开始 Node 2" }));
  expect(attemptsTwo).toBe(1);
  fireEvent.click(screen.getByRole("button", { name: "创建与加入" }));
  fireEvent.click(screen.getByRole("button", { name: "节点管理" }));
  expect(
    (screen.getByRole("button", { name: "开始 Node 2" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "开始 Node 3" }));
  await waitFor(() => expect(mutations).toContain("/api/nodes/3/start"));
  expect(
    screen.getByRole("heading", { name: "节点管理", level: 1 }),
  ).toBeTruthy();
  finishTwo(new Response('{"error":"测试端口被占用"}', { status: 409 }));
  const failedCard = screen.getByRole("article", { name: "Node 2" });
  await within(failedCard).findByRole("alert");
  expect(within(failedCard).getByRole("alert").textContent).toContain(
    "测试端口被占用",
  );
  expect(
    within(screen.getByRole("article", { name: "Node 1" })).queryByRole(
      "alert",
    ),
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "停止 Node 1" }));
  expect(confirm).not.toHaveBeenCalled();
  await waitFor(() => expect(mutations).toContain("/api/nodes/1/stop"));
  expect(
    within(screen.getByRole("article", { name: "Node 1" })).getByRole(
      "button",
      { name: "停止 Node 1" },
    ).textContent,
  ).toBe("停止中…");
  oneOwned = false;
  finishStop(new Response('{"owned":false,"state":"stopped"}'));
  await waitFor(() =>
    expect(
      (screen.getByRole("button", { name: "开始 Node 1" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole("button", { name: "开始 Node 2" }));
  await waitFor(() => expect(attemptsTwo).toBe(2));
  await waitFor(() =>
    expect(
      within(screen.getByRole("article", { name: "Node 2" })).queryByRole(
        "alert",
      ),
    ).toBeNull(),
  );
});

test("switching detail nodes clears previous metrics and creation has no duplicate node list", async () => {
  authorize("local");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === "/api/nodes")
      return new Response(
        JSON.stringify({
          nodes: [syntheticNode("1", true), syntheticNode("2")],
        }),
      );
    if (url.includes("/2/")) {
      const input = JSON.parse(String(init.body));
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: input.id,
          error: { message: "offline" },
        }),
      );
    }
    return rpcReply(
      init,
      JSON.parse(String(init.body)).method === "getNodeStatus"
        ? { finalized_height: 17 }
        : { ok: true },
    );
  });
  render(<App />);
  fireEvent.click(
    await screen.findByRole("button", { name: "查看节点 Node 1" }),
  );
  await screen.findByText("17");
  fireEvent.click(screen.getByRole("button", { name: "返回节点列表" }));
  fireEvent.click(screen.getByRole("button", { name: "查看节点 Node 2" }));
  expect(screen.queryByText("17")).toBeNull();
  await screen.findByText("节点未运行，可返回节点管理点击「开始」。");
  expect(
    screen.getByText("最终确认高度").parentElement?.querySelector("strong")
      ?.textContent,
  ).toBe("—");
  fireEvent.click(screen.getByRole("button", { name: "创建与加入" }));
  await screen.findByRole("button", { name: "创建新网络" });
  expect(screen.queryByRole("heading", { name: "节点列表" })).toBeNull();
});

test("poll failure retains same-node data and unmount aborts requests", async () => {
  let fail = false;
  const signals: AbortSignal[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    signals.push(init.signal as AbortSignal);
    const { id, method } = JSON.parse(String(init.body));
    if (fail) throw new Error("offline");
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        id,
        result:
          method === "getNodeStatus"
            ? { finalized_height: 7 }
            : { finality_latency: { last_millis: 120 } },
      }),
    );
  });
  function Probe({ revision }: { revision: number }) {
    const state = useSnapshot("n1", revision);
    return (
      <div>
        {state.data.getNodeStatus?.finalized_height?.toString()}
        <span>{state.errors.length}</span>
      </div>
    );
  }
  const view = render(<Probe revision={0} />);
  await waitFor(() => expect(view.container.textContent).toBe("70"));
  fail = true;
  view.rerender(<Probe revision={1} />);
  await waitFor(() => expect(view.container.textContent).toBe("76"));
  view.unmount();
  expect(signals.every((s) => s.aborted)).toBe(true);
});
