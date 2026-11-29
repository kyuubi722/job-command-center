// Usage: node --env-file=.env --experimental-strip-types scripts/seed-demo.ts you@example.com
// Inserts demo applications for an existing user. Re-running replaces only rows tagged "[demo]".
import { randomUUID } from "node:crypto";
import pg from "pg";

type Status = "APPLIED" | "SCREENING" | "INTERVIEW" | "OFFER" | "REJECTED" | "GHOSTED";
type Demo = {
  company: string;
  role: string;
  status: Status;
  appliedDaysAgo: number;
  manual?: boolean;
  events: [daysAgo: number, status: Status, subject: string, snippet: string][];
};

const DEMO: Demo[] = [
  { company: "Northwind Labs", role: "Backend Engineer", status: "APPLIED", appliedDaysAgo: 3, events: [[3, "APPLIED", "Thanks for applying to Northwind Labs", "We received your application and will review it shortly."]] },
  { company: "Contoso Cloud", role: "Platform Engineer", status: "APPLIED", appliedDaysAgo: 30, events: [[30, "APPLIED", "Application received: Platform Engineer", "Your application is in our system."]] },
  { company: "Fabrikam", role: "Full-stack Developer", status: "SCREENING", appliedDaysAgo: 12, events: [[12, "APPLIED", "We got your application", "Thank you for your interest in Fabrikam."], [6, "SCREENING", "Quick intro call?", "Could you do a 20 minute call with our recruiter this week?"]] },
  { company: "Globex", role: "Software Engineer II", status: "SCREENING", appliedDaysAgo: 40, events: [[40, "APPLIED", "Application confirmation", "Globex has received your application."], [28, "SCREENING", "Next steps at Globex", "A recruiter would like to schedule a screening call."]] },
  { company: "Initech", role: "TypeScript Developer", status: "INTERVIEW", appliedDaysAgo: 21, events: [[21, "APPLIED", "Application received", "Thanks for applying to Initech."], [14, "SCREENING", "Intro call invitation", "Let's schedule a call to talk about the role."], [4, "INTERVIEW", "Technical interview scheduled", "Your interview is booked for Thursday at 14:00."]] },
  { company: "Umbrella Systems", role: "Senior Developer", status: "INTERVIEW", appliedDaysAgo: 25, events: [[25, "APPLIED", "Thanks for applying", "We will be in touch."], [9, "INTERVIEW", "Onsite loop details", "Here is the agenda for your onsite interviews."]] },
  { company: "Hooli", role: "Frontend Engineer", status: "OFFER", appliedDaysAgo: 45, events: [[45, "APPLIED", "Application received", "Thanks for applying to Hooli."], [30, "INTERVIEW", "Interview with the team", "We'd like to invite you to interview."], [2, "OFFER", "Offer of employment", "We are pleased to offer you the position of Frontend Engineer."]] },
  { company: "Soylent Corp", role: "Data Engineer", status: "REJECTED", appliedDaysAgo: 35, events: [[35, "APPLIED", "Application received", "Thank you for applying to Soylent."], [18, "REJECTED", "Update on your application", "Unfortunately we have decided to move forward with other candidates."]] },
  { company: "Wayne Enterprises", role: "DevOps Engineer", status: "REJECTED", appliedDaysAgo: 50, events: [[50, "APPLIED", "We received your application", "Our team will review it."], [33, "SCREENING", "Phone screen", "Let's chat about your background."], [20, "REJECTED", "Your application to Wayne Enterprises", "After careful consideration we will not be moving forward."]] },
  { company: "Stark Industries", role: "Node.js Developer", status: "GHOSTED", appliedDaysAgo: 70, events: [[70, "APPLIED", "Application received", "Thanks for applying to Stark Industries."], [55, "SCREENING", "Screening call follow-up", "We will get back to you with next steps."]] },
  { company: "Wonka Digital", role: "Software Engineer", status: "GHOSTED", appliedDaysAgo: 90, events: [[90, "APPLIED", "Thanks for applying", "Your application is under review."]] },
  { company: "Pied Piper", role: "Platform Developer", status: "SCREENING", appliedDaysAgo: 10, manual: true, events: [[10, "APPLIED", "Application received", "Thanks for applying to Pied Piper."]] },
];

const email = process.argv[2];
if (!email) {
  console.error("Usage: node --env-file=.env --experimental-strip-types scripts/seed-demo.ts <user-email>");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set (use --env-file=.env).");
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const u = await client.query('SELECT id FROM "User" WHERE email = $1', [email]);
  if (u.rowCount === 0) throw new Error(`No user with email ${email}. Sign in once first.`);
  const userId: string = u.rows[0].id;
  const day = 86_400_000;
  const ago = (d: number) => new Date(Date.now() - d * day);

  await client.query("BEGIN");
  // Only rows tagged "[demo]" are removed; EmailEvents cascade.
  const del = await client.query(
    `DELETE FROM "Application" WHERE "userId" = $1 AND notes LIKE '[demo]%'`,
    [userId],
  );
  for (const d of DEMO) {
    const appId = randomUUID();
    const last = d.events.length ? Math.min(...d.events.map((e) => e[0])) : d.appliedDaysAgo;
    await client.query(
      `INSERT INTO "Application"
         (id, "userId", company, role, status, "appliedAt", "lastEventAt", notes, "statusManuallySet", "createdAt", "updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,now(),now())`,
      [appId, userId, d.company, d.role, d.status, ago(d.appliedDaysAgo), ago(last), "[demo] Sample application", d.manual ?? false],
    );
    for (const [daysAgo, status, subject, snippet] of d.events) {
      await client.query(
        `INSERT INTO "EmailEvent" (id, "applicationId", "gmailMessageId", subject, snippet, "receivedAt", "classifiedStatus")
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [randomUUID(), appId, `demo-${randomUUID()}`, subject, snippet, ago(daysAgo), status],
      );
    }
  }
  await client.query("COMMIT");
  console.log(`Removed ${del.rowCount} old demo rows, inserted ${DEMO.length} for ${email}.`);
} catch (e) {
  await client.query("ROLLBACK").catch(() => {});
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await client.end();
}
