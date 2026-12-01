import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const db = vi.hoisted(() => ({ inbox: [] as Row[], apps: [] as Row[], events: [] as Row[], seq: 0 }));

vi.mock("@/lib/prisma", () => {
  const tx = {
    inboxMessage: {
      findMany: async ({ where, take }: Row) =>
        db.inbox
          .filter((m) => m.userId === where.userId)
          .filter((m) => (where.threadId ? m.threadId === where.threadId && m.gmailMessageId !== where.gmailMessageId.not : m.processedAt === null)).sort((a, b) => +a.receivedAt - +b.receivedAt).slice(0, take),
      update: async ({ where, data }: Row) => Object.assign(db.inbox.find((m) => m.id === where.id)!, data),
    },
    application: {
      findMany: async ({ where }: Row) => db.apps.filter((a) => a.userId === where.userId),
      create: async ({ data }: Row) => {
        const row = { id: `a${++db.seq}`, statusManuallySet: false, ...data };
        db.apps.push(row);
        return row;
      },
      update: async ({ where, data }: Row) => Object.assign(db.apps.find((a) => a.id === where.id)!, data),
    },
    emailEvent: {
      findMany: async ({ where }: Row) =>
        db.events
          .filter((e) => !where.gmailMessageId || where.gmailMessageId.in.includes(e.gmailMessageId))
          .filter((e) => !where.applicationId || where.applicationId.in.includes(e.applicationId))
          .filter((e) => !where.classifiedStatus || e.classifiedStatus === where.classifiedStatus),
      findUnique: async ({ where }: Row) => db.events.find((e) => e.gmailMessageId === where.gmailMessageId) ?? null,
      create: async ({ data }: Row) => db.events.push(data),
    },
  };
  return { prisma: { ...tx, $transaction: async (fn: (t: typeof tx) => unknown) => fn(tx) } };
});

import { classifyPending } from "./apply";
import { AllProvidersFailedError } from "./classifier";
import type { Classification } from "./schema";

function msg(id: string, day: number): Row {
  return {
    id, userId: "u1", threadId: `t-${id}`, gmailMessageId: `g-${id}`, fromName: null, fromAddress: "x@y.example", subject: "s",
    snippet: null, bodyText: "b", receivedAt: new Date(Date.UTC(2026, 10, day)), processedAt: null,
  };
}
const cls = (status: Classification["status"], company: string | null = "Northwind Inc.", role: string | null = "Backend Engineer"): Classification => ({
  isJobRelated: status !== null, status, company, role,
});

const res = (classification: Classification) => ({ classification, provider: "test-provider", model: "test-model" });

beforeEach(() => {
  db.inbox = []; db.apps = []; db.events = []; db.seq = 0;
});

describe("classifyPending", () => {
  it("stops the batch after 3 consecutive rate-limit failures and counts deferred", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    db.inbox = [1, 2, 3, 4, 5, 6, 7].map((d) => msg(String(d), d));
    const limited = () => new AllProvidersFailedError([{ provider: "groq", reason: "HTTP 429", rateLimited: true }]);
    const classify = vi.fn()
      .mockResolvedValueOnce(res(cls("APPLIED")))
      .mockRejectedValue(limited());
    const r = await classifyPending("u1", { classify });
    expect(classify).toHaveBeenCalledTimes(4);
    expect(r).toMatchObject({ classified: 1, failed: 3, deferred: 3 });
    expect(db.inbox.filter((m) => m.processedAt === null)).toHaveLength(6);
  });

  it("does not stop on non-consecutive rate-limit failures", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.inbox = [1, 2, 3, 4, 5].map((d) => msg(String(d), d));
    const limited = () => new AllProvidersFailedError([{ provider: "groq", reason: "HTTP 429", rateLimited: true }]);
    const classify = vi.fn()
      .mockRejectedValueOnce(limited()).mockRejectedValueOnce(limited())
      .mockResolvedValueOnce(res(cls("APPLIED")))
      .mockRejectedValueOnce(limited()).mockRejectedValueOnce(limited());
    const r = await classifyPending("u1", { classify });
    expect(r).toMatchObject({ classified: 1, failed: 4, deferred: 0 });
  });

  it("creates an application and an event, then matches by normalized company and role", async () => {
    db.inbox = [msg("1", 1), msg("2", 5)];
    const classify = vi.fn().mockResolvedValueOnce(res(cls("APPLIED"))).mockResolvedValueOnce(res(cls("INTERVIEW", "northwind", "backend  engineer")));
    const r = await classifyPending("u1", { classify });
    expect(r).toMatchObject({ classified: 2, created: 1, updated: 1 });
    expect(db.apps).toHaveLength(1);
    expect(db.apps[0].status).toBe("INTERVIEW");
    expect(db.events).toHaveLength(2);
  });

  it("never overwrites status when statusManuallySet is true, but still records the event", async () => {
    db.apps = [{ id: "a0", userId: "u1", company: "Northwind", role: "Backend Engineer", status: "OFFER", statusManuallySet: true, lastEventAt: null }];
    db.inbox = [msg("1", 3)];
    await classifyPending("u1", { classify: async () => res(cls("REJECTED")) });
    expect(db.apps[0].status).toBe("OFFER");
    expect(db.events).toHaveLength(1);
    expect(db.events[0].classifiedStatus).toBe("REJECTED");
  });

  it("saves the provider and model that classified the email on the EmailEvent", async () => {
    db.inbox = [msg("1", 1)];
    await classifyPending("u1", { classify: async () => ({ classification: cls("APPLIED"), provider: "gemini", model: "gemini-3.5-flash-lite" }) });
    expect(db.events[0]).toMatchObject({ provider: "gemini", model: "gemini-3.5-flash-lite" });
  });

  it("is idempotent: a rerun classifies nothing", async () => {
    db.inbox = [msg("1", 1)];
    const classify = vi.fn().mockResolvedValue(res(cls("APPLIED")));
    await classifyPending("u1", { classify });
    const second = await classifyPending("u1", { classify });
    expect(classify).toHaveBeenCalledTimes(1);
    expect(second.classified).toBe(0);
    expect(db.events).toHaveLength(1);
  });

  it("marks unrelated mail processed without creating anything", async () => {
    db.inbox = [msg("1", 1)];
    const r = await classifyPending("u1", { classify: async () => res(cls(null, null, null)) });
    expect(r.unrelated).toBe(1);
    expect(db.apps).toHaveLength(0);
    expect(db.inbox[0].processedAt).not.toBeNull();
  });

  it("leaves a message unprocessed when classification fails, so a rerun retries it", async () => {
    db.inbox = [msg("1", 1)];
    const r = await classifyPending("u1", { classify: async () => { throw new Error("boom"); } });
    expect(r.failed).toBe(1);
    expect(db.inbox[0].processedAt).toBeNull();
  });

  it("does not roll status back for an older email", async () => {
    db.apps = [{ id: "a0", userId: "u1", company: "Northwind", role: "Backend Engineer", status: "INTERVIEW", statusManuallySet: false, lastEventAt: new Date(Date.UTC(2026, 10, 10)) }];
    db.inbox = [msg("1", 2)];
    await classifyPending("u1", { classify: async () => res(cls("APPLIED")) });
    expect(db.apps[0].status).toBe("INTERVIEW");
  });

  describe("every receipt is its own application", () => {
    const receipts = () => {
      db.inbox = [msg("1", 1), msg("2", 3)];
    };

    it("creates 2 applications for two identical receipts with no role", async () => {
      receipts();
      const r = await classifyPending("u1", { classify: async () => res(cls("APPLIED", "Northwind", null)) });
      expect(r).toMatchObject({ created: 2, updated: 0 });
      expect(db.apps).toHaveLength(2);
    });

    it("attaches a rejection in the same thread to the matching application", async () => {
      receipts();
      db.inbox.push({ ...msg("3", 6), threadId: "t-1" });
      const classify = vi.fn()
        .mockResolvedValueOnce(res(cls("APPLIED", "Northwind", null)))
        .mockResolvedValueOnce(res(cls("APPLIED", "Northwind", null)))
        .mockResolvedValueOnce(res(cls("REJECTED", "Northwind", null)));
      await classifyPending("u1", { classify });
      expect(db.apps).toHaveLength(2);
      expect(db.apps.map((a) => a.status)).toEqual(["REJECTED", "APPLIED"]);
    });

    it("attaches a rejection with no thread match and no role to the most recent open application", async () => {
      receipts();
      db.inbox.push(msg("3", 6));
      const classify = vi.fn()
        .mockResolvedValueOnce(res(cls("APPLIED", "Northwind", null)))
        .mockResolvedValueOnce(res(cls("APPLIED", "Northwind", null)))
        .mockResolvedValueOnce(res(cls("REJECTED", "Northwind", null)));
      await classifyPending("u1", { classify });
      expect(db.apps.map((a) => a.status)).toEqual(["APPLIED", "REJECTED"]);
    });

    it("creates a new application for a follow-up that matches nothing", async () => {
      db.inbox = [msg("1", 1)];
      await classifyPending("u1", { classify: async () => res(cls("INTERVIEW", "Globex", null)) });
      expect(db.apps).toHaveLength(1);
    });

    it("is idempotent across reruns", async () => {
      receipts();
      const classify = vi.fn().mockResolvedValue(res(cls("APPLIED", "Northwind", null)));
      await classifyPending("u1", { classify });
      const second = await classifyPending("u1", { classify });
      expect(second.classified).toBe(0);
      expect(db.apps).toHaveLength(2);
      expect(db.events).toHaveLength(2);
    });
  });

  describe("unspecified role and out-of-order mail", () => {
    const run = (m: Row, c: Classification) => {
      db.inbox.push(m);
      return classifyPending("u1", { classify: async () => res(c) });
    };

    it("fills the role on the unspecified card when a later follow-up names one (Alderwick Systems)", async () => {
      await run(msg("1", 4), cls("APPLIED", "Alderwick Systems", null));
      await run(msg("2", 10), cls("REJECTED", "Alderwick Systems", "Software Engineering Intern"));
      expect(db.apps).toHaveLength(1);
      expect(db.apps[0]).toMatchObject({ status: "REJECTED", role: "Software Engineering Intern" });
    });

    it("attaches an older receipt to the card a newer rejection created (Carpathia Credit Bank)", async () => {
      await run(msg("1", 17), cls("REJECTED", "Carpathia Credit Bank", null));
      await run(msg("2", 13), cls("APPLIED", "Carpathia Credit Bank", null));
      expect(db.apps).toHaveLength(1);
      expect(db.apps[0].status).toBe("REJECTED");
      expect(db.events).toHaveLength(2);
      expect(db.apps[0].appliedAt).toEqual(new Date(Date.UTC(2026, 10, 13)));
    });

    it("still creates 2 cards for two in-order receipts from the same company", async () => {
      await run(msg("1", 1), cls("APPLIED", "Alderwick Systems", null));
      await run(msg("2", 3), cls("APPLIED", "Alderwick Systems", null));
      expect(db.apps).toHaveLength(2);
    });

    it("creates a new card for a receipt newer than the follow-up card", async () => {
      await run(msg("1", 5), cls("REJECTED", "Alderwick Systems", null));
      await run(msg("2", 9), cls("APPLIED", "Alderwick Systems", null));
      expect(db.apps).toHaveLength(2);
    });

    it("does not overwrite a real role on the card", async () => {
      await run(msg("1", 1), cls("APPLIED", "Alderwick Systems", "Backend Engineer"));
      await run(msg("2", 5), cls("INTERVIEW", "Alderwick Systems", "Backend Engineer"));
      expect(db.apps[0].role).toBe("Backend Engineer");
      await run(msg("3", 3), cls("APPLIED", "Alderwick Systems", "Other Role"));
      expect(db.apps.find((a) => a.id === "a1")!.role).toBe("Backend Engineer");
    });
  });
});

describe("talent networks", () => {
  const tn = (company = "Voltaris Energy", role: string | null = "SparkFEST - Talent Network") => res(cls("TALENT_NETWORK", company, role));

  it("creates a TALENT_NETWORK card, not APPLIED, for a talent-network receipt", async () => {
    db.inbox = [msg("1", 1)];
    await classifyPending("u1", { classify: async () => tn() });
    expect(db.apps).toHaveLength(1);
    expect(db.apps[0].status).toBe("TALENT_NETWORK");
    expect(db.apps[0].appliedAt).toBeNull();
  });

  it("makes one card for two talent-network mails from the same company and role", async () => {
    db.inbox = [msg("1", 1), msg("2", 4)];
    const r = await classifyPending("u1", { classify: async () => tn() });
    expect(r).toMatchObject({ created: 1, updated: 1 });
    expect(db.apps).toHaveLength(1);
    expect(db.events).toHaveLength(2);
  });

  it("folds a role-less welcome mail into the company's talent-network card", async () => {
    db.inbox = [msg("1", 1), msg("2", 4)];
    const classify = vi.fn().mockResolvedValueOnce(tn()).mockResolvedValueOnce(tn("voltaris energy", null));
    await classifyPending("u1", { classify });
    expect(db.apps).toHaveLength(1);
  });

  it("keeps a real receipt at the same company as a separate APPLIED card", async () => {
    db.inbox = [msg("1", 1), msg("2", 4)];
    const classify = vi.fn().mockResolvedValueOnce(tn()).mockResolvedValueOnce(res(cls("APPLIED", "Voltaris Energy", "Backend Engineer")));
    await classifyPending("u1", { classify });
    expect(db.apps.map((a) => a.status).sort()).toEqual(["APPLIED", "TALENT_NETWORK"]);
  });

  it("never attaches a follow-up rejection to a talent-network card", async () => {
    db.inbox = [msg("1", 1), msg("2", 4)];
    const classify = vi.fn().mockResolvedValueOnce(tn()).mockResolvedValueOnce(res(cls("REJECTED", "Voltaris Energy", null)));
    await classifyPending("u1", { classify });
    expect(db.apps).toHaveLength(2);
    expect(db.apps.find((a) => a.status === "TALENT_NETWORK")).toBeDefined();
    expect(db.apps.find((a) => a.status === "REJECTED")).toBeDefined();
  });

  it("keeps the manual-status guard on a talent-network card", async () => {
    db.apps = [{ id: "a0", userId: "u1", company: "Voltaris Energy", role: "SparkFEST - Talent Network", status: "TALENT_NETWORK", statusManuallySet: true, lastEventAt: new Date(Date.UTC(2026, 10, 1)) }];
    db.inbox = [msg("1", 5)];
    await classifyPending("u1", { classify: async () => tn() });
    expect(db.apps).toHaveLength(1);
    expect(db.apps[0].status).toBe("TALENT_NETWORK");
  });
});
