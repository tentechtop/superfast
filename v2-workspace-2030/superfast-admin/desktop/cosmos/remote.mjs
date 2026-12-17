import { randomUUID, createHash } from "node:crypto";
import { readFile, writeFile, rename } from "node:fs/promises";
import { join, posix } from "node:path";
import { isIP } from "node:net";
import {
  serverInput,
  connectSSH,
  execDocker,
  sftpFor,
  sftpCall,
} from "./ssh.mjs";

export function remotePeers(value) {
  if (typeof value !== "string" || value.length > 8000)
    throw new Error("请填写远程节点能连接的引导地址。");
  const peers = value
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (
    !peers.length ||
    peers.length > 32 ||
    peers.some((p) => {
      const m = p.match(/^[a-f0-9]{40}@([a-zA-Z0-9.-]+):(\d{1,5})$/);
      return (
        !m ||
        +m[2] < 1 ||
        +m[2] > 65535 ||
        ["localhost", "0.0.0.0"].includes(m[1].toLowerCase()) ||
        m[1].startsWith("127.") ||
        (!isIP(m[1]) &&
          !/^(?=.{1,253}$)[a-zA-Z0-9]+(?:[.-][a-zA-Z0-9-]+)*$/.test(m[1]))
      );
    })
  )
    throw new Error(
      "引导地址格式为 节点ID@IP或域名:端口，不能使用 127.0.0.1。多个地址用逗号分隔。",
    );
  return [...new Set(peers)].join(",");
}
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const containerID = (s) => {
  if (!/^[a-f0-9]{64}$/.test(s)) throw new Error("Docker 未返回有效容器 ID。");
  return s;
};
export class RemoteManager {
  constructor({
    dataDirectory,
    linuxExecutable,
    Client,
    encrypt,
    decrypt,
    confirmHost,
    source,
    run = execDocker,
  }) {
    Object.assign(this, {
      linuxExecutable,
      Client,
      encrypt,
      decrypt,
      confirmHost,
      source,
      run,
    });
    this.file = join(dataDirectory, "remote-servers.json");
    this.profile = { schema: 1, servers: [], containers: [] };
    this.sessions = new Map();
    this.progress = "";
  }
  async load() {
    try {
      const p = JSON.parse(await readFile(this.file, "utf8"));
      if (
        p.schema !== 1 ||
        !Array.isArray(p.servers) ||
        p.servers.length > 32 ||
        !Array.isArray(p.containers) ||
        p.containers.length > 128
      )
        throw new Error();
      for (const s of p.servers) {
        serverInput(s);
        if (typeof s.id !== "string" || !s.fingerprint) throw new Error();
      }
      for (const c of p.containers) {
        containerID(c.id);
        if (!p.servers.some((s) => s.id === c.serverId)) throw new Error();
      }
      this.profile = p;
    } catch (e) {
      if (e.code !== "ENOENT")
        throw new Error("服务器管理记录无法读取，请保留数据并检查配置。");
    }
  }
  async save(next) {
    const tmp = this.file + "." + randomUUID() + ".tmp";
    await writeFile(tmp, JSON.stringify(next, null, 2), {
      flag: "wx",
      mode: 0o600,
    });
    await rename(tmp, this.file);
    this.profile = next;
  }
  server(id) {
    const s = this.profile.servers.find((s) => s.id === id);
    if (!s) throw new Error("请选择已添加的服务器。");
    return s;
  }
  container(id) {
    const c = this.profile.containers.find((c) => c.id === id);
    if (!c) throw new Error("请选择面板准备的节点容器。");
    return c;
  }
  snapshot() {
    return {
      servers: this.profile.servers.map(({ password, ...s }) => ({
        ...s,
        hasPassword: Boolean(password),
        connected: this.sessions.has(s.id),
      })),
      containers: this.profile.containers,
      progress: this.progress,
    };
  }
  session(id) {
    const s = this.sessions.get(id);
    if (!s) throw new Error("请先连接服务器。");
    return s;
  }
  async connect(server, password) {
    const { client, fingerprint } = await connectSSH(
      this.Client,
      server,
      password,
      this.confirmHost,
    );
    const session = { client, os: server.os };
    try {
      const info = JSON.parse(
        await this.run(session, ["info", "--format", "{{json .}}"]),
      );
      if (
        info.OSType !== "linux" ||
        !["x86_64", "amd64"].includes(info.Architecture)
      )
        throw new Error(
          "当前节点容器需要 Linux x64 Docker 引擎。Windows 主机请使用 Linux 容器模式；原生 Windows 容器尚不支持。",
        );
      return { session, fingerprint };
    } catch (e) {
      client.end();
      throw e;
    }
  }
  async addServer(value) {
    if (this.profile.servers.length >= 32)
      throw new Error("最多保存 32 台服务器。");
    const server = { ...serverInput(value), id: randomUUID() };
    if (
      typeof value.password !== "string" ||
      !value.password ||
      value.password.length > 512
    )
      throw new Error("请输入 SSH 登录密码。");
    let connected;
    try {
      connected = await this.connect(server, value.password);
      const next = {
        ...server,
        fingerprint: connected.fingerprint,
        ...(value.remember ? { password: this.encrypt(value.password) } : {}),
      };
      await this.save({
        ...this.profile,
        servers: [...this.profile.servers, next],
      });
      this.attach(server.id, connected.session);
      return server.id;
    } catch (e) {
      connected?.session.client.end();
      throw e;
    } finally {
      value.password = "";
    }
  }
  attach(id, session) {
    this.sessions.get(id)?.client.end();
    this.sessions.set(id, session);
    session.client.once("close", () => {
      if (this.sessions.get(id) === session) this.sessions.delete(id);
    });
  }
  async reconnect(value) {
    const server = this.server(value?.id);
    let password =
      value?.password || (server.password ? this.decrypt(server.password) : "");
    try {
      if (!password) throw new Error("此服务器未保存密码，请重新输入。");
      const { session } = await this.connect(server, password);
      this.attach(server.id, session);
    } finally {
      password = "";
      if (value) value.password = "";
    }
  }
  async inventory(id) {
    const session = this.session(id);
    const output = await this.run(session, [
      "ps",
      "-a",
      "--no-trunc",
      "--format",
      "{{json .}}",
    ]);
    const listed = output
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const c = JSON.parse(line),
          known = this.profile.containers.find(
            (n) => n.id === c.ID && n.serverId === id,
          );
        return {
          id: c.ID,
          name: c.Names,
          image: c.Image,
          state: c.State,
          status: c.Status,
          managed: Boolean(known),
          deployable: known?.phase === "empty" && c.State === "created",
        };
      });
    for (const c of this.profile.containers.filter((c) => c.serverId === id))
      if (!listed.some((x) => x.id === c.id))
        listed.push({
          id: c.id,
          name: c.name,
          image: c.image,
          state: "missing",
          status: c.deletion ? "删除任务待完成" : "容器不存在，管理记录保留",
          managed: true,
          deployable: false,
        });
    return listed;
  }
  async workspace(serverId) {
    const session = this.session(serverId),
      sftp = await sftpFor(session.client);
    const base = await sftpCall(sftp, "realpath", ".");
    const path = posix.join(base, "superfast-deploy-" + randomUUID());
    await sftpCall(sftp, "mkdir", path, { mode: 0o700 });
    const commandPath =
      this.server(serverId).os === "windows"
        ? path.replace(/^\/([A-Za-z]:\/)/, "$1")
        : path;
    return { sftp, path, commandPath };
  }
  async reserve(value) {
    if (this.profile.containers.length >= 128)
      throw new Error("最多保存 128 个节点容器记录。");
    const server = this.server(value?.serverId),
      session = this.session(server.id);
    if (
      !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,48}$/.test(value?.name || "") ||
      !Number.isInteger(value?.port) ||
      value.port < 1024 ||
      value.port > 65535
    )
      throw new Error(
        "容器名请使用字母、数字、短横线，P2P 端口需为 1024–65535。",
      );
    if (
      this.profile.containers.some(
        (c) =>
          c.serverId === server.id &&
          (c.name === value.name || c.port === value.port),
      )
    )
      throw new Error("这个容器名或 P2P 端口已被面板中的另一个容器使用。");
    this.progress = "正在准备节点镜像和独立存储卷";
    let work;
    try {
      const bytes = await readFile(this.linuxExecutable);
      if (bytes.subarray(0, 4).toString("hex") !== "7f454c46")
        throw new Error("Linux 节点程序缺失或无效，请检查安装文件。");
      const hash = digest(bytes),
        image = "superfast-node:core-" + hash.slice(0, 24);
      let exists = false;
      try {
        await this.run(session, [
          "image",
          "inspect",
          image,
          "--format",
          "{{.Id}}",
        ]);
        exists = true;
      } catch {}
      if (!exists) {
        work = await this.workspace(server.id);
        await sftpCall(
          work.sftp,
          "writeFile",
          posix.join(work.path, "superfastd"),
          bytes,
          { mode: 0o755 },
        );
        await sftpCall(
          work.sftp,
          "writeFile",
          posix.join(work.path, "Dockerfile"),
          'FROM scratch\nCOPY --chmod=0755 superfastd /superfastd\nENTRYPOINT ["/superfastd"]\nSTOPSIGNAL SIGTERM\n',
        );
        await this.run(session, ["build", "--tag", image, work.commandPath], {
          timeout: 180000,
          limit: 1048576,
        });
      }
      const token = randomUUID(),
        volume = "superfast-" + token;
      const id = containerID(
        await this.run(session, [
          "create",
          "--name",
          value.name,
          "--label",
          "network.superfast.panel=" + token,
          "--mount",
          `type=volume,source=${volume},target=/data`,
          "--publish",
          `0.0.0.0:${value.port}:26656`,
          "--cap-drop",
          "ALL",
          "--security-opt",
          "no-new-privileges",
          "--stop-timeout",
          "-1",
          image,
          "start",
          "--home",
          "/data",
          "--log_no_color",
          "--p2p.laddr",
          "tcp://0.0.0.0:26656",
          "--p2p.public=true",
          "--rpc.laddr",
          "tcp://127.0.0.1:26657",
          "--grpc.enable=false",
          "--json-rpc.enable=false",
          "--api.enable=false",
        ]),
      );
      const container = {
        id,
        serverId: server.id,
        name: value.name,
        port: value.port,
        volume,
        image,
        token,
        phase: "empty",
      };
      await this.save({
        ...this.profile,
        containers: [...this.profile.containers, container],
      });
      return id;
    } finally {
      work?.sftp.end();
      this.progress = "";
    }
  }
  async verified(id) {
    const c = this.container(id),
      session = this.session(c.serverId);
    const raw = JSON.parse(
      await this.run(session, ["inspect", "--format", "{{json .}}", c.id]),
    );
    if (
      raw.Id !== c.id ||
      raw.Config?.Labels?.["network.superfast.panel"] !== c.token ||
      !raw.Mounts?.some(
        (m) =>
          m.Type === "volume" &&
          m.Name === c.volume &&
          m.Destination === "/data",
      )
    )
      throw new Error("容器身份或数据卷已改变，请核对服务器上的容器。");
    return { c, session, raw };
  }
  async phase(id, value) {
    await this.save({
      ...this.profile,
      containers: this.profile.containers.map((c) =>
        c.id === id ? { ...c, ...value } : c,
      ),
    });
  }
  async deploy(value) {
    const { c, session, raw } = await this.verified(value?.containerId);
    if (c.phase !== "empty" || raw.State?.Status !== "created")
      throw new Error("请选择未部署的空节点容器，已有节点不会被覆盖。");
    const peers = remotePeers(value.peers),
      source = await this.source(value.sourceId);
    this.progress = "正在容器内生成新身份并部署节点";
    let work, initId;
    try {
      work = await this.workspace(c.serverId);
      // Record the attempt before init: a partial deployment must never be initialized again.
      await this.phase(c.id, { phase: "preparing", chainId: source.chainId });
      initId = containerID(
        await this.run(session, [
          "create",
          "--mount",
          `type=volume,source=${c.volume},target=/data`,
          c.image,
          "init",
          "container-node",
          "--chain-id",
          source.chainId,
          "--fixed-economy",
          "--home",
          "/data",
        ]),
      );
      await this.run(session, ["start", "--attach", initId]);
      await sftpCall(
        work.sftp,
        "writeFile",
        posix.join(work.path, "genesis.json"),
        source.genesis,
      );
      await this.run(session, [
        "cp",
        work.commandPath + "/genesis.json",
        c.id + ":/data/config/genesis.json",
      ]);
      await this.run(session, [
        "cp",
        c.id + ":/data/config/config.toml",
        work.commandPath + "/config.toml",
      ]);
      if (
        (
          await sftpCall(
            work.sftp,
            "stat",
            posix.join(work.path, "config.toml"),
          )
        ).size > 1048576
      )
        throw new Error("节点配置文件过大。");
      const config = (
        await sftpCall(
          work.sftp,
          "readFile",
          posix.join(work.path, "config.toml"),
        )
      ).toString("utf8");
      if (!/^persistent_peers = .*$/m.test(config))
        throw new Error("节点配置缺少连接设置。");
      await sftpCall(
        work.sftp,
        "writeFile",
        posix.join(work.path, "config.toml"),
        config.replace(
          /^persistent_peers = .*$/m,
          `persistent_peers = "${peers}"`,
        ),
      );
      await this.run(session, [
        "cp",
        work.commandPath + "/config.toml",
        c.id + ":/data/config/config.toml",
      ]);
      await this.run(session, [
        "run",
        "--rm",
        "--mount",
        `type=volume,source=${c.volume},target=/data`,
        c.image,
        "genesis",
        "validate-genesis",
        "--home",
        "/data",
      ]);
      await this.run(session, ["rm", initId]);
      initId = undefined;
      await this.phase(c.id, {
        phase: "deployed",
        genesisSHA256: source.genesisSHA256,
      });
      return c.id;
    } catch (e) {
      await this.phase(c.id, { phase: "incomplete" }).catch(() => {});
      throw new Error(
        e.message + " 已生成的数据保留，请检查后新建空容器重试。",
      );
    } finally {
      work?.sftp.end();
      this.progress = "";
    }
  }
  async action(value) {
    const { c, session } = await this.verified(value?.id);
    if (c.phase !== "deployed") throw new Error("容器尚未完成部署。");
    if (value.action === "stop" || value.action === "restart")
      await this.run(session, ["stop", "--timeout", "-1", c.id]);
    if (value.action === "start" || value.action === "restart")
      await this.run(session, ["start", c.id]);
    if (!["start", "stop", "restart"].includes(value.action))
      throw new Error("不支持的容器操作。");
  }
  async logs(id) {
    const { c, session } = await this.verified(id);
    return this.run(session, ["logs", "--tail", "150", c.id], {
      limit: 128000,
      captureStderr: true,
    });
  }
  async deletionPreview(id) {
    const c = this.container(id);
    return {
      id: c.id,
      name: c.name,
      home: `${this.server(c.serverId).host} · 容器 ${c.id}\n数据卷 ${c.volume}`,
      owned: false,
      reason:
        c.phase === "incomplete"
          ? "部署未完成，无法核验链上验证者状态。可先移除记录，保留远端数据。"
          : "",
    };
  }
  async deleteContainer(value) {
    const c = this.container(value.id);
    if (value.mode === "record") {
      await this.save({
        ...this.profile,
        containers: this.profile.containers.filter((x) => x.id !== c.id),
      });
      return;
    }
    if (value.mode !== "data" || value.name !== c.name)
      throw new Error("请确认删除方式并输入完整容器名称。");
    const session = this.session(c.serverId);
    if (!c.deletion) {
      const { raw } = await this.verified(c.id);
      if (c.phase !== "empty") {
        if (c.phase !== "deployed" || raw.State?.Status !== "running")
          throw new Error(
            "需要在线的已部署节点核验验证者状态；不会自动启动容器。",
          );
        const pub = JSON.parse(
          await this.run(session, [
            "exec",
            c.id,
            "/superfastd",
            "comet",
            "show-validator",
            "--home",
            "/data",
          ]),
        ).key;
        if (typeof pub !== "string" || Buffer.from(pub, "base64").length !== 32)
          throw new Error("无法核验共识公钥。");
        let next = "";
        for (let page = 0; page < 100; page++) {
          const args = [
            "exec",
            c.id,
            "/superfastd",
            "query",
            "staking",
            "validators",
            "--node",
            "tcp://127.0.0.1:26657",
            "--output",
            "json",
            "--limit",
            "100",
          ];
          if (next) args.push("--page-key", next);
          const result = JSON.parse(
            await this.run(session, args, { limit: 1000000 }),
          );
          const validator = result.validators?.find(
            (v) => v.consensus_pubkey?.key === pub,
          );
          if (
            validator &&
            ![1, "BOND_STATUS_UNBONDED"].includes(validator.status)
          )
            throw new Error("该节点仍是活跃或解绑中的验证者，不能删除身份。");
          if (!Array.isArray(result.validators))
            throw new Error("无法核验链上验证者名单。");
          next = result.pagination?.next_key || "";
          if (!next) break;
        }
        if (next) throw new Error("验证者名单超出核验范围。");
      }
      if (raw.Mounts.length !== 1 || c.volume !== "superfast-" + c.token)
        throw new Error("容器挂载并非独占节点数据卷。");
      const volume = JSON.parse(
        await this.run(session, [
          "volume",
          "inspect",
          "--format",
          "{{json .}}",
          c.volume,
        ]),
      );
      if (volume.Driver !== "local" || Object.keys(volume.Options || {}).length)
        throw new Error("仅可删除本机 Docker 普通专属卷。");
      const users = (
        await this.run(session, [
          "ps",
          "--all",
          "--no-trunc",
          "--filter",
          "volume=" + c.volume,
          "--format",
          "{{.ID}}",
        ])
      )
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      if (users.length !== 1 || users[0] !== c.id)
        throw new Error("该数据卷被其他容器共用，禁止删除。");
      await this.phase(c.id, {
        deletion: { stage: "checked", volumeCreatedAt: volume.CreatedAt },
      });
    }
    const current = this.container(c.id);
    try {
      if (current.deletion.stage === "checked") {
        const found = (
          await this.run(session, [
            "ps",
            "--all",
            "--no-trunc",
            "--filter",
            "id=" + c.id,
            "--format",
            "{{.ID}}",
          ])
        ).trim();
        if (found) {
          if (found !== c.id) throw new Error("容器身份发生变化。");
          await this.verified(c.id);
          await this.run(session, ["stop", "--timeout", "-1", c.id]);
          await this.run(session, ["rm", c.id]);
        }
        await this.phase(c.id, {
          deletion: { ...current.deletion, stage: "container-removed" },
        });
      }
      const remaining = (
        await this.run(session, ["volume", "ls", "--format", "{{.Name}}"])
      ).split(/\r?\n/);
      if (!remaining.includes(c.volume)) {
        await this.save({
          ...this.profile,
          containers: this.profile.containers.filter((x) => x.id !== c.id),
        });
        return;
      }
      const volume = JSON.parse(
        await this.run(session, [
          "volume",
          "inspect",
          "--format",
          "{{json .}}",
          c.volume,
        ]),
      );
      if (volume.CreatedAt !== current.deletion.volumeCreatedAt)
        throw new Error("数据卷已被替换，禁止继续清理。");
      const users = (
        await this.run(session, [
          "ps",
          "--all",
          "--no-trunc",
          "--filter",
          "volume=" + c.volume,
          "--format",
          "{{.ID}}",
        ])
      ).trim();
      if (users) throw new Error("数据卷仍被容器使用，已停止清理。");
      await this.run(session, ["volume", "rm", c.volume]);
      await this.save({
        ...this.profile,
        containers: this.profile.containers.filter((x) => x.id !== c.id),
      });
    } catch (e) {
      throw new Error("远程删除未完成，已保留记录供核对重试：" + e.message);
    }
  }
  close() {
    for (const { client } of this.sessions.values()) client.end();
    this.sessions.clear();
  }
}
