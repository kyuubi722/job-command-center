"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

type Result =
  | { kind: "ok"; text: string }
  | { kind: "reauth" }
  | { kind: "error"; text: string }
  | null;

export function SyncButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<Result>(null);

  function sync() {
    setResult(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/sync", { method: "POST" });
        if (res.status === 409) {
          setResult({ kind: "reauth" });
          return;
        }
        if (!res.ok) {
          setResult({ kind: "error", text: `Sync failed (${res.status}).` });
          return;
        }
        const data = (await res.json()) as { scanned: number; stored: number; skipped: number };
        setResult({
          kind: "ok",
          text: `Scanned ${data.scanned}, stored ${data.stored}, skipped ${data.skipped}.`,
        });
        router.refresh();
      } catch {
        setResult({ kind: "error", text: "Sync failed. Check your connection." });
      }
    });
  }

  return (
    <div className="flex items-center gap-2">
      <div aria-live="polite" role="status" className="text-sm">
        {pending && <span className="text-zinc-500">Syncing...</span>}
        {!pending && result?.kind === "ok" && (
          <span className="text-green-700 dark:text-green-400">{result.text}</span>
        )}
        {!pending && result?.kind === "error" && (
          <span className="text-red-700 dark:text-red-400">{result.text}</span>
        )}
        {!pending && result?.kind === "reauth" && (
          <span className="text-amber-700 dark:text-amber-400">
            Google access expired.{" "}
            <Link href="/signin" className="underline">
              Re-grant access
            </Link>
          </span>
        )}
      </div>
      <button type="button" onClick={sync} disabled={pending} className="btn-primary">
        Sync Gmail
      </button>
    </div>
  );
}
