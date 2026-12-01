import { afterEach, describe, expect, it, vi } from "vitest";

const classifyPending = vi.hoisted(() => vi.fn());
vi.mock("@/lib/classify", async () => ({
  ...(await vi.importActual<object>("@/lib/classify/config")),
  classifyPending,
}));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "u1" } }) }));
const count = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: { inboxMessage: { count } } }));

import { POST } from "./route";
import { isClassifierConfigured } from "@/lib/classify/config";
import { parseLimit } from "@/lib/classify/limit";

afterEach(() => {
  vi.unstubAllEnvs();
  classifyPending.mockReset();
  count.mockReset();
});

describe("isClassifierConfigured", () => {
  it("is false for missing or blank credentials", () => {
    expect(isClassifierConfigured({})).toBe(false);
    expect(isClassifierConfigured({ ANTHROPIC_API_KEY: "  " })).toBe(false);
  });
  it("is true when any provider in the chain has a credential", () => {
    expect(isClassifierConfigured({ ANTHROPIC_API_KEY: "k" })).toBe(true);
    expect(isClassifierConfigured({ ANTHROPIC_AUTH_TOKEN: "t" })).toBe(true);
    expect(isClassifierConfigured({ GEMINI_API_KEY: "k" })).toBe(true);
    expect(isClassifierConfigured({ GROQ_API_KEY: "k" })).toBe(true);
  });
});

describe("POST /api/classify without a credential", () => {
  it("returns 503 classifier_not_configured and makes no classification call", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "");
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("GROQ_API_KEY", "");
    const res = await POST(new Request("http://x/api/classify", { method: "POST" }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "classifier_not_configured" });
    expect(classifyPending).not.toHaveBeenCalled();
  });
});

describe("parseLimit", () => {
  it("clamps to 1..20 and truncates", () => {
    expect(parseLimit(0)).toBe(1);
    expect(parseLimit(-5)).toBe(1);
    expect(parseLimit(3)).toBe(3);
    expect(parseLimit(2.9)).toBe(2);
    expect(parseLimit(500)).toBe(20);
    expect(parseLimit("7")).toBe(7);
  });
  it("ignores missing or invalid values", () => {
    for (const v of [undefined, null, "", "abc", NaN, Infinity, {}]) expect(parseLimit(v)).toBeUndefined();
  });
});

describe("POST /api/classify batching", () => {
  const result = { classified: 3, updated: 1, created: 2, unrelated: 0, unmatched: 0, failed: 0, deferred: 0 };
  const post = (url: string, body?: unknown) => {
    vi.stubEnv("ANTHROPIC_API_KEY", "k");
    classifyPending.mockResolvedValue(result);
    count.mockResolvedValue(5);
    return POST(new Request(url, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) }));
  };

  it("passes a clamped body limit and returns remaining", async () => {
    const res = await post("http://x/api/classify", { limit: 99 });
    expect(classifyPending).toHaveBeenCalledWith("u1", { limit: 20 });
    expect(await res.json()).toMatchObject({ ...result, remaining: 5 });
  });
  it("accepts a query limit", async () => {
    await post("http://x/api/classify?limit=0");
    expect(classifyPending).toHaveBeenCalledWith("u1", { limit: 1 });
  });
  it("leaves the default when no limit is given", async () => {
    await post("http://x/api/classify");
    expect(classifyPending).toHaveBeenCalledWith("u1", { limit: undefined });
  });
});
