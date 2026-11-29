/** Cheap deterministic prefilter: decide if an email is worth classifying. Pure. */

export const ATS_DOMAINS = [
  "greenhouse.io",
  "lever.co",
  "myworkday.com",
  "myworkdayjobs.com",
  "ashbyhq.com",
  "smartrecruiters.com",
  "workable.com",
  "icims.com",
  "jobvite.com",
  "teamtailor.com",
  "recruitee.com",
  "bamboohr.com",
  "personio.de",
  "personio.com",
];

export const JOB_PHRASES = [
  "thank you for applying",
  "thanks for applying",
  "your application",
  "application received",
  "we received your application",
  "interview",
  "next steps",
  "assessment",
  "coding challenge",
  "take-home",
  "offer",
  "unfortunately",
  "not moving forward",
  "other candidates",
  "regret to inform",
];

/** Sender/subject patterns that mark newsletters and job-alert digests. */
export const NEWSLETTER_PATTERNS = [
  /\bjob alerts?\b/i,
  /\bjobs? (you may|might) be interested in\b/i,
  /\brecommended jobs?\b/i,
  /\b\d+\+? new jobs?\b/i,
  /\bjobs? (for you|picked for you|similar to)\b/i,
  /\bweekly (digest|newsletter|roundup)\b/i,
  /\bnewsletter\b/i,
  /\bwho viewed your profile\b/i,
  /\bpeople you may know\b/i,
];

const JOB_EXCLUDED_SENDER = /(^|[<\s@.])(jobalerts-noreply|jobs-listings|jobalert|newsletter|digest)[^@]*@/i;

/** Gmail search `q` for candidate messages in the last N days. */
export function buildGmailQuery({ sinceDays }: { sinceDays: number }): string {
  const domains = ATS_DOMAINS.map((d) => `from:${d}`).join(" OR ");
  const phrases = JOB_PHRASES.map((p) => (p.includes(" ") ? `"${p}"` : p)).join(" OR ");
  // LinkedIn: only the address that sends application confirmations, not its alerts and social mail.
  // Subject-phrase matches skip the Promotions/Social tabs, so "offer" or "interview" in marketing mail
  // doesn't match; mail from ATS domains is kept wherever Gmail filed it.
  return `newer_than:${Math.max(1, Math.floor(sinceDays))}d -in:chats -in:spam -in:trash (${domains} OR from:jobs-noreply@linkedin.com OR (subject:(${phrases}) -category:promotions -category:social))`;
}

function senderDomain(from: string): string {
  const m = from.match(/@([^>\s]+)/);
  return (m?.[1] ?? "").toLowerCase().replace(/[>"']+$/, "");
}

function domainMatches(domain: string, base: string): boolean {
  return domain === base || domain.endsWith(`.${base}`);
}

/** Returns why the email was kept, or null to drop it. */
export function matchJobEmail({
  from,
  subject,
  snippet,
}: {
  from: string;
  subject: string;
  snippet?: string | null;
}): string | null {
  const domain = senderDomain(from);
  const isLinkedIn = domainMatches(domain, "linkedin.com");
  const text = `${subject}\n${snippet ?? ""}`.toLowerCase();

  if (JOB_EXCLUDED_SENDER.test(from)) return null;
  if (NEWSLETTER_PATTERNS.some((p) => p.test(subject))) return null;

  const ats = ATS_DOMAINS.find((d) => domainMatches(domain, d));
  if (ats) return `ats-domain:${ats}`;

  if (isLinkedIn) {
    if (/your application|application (was )?sent|applied|application to/i.test(subject)) {
      return "linkedin-application";
    }
    return null; // other LinkedIn mail is mostly alerts/social
  }

  const phrase = JOB_PHRASES.find((p) => new RegExp(`\\b${p.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}`, "i").test(text));
  if (phrase) return `phrase:${phrase}`;
  return null;
}
