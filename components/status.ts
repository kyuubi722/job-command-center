import type { ApplicationStatus } from "@/generated/prisma/client";

// Client-safe status metadata (type-only import, so no Prisma runtime reaches the browser).
export const STATUS_ORDER: ApplicationStatus[] = [
  "APPLIED",
  "SCREENING",
  "INTERVIEW",
  "OFFER",
  "REJECTED",
  "GHOSTED",
];

export const STATUS_LABEL: Record<ApplicationStatus, string> = {
  APPLIED: "Applied",
  SCREENING: "Screening",
  INTERVIEW: "Interview",
  OFFER: "Offer",
  REJECTED: "Rejected",
  GHOSTED: "Ghosted",
};

export const STATUS_DOT: Record<ApplicationStatus, string> = {
  APPLIED: "bg-zinc-400",
  SCREENING: "bg-sky-500",
  INTERVIEW: "bg-violet-500",
  OFFER: "bg-green-500",
  REJECTED: "bg-red-500",
  GHOSTED: "bg-amber-500",
};
