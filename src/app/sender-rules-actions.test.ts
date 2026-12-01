import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = { userId: string; kind: "WATCH" | "IGNORE"; pattern: string; createdAt: number };
const h = vi.hoisted(() => ({
  rows: [] as Row[],
  sync: new Map<string, string | null>(),
  userId: "u1" as string | null,
  revalidate: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: h.revalidate }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: async () => (h.userId ? { user: { id: h.userId } } : null) }));
vi.mock("@/lib/applications", () => ({}));
vi.mock("@/lib/prisma", () => {
  let n = 0;
  const match = (r: Row, w: Partial<Row>) => Object.entries(w).every(([k, v]) => (r as Record<string, unknown>)[k] === v);
  const senderRule = {
    findMany: async ({ where }: { where: Partial<Row> }) => h.rows.filter((r) => match(r, where)),
    findUnique: async ({ where }: { where: { userId_kind_pattern: Partial<Row> } }) =>
      h.rows.find((r) => match(r, where.userId_kind_pattern)) ?? null,
    count: async ({ where }: { where: Partial<Row> }) => h.rows.filter((r) => match(r, where)).length,
    deleteMany: async ({ where }: { where: Partial<Row> }) => {
      const before = h.rows.length;
      h.rows = h.rows.filter((r) => !match(r, where));
      return { count: before - h.rows.length };
    },
    create: async ({ data }: { data: Omit<Row, "createdAt"> }) => void h.rows.push({ ...data, createdAt: n++ }),
    createMany: async ({ data }: { data: Omit<Row, "createdAt">[] }) => {
      data.forEach((d) => h.rows.push({ ...d, createdAt: n++ }));
      return { count: data.length };
    },
  };
  const syncState = {
    upsert: async ({ where, update }: { where: { userId: string }; update: { lastHistoryId: null } }) =>
      void h.sync.set(where.userId, update.lastHistoryId),
  };
  const prisma = { senderRule, syncState, $transaction: async (fn: (tx: unknown) => unknown) => fn(prisma) };
  return { prisma };
});

import { addSenderRuleAction, removeSenderRuleAction } from "./actions";
import { importEnvIgnoreSenders } from "@/lib/sender-rules-store";

const form = (pattern: string) => {
  const fd = new FormData();
  fd.set("pattern", pattern);
  return fd;
};

beforeEach(() => {
  h.rows = [];
  h.sync = new Map([["u1", "12345"]]);
  h.userId = "u1";
  h.revalidate.mockReset();
});

describe("sender rule actions", () => {
  it("require a signed-in user", async () => {
    h.userId = null;
    await expect(addSenderRuleAction("WATCH", null, form("a@x.example"))).rejects.toThrow("Unauthorized");
    await expect(removeSenderRuleAction("WATCH", "a@x.example")).rejects.toThrow("Unauthorized");
    expect(h.rows).toHaveLength(0);
  });

  it("validate the pattern and the list name", async () => {
    const bad = await addSenderRuleAction("WATCH", null, form("not an address"));
    expect(bad.ok).toBe(false);
    expect(h.rows).toHaveLength(0);
    expect(h.sync.get("u1")).toBe("12345");
    expect((await addSenderRuleAction("BOGUS" as "WATCH", null, form("a@x.example"))).ok).toBe(false);
  });

  it("add a normalized rule, reset the history marker and revalidate", async () => {
    const res = await addSenderRuleAction("WATCH", null, form(" Rae@Talent.Example "));
    expect(res).toEqual({ ok: true, rules: { watch: ["rae@talent.example"], ignore: [] } });
    expect(h.sync.get("u1")).toBeNull();
    expect(h.revalidate).toHaveBeenCalledWith("/");
  });

  it("enforce 30 entries per list, per kind", async () => {
    for (let i = 0; i < 30; i++) expect((await addSenderRuleAction("IGNORE", null, form(`u${i}@x.example`))).ok).toBe(true);
    h.sync.set("u1", "999");
    const over = await addSenderRuleAction("IGNORE", null, form("extra@x.example"));
    expect(over).toMatchObject({ ok: false });
    expect(h.sync.get("u1")).toBe("999");
    expect((await addSenderRuleAction("WATCH", null, form("extra@x.example"))).ok).toBe(true);
  });

  it("moves a pattern between lists instead of keeping it on both", async () => {
    await addSenderRuleAction("WATCH", null, form("@acme.example"));
    const res = await addSenderRuleAction("IGNORE", null, form("@acme.example"));
    expect(res).toEqual({ ok: true, rules: { watch: [], ignore: ["@acme.example"] } });
  });

  it("adding an existing pattern changes nothing and keeps the marker", async () => {
    await addSenderRuleAction("WATCH", null, form("a@x.example"));
    h.sync.set("u1", "777");
    await addSenderRuleAction("WATCH", null, form("a@x.example"));
    expect(h.rows).toHaveLength(1);
    expect(h.sync.get("u1")).toBe("777");
  });

  it("remove resets the history marker only when something was removed", async () => {
    await addSenderRuleAction("WATCH", null, form("a@x.example"));
    h.sync.set("u1", "42");
    await removeSenderRuleAction("WATCH", "missing@x.example");
    expect(h.sync.get("u1")).toBe("42");
    const res = await removeSenderRuleAction("WATCH", "a@x.example");
    expect(res).toEqual({ ok: true, rules: { watch: [], ignore: [] } });
    expect(h.sync.get("u1")).toBeNull();
  });

  it("only touches the signed-in user's rows", async () => {
    h.rows.push({ userId: "u2", kind: "WATCH", pattern: "a@x.example", createdAt: 0 });
    await removeSenderRuleAction("WATCH", "a@x.example");
    expect(h.rows).toHaveLength(1);
  });
});

describe("importEnvIgnoreSenders", () => {
  it("imports once as IGNORE rules and logs one line", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await importEnvIgnoreSenders("u1", "Boss@Employer.Example, @noise.example, bogus")).toBe(2);
    expect(h.rows.map((r) => [r.kind, r.pattern])).toEqual([
      ["IGNORE", "boss@employer.example"],
      ["IGNORE", "@noise.example"],
    ]);
    expect(log).toHaveBeenCalledTimes(1);
    expect(await importEnvIgnoreSenders("u1", "other@x.example")).toBe(0); // already has IGNORE rules
    expect(h.rows).toHaveLength(2);
    log.mockRestore();
  });

  it("does nothing when unset or empty", async () => {
    expect(await importEnvIgnoreSenders("u1", undefined)).toBe(0);
    expect(await importEnvIgnoreSenders("u1", "")).toBe(0);
    expect(h.rows).toHaveLength(0);
  });
});
