import { afterEach, expect, test, vi } from "vitest";
import { authorize, parseExact, readSession, rpc, sfast } from "./api";

afterEach(() => {
  authorize("");
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});
test("uint64 parsing and SFAST formatting preserve every lamport", () => {
  expect(parseExact('{"amount":18446744073709551615}')).toEqual({
    amount: 18446744073709551615n,
  });
  expect(sfast(18446744073709551615n)).toBe("18,446,744,073.709551615");
  expect(sfast(10_000_000_000_000_000_000n)).toBe("10,000,000,000");
  expect(sfast("invalid")).toBe("—");
  expect(() => parseExact("1e999")).toThrow();
});
test("fragment session survives React strict initialization and leaves no URL credential", () => {
  history.replaceState(null, "", "/#" + "a".repeat(64));
  expect(readSession()).toBe(true);
  expect(readSession()).toBe(true);
  expect(location.hash).toBe("");
  expect(localStorage.length).toBe(0);
});
test("RPC preserves integer params and validates response id", async () => {
  const fetcher = vi.fn(async (_url: unknown, init: RequestInit) => {
    const body = String(init.body);
    expect(body).toContain("18446744073709551615");
    const id = JSON.parse(body).id;
    return new Response(
      `{"jsonrpc":"2.0","id":${id},"result":{"amount":18446744073709551615}}`,
    );
  });
  vi.stubGlobal("fetch", fetcher);
  authorize("token");
  expect(await rpc("node1", "getBlock", [18446744073709551615n])).toEqual({
    amount: 18446744073709551615n,
  });
  vi.stubGlobal(
    "fetch",
    async () => new Response('{"jsonrpc":"2.0","id":999,"result":null}'),
  );
  await expect(rpc("node1", "getHealth")).rejects.toThrow("ID");
});
