import { prisma } from "@/lib/prisma";
import { classifyEmail, isRateLimited, type ClassifyOutcome } from "./classifier";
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
  /** Messages not attempted because the batch stopped on rate limits; they stay pending for the next run. */
  deferred: number;
};

type Classify = (email: EmailInput) => Promise<ClassifyOutcome>;
type Message = Awaited<ReturnType<typeof loadPending>>[number];

/** Consecutive all-providers-rate-limited failures after which a batch gives up. */
export const RATE_LIMIT_BATCH_STOP = 3;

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

const isOpenBefore = (a: App, m: Message) =>
  a.status !== "REJECTED" && a.status !== "OFFER" && (a.appliedAt ?? a.lastEventAt ?? m.receivedAt) <= m.receivedAt;

const isUnspecified = (role: string) => role === UNSPECIFIED_ROLE;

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
  if (c.role) {
    // Unspecified role is a wildcard: with no exact role match, adopt the latest open card that has none.
    return (
      sameCompany.find((a) => normalizeRole(a.role) === normalizeRole(c.role!)) ??
      sameCompany.find((a) => isUnspecified(a.role) && isOpenBefore(a, m))
    );
  }
  return sameCompany.find((a) => isOpenBefore(a, m));
}

/** Talent-network card for the same company: same role, or either side has no role. One card per company + role. */
function findTalentNetworkTarget(c: Classification, talentApps: App[]): App | undefined {
  const company = normalizeCompany(c.company!);
  const sameCompany = talentApps.filter((a) => normalizeCompany(a.company) === company).sort(byRecency);
  if (!c.role) return sameCompany[0];
  return sameCompany.find((a) => normalizeRole(a.role) === normalizeRole(c.role!)) ?? sameCompany.find((a) => isUnspecified(a.role));
}

/**
 * An out-of-order receipt (synced after a newer follow-up created the card): the company's most recent card with
 * no APPLIED event, last touched after this receipt, and a compatible role.
 */
async function findLateReceiptTarget(tx: Tx, m: Message, c: Classification, apps: App[]): Promise<App | undefined> {
  const company = normalizeCompany(c.company!);
  const candidates = apps
    .filter((a) => normalizeCompany(a.company) === company && a.lastEventAt && a.lastEventAt > m.receivedAt)
    .filter((a) => !c.role || isUnspecified(a.role) || normalizeRole(a.role) === normalizeRole(c.role))
    .sort(byRecency);
  if (candidates.length === 0) return undefined;
  const events = await tx.emailEvent.findMany({ where: { applicationId: { in: candidates.map((a) => a.id) }, classifiedStatus: "APPLIED" } });
  const applied = new Set(events.map((e) => e.applicationId));
  return candidates.find((a) => !applied.has(a.id));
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
    const allApps = await tx.application.findMany({ where: { userId } });
    // Talent-network cards are invisible to follow-ups and receipts for real applications.
    const apps = allApps.filter((a) => a.status !== "TALENT_NETWORK");
    let app: App | undefined = existing ? allApps.find((a) => a.id === existing.applicationId) : undefined;
    if (!app && c.status === "TALENT_NETWORK") {
      app = findTalentNetworkTarget(c, allApps.filter((a) => a.status === "TALENT_NETWORK"));
    }
    // A receipt (APPLIED) marks a fresh application unless a newer follow-up already created its card.
    else if (!app) app = c.status !== "APPLIED" ? await findFollowUpTarget(tx, userId, m, c, apps) : await findLateReceiptTarget(tx, m, c, apps);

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
          // A receipt dates the application, even when it arrives after the follow-up that created the card.
          ...(c.status === "APPLIED" && (!app.appliedAt || app.appliedAt > m.receivedAt) ? { appliedAt: m.receivedAt } : {}),
          ...(c.role && isUnspecified(app.role) ? { role: c.role } : {}),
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
  const result: ClassifyResult = { classified: 0, updated: 0, created: 0, unrelated: 0, unmatched: 0, failed: 0, deferred: 0 };
  const pending = await loadPending(userId, opts.limit ?? 100);
  let rateLimitedRun = 0;
  for (const [i, m] of pending.entries()) {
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
      rateLimitedRun = 0;
    } catch (err) {
      console.error(`classify failed for inbox message ${m.id}:`, err instanceof Error ? err.message : err);
      result.failed++;
      rateLimitedRun = isRateLimited(err) ? rateLimitedRun + 1 : 0;
      if (rateLimitedRun >= RATE_LIMIT_BATCH_STOP) {
        result.deferred = pending.length - i - 1;
        console.warn(`classify: rate limited ${rateLimitedRun} times in a row; deferring ${result.deferred} messages to the next run`);
        break;
      }
    }
  }
  return result;
}
