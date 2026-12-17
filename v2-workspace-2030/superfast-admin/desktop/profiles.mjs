import {
  mkdir,
  readFile,
  writeFile,
  rename,
  stat,
  unlink,
  realpath,
  open,
} from "node:fs/promises";
import { join, dirname, isAbsolute } from "node:path";
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { validateNodes } from "../server/config.mjs";
import { parse } from "lossless-json";

const exec = promisify(execFile);
const cleanEnv = () =>
  Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("LOG_")),
  );
import { listenLoopback } from "../server/ports.mjs";

export async function freePort(exclude = []) {
  for (let i = 0; i < 16; i++) {
    const server = createServer();
    await listenLoopback(server);
    const port = server.address().port;
    await new Promise((resolve) => server.close(resolve));
    if (port >= 16384 && !exclude.includes(port)) return port;
  }
  throw new Error("没有可用的本机端口");
}
export class ProfileStore {
  constructor(root, executable) {
    this.root = root;
    this.executable = executable;
    this.nodes = [];
    this.pending = false;
    this.ledgerDirectory = undefined;
  }
  async load() {
    await mkdir(join(this.root, "profiles"), { recursive: true });
    await mkdir(join(this.root, "imports"), { recursive: true });
    try {
      const value = parse(
        await readFile(join(this.root, "storage.json"), "utf8"),
      );
      if (
        !value ||
        Object.keys(value).length !== 1 ||
        typeof value.ledgerDirectory !== "string" ||
        !isAbsolute(value.ledgerDirectory)
      )
        throw new Error("invalid storage preferences");
      this.ledgerDirectory = value.ledgerDirectory;
    } catch (error) {
      if (error.code !== "ENOENT")
        throw new Error("账本位置配置损坏，请保留数据并联系支持");
    }
    try {
      this.nodes.push(
        ...validateNodes(
          JSON.parse(await readFile(join(this.root, "nodes.json"), "utf8")),
        ).map((node) => ({
          ...node,
          executable: this.executable,
          dataDirectory:
            node.dataDirectory ||
            (node.logsDirectory ? dirname(node.logsDirectory) : undefined),
        })),
      );
    } catch (error) {
      if (error.code !== "ENOENT")
        throw new Error("节点列表损坏，请保留数据并联系支持");
    }
    // Runtime always comes from this installed version, never a renderer path.
    return this.nodes;
  }
  async selectLedgerDirectory(directory) {
    if (this.pending) throw new Error("正在准备节点配置，请稍候再选择账本位置");
    this.pending = true;
    try {
      if (typeof directory !== "string" || !isAbsolute(directory))
        throw new Error("请选择绝对路径的账本目录");
      const selected = await realpath(directory);
      if (!(await stat(selected)).isDirectory())
        throw new Error("请选择一个文件夹");
      const probe = join(selected, `.superfast-write-${randomUUID()}.tmp`);
      const handle = await open(probe, "wx", 0o600);
      await handle.close();
      await unlink(probe);
      const temporary = join(this.root, `storage-${randomUUID()}.tmp`);
      await writeFile(
        temporary,
        JSON.stringify({ ledgerDirectory: selected }) + "\n",
        { flag: "wx", mode: 0o600 },
      );
      await rename(temporary, join(this.root, "storage.json"));
      this.ledgerDirectory = selected;
      return { directory: selected };
    } finally {
      this.pending = false;
    }
  }
  async check(id) {
    const node = this.nodes.find((node) => node.id === id);
    if (!node) throw new Error("未知节点");
    await exec(this.executable, ["-config", node.configPath, "-check-config"], {
      windowsHide: true,
      timeout: 20000,
      maxBuffer: 65536,
      env: cleanEnv(),
    });
    return { ok: true, message: "配置有效，未启动节点或打开账本" };
  }
  async import(source) {
    if (this.pending) throw new Error("正在导入配置，请稍候");
    if (this.nodes.length >= 32) throw new Error("最多管理 32 个节点");
    if (!this.ledgerDirectory) throw new Error("请先选择账本保存位置");
    this.pending = true;
    const id = randomUUID(),
      manifest = join(this.root, "imports", `${id}.json`);
    try {
      // An unavailable drive is an error; never silently fall back to C:.
      if (!(await stat(this.ledgerDirectory)).isDirectory())
        throw new Error("账本目录不可用");
      const profiles = join(this.ledgerDirectory, "superfast-node-ledgers");
      await mkdir(profiles, { recursive: true, mode: 0o700 });
      const info = await stat(source);
      if (!info.isFile() || info.size > 1 << 20)
        throw new Error("请选择不超过 1 MiB 的 JSON 配置");
      const raw = await readFile(source, "utf8");
      const value = parse(raw); // inspect losslessly; never rewrite chain amounts.
      if (value.ready === true && value.network_parameters)
        await writeFile(manifest, raw, { flag: "wx", mode: 0o600 });
      else
        await exec(
          this.executable,
          ["-config", source, "-export-network", manifest],
          {
            windowsHide: true,
            timeout: 20000,
            maxBuffer: 65536,
            env: cleanEnv(),
          },
        );
      const rpc = await freePort(),
        p2p = await freePort([rpc]);
      const { stdout } = await exec(
        this.executable,
        [
          "-init-desktop",
          join(profiles, id),
          "-network-manifest",
          manifest,
          "-rpc-port",
          String(rpc),
          "-p2p-port",
          String(p2p),
        ],
        {
          windowsHide: true,
          timeout: 20000,
          maxBuffer: 65536,
          env: cleanEnv(),
        },
      );
      const metadata = JSON.parse(stdout);
      const node = validateNodes({
        nodes: [
          {
            id,
            ...metadata,
            dataDirectory: dirname(metadata.logsDirectory),
            executable: this.executable,
          },
        ],
      })[0];
      const next = [...this.nodes, node];
      const temporary = join(this.root, `nodes-${id}.tmp`);
      await writeFile(
        temporary,
        JSON.stringify({ nodes: next }, null, 2) + "\n",
        { flag: "wx", mode: 0o600 },
      );
      await rename(temporary, join(this.root, "nodes.json"));
      this.nodes.push(node);
      return { id, name: node.name, chainID: node.chainID };
    } catch (error) {
      // The core's stderr may mention local paths, but raw config/seed contents
      // and stdout are never forwarded to the page or diagnostics.
      throw new Error(error.stderr?.trim().slice(0, 600) || error.message);
    } finally {
      this.pending = false;
      await unlink(manifest).catch(() => {});
    }
  }
}
