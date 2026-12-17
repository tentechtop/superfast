import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { publicNetwork } from "../desktop/network.mjs";
import { buildTarget } from "./build-target.mjs";
const args = Object.fromEntries(
  process.argv.slice(2).map((value) => {
    const match = /^--(platform|arch)=(windows|linux|x64|arm64)$/.exec(value);
    if (!match) throw new Error("Invalid build target argument");
    return [match[1], match[2]];
  }),
);
const targetPlatform =
  args.platform || (process.platform === "linux" ? "linux" : "windows");
const target = buildTarget(
  targetPlatform,
  args.arch || (targetPlatform === "linux" ? process.arch : "x64"),
);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const core = resolve(root, "../superfast-node"),
  destination = join(root, ".local/desktop", target.directory);
mkdirSync(destination, { recursive: true });
const binary = join(destination, target.filename);
const networkDirectory = join(root, ".local/desktop/network");
mkdirSync(networkDirectory, { recursive: true });
const networkSource = process.env.SUPERFAST_DESKTOP_NETWORK_MANIFEST;
const networkRaw = networkSource
  ? readFileSync(resolve(networkSource), "utf8")
  : '{"ready":false}\n';
const network = networkSource
  ? publicNetwork(networkRaw)
  : { available: false };
writeFileSync(join(networkDirectory, "default-network.json"), networkRaw);
execFileSync(
  "go",
  ["build", "-trimpath", "-o", binary, "./cmd/superfast-node"],
  {
    cwd: core,
    stdio: "inherit",
    env: {
      ...process.env,
      GOTOOLCHAIN: "go1.25.12",
      CGO_ENABLED: "0",
      GOOS: target.platform,
      GOARCH: target.goarch,
    },
  },
);
const commit = execFileSync("git", ["rev-parse", "HEAD"], {
  cwd: core,
  encoding: "utf8",
}).trim();
const changes = execFileSync("git", ["status", "--short"], {
  cwd: core,
  encoding: "utf8",
}).trim();
const sha = createHash("sha256").update(readFileSync(binary)).digest("hex");
writeFileSync(
  join(destination, "build-info.json"),
  JSON.stringify(
    {
      commit,
      sourceTreeHasChanges: Boolean(changes),
      go: "go1.25.12",
      platform: `${target.platform}/${target.goarch}`,
      sha256: sha,
      defaultNetwork: network,
    },
    null,
    2,
  ) + "\n",
);
console.log(`${target.platform}/${target.goarch} node built: ${sha}`);
