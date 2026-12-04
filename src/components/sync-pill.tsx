"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BATCH_SIZE, PAUSED_TEXT, classifyInBatches, type BatchResult } from "./classify-loop";

type Phase =
  | { kind: "idle" }
  | { kind: "syncing"; label?: string }
  | { kind: "paused" }
  | { kind: "reauth" }
  | { kind: "error"; text: string };

const SYNC_EVENT = "jcc:sync";

/** Lets other components (the empty state) trigger the same sync as the header pill. */
export function requestSync() {
  window.dispatchEvent(new Event(SYNC_EVENT));
}

/** Phase broadcast so the page can show the first-sync / expired-access states without a second sync owner. */
export type SyncPhaseKind = Phase["kind"];
const PHASE_EVENT = "jcc:phase";
let currentPhase: SyncPhaseKind = "idle";
export function useSyncPhase(): SyncPhaseKind {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener(PHASE_EVENT, cb);
      return () => window.removeEventListener(PHASE_EVENT, cb);
    },
    () => currentPhase,
    () => "idle",
  );
}

function relative(from: number, now: number): string {
  const mins = Math.max(0, Math.floor((now - from) / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

const iconProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

export function SyncPill({
  lastSyncedAt,
  lastError,
  classifierConfigured,
}: {
  lastSyncedAt: string | null;
  lastError: string | null;
  classifierConfigured: boolean;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>(
    lastError ? { kind: "error", text: lastError } : { kind: "idle" },
  );
  const [toast, setToast] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const running = useRef(false);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    currentPhase = phase.kind;
    window.dispatchEvent(new Event(PHASE_EVENT));
  }, [phase.kind]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const sync = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setToast(null);
    setPhase({ kind: "syncing" });
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      if (res.status === 409) {
        setPhase({ kind: "reauth" });
        return;
      }
      if (!res.ok) {
        setPhase({ kind: "error", text: `Sync failed (${res.status}). Your board is unchanged.` });
        return;
      }
      const synced = (await res.json().catch(() => null)) as { stored?: number } | null;
      // Classification runs after sync, in small batches so cards appear as they are created.
      // A failure leaves messages unprocessed for the next run. The server flag skips a doomed call; a 503 covers it going stale.
      const n = synced?.stored;
      let outcome: Awaited<ReturnType<typeof classifyInBatches>> | null = null;
      if (classifierConfigured) {
        outcome = await classifyInBatches(
          async () => {
            const cls = await fetch("/api/classify", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ limit: BATCH_SIZE }),
            }).catch(() => null);
            if (cls?.status === 503) return "not_configured";
            if (!cls?.ok) return null;
            const batch = (await cls.json().catch(() => null)) as BatchResult | null;
            router.refresh();
            return batch;
          },
          ({ done, total }) => setPhase({ kind: "syncing", label: `Classifying ${done} of ${total}…` }),
        );
      }
      const notConfigured = !classifierConfigured || (outcome?.kind === "error" && outcome.notConfigured);
      setNow(Date.now());
      setPhase(outcome?.kind === "paused" ? { kind: "paused" } : { kind: "idle" });
      setToast(
        outcome && outcome.kind !== "error"
          ? `${outcome.created} new · ${outcome.updated} updated`
          : notConfigured
            ? `Synced${typeof n === "number" ? ` ${n} ${n === 1 ? "email" : "emails"}` : ""} · classification not configured`
            : outcome && (outcome.created > 0 || outcome.updated > 0)
              ? `${outcome.created} new · ${outcome.updated} updated · classification interrupted`
              : "Synced · classification failed",
      );
      router.refresh();
    } catch {
      setPhase({ kind: "error", text: "Sync failed. Check your connection." });
    } finally {
      running.current = false;
    }
  }, [router, classifierConfigured]);

  useEffect(() => {
    window.addEventListener(SYNC_EVENT, sync);
    return () => window.removeEventListener(SYNC_EVENT, sync);
  }, [sync]);

  const synced = lastSyncedAt ? Date.parse(lastSyncedAt) : null;
  const line = "flex min-w-0 items-center gap-2 text-xs";
  const action =
    "inline-flex h-9 flex-none cursor-pointer items-center justify-center rounded-control border px-2.5 text-xs font-medium";

  return (
    <>
      <div className="flex min-w-0 items-center gap-2">
        {phase.kind === "reauth" && (
          <>
            <span className={`${line} text-warn-ink`}>
              <span className="size-1.5 flex-none rounded-full bg-warn-ink" aria-hidden />
              <span className="truncate">Gmail access expired</span>
            </span>
            <Link href="/signin" className={`${action} border-warn-ink text-warn-ink`}>
              Reconnect
            </Link>
          </>
        )}
        {phase.kind === "error" && (
          <>
            <span className="group relative min-w-0">
              <span className={`${line} text-danger`} aria-describedby="sync-error" tabIndex={0}>
                <span className="size-1.5 flex-none rounded-full bg-danger" aria-hidden />
                <span className="truncate">Sync failed</span>
              </span>
              <span
                id="sync-error"
                role="tooltip"
                className="pointer-events-none absolute top-8 right-0 z-30 hidden w-60 rounded-control border border-line-strong bg-toast px-2.5 py-2 text-xs leading-snug whitespace-normal text-ink group-focus-within:block group-hover:block md:right-auto md:bottom-8 md:left-0 md:top-auto"
              >
                {phase.text}
              </span>
            </span>
            <button type="button" onClick={sync} className={`${action} border-danger text-danger`}>
              Retry
            </button>
          </>
        )}
        {(phase.kind === "idle" || phase.kind === "syncing" || phase.kind === "paused") && (
          <>
            <span role="status" className={`${line} text-ink-2`}>
              {phase.kind === "syncing" ? (
                <>
                  <svg width="14" height="14" {...iconProps} strokeWidth={2.4} className="flex-none text-info" style={{ animation: "spin 1s linear infinite" }}>
                    <path d="M12 3a9 9 0 1 0 9 9" />
                  </svg>
                  <span className="truncate">{phase.label ?? "Syncing…"}</span>
                </>
              ) : (
                <>
                  <span className="size-1.5 flex-none rounded-full bg-ok" aria-hidden />
                  <span className="truncate" suppressHydrationWarning>
                    {phase.kind === "paused" ? PAUSED_TEXT : synced ? `Synced ${relative(synced, now)}` : "Not synced yet"}
                  </span>
                </>
              )}
            </span>
            {phase.kind !== "syncing" && (
              <button
                type="button"
                aria-label="Sync now"
                onClick={sync}
                className="ml-auto inline-flex size-9 flex-none cursor-pointer items-center justify-center rounded-control border border-line-strong text-ink hover:bg-sunken"
              >
                <svg width="16" height="16" {...iconProps}>
                  <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                  <path d="M21 3v5h-5" />
                </svg>
              </button>
            )}
          </>
        )}
      </div>
      <div role="status" aria-live="polite" className="contents">
        {toast && (
          <div className="fixed bottom-20 left-1/2 z-50 inline-flex -translate-x-1/2 items-center gap-2.5 rounded-card border border-line-strong bg-toast px-4 py-3 text-ink shadow-toast md:bottom-8">
            <svg width="16" height="16" {...iconProps} strokeWidth={2.4} className="text-ok-light">
              <path d="M5 12l5 5 9-10" />
            </svg>
            <span className="font-mono text-[13px]">{toast}</span>
          </div>
        )}
      </div>
    </>
  );
}
