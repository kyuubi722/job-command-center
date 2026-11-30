"use client";

import { useEffect, useRef, useState } from "react";

export function AccountMenu({ email, signOutAction }: { email: string; signOutAction: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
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
          <form action={signOutAction}>
            <button
              type="submit"
              role="menuitem"
              autoFocus
              className="w-full cursor-pointer rounded-control px-2.5 py-2 text-left hover:bg-sunken"
            >
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
