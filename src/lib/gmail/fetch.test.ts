import { describe, expect, it } from "vitest";
import { createPacer, isRateLimitError, withRetry } from "./fetch";

const rateLimited = () => Object.assign(new Error("Quota exceeded for quota metric 'Total Query Cost'"), { code: 429 });

function fakeSleep() {
  const waits: number[] = [];
  return { waits, sleep: async (ms: number) => void waits.push(ms) };
}

describe("isRateLimitError", () => {
  it("recognizes 429 and rate-limit 403s", () => {
    expect(isRateLimitError({ code: 429 })).toBe(true);
    expect(isRateLimitError({ code: 403, errors: [{ reason: "userRateLimitExceeded" }] })).toBe(true);
    expect(isRateLimitError({ code: 403, message: "Quota exceeded for quota metric" })).toBe(true);
  });

  it("ignores other errors", () => {
    expect(isRateLimitError({ code: 403, errors: [{ reason: "insufficientPermissions" }] })).toBe(false);
    expect(isRateLimitError({ code: 404 })).toBe(false);
    expect(isRateLimitError(new Error("boom"))).toBe(false);
  });
});

describe("withRetry", () => {
  it("waits with growing delays and succeeds after rate limits", async () => {
    const { waits, sleep } = fakeSleep();
    let calls = 0;
    const result = await withRetry(
      async () => {
        calls++;
        if (calls <= 2) throw rateLimited();
        return "ok";
      },
      { sleep, baseMs: 1000 },
    );
    expect(result).toBe("ok");
    expect(calls).toBe(3);
    expect(waits).toHaveLength(2);
    expect(waits[0]).toBeGreaterThanOrEqual(1000);
    expect(waits[1]).toBeGreaterThanOrEqual(2000);
  });

  it("honors Retry-After", async () => {
    const { waits, sleep } = fakeSleep();
    let calls = 0;
    await withRetry(
      async () => {
        if (calls++ === 0) throw Object.assign(rateLimited(), { response: { headers: new Headers({ "retry-after": "7" }) } });
        return "ok";
      },
      { sleep },
    );
    expect(waits[0]).toBeGreaterThanOrEqual(7000);
    expect(waits[0]).toBeLessThan(7250);
  });

  it("gives up after the retry limit", async () => {
    const { waits, sleep } = fakeSleep();
    await expect(withRetry(async () => { throw rateLimited(); }, { sleep, retries: 3 })).rejects.toThrow(/Quota exceeded/);
    expect(waits).toHaveLength(3);
  });

  it("does not retry other errors", async () => {
    const { waits, sleep } = fakeSleep();
    await expect(withRetry(async () => { throw Object.assign(new Error("not found"), { code: 404 }); }, { sleep })).rejects.toThrow("not found");
    expect(waits).toHaveLength(0);
  });
});

describe("createPacer", () => {
  it("spaces consecutive calls by the interval", async () => {
    const { waits, sleep } = fakeSleep();
    const pace = createPacer(100, sleep);
    await Promise.all([pace(), pace(), pace()]);
    expect(waits).toHaveLength(2);
    expect(waits[0]).toBeGreaterThan(90);
    expect(waits[1]).toBeGreaterThan(190);
  });
});
