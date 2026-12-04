"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const icon = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

const TODAY = (
  <svg {...icon}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);
const REVIEW = (
  <svg {...icon}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M3 7l9 6 9-6" />
  </svg>
);
const PIPELINE = (
  <svg {...icon}>
    <path d="M4 6h16M4 12h10M4 18h6" />
  </svg>
);

/** Sidebar links (desktop) or bottom tab bar (phone). No count badges: nothing computes them yet. */
export function NavLinks({ variant }: { variant: "side" | "tabs" }) {
  const path = usePathname();
  const items = [
    { href: "/", label: "Today", icon: TODAY, current: path === "/" },
    { href: "/review", label: "Sync review", icon: REVIEW, current: path.startsWith("/review") },
    ...(variant === "tabs" ? [{ href: "/#pipeline", label: "Pipeline", icon: PIPELINE, current: false }] : []),
  ];
  if (variant === "tabs") {
    return (
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-surface px-2 pb-[env(safe-area-inset-bottom)] md:hidden">
        {items.map((i) => (
          <Link
            key={i.label}
            href={i.href}
            aria-current={i.current ? "page" : undefined}
            className={`flex h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium ${i.current ? "text-accent" : "text-ink-2"}`}
          >
            {i.icon}
            {i.label}
          </Link>
        ))}
      </nav>
    );
  }
  return (
    <nav aria-label="Main" className="hidden flex-col gap-1 md:flex">
      {items.map((i) => (
        <Link
          key={i.label}
          href={i.href}
          aria-current={i.current ? "page" : undefined}
          className={`flex h-10 items-center gap-2.5 rounded-control px-3 font-medium ${i.current ? "bg-sunken text-ink" : "text-ink-2 hover:bg-hover"}`}
        >
          {i.icon}
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
