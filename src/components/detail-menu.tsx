"use client";

import { useEffect, useRef, useState } from "react";
import { removeApplication } from "@/app/actions";

/** Overflow menu for the detail view; holds the destructive Delete action. */
export function DetailMenu({ id, company }: { id: string; company: string }) {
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

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        className="ibtn"
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Card actions"
          className="absolute top-10 right-0 z-10 w-44 rounded-card border border-line bg-surface p-1 shadow-menu"
        >
          <form
            action={removeApplication.bind(null, id)}
            onSubmit={(e) => {
              if (!window.confirm(`Delete the ${company} application and its email timeline? This cannot be undone.`)) {
                e.preventDefault();
              }
            }}
          >
            <button
              type="submit"
              role="menuitem"
              autoFocus
              className="flex w-full cursor-pointer items-center gap-2 rounded-control px-2.5 py-2 text-left text-danger hover:bg-sunken"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
              </svg>
              Delete card
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
