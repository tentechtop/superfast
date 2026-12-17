import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { get } from "node:http";
import { createServer } from "node:net";
import { basename, join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { RollingLogs } from "./logs.mjs";

const host = "127.0.0.1";
export const defaultPorts = { comet: 26657, p2p: 26656, grpc: 9090, evm: 8545 };
export const defaultRest = Object.freeze({ enabled: false, port: 1317 });

export function validatePorts(value) {
  const ports = Object.fromEntries(
    Object.keys(defaultPorts).map((name) => [name, value?.[name]]),
  );
  const numbers = Object.values(ports);
  if (
    numbers.some(
      (port) => !Number.isInteger(port) || port < 1024 || port > 65535,
    ) ||
    new Set(numbers).size !== numbers.length
  )
    throw new Error("四个端口必须是 1024–65535 之间互不重复的整数。");
  return ports;
}

export function validateRest(value = defaultRest, ports) {
  if (
    !value ||
    typeof value.enabled !== "boolean" ||
    !Number.isInteger(value.port) ||
    value.port < 1024 ||
    value.port > 65535
  )
    throw new Error("REST 设置无效：端口须为 1024–65535 之间的整数。");
  if (value.enabled && ports && Object.values(ports).includes(value.port))
    throw new Error("REST 端口不能与此节点的其他端口重复。");
  return { enabled: value.enabled, port: value.port };
}

export async function chainAt(home) {
  let genesis;
  try {
    genesis = await readFile(join(home, "config", "genesis.json"), "utf8");
  } catch (error) {
    if (error.code !== "ENOENT" && error.code !== "ENOTDIR")
      throw new Error("创世文件无法读取，请检查节点目录和文件权限。");
    if (basename(home).toLowerCase() === "config")
      throw new Error("选中了 config 文件夹。请返回上一级，选择节点根目录。");
    throw new Error(
      "此目录下找不到 config/genesis.json。请选择已初始化的节点根目录，例如 node1。",
    );
  }
  let chain;
  try {
    chain = JSON.parse(genesis)?.chain_id;
  } catch {
    throw new Error("config/genesis.json 格式有误，请检查创世文件。");
  }
  if (
    typeof chain !== "string" ||
    !/^superfast-(?:(?:local|testnet)-)?[1-9]\d{0,14}$/.test(chain)
  ) {
    throw new Error("该创世文件没有有效的 superfast Cosmos 链 ID。");
  }
  return chain;
}

async function checkPort(port) {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen({ host, port, exclusive: true }, resolve);
  }).catch(() => {
    throw new Error(`本机端口 ${port} 不可用，请更换端口后重试。`);
  });
  await new Promise((resolve) => server.close(resolve));
}

// Native HTTP is intentional: Fetch refuses valid local ports such as 4190.
// The caller can select only a port and one of these read-only methods.
export async function readComet(
  port,
  method,
  { timeout = 2000, maxBytes = 1048576 } = {},
) {
  if (
    !Number.isInteger(port) ||
    port < 1024 ||
    port > 65535 ||
    !["status", "net_info"].includes(method)
  )
    throw new Error("不允许的本机 RPC 请求。");
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      request.destroy();
      if (error) reject(error);
      else resolve(result);
    };
    const fail = (message, code) => Object.assign(new Error(message), { code });
    const request = get(
      { hostname: host, port, path: `/${method}`, agent: false },
      (response) => {
        if (response.statusCode !== 200) {
          finish(
            fail(`本机 RPC ${port} 返回 HTTP ${response.statusCode}。`, "ERPC"),
          );
          return;
        }
        let length = 0;
        const chunks = [];
        response.on("data", (chunk) => {
          length += chunk.length;
          if (length > maxBytes)
            finish(fail(`本机 RPC ${port} 响应过大。`, "ERPC"));
          else chunks.push(chunk);
        });
        response.on("error", () =>
          finish(fail(`本机 RPC ${port} 连接中断。`, "ERPC")),
        );
        response.on("end", () => {
          try {
            const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            if (
              !value?.result ||
              typeof value.result !== "object" ||
              Array.isArray(value.result) ||
              value.error
            )
              throw new Error();
            finish(null, value.result);
          } catch {
            finish(fail(`本机 RPC ${port} 返回了无效数据。`, "ERPC"));
          }
        });
      },
    );
    const timer = setTimeout(
      () =>
        finish(
          fail(`本机 RPC ${port} 响应超时，请查看节点日志。`, "ETIMEDOUT"),
        ),
      timeout,
    );
    request.on("error", (error) =>
      finish(
        fail(
          error.code === "ECONNREFUSED"
            ? `本机 RPC ${port} 尚未监听，请查看启动日志或端口设置。`
            : `无法连接本机 RPC ${port}，请检查节点和端口设置。`,
          error.code,
        ),
      ),
    );
  });
}

async function readStatus(node) {
  const status = await readComet(node.ports.comet, "status");
  if (status?.node_info?.network !== node.chainId)
    throw new Error("RPC 返回的链 ID 与此节点的创世文件不同，请核对端口。");
  if (node.peerId && status.node_info?.id !== node.peerId)
    throw new Error("该 RPC 端口属于另一个节点，请核对端口设置。");
  if (!/^\d+$/.test(status.sync_info?.latest_block_height || ""))
    throw new Error("RPC 未返回有效的区块高度。");
  const network = await readComet(node.ports.comet, "net_info").catch(
    () => undefined,
  );
  return {
    chain: node.chainId,
    height: status.sync_info.latest_block_height,
    syncing: status.sync_info.catching_up,
    peers: network?.n_peers,
  };
}

export class CosmosNode {
  #executable;
  #run;
  #error;
  #logs = "";
  #diskLogs;
  #logError = "";
  #logTimer;

  constructor(executable) {
    this.#executable = executable;
  }

  get owned() {
    return Boolean(this.#run);
  }

  get activeNetwork() {
    return this.#run?.identity;
  }

  async configureLogs(options) {
    if (!options) return;
    this.#diskLogs ||= new RollingLogs(options.directory, options.settings);
    await this.#diskLogs.configure(options.settings);
    this.#logError = "";
  }

  async start(home, value, logOptions, restValue, expectedIdentity) {
    if (this.owned) throw new Error("节点正在运行。");
    const ports = validatePorts(value);
    const rest = validateRest(restValue, ports);
    const chain = await chainAt(home);
    const genesis = await readFile(join(home, "config", "genesis.json"));
    const identity = {
      chainId: chain,
      genesisSHA256: createHash("sha256").update(genesis).digest("hex"),
    };
    if (expectedIdentity && (identity.chainId !== expectedIdentity.chainId || identity.genesisSHA256 !== expectedIdentity.genesisSHA256))
      throw new Error("节点的创世文件已改变，请刷新并核对网络。");
    await Promise.all(
      [...Object.values(ports), ...(rest.enabled ? [rest.port] : [])].map(
        checkPort,
      ),
    );
    await this.configureLogs(logOptions);
    if (this.#diskLogs) {
      this.#logTimer = setInterval(() => {
        void this.#diskLogs.sweep().catch(() => {
          this.#logError = "日志清理失败，请检查日志目录和磁盘权限。";
        });
      }, 60000);
      this.#logTimer.unref();
    }
    const child = spawn(
      this.#executable,
      [
        "start",
        "--managed",
        "--home",
        home,
        "--log_no_color",
        "--rpc.laddr",
        `tcp://${host}:${ports.comet}`,
        "--p2p.laddr",
        `tcp://${host}:${ports.p2p}`,
        "--grpc.address",
        `${host}:${ports.grpc}`,
        "--json-rpc.address",
        `${host}:${ports.evm}`,
        "--grpc.enable=true",
        "--json-rpc.enable=true",
        "--p2p.public=false",
        "--json-rpc.public=false",
        `--api.enable=${rest.enabled}`,
        "--api.address",
        `tcp://${host}:${rest.port}`,
      ],
      { windowsHide: true, shell: false, stdio: "pipe" },
    );
    this.#error = undefined;
    this.#logs = "";
    const run = { child, ports, chain, identity, stopping: false };
    this.#run = run;
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding("utf8");
      stream.on("data", (chunk) => {
        const clean = stripVTControlCharacters(chunk);
        this.#logs = (this.#logs + clean).slice(-24_000);
        if (this.#diskLogs && !this.#logError) {
          stream.pause();
          void this.#diskLogs
            .write(clean)
            .catch(() => {
              this.#logError =
                "日志保存失败，请检查磁盘空间和写入权限；节点仍在运行。";
            })
            .finally(() => stream.resume());
        }
      });
    }
    child.stdin.on("error", () => {});
    run.closed = new Promise((resolve) => {
      child.once("close", async (code, signal) => {
        clearInterval(this.#logTimer);
        await this.#diskLogs?.close().catch(() => {
          this.#logError = "日志文件关闭失败，请检查磁盘。";
        });
        this.#run = undefined;
        if (!this.#error && (!run.stopping || code !== 0))
          this.#error = `节点已退出 (${signal ?? code ?? "未知"})，请查看日志。`;
        resolve(code);
      });
    });
    await new Promise((resolve, reject) => {
      child.once("spawn", resolve);
      child.on("error", (error) => {
        this.#error = error.message;
        reject(error);
      });
    });
  }

  async stop() {
    const run = this.#run;
    if (!run) return;
    if (!run.stopping) {
      run.stopping = true;
      run.child.stdin.end("shutdown\n");
    }
    let timeout;
    try {
      const code = await Promise.race([
        run.closed,
        new Promise((_, reject) => {
          timeout = setTimeout(
            () => reject(new Error("节点尚未完成停机，请查看日志后重试。")),
            30_000,
          );
        }),
      ]);
      if (code !== 0) throw new Error(this.#error || "节点未正常退出。");
    } finally {
      clearTimeout(timeout);
    }
  }

  async status(node) {
    const run = this.#run;
    const base = {
      owned: Boolean(run),
      stopping: Boolean(run?.stopping),
      error: this.#error,
      logs: this.#logs,
      logError: this.#logError,
    };
    if (run?.stopping || (!run && !node?.chainId)) return base;
    try {
      const status = await readStatus(
        run ? { ...node, ports: run.ports, chainId: run.chain } : node,
      );
      if (this.#run !== run || run?.stopping) return this.status(node);
      return {
        ...base,
        ...status,
        external: !run,
        logs: run ? base.logs : "",
      };
    } catch (error) {
      if (this.#run !== run || run?.stopping) return this.status(node);
      if (!run && error.code === "ECONNREFUSED") return base;
      return { ...base, rpc: error.message };
    }
  }
}
