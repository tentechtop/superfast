import { createHash } from "node:crypto";
import { isIP } from "node:net";

export function serverInput(value) {
  const name = String(value?.name || "").trim();
  const host = String(value?.host || "").trim();
  const username = String(value?.username || "").trim();
  if (
    !name ||
    name.length > 60 ||
    !isIP(host) ||
    !Number.isInteger(value?.port) ||
    value.port < 1 ||
    value.port > 65535 ||
    !/^[A-Za-z0-9_.\\@-]{1,80}$/.test(username) ||
    !["linux", "windows"].includes(value?.os)
  )
    throw new Error("请填写服务器名称、有效 IP、SSH 端口、账号和操作系统。");
  return { name, host, port: value.port, username, os: value.os };
}
export function dockerCommand(os, args) {
  if (
    !Array.isArray(args) ||
    args.some((v) => typeof v !== "string" || /[\0\r\n]/.test(v))
  )
    throw new Error("无效的容器命令。");
  const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
  if (os === "linux") return "docker " + args.map(quote).join(" ");
  const ps =
    "& docker " +
    args.map((s) => "'" + s.replaceAll("'", "''") + "'").join(" ") +
    "; exit $LASTEXITCODE";
  return (
    "powershell.exe -NoLogo -NoProfile -NonInteractive -EncodedCommand " +
    Buffer.from(ps, "utf16le").toString("base64")
  );
}
export async function connectSSH(Client, server, password, confirmHost) {
  const client = new Client();
  let fingerprint = "",
    connectionError = "";
  await new Promise((resolve, reject) => {
    let settled = false;
    const fail = (message) => {
      if (settled) return;
      settled = true;
      client.end();
      reject(new Error(message));
    };
    client.once("ready", () => {
      settled = true;
      resolve();
    });
    client.on("error", () =>
      fail(
        connectionError ||
          "SSH 连接失败，请检查 IP、端口、账号密码和服务器 SSH 服务。",
      ),
    );
    client.once("close", () => fail("SSH 连接已关闭。"));
    client.connect({
      host: server.host,
      port: server.port,
      username: server.username,
      password,
      readyTimeout: 60000,
      keepaliveInterval: 15000,
      keepaliveCountMax: 3,
      hostVerifier(key, reply) {
        fingerprint =
          "SHA256:" +
          createHash("sha256").update(key).digest("base64").replace(/=+$/, "");
        if (server.fingerprint) {
          if (server.fingerprint !== fingerprint) {
            connectionError =
              "服务器指纹已改变，连接已拒绝。请核实服务器身份后重新添加。";
            reply(false);
            fail(connectionError);
          } else reply(true);
        } else
          Promise.resolve(confirmHost({ ...server, fingerprint })).then(
            (ok) => reply(Boolean(ok)),
            () => reply(false),
          );
      },
    });
  });
  return { client, fingerprint };
}
export function execDocker(
  session,
  args,
  { timeout = 30000, limit = 1048576, captureStderr = false } = {},
) {
  return new Promise((resolve, reject) => {
    let channel,
      settled = false,
      bytes = 0,
      output = "";
    const done = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) {
        channel?.close();
        reject(error);
      } else resolve(output.trim());
    };
    const timer = setTimeout(
      () =>
        done(
          new Error("服务器操作超时，请刷新容器状态后检查；未强制终止节点。"),
        ),
      timeout,
    );
    session.client.exec(dockerCommand(session.os, args), (error, stream) => {
      if (error) {
        done(new Error("服务器未能执行 Docker，请检查 Docker 和账号权限。"));
        return;
      }
      channel = stream;
      if (settled) {
        stream.close();
        return;
      }
      const collect = (chunk) => {
        bytes += chunk.length;
        if (bytes > limit) done(new Error("容器响应超过大小限制。"));
        else output += chunk.toString("utf8");
      };
      stream.on("data", collect);
      if (captureStderr) stream.stderr.on("data", collect);
      else stream.stderr.resume();
      stream.on("error", () => done(new Error("服务器操作连接中断。")));
      stream.on("close", (code) =>
        done(
          code === 0
            ? null
            : new Error(
                `Docker ${args[0]} 未完成，请检查容器状态、磁盘和账号权限。`,
              ),
        ),
      );
    });
  });
}
export async function sftpFor(client) {
  return new Promise((resolve, reject) =>
    client.sftp((error, sftp) =>
      error ? reject(new Error("服务器 SFTP 不可用。")) : resolve(sftp),
    ),
  );
}
export function sftpCall(sftp, method, ...args) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      sftp.end();
      reject(new Error("服务器文件传输超时，已中止本次传输。"));
    }, 120000);
    sftp[method](...args, (error, result) => {
      clearTimeout(timer);
      if (error) reject(new Error(`服务器文件操作 ${method} 未完成。`));
      else resolve(result);
    });
  });
}
