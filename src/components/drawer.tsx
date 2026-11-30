"use client";

import { useRouter } from "next/navigation";
import { DialogShell } from "@/components/dialog-shell";

/** Right-hand drawer driven by `?app=<id>`: closing (Esc, backdrop, X) returns to the bare board URL. */
export function Drawer({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  return (
    <DialogShell variant="drawer" label="Card detail" onClose={() => router.push("/", { scroll: false })}>
      {children}
    </DialogShell>
  );
}

export function DrawerClose() {
  return (
    <button
      type="button"
      className="ibtn"
      aria-label="Close"
      onClick={(e) => e.currentTarget.closest("dialog")?.close()}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  );
}
