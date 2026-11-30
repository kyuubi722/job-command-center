// Runs every fixture through sanitizer -> classifier and writes eval-results/latest.json.
// Calls the paid Claude API once per fixture.
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { sanitizeEmail } from "@/lib/gmail/sanitize";
import { classifyEmail } from "@/lib/classify/classifier";
import type { Classification } from "@/lib/classify/schema";

type Fixture = {
  id: string;
  email: { from: string; subject: string; receivedAt: string; body: string; bodyHtml?: string };
  expected: Classification;
};

const root = process.cwd();
const fixtureDir = path.join(root, "fixtures/emails");
const outDir = path.join(root, "eval-results");

const files = fs.existsSync(fixtureDir)
  ? fs.readdirSync(fixtureDir).filter((f) => f.endsWith(".json")).sort()
  : [];
if (files.length === 0) {
  console.log("No fixtures found in fixtures/emails/*.json; nothing to evaluate. See fixtures/emails/README.md.");
  process.exit(0);
}

function norm(s: string | null): string | null {
  if (s === null) return null;
  return s.toLowerCase().replace(/\b(inc|ltd|llc|gmbh|corp|co)\b\.?/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

const results = [];
for (const file of files) {
  const fx = JSON.parse(fs.readFileSync(path.join(fixtureDir, file), "utf8")) as Fixture;
  const body = sanitizeEmail({ html: fx.email.bodyHtml, text: fx.email.body });
  try {
    const got = await classifyEmail({ from: fx.email.from, subject: fx.email.subject, receivedAt: fx.email.receivedAt, body });
    results.push({
      id: fx.id,
      pass: got.isJobRelated === fx.expected.isJobRelated && got.status === fx.expected.status,
      companyMatch: norm(got.company) === norm(fx.expected.company),
      roleMatch: norm(got.role) === norm(fx.expected.role),
      expected: fx.expected,
      got,
    });
  } catch (err) {
    results.push({ id: fx.id, pass: false, companyMatch: false, roleMatch: false, expected: fx.expected, got: null, error: String(err) });
  }
}

const passed = results.filter((r) => r.pass).length;
const summary = {
  ranAt: new Date().toISOString(),
  model: process.env.CLASSIFIER_MODEL || "claude-haiku-5-5",
  total: results.length,
  passed,
  passRate: passed / results.length,
  results,
};

fs.mkdirSync(outDir, { recursive: true });
const latest = path.join(outDir, "latest.json");
if (fs.existsSync(latest)) fs.renameSync(latest, path.join(outDir, "previous.json"));
fs.writeFileSync(latest, JSON.stringify(summary, null, 2) + "\n");

for (const r of results.filter((r) => !r.pass)) {
  console.log(`FAIL ${r.id}: expected ${r.expected.status} got ${r.got?.status ?? r.error}`);
}
console.log(`Pass rate: ${passed}/${results.length} (${(summary.passRate * 100).toFixed(1)}%)`);
