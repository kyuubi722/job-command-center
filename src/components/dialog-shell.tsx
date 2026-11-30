"use client";

import { useEffect, useRef } from "react";

/**
 * Modal built on the native <dialog>: showModal() gives the focus trap, Esc handling, inert
 * background and focus restoration for free, so no UI library is needed. Mount it to open,
 * unmount (via onClose) to dispose.
 */
export function DialogShell({
  variant,
  label,
  onClose,
  children,
}: {
  variant: "drawer" | "modal";
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);

  const base = "p-0 text-ink backdrop:bg-transparent";
  const cls =
    variant === "drawer"
      ? `drawer ${base} fixed top-0 right-0 bottom-0 left-auto m-0 h-dvh max-h-none w-[440px] max-w-full overflow-y-auto border-l border-line bg-surface shadow-drawer`
      : `modal ${base} m-auto w-[calc(100%-2rem)] max-w-md rounded-card border border-line bg-surface shadow-menu`;

  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={cls}
      onClose={onClose}
      onClick={(e) => {
        // A click on ::backdrop targets the dialog itself, outside its box.
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        if (!inside) e.currentTarget.close();
      }}
    >
      {children}
    </dialog>
  );
}
