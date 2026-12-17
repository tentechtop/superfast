// An isolated acceptance parent. Abrupt process exit closes only its own pipe.
import { spawn } from "node:child_process";
const [executable, config] = process.argv.slice(2);
const child = spawn(executable, ["-config", config, "-managed"], {
  windowsHide: true,
  shell: false,
  stdio: ["pipe", "ignore", "ignore"],
  env: { ...process.env, LOG_CONSOLE: "false" },
});
child.once("spawn", () => process.send({ pid: child.pid }));
child.once("error", () => process.exit(1));
process.on("message", (message) => {
  if (message === "exit-parent") process.exit(0);
});
process.on("disconnect", () => process.exit(0));
