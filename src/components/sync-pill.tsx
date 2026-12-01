"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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

  const pill =
    "inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium whitespace-nowrap";
  const synced = lastSyncedAt ? Date.parse(lastSyncedAt) : null;

  return (
    <>
      {phase.kind === "reauth" && (
        <Link href="/signin" className={`${pill} border-warn-line bg-warn-bg text-warn-ink`}>
          <svg width="14" height="14" {...iconProps}>
            <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
          </svg>
          Reconnect Google
        </Link>
      )}
      {phase.kind === "error" && (
        <span className="group relative inline-flex">
          <button
            type="button"
            onClick={sync}
            aria-describedby="sync-error"
            className={`${pill} cursor-pointer border-danger-line bg-danger-bg text-danger-ink`}
          >
            <svg width="14" height="14" {...iconProps}>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v5M12 16.5v.01" />
            </svg>
            Sync failed · Retry
          </button>
          <span
            id="sync-error"
            role="tooltip"
            className="pointer-events-none absolute right-0 top-11 z-30 hidden w-60 rounded-control bg-toast px-2.5 py-2 text-xs leading-snug font-normal whitespace-normal text-white group-focus-within:block group-hover:block"
          >
            {phase.text}
          </span>
        </span>
      )}
      {(phase.kind === "idle" || phase.kind === "syncing" || phase.kind === "paused") && (
        <span className={`${pill} border-line bg-surface pr-1.5 font-normal text-ink-2`}>
          {phase.kind === "syncing" ? (
            <>
              <svg
                width="15"
                height="15"
                {...iconProps}
                strokeWidth={2.4}
                className="text-accent"
                style={{ animation: "spin 1s linear infinite" }}
              >
                <path d="M12 3a9 9 0 1 0 9 9" />
              </svg>
              <span className="pr-1.5">{phase.label ?? "Syncing…"}</span>
            </>
          ) : (
            <>
              <span className="size-1.5 rounded-full bg-ok" aria-hidden />
              <span suppressHydrationWarning>
                {phase.kind === "paused" ? PAUSED_TEXT : synced ? `Synced ${relative(synced, now)}` : "Not synced yet"}
              </span>
              <button
                type="button"
                aria-label="Sync now"
                onClick={sync}
                className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full hover:bg-sunken"
              >
                <svg width="15" height="15" {...iconProps}>
                  <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                  <path d="M21 3v5h-5" />
                </svg>
              </button>
            </>
          )}
        </span>
      )}
      <div role="status" aria-live="polite" className="contents">
        {toast && (
          <div className="fixed right-4 bottom-4 z-50 inline-flex items-center gap-2.5 rounded-card bg-toast px-4 py-3 text-white shadow-toast sm:right-8 sm:bottom-8">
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
