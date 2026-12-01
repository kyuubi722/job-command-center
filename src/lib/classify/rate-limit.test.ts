import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AllProvidersFailedError, classifyEmail, isRateLimited } from "./classifier";
import type { ClassifierProvider } from "./providers";
import { createGroqProvider } from "./providers/openai-compatible";
import { parseDurationMs, ProviderError, RateLimitError, rateLimitWaitMs } from "./providers/types";

const email = { from: "a@b.example", subject: "Hi", receivedAt: "2026-11-02T09:00:00Z", body: "body" };
const ok = { isJobRelated: true, status: "INTERVIEW", company: "Northwind", role: "Engineer" };
const headers = (h: Record<string, string>) => new Headers(h);

function provider(name: string, classify: () => Promise<unknown>): ClassifierProvider & { calls: number } {
  const p = { name, model: `${name}-model`, calls: 0, isConfigured: () => true, classify: async () => { p.calls++; return classify(); } };
  return p;
}

describe("rate limit header parsing", () => {
  it.each([
    ["2m59.56s", 179_560],
    ["7.66s", 7_660],
    ["1h2m3s", 3_723_000],
    ["250ms", 250],
  ])("parses duration %s", (v, ms) => expect(parseDurationMs(v)).toBe(ms));
  it("rejects garbage durations", () => expect(parseDurationMs("soon")).toBeNull());

  it("retry-after as numeric seconds", () => expect(rateLimitWaitMs(headers({ "retry-after": "2" }))).toBe(2000));
  it("retry-after as an HTTP date", () => {
    const now = Date.parse("2026-11-02T09:00:00Z");
    expect(rateLimitWaitMs(headers({ "retry-after": "Mon, 02 Nov 2026 09:00:05 GMT" }), now)).toBe(5000);
  });
  it("falls back to x-ratelimit-reset-tokens, e.g. 7.66s", () => {
    expect(rateLimitWaitMs(headers({ "x-ratelimit-reset-tokens": "7.66s", "x-ratelimit-reset-requests": "2m59.56s" }))).toBe(7660);
  });
  it("uses the requests reset when no requests remain", () => {
    expect(rateLimitWaitMs(headers({ "x-ratelimit-remaining-requests": "0", "x-ratelimit-reset-requests": "2m59.56s", "x-ratelimit-reset-tokens": "1s" }))).toBe(179_560);
  });
  it("defaults to 10s without headers", () => expect(rateLimitWaitMs(headers({}))).toBe(10_000));

  it("the adapter throws RateLimitError carrying the wait, and sends reduced token settings", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 429, headers: { "retry-after": "3" } }));
    const err = await createGroqProvider({ GROQ_API_KEY: "k" }, fetchMock).classify(email).catch((e) => e);
    expect(err).toBeInstanceOf(RateLimitError);
    expect((err as RateLimitError).waitMs).toBe(3000);
    expect((err as Error).message).toBe("HTTP 429");
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.max_tokens).toBeLessThanOrEqual(1024);
    expect(body.reasoning_effort).toBe("low");
  });
});

describe("classifyEmail rate-limit waiting", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("waits out a 429 with retry-after and then succeeds on the same provider", async () => {
    let n = 0;
    const a = provider("groq", async () => { if (n++ === 0) throw new RateLimitError(5000); return ok; });
    const b = provider("gemini", async () => ok);
    const done = classifyEmail(email, [a, b]);
    await vi.advanceTimersByTimeAsync(4999);
    expect(a.calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(done).resolves.toMatchObject({ provider: "groq" });
    expect(a.calls).toBe(2);
    expect(b.calls).toBe(0);
  });

  it("falls through immediately when the wait exceeds the cap", async () => {
    const a = provider("groq", async () => { throw new RateLimitError(61_000); });
    const b = provider("gemini", async () => ok);
    await expect(classifyEmail(email, [a, b])).resolves.toMatchObject({ provider: "gemini" });
    expect(a.calls).toBe(1);
  });

  it("honours CLASSIFIER_MAX_RATE_WAIT_MS", async () => {
    vi.stubEnv("CLASSIFIER_MAX_RATE_WAIT_MS", "1000");
    const a = provider("groq", async () => { throw new RateLimitError(2000); });
    const b = provider("gemini", async () => ok);
    await expect(classifyEmail(email, [a, b])).resolves.toMatchObject({ provider: "gemini" });
    expect(a.calls).toBe(1);
    vi.unstubAllEnvs();
  });

  it("retries three times, then fails as rate limited", async () => {
    const a = provider("groq", async () => { throw new RateLimitError(1000); });
    const done = classifyEmail(email, [a]).catch((e) => e);
    await vi.advanceTimersByTimeAsync(3000);
    const err = await done;
    expect(a.calls).toBe(4); // first try + 3 retries
    expect(err).toBeInstanceOf(AllProvidersFailedError);
    expect(isRateLimited(err)).toBe(true);
  });

  it("does not retry other failures and does not flag them as rate limited", async () => {
    const a = provider("groq", async () => { throw new ProviderError("HTTP 503"); });
    const err = await classifyEmail(email, [a]).catch((e) => e);
    expect(a.calls).toBe(1);
    expect(isRateLimited(err)).toBe(false);
  });
});
