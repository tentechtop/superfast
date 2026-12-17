import { test } from "node:test";
import assert from "node:assert/strict";
import { fstatSync } from "node:fs";
import { spawn } from "node:child_process";
import { managedInput } from "./managed-input.mjs";

if (process.platform === "linux")
  test("managed stdin is an actual private FIFO and EOF exits the owned child", async () => {
    const pipe = await managedInput();
    assert(fstatSync(pipe.descriptor).isFIFO());
    assert.equal(fstatSync(pipe.descriptor).mode & 0o777, 0o600);
    const child = spawn(
      process.execPath,
      [
        "-e",
        'process.stdin.resume();process.stdin.on("end",()=>process.exit(0))',
      ],
      { stdio: [pipe.descriptor, "ignore", "ignore"] },
    );
    pipe.releaseReader();
    try {
      const exited = new Promise((done, fail) => {
        child.once("exit", (code) =>
          code === 0 ? done() : fail(new Error(`child exited ${code}`)),
        );
        child.once("error", fail);
      });
      pipe.input.end();
      await exited;
    } finally {
      pipe.input.destroy();
    }
  });
