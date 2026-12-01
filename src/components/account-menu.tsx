"use client";

import { useEffect, useRef, useState } from "react";
import { SourcesPanel } from "@/components/sources-panel";
import type { SenderRules } from "@/lib/sender-rules";

export function AccountMenu({
  email,
  signOutAction,
  senderRules,
}: {
  email: string;
  signOutAction: () => Promise<void>;
  senderRules: SenderRules;
}) {
  const [open, setOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const initials = (email.split("@")[0] || "?").slice(0, 2).toUpperCase();

  useEffect(() => {
    if (!open) return;
    function onPointer(e: PointerEvent) {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="size-9 cursor-pointer rounded-full bg-avatar-bg text-[13px] font-semibold text-avatar-ink"
      >
        {initials}
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Account"
          className="absolute right-0 top-11 z-30 w-64 rounded-card border border-line bg-surface p-1 shadow-menu"
        >
          <p className="truncate px-2.5 py-2 text-[13px] text-ink-2" title={email}>
            {email}
          </p>
          <button
            type="button"
            role="menuitem"
            autoFocus
            onClick={() => {
              setOpen(false);
              setSourcesOpen(true);
            }}
            className="w-full cursor-pointer rounded-control px-2.5 py-2 text-left hover:bg-sunken"
          >
            Sources
          </button>
          <form action={signOutAction}>
            <button
              type="submit"
              role="menuitem"
              className="w-full cursor-pointer rounded-control px-2.5 py-2 text-left hover:bg-sunken"
            >
              Sign out
            </button>
          </form>
        </div>
      )}
      {sourcesOpen && (
        <SourcesPanel
          initial={senderRules}
          onClose={() => {
            setSourcesOpen(false);
            trigger.current?.focus();
          }}
        />
      )}
    </div>
  );
}
