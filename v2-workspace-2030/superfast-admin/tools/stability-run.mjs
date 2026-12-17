// Long-running, explicitly authorized disposable chain. No automatic restarts,
// old profiles, public ports, installed app execution or original wallet use.
import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  readFile,
  writeFile,
  appendFile,
  rename,
  readdir,
  stat,
  access,
} from "node:fs/promises";
import { resolve, dirname, basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { createServer } from "node:net";
import { parse } from "lossless-json";
import { Processes } from "../server/processes.mjs";
import { freePort } from "../desktop/profiles.mjs";
import { StabilityObserver, compareCanonical } from "./stability-observer.mjs";
const execute = promisify(execFile);
const project = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [action, rootArg, hoursArg = "24"] = process.argv.slice(2);
const root = resolve(rootArg || "");
assert.equal(dirname(root), resolve(project, "../superfast-node/tmp"));
assert(basename(root).startsWith("superfast-stage-"));
const statePath = join(root, "stability-status.json");
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
if (action === "stop") {
  await access(join(root, "ownership.json"));
  await writeFile(join(root, "stop.request"), new Date().toISOString());
  console.log(
    "Safe shutdown requested; supervisor closes only its managed stdin pipes.",
  );
} else if (action === "status") {
  const status = JSON.parse(await readFile(statePath, "utf8"));
  let supervisorAlive = true;
  try {
    process.kill(status.supervisorPID, 0);
  } catch {
    supervisorAlive = false;
  }
  console.log(
    JSON.stringify(
      {
        ...status,
        supervisorAlive,
        sampleAgeSeconds: Math.round(
          (Date.now() - Date.parse(status.lastSampleAt || status.startedAt)) /
            1000,
        ),
      },
      null,
      2,
    ),
  );
} else {
  assert.equal(action, "run", "run/status/stop required");
  const hours = Number(hoursArg);
  assert(
    Number.isFinite(hours) && hours > 0 && hours <= 168,
    "duration must be >0..168 hours",
  );
  await run(hours);
}
async function run(hours) {
  const core = resolve(
    project,
    "release/0.2.0-preview.13/windows-x64/win-unpacked/resources/runtime/superfast-node.exe",
  );
  const arm = resolve(
    project,
    "release/0.2.0-preview.13/linux-all/linux-arm64-unpacked/resources/runtime/superfast-node",
  );
  const tool = resolve(
    project,
    "../superfast-node/tmp/build/reward13-final-stagenet.exe",
  );
  const hash = async (p) =>
    createHash("sha256")
      .update(await readFile(p))
      .digest("hex");
  assert.equal(
    await hash(core),
    "ada5ed73ed966a790098635a9562a5d5c6756141ca097a63eb31b64f194e7bc7",
  );
  assert.equal(
    await hash(arm),
    "af5a6a750a0a4e31f532afbeca0bec6d792bb4319bcb3118611553b3fa38c320",
  );
  const base = randomInt(22000, 47000);
  await execute(
    tool,
    [
      "-mode",
      "prepare",
      "-root",
      root,
      "-rpc-port",
      String(base),
      "-p2p-port",
      String(base + 10),
    ],
    { windowsHide: true },
  );
  const plan = JSON.parse(await readFile(join(root, "manifest.json"), "utf8"));
  const nodes = [];
  for (const n of plan.nodes) {
    const config = parse(await readFile(n.config, "utf8")); // this new synthetic stage only
    nodes.push({
      id: `node${n.index}`,
      kind: "validator",
      name: `Stability ${n.index}`,
      rpc: n.rpc,
      executable: core,
      configPath: n.config,
      chainID: plan.chain_id,
      logsDirectory: String(config.logging.directory),
      dataDirectory: String(config.data_path),
      p2pPort: Number(config.listen_port),
    });
  }
  await execute(
    core,
    [
      "-config",
      nodes[0].configPath,
      "-export-network",
      join(root, "public-network.json"),
    ],
    { windowsHide: true },
  );
  const manifest = JSON.parse(
    await readFile(join(root, "public-network.json"), "utf8"),
  );
  const started = Date.now(),
    deadline = started + hours * 3600000;
  const supervisor = new Processes({ managed: true });
  const report = {
    schema: 1,
    stage: root,
    phase: "starting",
    supervisorPID: process.pid,
    startedAt: new Date(started).toISOString(),
    plannedEndAt: new Date(deadline).toISOString(),
    durationHours: hours,
    chainID: plan.chain_id,
    chainIdentity: manifest.chain_identity_hash,
    windowsSHA256: await hash(core),
    armSHA256: await hash(arm),
    scope:
      "Four Windows loopback validators and one Xiaomi Termux full node via USB ADB; synthetic funded identities only; no automatic restart, WAN or installed application test.",
    phone: { state: "waiting_for_usb" },
    samples: 0,
    canonicalChecks: 0,
    fiveNodeCanonicalChecks: 0,
    alertCount: 0,
    everHadAnomaly: false,
    activeIssues: [],
    workload: {
      type: "4 real signed transfers every 5 minutes",
      batches: 0,
      transactions: 0,
      failures: 0,
    },
    resourceLimits: {
      hostMinimumFreeBytes: 20 * 1024 ** 3,
      stageMaximumBytes: 64 * 1024 ** 3,
      phoneMinimumFreeKiB: 2 * 1024 ** 2,
    },
    endReason: null,
  };
  const ownership = {
    supervisorPID: process.pid,
    stage: root,
    startedAt: report.startedAt,
    serial: "11785d69",
    remoteDirectory: null,
    forwards: [],
    reverses: [],
    windows: [],
  };
  const persist = async () => {
    const tmp = join(root, "stability-status.next.json");
    await writeFile(tmp, JSON.stringify(report, null, 2) + "\n");
    for (let attempt = 0; ; attempt++) {
      try {
        await rename(tmp, statePath);
        break;
      } catch (error) {
        if (attempt === 4) throw error;
        await sleep(100);
      }
    }
    await writeFile(
      join(root, "ownership.json"),
      JSON.stringify(ownership, null, 2) + "\n",
    );
  };
  const event = async (type, data = {}) =>
    appendFile(
      join(root, "stability-events.jsonl"),
      JSON.stringify({ at: new Date().toISOString(), type, ...data }) + "\n",
    );
  const adb = async (...args) =>
    (
      await execute("adb", ["-s", ownership.serial, ...args], {
        windowsHide: true,
        timeout: 12000,
        maxBuffer: 1 << 20,
      })
    ).stdout.trim();
  const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
  const command = (s) =>
    `run-as com.termux /data/data/com.termux/files/usr/bin/bash --noprofile --norc -c ${quote("umask 077; export PATH=/data/data/com.termux/files/usr/bin:/system/bin; " + s)}`;
  const shell = async (s) => adb("shell", command(s));
  const rpc = async (url, method, params = []) => {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      redirect: "error",
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(4000),
    });
    const body = await response.text();
    assert(body.length <= 4 << 20, "RPC response too large");
    const value = parse(body);
    if (!response.ok || value.error || Number(value.id) !== 1)
      throw new Error(String(value.error?.message || "RPC failure"));
    return value.result;
  };
  let phone,
    phoneExited = false,
    phoneAttempted = false,
    phoneError = "",
    stopRequested = false,
    lastPhoneProbe = 0,
    lastResources = 0,
    lastWorkload = 0,
    lastCanonical = 0;
  const observer = new StabilityObserver(
    report.chainID,
    report.chainIdentity,
    started,
  );
  process.on("SIGINT", () => {
    stopRequested = true;
  });
  process.on("SIGTERM", () => {
    stopRequested = true;
  });
  const attachPhone = async () => {
    // A missing/offline device does not count as a launched or crashed node.
    if ((await adb("get-state").catch(() => "")) !== "device") return;
    phoneAttempted = true;
    const suffix = randomBytes(12).toString("hex");
    const remote = `/data/data/com.termux/files/home/superfast-stage-${suffix}`;
    const upload = `/data/local/tmp/superfast-stage-upload-${suffix}`;
    ownership.remoteDirectory = remote;
    report.phone = {
      state: "preparing",
      remoteDirectory: remote,
      model: await adb("shell", "getprop ro.product.model"),
      termuxUID: Number(await shell("id -u")),
    };
    assert.equal(report.phone.termuxUID, 10102);
    await persist();
    await shell(`mkdir ${remote}`);
    await adb("shell", `mkdir ${upload}`);
    await adb("push", arm, `${upload}/superfast-node`);
    await adb(
      "push",
      join(root, "public-network.json"),
      `${upload}/network.json`,
    );
    await shell(
      `cp ${upload}/superfast-node ${remote}/superfast-node; cp ${upload}/network.json ${remote}/network.json; chmod 700 ${remote}/superfast-node`,
    );
    const rpcPort = await freePort(),
      p2pPort = await freePort([rpcPort]);
    Object.assign(report.phone, {
      rpcPort,
      p2pPort,
      rpc: `http://127.0.0.1:${rpcPort}/`,
    });
    await shell(
      `${remote}/superfast-node -init-desktop ${remote}/profile -network-manifest ${remote}/network.json -rpc-port ${rpcPort} -p2p-port ${p2pPort}`,
    );
    await shell(
      `${remote}/superfast-node -config ${remote}/profile/node.json -check-config`,
    );
    for (const n of nodes) {
      await adb(
        "reverse",
        "--no-rebind",
        `tcp:${n.p2pPort}`,
        `tcp:${n.p2pPort}`,
      );
      ownership.reverses.push(n.p2pPort);
      await persist();
    }
    for (const p of [rpcPort, p2pPort]) {
      await adb("forward", "--no-rebind", `tcp:${p}`, `tcp:${p}`);
      ownership.forwards.push(p);
      await persist();
    }
    const executable = `${remote}/superfast-node`;
    const inner = `echo $$ > ${remote}/owned-node.pid; exec env LOG_CONSOLE=false ${executable} -config ${remote}/profile/node.json -managed`;
    phone = spawn(
      "adb",
      [
        "-s",
        ownership.serial,
        "shell",
        "-T",
        command(`cat | sh -c ${quote(inner)}`),
      ],
      { windowsHide: true, shell: false, stdio: ["pipe", "ignore", "pipe"] },
    );
    phone.stdin.on("error", () => {});
    phone.stderr.on("data", (v) => {
      phoneError = (phoneError + v).slice(-1000);
    });
    phone.on("error", (e) => {
      phoneError = e.message;
      phoneExited = true;
    });
    phone.on("exit", () => {
      phoneExited = true;
    });
    await new Promise((done, fail) => {
      phone.once("spawn", done);
      phone.once("error", fail);
    });
    report.phone.state = "syncing";
    report.phone.startedAt = new Date().toISOString();
    await event("phone_started", {
      model: report.phone.model,
      remoteDirectory: remote,
    });
  };
  const directoryBytes = async (path) => {
    let total = 0;
    for (const entry of await readdir(path, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const child = join(path, entry.name);
      // LevelDB compaction can remove a file after readdir: that is not a node failure.
      try {
        if (entry.isDirectory()) total += await directoryBytes(child);
        else if (entry.isFile()) total += (await stat(child)).size;
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    }
    return total;
  };
  await persist();
  try {
    for (const n of nodes) {
      await supervisor.start(n);
      ownership.windows.push({
        id: n.id,
        pid: supervisor.status(n).pid,
        configPath: n.configPath,
        executable: core,
      });
      await persist();
    }
    report.phase = "running";
    await event("validators_started");
    while (!stopRequested && Date.now() < deadline) {
      const tick = Date.now();
      if (
        await access(join(root, "stop.request")).then(
          () => true,
          () => false,
        )
      ) {
        report.endReason = "user_stop";
        break;
      }
      if (!phoneAttempted && tick - lastPhoneProbe >= 30000) {
        lastPhoneProbe = tick;
        await attachPhone().catch(async (error) => {
          report.phone.state = "setup_failed";
          report.phone.error = error.message;
          report.everHadAnomaly = true;
          report.alertCount++;
          await event("phone_setup_failed", { error: error.message });
        });
      }
      const samples = await Promise.all(
        nodes.map(async (n) => {
          const processStatus = supervisor.status(n);
          try {
            return {
              id: n.id,
              kind: "validator",
              pid: processStatus.pid,
              status: await rpc(n.rpc, "getNodeStatus"),
              processExited: !processStatus.owned,
            };
          } catch (error) {
            return {
              id: n.id,
              kind: "validator",
              pid: processStatus.pid,
              error: error.message,
              processExited: !processStatus.owned,
            };
          }
        }),
      );
      if (phone) {
        try {
          const status = await rpc(report.phone.rpc, "getNodeStatus");
          samples.push({
            id: "xiaomi-termux",
            kind: "follower",
            status,
            processExited: phoneExited,
          });
          const hostHeight = Math.max(
            ...samples
              .filter((s) => s.kind === "validator" && s.status)
              .map((s) => Number(s.status.finalized_height)),
          );
          report.phone.state =
            Number(status.finalized_height) > 0 &&
            hostHeight - Number(status.finalized_height) <= 3
              ? "synced"
              : "syncing";
          delete report.phone.error;
        } catch (error) {
          samples.push({
            id: "xiaomi-termux",
            kind: "follower",
            error: error.message,
            processExited: phoneExited,
          });
          report.phone.state = !phoneExited
            ? "rpc_unavailable"
            : "transport_or_process_exited";
          report.phone.error = phoneError || error.message;
        }
      }
      const issues = observer.observe(samples, tick);
      if (tick - lastCanonical >= 30000) {
        lastCanonical = tick;
        const available = samples.filter(
          (s) => s.status && Number(s.status.finalized_height) > 0,
        );
        if (available.length === samples.length && available.length >= 4) {
          const minimum = available.reduce((a, b) =>
            Number(a.status.finalized_height) <
            Number(b.status.finalized_height)
              ? a
              : b,
          );
          const results = await Promise.all(
            samples.map((s) =>
              rpc(
                s.id === "xiaomi-termux"
                  ? report.phone.rpc
                  : nodes.find((n) => n.id === s.id).rpc,
                "getBlock",
                [Number(minimum.status.finalized_slot)],
              ).catch(() => null),
            ),
          );
          const check = compareCanonical(results);
          if (check.verified) {
            if (!check.consistent)
              issues.push({
                code: "canonical_block_or_root_mismatch",
                fatal: true,
              });
            else {
              report.canonicalChecks++;
              if (results.length === 5) report.fiveNodeCanonicalChecks++;
              report.lastCommonBlock = {
                ...check,
                nodes: results.length,
                slot: String(minimum.status.finalized_slot),
              };
            }
          } else issues.push({ code: "canonical_lookup_unavailable" });
        }
      }
      if (tick - lastResources >= 60000) {
        lastResources = tick;
        const pids = samples.filter((s) => s.pid).map((s) => Number(s.pid));
        if (pids.length) {
          const command = `$taskMetrics=@(Get-Process -Id ${pids.join(",")} -ErrorAction SilentlyContinue | Select-Object Id,CPU,WorkingSet64,PrivateMemorySize64,HandleCount); [ordered]@{processes=$taskMetrics;freeBytes=(Get-PSDrive -Name '${root[0]}').Free} | ConvertTo-Json -Depth 4 -Compress`;
          report.hostResources = JSON.parse(
            (
              await execute("pwsh", ["-NoProfile", "-Command", command], {
                windowsHide: true,
                timeout: 10000,
              })
            ).stdout,
          );
        }
        report.stageBytes = await directoryBytes(root);
        if (
          report.hostResources?.freeBytes <
            report.resourceLimits.hostMinimumFreeBytes ||
          report.stageBytes > report.resourceLimits.stageMaximumBytes
        )
          issues.push({ code: "host_disk_guard", fatal: true });
        if (phone && !phoneExited) {
          try {
            report.phone.resourcesRaw = await shell(
              `cat ${ownership.remoteDirectory}/owned-node.pid; cat /proc/$(cat ${ownership.remoteDirectory}/owned-node.pid)/status | head -n 35; df -Pk ${ownership.remoteDirectory}; du -sk ${ownership.remoteDirectory}`,
            );
            report.phone.batteryRaw = await adb("shell", "dumpsys battery");
            const df = await shell(`df -Pk ${ownership.remoteDirectory}`);
            const freeKiB = Number(
              df.trim().split("\n").at(-1).trim().split(/\s+/)[3],
            );
            report.phone.freeKiB = freeKiB;
            if (
              Number.isFinite(freeKiB) &&
              freeKiB < report.resourceLimits.phoneMinimumFreeKiB
            )
              issues.push({ code: "phone_disk_guard", fatal: true });
          } catch (error) {
            await event("phone_resource_unavailable", { error: error.message });
          }
        }
        await appendFile(
          join(root, "stability-resources.jsonl"),
          JSON.stringify({
            at: new Date().toISOString(),
            host: report.hostResources,
            stageBytes: report.stageBytes,
            phoneResourcesRaw: report.phone.resourcesRaw,
            phoneBatteryRaw: report.phone.batteryRaw,
          }) + "\n",
        );
        report.validators = (
          await rpc(nodes[0].rpc, "getValidatorSet").catch(() => null)
        )?.validators?.map((v) => ({
          account: v.account_address,
          rewardLamports: String(v.reward_lamports),
          commissionLamports: String(v.commission_reward_lamports),
          withdrawableLamports: String(v.withdrawable_reward_lamports),
        }));
      }
      if (tick - lastWorkload >= 300000 && !issues.some((i) => i.fatal)) {
        lastWorkload = tick;
        const start = Date.now();
        try {
          await execute(
            tool,
            ["-mode", "transfers", "-root", root, "-count", "4"],
            { windowsHide: true, timeout: 30000, maxBuffer: 65536 },
          );
          report.workload.batches++;
          report.workload.transactions += 4;
          await event("transfer_batch_finalized", {
            transactions: 4,
            elapsedMs: Date.now() - start,
          });
        } catch (error) {
          report.workload.failures++;
          issues.push({ code: "signed_transfer_batch_failed" });
          await event("transfer_batch_failed", {
            error: error.message.slice(0, 1000),
          });
        }
      }
      const previous = JSON.stringify(report.activeIssues),
        current = JSON.stringify(issues);
      if (issues.length) {
        report.everHadAnomaly = true;
        report.alertCount++;
      }
      if (previous !== current) await event("issues_changed", { issues });
      report.activeIssues = issues;
      report.samples++;
      report.lastSampleAt = new Date().toISOString();
      report.elapsedSeconds = Math.round((Date.now() - started) / 1000);
      report.nodes = samples.map((s) => ({
        id: s.id,
        kind: s.kind,
        pid: s.pid,
        error: s.error,
        processExited: s.processExited,
        finalizedHeight: s.status ? String(s.status.finalized_height) : null,
        finalizedSlot: s.status ? String(s.status.finalized_slot) : null,
        finalizedHash: s.status?.finalized_hash,
        chainIdentity: s.status?.chain_identity_hash,
      }));
      report.phoneWaitSeconds = phone ? undefined : report.elapsedSeconds;
      await appendFile(
        join(root, "stability-samples.jsonl"),
        JSON.stringify({
          at: report.lastSampleAt,
          nodes: report.nodes,
          issues,
          sampleDurationMs: Date.now() - tick,
        }) + "\n",
      );
      await persist();
      if (issues.some((i) => i.fatal)) {
        report.endReason = "fatal_observation";
        break;
      }
      while (Date.now() < tick + 10000 && !stopRequested)
        await sleep(Math.min(1000, tick + 10000 - Date.now()));
    }
    report.endReason ||= stopRequested ? "signal" : "planned_duration_complete";
  } catch (error) {
    report.failure = error.message;
    report.endReason = "supervisor_error";
    await event("supervisor_error", { error: error.message });
  } finally {
    report.phase = "stopping";
    await persist();
    const cleanupErrors = [];
    if (phone && !phoneExited) {
      try {
        await new Promise((done, fail) => {
          const timeout = setTimeout(
            () => fail(new Error("phone EOF shutdown timed out")),
            20000,
          );
          phone.once("exit", () => {
            clearTimeout(timeout);
            done();
          });
          phone.stdin.end();
        });
      } catch (error) {
        cleanupErrors.push(error.message);
      }
    }
    try {
      await supervisor.close(nodes);
    } catch (error) {
      cleanupErrors.push(error.message);
    }
    for (const p of ownership.reverses)
      try {
        await adb("reverse", "--remove", `tcp:${p}`);
      } catch (error) {
        cleanupErrors.push(`reverse ${p}: ${error.message}`);
      }
    for (const p of ownership.forwards)
      try {
        await adb("forward", "--remove", `tcp:${p}`);
      } catch (error) {
        cleanupErrors.push(`forward ${p}: ${error.message}`);
      }
    for (const port of [
      ...nodes.flatMap((n) => [Number(new URL(n.rpc).port), n.p2pPort]),
      ...ownership.forwards,
    ]) {
      const probe = createServer();
      try {
        await new Promise((done, fail) => {
          probe.once("error", fail);
          probe.listen(port, "127.0.0.1", done);
        });
        await new Promise((done) => probe.close(done));
      } catch (error) {
        cleanupErrors.push(`host port ${port}: ${error.message}`);
      }
    }
    if (report.phone.rpcPort) {
      report.phone.shutdownPortsVerified = await shell(
        `for p in ${report.phone.rpcPort} ${report.phone.p2pPort}; do /system/bin/toybox nc -z -w 1 127.0.0.1 $p >/dev/null 2>&1 && exit 1; done; exit 0`,
      ).then(
        () => true,
        () => false,
      );
      if (!report.phone.shutdownPortsVerified)
        cleanupErrors.push(
          "phone port shutdown not verified (possibly USB unavailable)",
        );
      else report.phone.state = "stopped";
    }
    report.cleanupErrors = cleanupErrors;
    report.phase =
      report.failure ||
      cleanupErrors.length ||
      report.endReason === "fatal_observation"
        ? "failed"
        : "stopped";
    report.finishedAt = new Date().toISOString();
    report.completedPlannedDuration =
      report.endReason === "planned_duration_complete";
    report.cleanStabilityRun =
      report.completedPlannedDuration &&
      !report.everHadAnomaly &&
      !cleanupErrors.length &&
      report.fiveNodeCanonicalChecks > 0;
    await persist();
    await event("run_ended", { reason: report.endReason, cleanupErrors });
    if (report.phase === "failed") process.exitCode = 1;
  }
}
