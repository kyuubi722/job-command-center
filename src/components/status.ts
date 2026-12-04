import type { ApplicationStatus } from "@/generated/prisma/client";

// Client-safe status metadata (type-only import, so no Prisma runtime reaches the browser).
export const STATUS_ORDER: ApplicationStatus[] = [
  "APPLIED",
  "SCREENING",
  "INTERVIEW",
  "OFFER",
  "REJECTED",
  "GHOSTED",
  "TALENT_NETWORK",
];

/** Columns shown open by default; the rest collapse to narrow strips. */
export const COLLAPSED_BY_DEFAULT: ApplicationStatus[] = ["REJECTED", "GHOSTED", "TALENT_NETWORK"];

export const STATUS_LABEL: Record<ApplicationStatus, string> = {
  APPLIED: "Applied",
  SCREENING: "Screening",
  INTERVIEW: "Interview",
  OFFER: "Offer",
  REJECTED: "Rejected",
  GHOSTED: "Ghosted",
  TALENT_NETWORK: "Talent networks",
};

export const STATUS_DOT: Record<ApplicationStatus, string> = {
  APPLIED: "bg-status-applied",
  SCREENING: "bg-status-screening",
  INTERVIEW: "bg-status-interview",
  OFFER: "bg-status-offer",
  REJECTED: "bg-status-rejected",
  GHOSTED: "bg-status-ghosted",
  TALENT_NETWORK: "bg-status-talent-network",
};

/** Days of silence after which an Applied/Screening card gets the "Follow up" cue. */
export const FOLLOW_UP_AFTER_DAYS = 14;

export function needsFollowUp(status: ApplicationStatus, daysSince: number): boolean {
  return daysSince >= FOLLOW_UP_AFTER_DAYS && (status === "APPLIED" || status === "SCREENING");
}

/** Summary-line counts. Talent networks are not applications: they count toward neither "active" nor the response rate. */
export function summarize(statuses: ApplicationStatus[]) {
  const apps = statuses.filter((s) => s !== "TALENT_NETWORK");
  const count = (s: ApplicationStatus) => apps.filter((x) => x === s).length;
  const interviews = count("INTERVIEW");
  const active = count("APPLIED") + count("SCREENING") + interviews;
  const responded = apps.filter((s) => s !== "APPLIED").length;
  const rate = apps.length ? `${Math.round((responded / apps.length) * 100)}%` : "-";
  return { active, interviews, rate };
}

export function ageLabel(days: number): string {
  return days === 0 ? "today" : `${days}d`;
}

export const STATUS_TEXT: Record<ApplicationStatus, string> = {
  APPLIED: "text-status-applied",
  SCREENING: "text-status-screening",
  INTERVIEW: "text-status-interview",
  OFFER: "text-status-offer",
  REJECTED: "text-status-rejected",
  GHOSTED: "text-status-ghosted",
  TALENT_NETWORK: "text-status-talent-network",
};

/** Filled segments of the 4-step progress bar; closed stages (and talent networks) fill none. */
export const PROGRESS_STEPS: Partial<Record<ApplicationStatus, number>> = { APPLIED: 1, SCREENING: 2, INTERVIEW: 3, OFFER: 4 };

export const CLOSED_STATUSES: ApplicationStatus[] = ["REJECTED", "GHOSTED", "TALENT_NETWORK"];
