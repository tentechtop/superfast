import { randomInt } from "node:crypto";

// Some Windows dynamic ranges include ports rejected by Chromium/fetch.
// Use an unprivileged high port, and let bind arbitrate concurrent instances.
export async function listenLoopback(server) {
  for (let i = 0; i < 32; i++) {
    try {
      await new Promise((resolve, reject) => {
        const failed = (error) => {
          server.removeListener("listening", ready);
          reject(error);
        };
        const ready = () => {
          server.removeListener("error", failed);
          resolve();
        };
        server.once("error", failed);
        server.once("listening", ready);
        server.listen(randomInt(20000, 60000), "127.0.0.1");
      });
      return;
    } catch (error) {
      if (error.code !== "EADDRINUSE") throw error;
    }
  }
  throw new Error("没有可用的本机管理端口");
}
