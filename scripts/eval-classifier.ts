// Runs every fixture through sanitizer -> classifier and writes eval-results/latest.json.
// Calls the paid provider APIs once per fixture.
// Usage: npm run eval:classifier [-- --provider anthropic|gemini|groq]  (default: the CLASSIFIER_CHAIN fallback chain)
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { sanitizeEmail } from "@/lib/gmail/sanitize";
import { classifyEmail, singleProvider } from "@/lib/classify/classifier";
import { configuredChain } from "@/lib/classify/providers";
import type { Classification } from "@/lib/classify/schema";

type Fixture = {
  id: string;
  email: { from: string; subject: string; receivedAt: string; body: string; bodyHtml?: string };
  expected: Classification;
};

const args = process.argv.slice(2);
const flag = args.indexOf("--provider");
const providerName = flag === -1 ? undefined : args[flag + 1]?.toLowerCase();
if (flag !== -1 && !providerName) {
  console.error("--provider needs a value (anthropic, gemini or groq)");
  process.exit(1);
}
let providers;
try {
  providers = providerName ? [singleProvider(providerName)] : configuredChain();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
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

if (providers.length === 0) {
  console.error("No classifier provider is configured; add an API key to .env.");
  process.exit(1);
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
    const { classification: got, provider, model } = await classifyEmail(
      { from: fx.email.from, subject: fx.email.subject, receivedAt: fx.email.receivedAt, body },
      providers,
    );
    results.push({
      id: fx.id,
      provider,
      model,
      pass: got.isJobRelated === fx.expected.isJobRelated && got.status === fx.expected.status,
      companyMatch: norm(got.company) === norm(fx.expected.company),
      roleMatch: norm(got.role) === norm(fx.expected.role),
      expected: fx.expected,
      got,
    });
  } catch (err) {
    results.push({ id: fx.id, provider: null, model: null, pass: false, companyMatch: false, roleMatch: false, expected: fx.expected, got: null, error: String(err) });
  }
}

const passed = results.filter((r) => r.pass).length;
const summary = {
  ranAt: new Date().toISOString(),
  mode: providerName ? `provider:${providerName}` : "chain",
  chain: providers.map((p) => ({ provider: p.name, model: p.model })),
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
