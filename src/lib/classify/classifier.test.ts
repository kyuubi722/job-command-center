import { afterEach, describe, expect, it, vi } from "vitest";
import { AllProvidersFailedError, classifyEmail } from "./classifier";
import { isClassifierConfigured } from "./config";
import { chainNames, configuredChain, type ClassifierProvider } from "./providers";
import { ProviderError } from "./providers/types";
import { InvalidClassificationError, validateClassification } from "./schema";

const email = { from: "a@b.example", subject: "Hi", receivedAt: "2026-11-02T09:00:00Z", body: "SECRET BODY TEXT" };
const ok = { isJobRelated: true, status: "INTERVIEW", company: "Northwind", role: "Engineer" };

function provider(name: string, classify: () => Promise<unknown>): ClassifierProvider & { calls: number } {
  const p = { name, model: `${name}-model`, calls: 0, isConfigured: () => true, classify: async () => { p.calls++; return classify(); } };
  return p;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("validateClassification", () => {
  it("accepts a valid result and trims names", () => {
    expect(validateClassification({ ...ok, company: "  Northwind " }).company).toBe("Northwind");
  });
  it("accepts TALENT_NETWORK as a job-related status", () => {
    expect(validateClassification({ ...ok, status: "TALENT_NETWORK" }).status).toBe("TALENT_NETWORK");
  });
  it("turns empty names into null", () => {
    expect(validateClassification({ ...ok, role: " " }).role).toBeNull();
  });
  it.each([
    ["unknown status", { ...ok, status: "HIRED" }],
    ["lowercase status", { ...ok, status: "interview" }],
    ["related without status", { ...ok, status: null }],
    ["unrelated with status", { ...ok, isJobRelated: false }],
    ["non-boolean flag", { ...ok, isJobRelated: "true" }],
    ["non-string company", { ...ok, company: 5 }],
    ["missing field", { isJobRelated: false, status: null, company: null }],
    ["array", []],
    ["null", null],
  ])("rejects %s", (_n, v) => {
    expect(() => validateClassification(v)).toThrow(InvalidClassificationError);
  });
});

describe("classifyEmail chain", () => {
  it("returns the first provider's validated result with provider and model", async () => {
    const a = provider("anthropic", async () => ok);
    const b = provider("gemini", async () => ok);
    await expect(classifyEmail(email, [a, b])).resolves.toEqual({ classification: ok, provider: "anthropic", model: "anthropic-model" });
    expect(b.calls).toBe(0);
  });

  it("falls back on a 429", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const a = provider("anthropic", async () => { throw new ProviderError("HTTP 429"); });
    const b = provider("gemini", async () => ok);
    const out = await classifyEmail(email, [a, b]);
    expect(out.provider).toBe("gemini");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toBe("classifier: anthropic failed (HTTP 429); falling back to gemini");
  });

  it("falls back on a timeout", async () => {
    const a = provider("anthropic", async () => { throw new DOMException("signal timed out", "TimeoutError"); });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const warn = vi.mocked(console.warn);
    const out = await classifyEmail(email, [a, provider("groq", async () => ok)]);
    expect(out.provider).toBe("groq");
    expect(warn.mock.calls[0][0]).toContain("timeout");
  });

  it("falls back on output that fails validation", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const a = provider("anthropic", async () => ({ ...ok, status: "HIRED" }));
    const b = provider("gemini", async () => ok);
    expect((await classifyEmail(email, [a, b])).provider).toBe("gemini");
  });

  it("throws listing every reason, without email content", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const a = provider("anthropic", async () => { throw new ProviderError("HTTP 429"); });
    const b = provider("gemini", async () => { throw new DOMException("x", "TimeoutError"); });
    const c = provider("groq", async () => ({ nonsense: true }));
    const err = await classifyEmail(email, [a, b, c]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AllProvidersFailedError);
    const msg = (err as Error).message;
    expect(msg).toContain("anthropic: HTTP 429");
    expect(msg).toContain("gemini: timeout");
    expect(msg).toContain("groq: invalid output");
    expect(msg).not.toContain("SECRET BODY TEXT");
  });

  it("throws a clear error when nothing is configured", async () => {
    await expect(classifyEmail(email, [])).rejects.toThrow(/no classifier provider is configured/);
  });
});

describe("chain configuration", () => {
  const keys = { ANTHROPIC_API_KEY: "a", GEMINI_API_KEY: "g", GROQ_API_KEY: "q" };

  it("defaults to anthropic, gemini, groq", () => {
    expect(configuredChain(keys).map((p) => p.name)).toEqual(["anthropic", "gemini", "groq"]);
  });
  it("takes the order from CLASSIFIER_CHAIN and drops unknown names", () => {
    const env = { ...keys, CLASSIFIER_CHAIN: " Groq, nope ,anthropic,groq" };
    expect(chainNames(env)).toEqual(["groq", "anthropic"]);
    expect(configuredChain(env).map((p) => p.name)).toEqual(["groq", "anthropic"]);
  });
  it("skips unconfigured providers", () => {
    expect(configuredChain({ GROQ_API_KEY: "q" }).map((p) => p.name)).toEqual(["groq"]);
    expect(configuredChain({ GEMINI_API_KEY: "  " })).toEqual([]);
  });
  it("isClassifierConfigured is true when any provider in the chain has a key", () => {
    expect(isClassifierConfigured({})).toBe(false);
    expect(isClassifierConfigured({ GEMINI_API_KEY: "g" })).toBe(true);
    expect(isClassifierConfigured({ ANTHROPIC_AUTH_TOKEN: "t" })).toBe(true);
    expect(isClassifierConfigured({ GEMINI_API_KEY: "g", CLASSIFIER_CHAIN: "groq" })).toBe(false);
  });
});
