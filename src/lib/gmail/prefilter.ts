/** Cheap deterministic prefilter: decide if an email is worth classifying. Pure. */
import {
  domainMatches,
  firstMatchingPattern,
  NO_RULES,
  senderDomain,
  type SenderRules,
} from "@/lib/sender-rules";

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
  "teamtailor-mail.com", // Teamtailor's separate sending domain for candidate mail
  "recruitee.com",
  "bamboohr.com",
  "personio.de",
  "personio.com",
];

/**
 * Romanian job-board sender domains. Treated like LinkedIn (job-board style, not ATS): they also send
 * alerts, promotions and employer marketing, so only application-related subjects are kept.
 * Registered domains only; Gmail `from:` and domainMatches() both cover subdomains such as mta.ejobs.ro.
 * ejobsesp.ro (eJobs' mail-sending domain, seen as mta.ejobsesp.ro) was confirmed from a real sample; the others are the sites' registered domains and unverified as senders.
 */
export const JOB_BOARD_DOMAINS = ["ejobs.ro", "ejobsesp.ro", "bestjobs.eu", "hipo.ro"];

/** Application-mailbox senders on job boards (e.g. "aplicari@..."): always application mail. */
const BOARD_APPLICATION_SENDER = /(^|[<\s"])(aplicari|applications?|candidaturi)@/i;

/** Subject terms (normalized) that mark an application-related email from a job board. */
const BOARD_APPLICATION_SUBJECT = /\b(aplic\w*|candidatur\w*|interviu\w*|application|applied|interview)\b/;

/**
 * Lower-case and strip diacritics so "Mulțumim", "Multumim" and "Mulţumim" (cedilla) compare equal.
 * NFD splits ș/ş/ț/ţ/ă/â/î into base letter + combining mark; the explicit map covers any stray
 * precomposed forms.
 */
export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[șş]/g, "s")
    .replace(/[țţ]/g, "t")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Strong phrases are specific to application mail, so the Gmail query searches them in every tab
 * (a rejection filed under Promotions or Social would otherwise be missed). Romanian phrases are written
 * with diacritics; matching and the Gmail query also use the plain form.
 */
export const STRONG_PHRASES = [
  "thank you for applying",
  "thanks for applying",
  "your application",
  "application received",
  "we received your application",
  "not moving forward",
  "other candidates",
  "regret to inform",
  "decided not to proceed",
  "update on your application",
  // "your application" with a word in between, e.g. "your recent application to <company>"
  "your recent application",
  "your job application",
  "following up on your application",
  // Romanian: receipt
  "aplicarea ta",
  "aplicarea dumneavoastră",
  "aplicarea dvs",
  "candidatura ta",
  "candidatura dumneavoastră",
  "candidatura dvs",
  "mulțumim pentru aplicare",
  "mulțumim pentru candidatură",
  "vă mulțumim pentru interesul",
  "mulțumim pentru interes",
  "am primit aplicarea",
  "am primit candidatura",
  "am primit înscrierea",
  "ai aplicat cu succes",
  // Romanian: screening and tests
  "test tehnic",
  // Romanian: offer (never bare "ofertă": shop promotions)
  "ofertă de angajare",
  "ofertă de muncă",
  // Romanian: rejection
  "nu vom continua",
  "alți candidați",
  "nu ați fost selectat",
  "nu ai fost selectat",
  "regretăm să vă informăm",
];

/** Weak phrases also appear in marketing and shop mail, so the Gmail query skips Promotions/Social for them. */
export const WEAK_PHRASES = [
  "interview",
  "next steps",
  "assessment",
  "coding challenge",
  "take-home",
  "offer",
  "unfortunately",
  // Romanian
  "aplicare", // also matches "aplicarea"; "application" in a subject, but also "application of a cream"
  "interviu",
  "evaluare",
  "pașii următori",
  "următorii pași",
  "din păcate",
];

/**
 * Gmail search matches whole words (no Romanian stemming), while matchJobEmail matches word prefixes,
 * so "aplicare" finds "Aplicarea la X" locally but not in the query. These inflected forms close that gap.
 */
const QUERY_INFLECTIONS = ["aplicarea", "aplicat", "aplicari", "candidatura", "candidatură", "interviul", "interviuri"];

/**
 * High-precision phrases searched in the message body (any tab), for rejections whose subject says nothing.
 */
const BODY_PHRASES = ["decided not to proceed", "not to proceed with your application"];

export const JOB_PHRASES = [...STRONG_PHRASES, ...WEAK_PHRASES];

const NORMALIZED_PHRASES = JOB_PHRASES.map((p) => ({ phrase: p, norm: normalizeText(p) }));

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
  // Romanian, matched against the normalized (diacritic-free) subject
  /\bjoburi noi\b/i,
  /\blocuri de munca recomandate\b/i,
  /\balert[ae] de joburi\b/i,
  /\bjoburi pentru tine\b/i,
  /\bbuletin informativ\b/i,
];

const JOB_EXCLUDED_SENDER = /(^|[<\s@.])(jobalerts-noreply|jobs-listings|jobalert|newsletter|digest)[^@]*@/i;

/** Phrase variants for the Gmail query: the diacritic form plus the plain form (Gmail's folding is undocumented). */
function queryVariants(p: string): string[] {
  const plain = normalizeText(p);
  return plain === p ? [p] : [p, plain];
}

const quoteTerm = (p: string) => (p.includes(" ") ? `"${p}"` : p);

/** Gmail search `q` for candidate messages in the last N days. */
export function buildGmailQuery({ sinceDays, rules = NO_RULES }: { sinceDays: number; rules?: SenderRules }): string {
  const domains = ATS_DOMAINS.map((d) => `from:${d}`).join(" OR ");
  const strong = STRONG_PHRASES.flatMap(queryVariants).map(quoteTerm).join(" OR ");
  const weak = [...WEAK_PHRASES, ...QUERY_INFLECTIONS].flatMap(queryVariants).map(quoteTerm).join(" OR ");
  const boards = JOB_BOARD_DOMAINS.map((d) => `from:${d}`).join(" OR ");
  const boardTerms = ["aplicare", "aplicarea", "aplicat", "candidatura", "candidatură", "interviu", "application", "interview"].join(" OR ");
  // LinkedIn: only the address that sends application confirmations, not its alerts and social mail.
  // Job boards: only application-related subjects, any tab (confirmations often land in Updates/Promotions).
  // Weak subject phrases skip the Promotions/Social tabs, so "offer" or "interview" in marketing mail
  // doesn't match; strong application phrases and ATS domains are kept wherever Gmail filed them.
  // Body clause: a Romanian polite decline whose subject says nothing ("RE: CV trimis"): both phrases must appear.
  // User rules: ignored senders are excluded outright; watched senders are fetched whatever the subject says.
  const ignored = rules.ignore.map((e) => ` -from:${e.replace(/^@/, "")}`).join("");
  const watched = rules.watch.map((e) => ` OR from:${e.replace(/^@/, "")}`).join("");
  return `newer_than:${Math.max(1, Math.floor(sinceDays))}d -in:chats -in:spam -in:trash${ignored} (${domains}${watched} OR from:jobs-noreply@linkedin.com OR ((${boards}) subject:(${boardTerms})) OR subject:(${strong}) OR (subject:(${weak}) -category:promotions -category:social) OR ${BODY_PHRASES.map((p) => `"${p}"`).join(" OR ")} OR ("multumim pentru interes" "din pacate" -category:promotions -category:social))`;
}

/** Returns why the email was kept, or null to drop it. */
export function matchJobEmail({
  from,
  subject,
  snippet,
  rules = NO_RULES,
}: {
  from: string;
  subject: string;
  snippet?: string | null;
  rules?: SenderRules;
}): string | null {
  const domain = senderDomain(from);
  const isLinkedIn = domainMatches(domain, "linkedin.com");
  const text = normalizeText(`${subject}\n${snippet ?? ""}`);
  const normSubject = normalizeText(subject);

  if (firstMatchingPattern(from, rules.ignore)) return null; // "Ignore" list always wins
  if (JOB_EXCLUDED_SENDER.test(from)) return null;
  if (NEWSLETTER_PATTERNS.some((p) => p.test(normSubject))) return null;

  // "Look out for" list: skips the phrase filter only; the classifier still reads the mail.
  const watched = firstMatchingPattern(from, rules.watch);
  if (watched) return `watch:${watched}`;

  const ats = ATS_DOMAINS.find((d) => domainMatches(domain, d));
  if (ats) return `ats-domain:${ats}`;

  if (isLinkedIn) {
    if (/your application|application (was )?sent|applied|application to/i.test(subject)) {
      return "linkedin-application";
    }
    return null; // other LinkedIn mail is mostly alerts/social
  }

  const board = JOB_BOARD_DOMAINS.find((d) => domainMatches(domain, d));
  if (board) {
    return BOARD_APPLICATION_SENDER.test(from) || BOARD_APPLICATION_SUBJECT.test(normSubject) ? `job-board-application:${board}` : null;
  }

  const hit = NORMALIZED_PHRASES.find(({ norm }) =>
    new RegExp(`\\b${norm.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}`).test(text),
  );
  if (hit) return `phrase:${hit.phrase}`;
  return null;
}
