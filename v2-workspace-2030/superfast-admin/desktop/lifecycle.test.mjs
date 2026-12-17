import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { installLifecycle } from "./lifecycle.mjs";

test("tray, window and Windows session shutdown drain once; failed shutdown can be retried", async () => {
  const app = new EventEmitter(),
    window = new EventEmitter();
  let attempts = 0,
    finished = 0,
    hidden = 0,
    prevented = 0,
    reports = 0;
  let done;
  const event = () => ({ preventDefault: () => prevented++ });
  window.hide = () => hidden++;
  app.quit = () => app.emit("before-quit", event());
  const lifecycle = installLifecycle({
    app,
    window,
    closeToTray: () => true,
    close: () => {
      attempts++;
      return new Promise((resolve, reject) => {
        done = { resolve, reject };
      });
    },
    finish: () => finished++,
    report: () => reports++,
  });
  window.emit("close", event());
  assert.equal(hidden, 1);
  assert.equal(attempts, 0);
  window.emit("query-session-end", event());
  app.quit();
  window.emit("session-end");
  await new Promise(setImmediate);
  assert.equal(attempts, 1);
  assert(lifecycle.isClosing());
  done.reject(new Error("still draining"));
  await new Promise(setImmediate);
  assert.equal(reports, 1);
  assert.equal(finished, 0);
  app.quit();
  await new Promise(setImmediate);
  done.resolve();
  await new Promise(setImmediate);
  assert.equal(attempts, 2);
  assert.equal(finished, 1);
  assert(prevented >= 4);
});
