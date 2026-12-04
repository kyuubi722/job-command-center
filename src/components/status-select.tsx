"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import type { ApplicationStatus } from "@/generated/prisma/client";
import { moveApplication } from "@/app/actions";
import { STATUS_DOT, STATUS_LABEL } from "@/components/status";

const STEPS: ApplicationStatus[] = ["APPLIED", "SCREENING", "INTERVIEW", "OFFER"];
const CLOSED: ApplicationStatus[] = ["REJECTED", "GHOSTED", "TALENT_NETWORK"];

/** Stage picker for the detail view. Uses the same action as drag-and-drop (sets statusManuallySet). */
export function StatusSelect({ id, status }: { id: string; status: ApplicationStatus }) {
  const [optimistic, setOptimistic] = useOptimistic(status);
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(e: PointerEvent) {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        // Close only the menu, not the surrounding dialog.
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  function change(next: ApplicationStatus) {
    setOpen(false);
    setError(null);
    startTransition(async () => {
      setOptimistic(next);
      try {
        const res = await moveApplication(id, next);
        if (!res.ok) setError(res.error);
      } catch {
        setError("Could not change the status.");
      }
    });
  }

  const closed = CLOSED.includes(optimistic);
  const cur = STEPS.indexOf(optimistic);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-stretch gap-2">
        <div role="group" aria-label="Stage" className="grid min-w-0 flex-1 basis-80 grid-cols-[repeat(auto-fit,minmax(min(100px,100%),1fr))] gap-1.5">
          {STEPS.map((s, i) => {
            const on = s === optimistic;
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                onClick={() => !on && change(s)}
                className={`flex h-14 cursor-pointer flex-col items-start justify-center rounded-card border px-3.5 text-left ${
                  on ? "border-line-strong bg-surface text-ink" : "border-line text-ink-2 hover:bg-surface"
                }`}
              >
                <span className={`mb-2 h-1 w-full rounded-full ${i <= cur ? STATUS_DOT[s] : "bg-line"}`} aria-hidden />
                <span className="text-[13px] font-semibold">{STATUS_LABEL[s]}</span>
              </button>
            );
          })}
        </div>
        <div ref={root} className="relative">
          <button
            ref={trigger}
            type="button"
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className={`inline-flex h-14 cursor-pointer items-center gap-2 rounded-card border px-4 text-[13px] font-semibold ${
              closed ? "border-danger-line text-danger-ink" : "border-line text-ink-2 hover:bg-surface"
            }`}
          >
            {closed && <span className={`size-2 rounded-full ${STATUS_DOT[optimistic]}`} aria-hidden />}
            {closed ? STATUS_LABEL[optimistic] : "Close as…"}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
          {open && (
            <div role="menu" aria-label="Close application as" className="absolute top-16 right-0 z-10 w-52 rounded-card border border-line bg-surface p-1 shadow-menu">
              {CLOSED.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="menuitem"
                  onClick={() => change(s)}
                  className="flex h-10 w-full cursor-pointer items-center gap-2 rounded-control px-3 text-left text-sm text-ink hover:bg-sunken"
                >
                  <span className={`size-2 rounded-full ${STATUS_DOT[s]}`} aria-hidden />
                  {STATUS_LABEL[s]}
                </button>
              ))}
              {/* Skeleton: there is no "Withdrew" status yet. */}
              <button type="button" role="menuitem" aria-disabled="true" disabled className="flex h-10 w-full cursor-not-allowed items-center gap-2 rounded-control px-3 text-left text-sm text-ink-3">
                <span className="size-2 rounded-full bg-line-strong" aria-hidden />
                Withdrew
              </button>
            </div>
          )}
        </div>
      </div>
      <p role="alert" className="text-sm text-danger empty:hidden">{error}</p>
    </div>
  );
}
