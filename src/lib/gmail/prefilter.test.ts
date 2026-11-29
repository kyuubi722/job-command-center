import { describe, expect, it } from "vitest";
import { buildGmailQuery, matchJobEmail } from "./prefilter";

describe("matchJobEmail", () => {
  it("matches ATS sender domains, including subdomains", () => {
    expect(matchJobEmail({ from: "Acme <no-reply@us.greenhouse.io>", subject: "Hello", snippet: "" })).toBe(
      "ats-domain:greenhouse.io",
    );
    expect(matchJobEmail({ from: "hr@acme.myworkdayjobs.com", subject: "x" })).toMatch(/^ats-domain/);
  });

  it("matches phrases in subject or snippet", () => {
    expect(matchJobEmail({ from: "a@acme.example", subject: "Thank you for applying to Acme" })).toBe(
      "phrase:thank you for applying",
    );
    expect(matchJobEmail({ from: "a@acme.example", subject: "Update", snippet: "We regret to inform you" })).toBe(
      "phrase:regret to inform",
    );
  });

  it("misses newsletters and job-alert digests", () => {
    expect(matchJobEmail({ from: "jobalerts-noreply@linkedin.com", subject: "12 new jobs for you" })).toBeNull();
    expect(matchJobEmail({ from: "news@blog.example", subject: "Weekly digest: interview tips" })).toBeNull();
    expect(matchJobEmail({ from: "friend@mail.example", subject: "Lunch?", snippet: "pizza" })).toBeNull();
  });

  it("builds a bounded query", () => {
    const q = buildGmailQuery({ sinceDays: 90 });
    expect(q).toContain("newer_than:90d");
    expect(q).toContain("from:greenhouse.io");
    expect(q).toContain("from:jobs-noreply@linkedin.com");
    expect(q).not.toMatch(/from:linkedin\.com/);
  });
});
