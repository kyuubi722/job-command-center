import { describe, expect, it } from "vitest";
import { matchesPattern, MAX_PATTERN_LENGTH, parsePatternList, validatePattern } from "./sender-rules";

describe("validatePattern", () => {
  it("normalizes addresses and @domains", () => {
    expect(validatePattern("  Pat.Smith+jobs@Example.TEST ")).toEqual({ ok: true, pattern: "pat.smith+jobs@example.test" });
    expect(validatePattern("@Noise.Example")).toEqual({ ok: true, pattern: "@noise.example" });
    expect(validatePattern("@mail.noise.example")).toMatchObject({ ok: true });
  });

  it.each(["", "   ", "noise.example", "example", "@", "@com", "a@b", "a b@example.test", "a@@example.test", "*@example.test",
    "Name <a@example.test>", "a@example.test, b@example.test", "@-bad.example", "a@example.test.", "https://example.test"])(
    "rejects %j with a message",
    (raw) => {
      const r = validatePattern(raw);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.length).toBeGreaterThan(5);
    },
  );

  it("rejects non-strings and over-long patterns", () => {
    expect(validatePattern(null).ok).toBe(false);
    expect(validatePattern(42).ok).toBe(false);
    expect(validatePattern(`${"a".repeat(MAX_PATTERN_LENGTH)}@example.test`).ok).toBe(false);
  });
});

describe("matchesPattern", () => {
  it("matches exact addresses only, and @domains with subdomains", () => {
    expect(matchesPattern("Pat <pat@example.test>", "pat@example.test")).toBe(true);
    expect(matchesPattern("other@example.test", "pat@example.test")).toBe(false);
    expect(matchesPattern("x@a.b.example.test", "@example.test")).toBe(true);
    expect(matchesPattern("x@badexample.test", "@example.test")).toBe(false);
  });
});

describe("parsePatternList", () => {
  it("keeps valid unique entries, drops the rest, caps at 30", () => {
    expect(parsePatternList("A@x.example, bogus, @y.example, a@x.example")).toEqual(["a@x.example", "@y.example"]);
    expect(parsePatternList(undefined)).toEqual([]);
    const big = Array.from({ length: 40 }, (_, i) => `u${i}@x.example`).join(",");
    expect(parsePatternList(big)).toHaveLength(30);
  });
});
