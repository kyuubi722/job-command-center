import { afterEach, describe, expect, it, vi } from "vitest";

const classifyPending = vi.hoisted(() => vi.fn());
vi.mock("@/lib/classify", async () => ({
  ...(await vi.importActual<object>("@/lib/classify/config")),
  classifyPending,
}));
vi.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "u1" } }) }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { POST } from "./route";
import { isClassifierConfigured } from "@/lib/classify/config";

afterEach(() => {
  vi.unstubAllEnvs();
  classifyPending.mockReset();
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
