import { prisma } from "@/lib/prisma";
import { classifyEmail, type ClassifyOutcome } from "./classifier";
import { normalizeCompany, normalizeRole } from "./normalize";
import type { Classification } from "./schema";
import type { EmailInput } from "./prompt";

export type ClassifyResult = {
  classified: number;
  updated: number;
  created: number;
  unrelated: number;
  unmatched: number;
  failed: number;
};

type Classify = (email: EmailInput) => Promise<ClassifyOutcome>;
type Message = Awaited<ReturnType<typeof loadPending>>[number];

const UNSPECIFIED_ROLE = "Unspecified role";

function loadPending(userId: string, limit: number) {
  return prisma.inboxMessage.findMany({
    where: { userId, processedAt: null },
    orderBy: { receivedAt: "asc" }, // oldest first so later emails win on status
    take: limit,
  });
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
type App = Awaited<ReturnType<Tx["application"]["findMany"]>>[number];

const byRecency = (a: App, b: App) => +(b.lastEventAt ?? 0) - +(a.lastEventAt ?? 0);

/** Picks the application a follow-up belongs to: same Gmail thread, then company + role, then the company's latest open one. */
async function findFollowUpTarget(tx: Tx, userId: string, m: Message, c: Classification, apps: App[]): Promise<App | undefined> {
  // EmailEvent has no threadId, so reach it through InboxMessage (shared gmailMessageId).
  const siblings = await tx.inboxMessage.findMany({
    where: { userId, threadId: m.threadId, gmailMessageId: { not: m.gmailMessageId } },
  });
  if (siblings.length > 0) {
    const events = await tx.emailEvent.findMany({ where: { gmailMessageId: { in: siblings.map((s) => s.gmailMessageId) } } });
    const ids = new Set(events.map((e) => e.applicationId));
    const hit = apps.filter((a) => ids.has(a.id)).sort(byRecency)[0];
    if (hit) return hit;
  }
  const company = normalizeCompany(c.company!);
  const sameCompany = apps.filter((a) => normalizeCompany(a.company) === company).sort(byRecency);
  if (c.role) return sameCompany.find((a) => normalizeRole(a.role) === normalizeRole(c.role!));
  return sameCompany.find(
    (a) => a.status !== "REJECTED" && a.status !== "OFFER" && (a.appliedAt ?? a.lastEventAt ?? m.receivedAt) <= m.receivedAt,
  );
}

/** Records one classification in a single transaction, so a message is never half-applied. */
async function apply(userId: string, m: Message, { classification: c, provider, model }: ClassifyOutcome): Promise<"created" | "updated" | "unrelated" | "unmatched"> {
  return prisma.$transaction(async (tx) => {
    const done = () => tx.inboxMessage.update({ where: { id: m.id }, data: { processedAt: new Date() } });
    if (!c.isJobRelated || c.status === null) {
      await done();
      return "unrelated";
    }
    if (!c.company) {
      await done();
      return "unmatched";
    }
    // A message already recorded as an event (e.g. a retry) stays on its application.
    const existing = await tx.emailEvent.findUnique({ where: { gmailMessageId: m.gmailMessageId } });
    const apps = await tx.application.findMany({ where: { userId } });
    let app: (typeof apps)[number] | undefined = existing ? apps.find((a) => a.id === existing.applicationId) : undefined;
    // A receipt (APPLIED) always marks a fresh application; only follow-ups attach to an existing one.
    if (!app && c.status !== "APPLIED") app = await findFollowUpTarget(tx, userId, m, c, apps);

    let outcome: "created" | "updated";
    if (!app) {
      app = await tx.application.create({
        data: {
          userId,
          company: c.company,
          role: c.role ?? UNSPECIFIED_ROLE,
          status: c.status,
          appliedAt: c.status === "APPLIED" ? m.receivedAt : null,
          lastEventAt: m.receivedAt,
        },
      });
      outcome = "created";
    } else {
      const isNewest = !app.lastEventAt || m.receivedAt >= app.lastEventAt;
      await tx.application.update({
        where: { id: app.id },
        data: {
          // Never overwrite a status the user set by hand; an older email never rolls a newer one back.
          ...(!app.statusManuallySet && isNewest ? { status: c.status } : {}),
          ...(isNewest ? { lastEventAt: m.receivedAt } : {}),
        },
      });
      outcome = "updated";
    }

    if (!existing) {
      await tx.emailEvent.create({
        data: {
          applicationId: app.id,
          gmailMessageId: m.gmailMessageId,
          subject: m.subject,
          snippet: m.snippet,
          receivedAt: m.receivedAt,
          classifiedStatus: c.status,
          rawExtract: { company: c.company, role: c.role },
          provider,
          model,
        },
      });
    }
    await done();
    return outcome;
  });
}

/**
 * Classifies every unprocessed InboxMessage for a user. A message is marked processed only after its
 * result is saved, so reruns skip finished work and retry failures.
 */
export async function classifyPending(
  userId: string,
  opts: { classify?: Classify; limit?: number } = {},
): Promise<ClassifyResult> {
  const classify = opts.classify ?? ((email: EmailInput) => classifyEmail(email));
  const result: ClassifyResult = { classified: 0, updated: 0, created: 0, unrelated: 0, unmatched: 0, failed: 0 };
  for (const m of await loadPending(userId, opts.limit ?? 100)) {
    try {
      const outcome = await classify({
        from: m.fromName ? `${m.fromName} <${m.fromAddress}>` : m.fromAddress,
        subject: m.subject,
        receivedAt: m.receivedAt,
        body: m.bodyText,
      });
      const applied = await apply(userId, m, outcome);
      result.classified++;
      result[applied]++;
    } catch (err) {
      console.error(`classify failed for inbox message ${m.id}:`, err instanceof Error ? err.message : err);
      result.failed++;
    }
  }
  return result;
}
