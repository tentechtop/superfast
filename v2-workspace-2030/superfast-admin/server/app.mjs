import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { open, readFile, stat } from "node:fs/promises";
import { resolve, sep, extname, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { forwardRPC } from "./rpc.mjs";
import { Processes } from "./processes.mjs";
import { regularFileInDirectory } from "./config.mjs";

const dist = resolve(dirname(fileURLToPath(import.meta.url)), "../dist");
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};
const json = (res, status, value) => {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(value));
};

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1 << 20) throw new Error("请求超过 1 MiB");
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return { request: JSON.parse(raw), raw };
}

export function createAdminServer(
  nodes,
  {
    token = randomBytes(32).toString("hex"),
    devOrigin,
    staticRoot = dist,
    processes = new Processes(),
    beforeControl = () => {},
    nativeWallet,
  } = {},
) {
  if (devOrigin) {
    const origin = new URL(devOrigin);
    if (
      origin.protocol !== "http:" ||
      !["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname) ||
      origin.origin !== devOrigin
    )
      throw new Error("开发来源必须是本机 HTTP origin");
  }
  const inventory = () =>
    nodes.map((node) => ({
      id: node.id,
      name: node.name,
      rpc: node.rpc,
      chainID: node.chainID,
      dataDirectory: node.dataDirectory,
      logsConfigured: Boolean(node.logsDirectory),
      pairingConfigured: Boolean(node.pairingImage),
      process: processes.status(node),
    }));
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    );
    const abort = new AbortController();
    req.once("aborted", () => abort.abort());
    try {
      const host = new URL(`http://${req.headers.host}`);
      if (!["127.0.0.1", "localhost", "[::1]"].includes(host.hostname))
        return json(res, 403, { error: "只允许本机访问" });
      if (
        req.headers.origin &&
        req.headers.origin !== host.origin &&
        req.headers.origin !== devOrigin
      )
        return json(res, 403, { error: "请求来源不允许" });
      const url = new URL(req.url, host);
      if (url.pathname.startsWith("/api/")) {
        const supplied = Buffer.from(
          (req.headers.authorization || "").replace(/^Bearer /, ""),
        );
        const expected = Buffer.from(token);
        if (
          supplied.length !== expected.length ||
          !timingSafeEqual(supplied, expected)
        )
          return json(res, 401, {
            error: "会话无效，请使用服务启动时提供的管理地址",
          });
        if (url.pathname === "/api/nodes" && req.method === "GET")
          return json(res, 200, { nodes: inventory() });
        // Public intents and signatures only. HTTP cannot unlock a local vault.
        const walletAction =
          /^\/api\/wallet\/(snapshot|receive|quote|submit|history|cancel)$/.exec(
            url.pathname,
          )?.[1];
        if (walletAction && nativeWallet && req.method === "POST") {
          const { request } = await readBody(req);
          if (walletAction === "quote" && request.walletID !== "")
            throw new Error("HTTP 不能操作本机钱包");
          const actions = {
            snapshot: (i) => nativeWallet.snapshot(i),
            receive: (i) => nativeWallet.receive(i),
            quote: (i) => nativeWallet.quote(i),
            submit: (i) => nativeWallet.submitExternal(i),
            history: (i) => nativeWallet.history(i),
            cancel: (i) => nativeWallet.cancel(i.quoteID),
          };
          return json(res, 200, await actions[walletAction](request));
        }
        const match =
          /^\/api\/nodes\/([a-zA-Z0-9_-]+)\/(rpc|logs|pairing-code|start|stop|restart)$/.exec(
            url.pathname,
          );
        const node =
          match && nodes.find((candidate) => candidate.id === match[1]);
        if (!node) return json(res, 404, { error: "未知节点或 API" });
        const action = match[2];
        const method = ["rpc", "start", "stop", "restart"].includes(action)
          ? "POST"
          : "GET";
        if (req.method !== method)
          return json(res, 405, { error: "请求方法不允许" });
        if (action === "rpc") {
          const input = await readBody(req);
          const { body, trace } = await forwardRPC(
            node,
            input.request,
            abort.signal,
            input.raw,
          );
          if (trace) res.setHeader("X-Request-ID", trace);
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(body);
        }
        if (action === "start") {
          beforeControl(node, action);
          let online = false;
          try {
            await forwardRPC(
              node,
              { jsonrpc: "2.0", id: 1, method: "getHealth", params: [] },
              AbortSignal.timeout(1000),
            );
            online = true;
          } catch {
            /* An offline configured node can be started. */
          }
          if (online)
            return json(res, 409, { error: "节点已在线，不能重复启动" });
          beforeControl(node, action);
          return json(res, 202, await processes.start(node));
        }
        if (action === "stop") {
          beforeControl(node, action);
          return json(res, 200, await processes.stop(node));
        }
        if (action === "restart") {
          beforeControl(node, action);
          return json(res, 202, await processes.restart(node));
        }
        if (action === "logs") {
          if (!node.logsDirectory)
            return json(res, 404, { error: "未配置本地日志目录" });
          const path = await regularFileInDirectory(
            node.logsDirectory,
            "node.log",
          );
          const file = await open(path, "r");
          try {
            const info = await file.stat();
            if (!info.isFile()) throw new Error("日志不是普通文件");
            const size = Math.min(info.size, 256 << 10);
            const buffer = Buffer.alloc(size);
            await file.read(buffer, 0, size, info.size - size);
            const lines = buffer.toString("utf8").split("\n");
            if (info.size > size) lines.shift();
            const entries = lines.filter(Boolean).slice(-200);
            return json(res, 200, { path, bytes: info.size, entries });
          } finally {
            await file.close();
          }
        }
        if (
          !node.pairingImage ||
          basename(node.pairingImage) !== "pairing-qr.png"
        )
          return json(res, 404, { error: "未配置本地配对图像" });
        const status = JSON.parse(
          (
            await forwardRPC(
              node,
              {
                jsonrpc: "2.0",
                id: 1,
                method: "getValidatorPairing",
                params: [],
              },
              abort.signal,
            )
          ).body,
        ).result;
        if (
          !status?.enabled ||
          status.state !== "pending" ||
          status.expires_at_unix_millis <= Date.now()
        )
          return json(res, 409, { error: "配对会话未启用或已过期" });
        const path = await regularFileInDirectory(
          dirname(node.pairingImage),
          "pairing-qr.png",
        );
        const info = await stat(path);
        if (!info.isFile() || info.size > 1 << 20)
          throw new Error("配对图像大小无效");
        const image = await readFile(path);
        if (
          !image
            .subarray(0, 8)
            .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        )
          throw new Error("配对图像格式无效");
        return json(res, 200, { png_base64: image.toString("base64") });
      }
      if (req.method !== "GET")
        return json(res, 405, { error: "请求方法不允许" });
      const path = resolve(
        staticRoot,
        "." +
          decodeURIComponent(
            url.pathname === "/" ? "/index.html" : url.pathname,
          ),
      );
      if (!path.startsWith(resolve(staticRoot) + sep) || !mime[extname(path)])
        return json(res, 404, { error: "页面资源不存在" });
      const data = await readFile(path);
      res.writeHead(200, { "Content-Type": mime[extname(path)] });
      res.end(data);
    } catch (error) {
      if (!res.headersSent && !res.destroyed)
        json(res, error.code === "ENOENT" ? 404 : 400, {
          error: error.message,
        });
    }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 5000;
  return {
    server,
    token,
    inventory,
    processes,
    async close() {
      await nativeWallet?.close();
      await processes.close(nodes);
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
