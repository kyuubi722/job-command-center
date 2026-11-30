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

/** Columns shown open by default; the rest collapse to narrow strips. */
export const COLLAPSED_BY_DEFAULT: ApplicationStatus[] = ["REJECTED", "GHOSTED"];

export const STATUS_LABEL: Record<ApplicationStatus, string> = {
  APPLIED: "Applied",
  SCREENING: "Screening",
  INTERVIEW: "Interview",
  OFFER: "Offer",
  REJECTED: "Rejected",
  GHOSTED: "Ghosted",
};

export const STATUS_DOT: Record<ApplicationStatus, string> = {
  APPLIED: "bg-status-applied",
  SCREENING: "bg-status-screening",
  INTERVIEW: "bg-status-interview",
  OFFER: "bg-status-offer",
  REJECTED: "bg-status-rejected",
  GHOSTED: "bg-status-ghosted",
};

/** Days of silence after which an Applied/Screening card gets the "Follow up" cue. */
export const FOLLOW_UP_AFTER_DAYS = 21;

export function needsFollowUp(status: ApplicationStatus, daysSince: number): boolean {
  return daysSince >= FOLLOW_UP_AFTER_DAYS && (status === "APPLIED" || status === "SCREENING");
}

export function ageLabel(days: number): string {
  return days === 0 ? "today" : `${days}d`;
}
