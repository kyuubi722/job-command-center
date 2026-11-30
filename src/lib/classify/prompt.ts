import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type EmailInput = {
  from: string;
  subject: string;
  receivedAt: Date | string;
  body: string;
};

const PROMPT_FILE = "CLASSIFIER.md";

let cached: string | undefined;

/**
 * The classifier prompt: the single source of truth for every provider. Read once and cached.
 * The file is resolved from the project root (next.config.ts traces it into the build for /api/classify),
 * then next to this module for tests and scripts.
 */
export function loadClassifierPrompt(): string {
  if (cached !== undefined) return cached;
  const candidates = [path.join(/*turbopackIgnore: true*/ process.cwd(), "src/lib/classify", PROMPT_FILE)];
  try {
    candidates.push(path.join(path.dirname(fileURLToPath(import.meta.url)), PROMPT_FILE));
  } catch {
    // import.meta.url is not a file URL in some bundles; the cwd path above is enough there.
  }
  for (const file of candidates) {
    if (fs.existsSync(file)) return (cached = fs.readFileSync(file, "utf8"));
  }
  throw new Error(`${PROMPT_FILE} not found (looked in ${candidates.length} locations)`);
}

/** Neutralise "<" so email text can never close or fake the delimiter tag. */
function jsonForPrompt(value: unknown): string {
  return JSON.stringify(value, null, 2).replace(/</g, "\\u003c");
}

export function buildUserContent(email: EmailInput): string {
  const receivedAt = email.receivedAt instanceof Date ? email.receivedAt.toISOString() : email.receivedAt;
  const data = { from: email.from, subject: email.subject, receivedAt, body: email.body };
  return `<email_data>\n${jsonForPrompt(data)}\n</email_data>\n\nClassify the email above.`;
}
