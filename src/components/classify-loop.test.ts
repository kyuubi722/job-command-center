import { describe, expect, it, vi } from "vitest";
import { classifyInBatches, type BatchResult } from "./classify-loop";

const b = (o: Partial<BatchResult>): BatchResult => ({ classified: 0, created: 0, updated: 0, failed: 0, deferred: 0, remaining: 0, ...o });
const seq = (...rs: (BatchResult | "not_configured" | null)[]) => { const f = vi.fn(); rs.forEach((r) => f.mockResolvedValueOnce(r)); return f; };

describe("classifyInBatches", () => {
  it("loops until remaining is 0, reporting N of M with M fixed from the first response", async () => {
    const onBatch = vi.fn();
    const out = await classifyInBatches(seq(b({ classified: 3, created: 2, updated: 1, remaining: 4 }), b({ classified: 3, created: 3, remaining: 1 }), b({ classified: 1, updated: 1 })), onBatch);
    expect(out).toEqual({ kind: "done", created: 5, updated: 2 });
    expect(onBatch.mock.calls.map((c) => c[0])).toEqual([{ done: 3, total: 7 }, { done: 6, total: 7 }, { done: 7, total: 7 }]);
  });
  it("pauses when a batch classifies nothing and reports deferred or failed", async () => {
    const run = seq(b({ classified: 3, created: 3, remaining: 5 }), b({ failed: 3, deferred: 2, remaining: 5 }));
    expect(await classifyInBatches(run, () => {})).toEqual({ kind: "paused", created: 3, updated: 0 });
    expect(run).toHaveBeenCalledTimes(2);
  });
  it("stops on error and flags not-configured", async () => {
    expect(await classifyInBatches(seq(null), () => {})).toMatchObject({ kind: "error", notConfigured: false });
    expect(await classifyInBatches(seq("not_configured"), () => {})).toMatchObject({ kind: "error", notConfigured: true });
  });
});
