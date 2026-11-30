import { prisma } from "@/lib/prisma";
import { classifyEmail } from "./classifier";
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

type Classify = (email: EmailInput) => Promise<Classification>;
type Message = Awaited<ReturnType<typeof loadPending>>[number];

const UNSPECIFIED_ROLE = "Unspecified role";

function loadPending(userId: string, limit: number) {
  return prisma.inboxMessage.findMany({
    where: { userId, processedAt: null },
    orderBy: { receivedAt: "asc" }, // oldest first so later emails win on status
    take: limit,
  });
}

/** Records one classification in a single transaction, so a message is never half-applied. */
async function apply(userId: string, m: Message, c: Classification): Promise<"created" | "updated" | "unrelated" | "unmatched"> {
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
    const company = normalizeCompany(c.company);
    const apps = (await tx.application.findMany({ where: { userId } })).filter(
      (a) => normalizeCompany(a.company) === company,
    );
    let app = c.role ? apps.find((a) => normalizeRole(a.role) === normalizeRole(c.role!)) : undefined;
    // An email that names no role belongs to the company's only application, if there is exactly one.
    if (!app && !c.role && apps.length === 1) app = apps[0];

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

    const existing = await tx.emailEvent.findUnique({ where: { gmailMessageId: m.gmailMessageId } });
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
      const c = await classify({
        from: m.fromName ? `${m.fromName} <${m.fromAddress}>` : m.fromAddress,
        subject: m.subject,
        receivedAt: m.receivedAt,
        body: m.bodyText,
      });
      const outcome = await apply(userId, m, c);
      result.classified++;
      result[outcome]++;
    } catch (err) {
      console.error(`classify failed for inbox message ${m.id}:`, err instanceof Error ? err.message : err);
      result.failed++;
    }
  }
  return result;
}
