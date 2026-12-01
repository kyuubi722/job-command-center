// Data access for applications. Every query filters by userId: ownership is the security boundary.
import { prisma } from "@/lib/prisma";
import { ApplicationStatus } from "@/generated/prisma/client";

export const STATUS_ORDER: ApplicationStatus[] = [
  "APPLIED",
  "SCREENING",
  "INTERVIEW",
  "OFFER",
  "REJECTED",
  "GHOSTED",
  "TALENT_NETWORK",
];

export function isStatus(value: unknown): value is ApplicationStatus {
  return typeof value === "string" && (STATUS_ORDER as string[]).includes(value);
}

export async function listApplicationsByStatus(userId: string) {
  const apps = await prisma.application.findMany({
    where: { userId },
    orderBy: [{ lastEventAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
  });
  const grouped = Object.fromEntries(STATUS_ORDER.map((s) => [s, [] as typeof apps])) as Record<
    ApplicationStatus,
    typeof apps
  >;
  for (const app of apps) grouped[app.status].push(app);
  return grouped;
}

/** Synced emails the classifier has not processed yet. */
export async function countUnclassified(userId: string) {
  return prisma.inboxMessage.count({ where: { userId, processedAt: null } });
}

export async function getApplication(userId: string, id: string) {
  return prisma.application.findFirst({
    where: { id, userId },
    include: { emailEvents: { orderBy: { receivedAt: "desc" } } },
  });
}

export async function createApplication(
  userId: string,
  data: { company: string; role: string; appliedAt?: Date | null },
) {
  return prisma.application.create({
    data: { userId, company: data.company, role: data.role, appliedAt: data.appliedAt ?? null },
  });
}

/** Manual status change: marks the row so later AI classification never overwrites it. */
export async function updateApplicationStatus(userId: string, id: string, status: ApplicationStatus) {
  const res = await prisma.application.updateMany({
    where: { id, userId },
    data: { status, statusManuallySet: true },
  });
  return res.count > 0;
}

export async function updateApplicationNotes(userId: string, id: string, notes: string | null) {
  const res = await prisma.application.updateMany({ where: { id, userId }, data: { notes } });
  return res.count > 0;
}

export async function deleteApplication(userId: string, id: string) {
  const res = await prisma.application.deleteMany({ where: { id, userId } });
  return res.count > 0;
}

/** Whole days since `last`, floored at 0. Kept out of components so render stays pure. */
export function daysSince(last: Date): number {
  return Math.max(0, Math.floor((Date.now() - last.getTime()) / 86_400_000));
}
