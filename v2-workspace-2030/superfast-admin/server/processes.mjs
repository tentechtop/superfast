import { spawn, execFile } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { createServer } from "node:net";
import { parse } from "lossless-json";
import { managedInput } from "./managed-input.mjs";

async function checkPort(port, host) {
  const server = createServer();
  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, host, resolve);
    });
  } finally {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
  }
}

export class Processes {
  #managed;
  #spawn;
  #execute;
  #inputFactory;
  #inputs = new Map();
  constructor({
    managed = false,
    spawnProcess = spawn,
    execute = promisify(execFile),
    inputFactory = managedInput,
  } = {}) {
    this.#managed = managed;
    this.#spawn = spawnProcess;
    this.#execute = execute;
    this.#inputFactory = inputFactory;
  }
  #children = new Map();
  #last = new Map();
  #pending = new Map();
  #stopping = new Map();
  #restarting = new Set();
  #states = new Map();
  #closed = false;
  status(node) {
    const child = this.#children.get(node.id);
    return {
      configurable: Boolean(node.executable),
      owned: Boolean(child),
      state:
        this.#states.get(node.id) ||
        (child
          ? "running"
          : this.#last.get(node.id)?.error
            ? "failed"
            : "stopped"),
      pid: child?.pid,
      error: this.#last.get(node.id)?.error,
    };
  }
  start(node) {
    if (this.#closed) return Promise.reject(new Error("管理服务正在关闭"));
    if (
      this.#pending.has(node.id) ||
      this.#children.has(node.id) ||
      this.#restarting.has(node.id)
    )
      return Promise.reject(new Error("节点已启动或正在启动"));
    return this.#beginStart(node);
  }
  #beginStart(node) {
    this.#states.set(node.id, "starting");
    this.#last.delete(node.id);
    const operation = this.#start(node)
      .catch((error) => {
        this.#last.set(node.id, { error: error.message });
        throw error;
      })
      .finally(() => {
        this.#pending.delete(node.id);
        if (this.#states.get(node.id) === "starting")
          this.#states.delete(node.id);
      });
    this.#pending.set(node.id, operation);
    return operation;
  }
  async #start(node) {
    if (!node.executable)
      throw new Error("此节点由外部进程管理，未配置启动程序");
    if (this.#children.has(node.id)) throw new Error("节点已由本服务启动");
    await Promise.all([access(node.executable), access(node.configPath)]);
    const environment = {
      ...process.env,
      ...(this.#managed
        ? { LOG_DIR: node.logsDirectory, LOG_FILE: "node.log" }
        : {}),
      LOG_CONSOLE: "false",
    };
    let expectedChainID = node.chainID;
    if (this.#managed) {
      await this.#execute(
        node.executable,
        ["-config", node.configPath, "-check-config"],
        {
          windowsHide: true,
          timeout: 20000,
          maxBuffer: 65536,
          env: environment,
        },
      );
      const config = parse(await readFile(node.configPath, "utf8"));
      expectedChainID = config.chain_id;
      await checkPort(
        Number(config.rpc_port),
        config.rpc_listen_ip || "127.0.0.1",
      );
      await checkPort(
        Number(config.listen_port),
        config.listen_ip || "127.0.0.1",
      );
    }
    // Never accept command strings, shell flags or executable paths from HTTP.
    const prepared = this.#managed ? await this.#inputFactory() : undefined;
    let child;
    try {
      child = this.#spawn(
        node.executable,
        ["-config", node.configPath, ...(this.#managed ? ["-managed"] : [])],
        {
          shell: false,
          windowsHide: true,
          stdio: [
            prepared?.descriptor ?? (this.#managed ? "pipe" : "ignore"),
            "ignore",
            "pipe",
          ],
          env: environment,
        },
      );
    } catch (error) {
      prepared?.input.destroy();
      throw error;
    } finally {
      prepared?.releaseReader();
    }
    const input = prepared?.input || child.stdin;
    this.#inputs.set(node.id, input);
    child.once("close", () => input?.destroy());
    this.#children.set(node.id, child);
    input?.on("error", () => {});
    this.#last.delete(node.id);
    child.stderr.resume();
    let expectedExit = false;
    child.once("exit", (code, signal) => {
      expectedExit = this.#states.get(node.id) === "stopping";
      this.#children.delete(node.id);
      this.#inputs.delete(node.id);
      this.#states.delete(node.id);
      this.#last.set(node.id, {
        error:
          expectedExit && code === 0
            ? undefined
            : `节点意外退出 (${signal || code})，请查看此节点日志`,
      });
    });
    try {
      await new Promise((resolve, reject) => {
        child.once("spawn", resolve);
        child.once("error", reject);
      });
      if (this.#managed) {
        const deadline = Date.now() + 20000;
        let ready = false;
        while (this.#children.get(node.id) === child && Date.now() < deadline) {
          try {
            const response = await fetch(node.rpc, {
              method: "POST",
              redirect: "error",
              body: '{"jsonrpc":"2.0","id":1,"method":"getNodeStatus","params":[]}',
              signal: AbortSignal.timeout(750),
            });
            const value = await response.json();
            if (
              response.ok &&
              value.id === 1 &&
              value.result?.chain_id === expectedChainID
            ) {
              ready = true;
              break;
            }
          } catch {
            /* Wait for this owned node's RPC, not consensus quorum. */
          }
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        if (!ready || this.#children.get(node.id) !== child) {
          if (this.#children.get(node.id) === child)
            await this.#stopChild(node, child);
          throw new Error(
            this.#last.get(node.id)?.error ||
              "节点启动未就绪，请查看此节点日志后重试",
          );
        }
      }
    } catch (error) {
      if (child.pid === undefined) {
        this.#children.delete(node.id);
        this.#inputs.delete(node.id);
      }
      this.#last.set(node.id, { error: error.message });
      throw error;
    }
    this.#states.delete(node.id);
    return this.status(node);
  }
  restart(node) {
    if (
      this.#closed ||
      this.#restarting.has(node.id) ||
      this.#pending.has(node.id) ||
      this.#stopping.has(node.id)
    )
      return Promise.reject(new Error("节点正在操作或管理服务正在关闭"));
    if (!this.#children.has(node.id))
      return Promise.reject(new Error("只允许重启由本服务启动的进程"));
    this.#restarting.add(node.id);
    return this.stop(node)
      .then(() => {
        if (this.#closed) throw new Error("管理服务正在关闭");
        return this.#beginStart(node);
      })
      .finally(() => this.#restarting.delete(node.id));
  }
  stop(node) {
    if (this.#stopping.has(node.id)) return this.#stopping.get(node.id);
    const operation = this.#stop(node).finally(() =>
      this.#stopping.delete(node.id),
    );
    this.#stopping.set(node.id, operation);
    return operation;
  }
  async #stop(node) {
    await this.#pending.get(node.id)?.catch(() => {});
    const child = this.#children.get(node.id);
    if (!child) throw new Error("只允许停止由本服务启动的进程");
    return this.#stopChild(node, child);
  }
  async #stopChild(node, child) {
    this.#states.set(node.id, "stopping");
    await new Promise((resolve, reject) => {
      let watchdog;
      const timer = setTimeout(
        () => {
          if (this.#managed) {
            reject(
              new Error("节点仍在安全关闭，请稍后重试；账本不会被强制中断"),
            );
            return;
          }
          child.kill("SIGKILL");
          watchdog = setTimeout(
            () => reject(new Error("节点未及时退出")),
            2000,
          );
        },
        this.#managed ? 15000 : 5000,
      );
      const onExit = () => {
        clearTimeout(timer);
        clearTimeout(watchdog);
        child.removeListener("error", onError);
        resolve();
      };
      const onError = (error) => {
        clearTimeout(timer);
        clearTimeout(watchdog);
        child.removeListener("exit", onExit);
        reject(error);
      };
      child.once("exit", onExit);
      child.once("error", onError);
      if (this.#managed) {
        const input = this.#inputs.get(node.id);
        if (input && !input.writableEnded) input.end();
      } else child.kill("SIGTERM");
    });
    return this.status(node);
  }
  async close(nodes) {
    this.#closed = true;
    await Promise.allSettled(this.#pending.values());
    const outcomes = await Promise.allSettled(
      nodes
        .filter((node) => this.#children.has(node.id))
        .map((node) => this.stop(node)),
    );
    const errors = outcomes
      .filter((outcome) => outcome.status === "rejected")
      .map((outcome) => outcome.reason);
    if (errors.length)
      throw new AggregateError(errors, "部分本服务启动的节点未停止");
  }
}
