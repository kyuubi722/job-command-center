export type BatchResult = { classified: number; created: number; updated: number; failed: number; deferred: number; remaining: number };

export type LoopOutcome =
  | { kind: "done"; created: number; updated: number }
  | { kind: "paused"; created: number; updated: number }
  | { kind: "error"; created: number; updated: number; notConfigured: boolean };

export const BATCH_SIZE = 3;
export const PAUSED_TEXT = "Paused — rate limited, will continue next sync";

/**
 * Drives /api/classify in small batches so cards appear as they are created. `runBatch` resolves to the batch result,
 * "not_configured" for a 503, or null on any other failure. `onProgress` gets (done, total) where total is the
 * pending count when the loop started (first remaining + classified).
 */
export async function classifyInBatches(
  runBatch: () => Promise<BatchResult | "not_configured" | null>,
  onBatch: (progress: { done: number; total: number }) => void,
): Promise<LoopOutcome> {
  let created = 0;
  let updated = 0;
  let done = 0;
  let total = 0;
  for (;;) {
    const r = await runBatch();
    if (r === null || r === "not_configured") return { kind: "error", created, updated, notConfigured: r === "not_configured" };
    created += r.created;
    updated += r.updated;
    done += r.classified;
    if (total === 0) total = r.remaining + r.classified;
    onBatch({ done, total });
    if (r.remaining === 0) return { kind: "done", created, updated };
    if (r.classified === 0) {
      // Nothing progressed: rate limited (deferred/failed) pauses; anything else would loop forever, so stop too.
      return { kind: "paused", created, updated };
    }
  }
}
