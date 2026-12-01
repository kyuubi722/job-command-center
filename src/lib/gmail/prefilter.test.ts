import { describe, expect, it } from "vitest";
import { buildGmailQuery, matchJobEmail, normalizeText } from "./prefilter";
import type { SenderRules } from "@/lib/sender-rules";

describe("matchJobEmail", () => {
  it("matches ATS sender domains, including subdomains", () => {
    expect(matchJobEmail({ from: "Acme <no-reply@us.greenhouse.io>", subject: "Hello", snippet: "" })).toBe(
      "ats-domain:greenhouse.io",
    );
    expect(matchJobEmail({ from: "hr@acme.myworkdayjobs.com", subject: "x" })).toMatch(/^ats-domain/);
  });

  it("matches 'your application' phrasings with a word in between", () => {
    expect(
      matchJobEmail({ from: "careers@northwind.example", subject: "Following up on your recent application to Northwind" }),
    ).toBe("phrase:your recent application");
    expect(buildGmailQuery({ sinceDays: 90 })).toContain('"your recent application"');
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

  it("keeps the query within a safe length", () => {
    const q = buildGmailQuery({ sinceDays: 90 });
    expect(q.length).toBeLessThan(2500);
  });
});

describe("Romanian coverage", () => {
  const from = "hr@firma-exemplu.example";

  it("normalizes comma-below, cedilla and plain forms to the same text", () => {
    const forms = ["Mulțumim pentru aplicare", "Mulţumim pentru aplicare", "Multumim pentru aplicare"];
    expect(new Set(forms.map(normalizeText)).size).toBe(1);
    expect(normalizeText("Ștefan Țară Şţ")).toBe("stefan tara st");
  });

  it("keeps Romanian receipts with and without diacritics, including cedilla", () => {
    for (const subject of [
      "Mulțumim pentru aplicare la Firma Exemplu",
      "Multumim pentru aplicare la Firma Exemplu",
      "Mulţumim pentru aplicare la Firma Exemplu",
    ]) {
      expect(matchJobEmail({ from, subject })).toBe("phrase:mulțumim pentru aplicare");
    }
    expect(matchJobEmail({ from, subject: "Confirmare", snippet: "Am primit candidatura ta" })).toBe(
      "phrase:candidatura ta",
    );
    expect(matchJobEmail({ from, subject: "Confirmare", snippet: "Am primit aplicarea dumneavoastra" })).toBe(
      "phrase:aplicarea dumneavoastră",
    );
  });

  it("keeps Romanian rejections with and without diacritics, including cedilla", () => {
    expect(matchJobEmail({ from, subject: "Actualizare", snippet: "Din păcate, nu vom continua procesul" })).toBe(
      "phrase:nu vom continua",
    );
    expect(matchJobEmail({ from, subject: "Actualizare", snippet: "Din pacate am ales alti candidati" })).toBe(
      "phrase:alți candidați",
    );
    expect(matchJobEmail({ from, subject: "Actualizare", snippet: "Alţi candidaţi se potrivesc mai bine" })).toBe(
      "phrase:alți candidați",
    );
    expect(matchJobEmail({ from, subject: "Rezultat", snippet: "Nu ați fost selectat" })).toBe(
      "phrase:nu ați fost selectat",
    );
  });

  it("keeps Romanian interview, test and offer emails", () => {
    expect(matchJobEmail({ from, subject: "Invitație la interviu" })).toBe("phrase:interviu");
    expect(matchJobEmail({ from, subject: "Test tehnic pentru postul de dezvoltator" })).toBe("phrase:test tehnic");
    expect(matchJobEmail({ from, subject: "Ofertă de angajare - Firma Exemplu" })).toBe("phrase:ofertă de angajare");
    expect(matchJobEmail({ from, subject: "Oferta de munca" })).toBe("phrase:ofertă de muncă");
  });

  it("drops a Romanian shop 'ofertă' email", () => {
    expect(matchJobEmail({ from: "promo@magazin-exemplu.example", subject: "Ofertă specială: -50% la pantofi" })).toBeNull();
    expect(
      matchJobEmail({ from: "promo@magazin-exemplu.example", subject: "Oferta zilei", snippet: "Reduceri de weekend" }),
    ).toBeNull();
  });

  it("drops Romanian job-alert digests, even with a keeper word in the subject", () => {
    expect(matchJobEmail({ from: "alerte@portal-exemplu.example", subject: "15 joburi noi pentru tine" })).toBeNull();
    expect(matchJobEmail({ from: "alerte@portal-exemplu.example", subject: "Locuri de muncă recomandate" })).toBeNull();
    expect(matchJobEmail({ from: "alerte@portal-exemplu.example", subject: "Alerte de joburi: sfaturi pentru interviu" })).toBeNull();
  });

  it("keeps an eJobs or BestJobs application confirmation, drops their other mail", () => {
    expect(matchJobEmail({ from: "Notificări <no-reply@mta.ejobs.ro>", subject: "Aplicarea ta a fost trimisă" })).toBe(
      "job-board-application:ejobs.ro",
    );
    expect(matchJobEmail({ from: "no-reply@bestjobs.eu", subject: "Candidatura ta la Firma Exemplu" })).toBe(
      "job-board-application:bestjobs.eu",
    );
    expect(matchJobEmail({ from: "no-reply@ejobs.ro", subject: "Reduceri la cursuri" })).toBeNull();
    expect(matchJobEmail({ from: "no-reply@hipo.ro", subject: "Eveniment de carieră: ofertă de angajare" })).toBeNull();
  });

  it("puts Romanian phrases, plain and diacritic forms, and job boards in the query", () => {
    const q = buildGmailQuery({ sinceDays: 90 });
    expect(q).toContain('"mulțumim pentru aplicare"');
    expect(q).toContain('"multumim pentru aplicare"');
    expect(q).toContain("from:ejobs.ro");
    expect(q).not.toMatch(/"?\bofertă"?(?! de)\b/);
  });

  it("keeps Romanian mail from the user's observed shapes (fictional examples)", () => {
    // Teamtailor sends candidate mail from a separate domain.
    expect(matchJobEmail({ from: "Recrutare <ana@firma-exemplu.teamtailor-mail.com>", subject: "Let's connect!" })).toBe(
      "ats-domain:teamtailor-mail.com",
    );
    // Subject is only "Aplicarea la <company>", from a no-reply address.
    expect(matchJobEmail({ from: "noreply@banca-exemplu.example", subject: "Aplicarea la Banca Exemplu" })).toBe(
      "phrase:aplicare",
    );
    expect(matchJobEmail({ from: "noreply@banca-exemplu.example", subject: "Confirmare", snippet: "Am primit înscrierea ta" })).toBe(
      "phrase:am primit înscrierea",
    );
    // eJobs mails from its sending domain, via the applications mailbox, whatever the subject.
    expect(matchJobEmail({ from: "eJobs <aplicari@mta.ejobsesp.ro>", subject: "Felicitări!" })).toBe(
      "job-board-application:ejobsesp.ro",
    );
    expect(matchJobEmail({ from: "eJobs <noutati@mta.ejobsesp.ro>", subject: "Felicitări!" })).toBeNull();
    // Polite decline under a subject with no keyword: the snippet decides locally.
    expect(
      matchJobEmail({
        from: "ana@firma-exemplu.example",
        subject: "RE: CV trimis",
        snippet: "Buna, Multumim pentru interes si pentru CV. Din pacate nu avem proiecte acum.",
      }),
    ).toBe("phrase:mulțumim pentru interes");
  });

  it("keeps an English rejection whose body says 'decided not to proceed'", () => {
    expect(
      matchJobEmail({
        from: "careers@big-company.example",
        subject: "Update",
        snippet: "We carefully reviewed your background and decided not to proceed.",
      }),
    ).toBe("phrase:decided not to proceed");
  });

  it("searches strong application phrases in every tab but weak ones only outside Promotions/Social", () => {
    const q = buildGmailQuery({ sinceDays: 90 });
    const strong = q.match(/ OR subject:\(([^)]*)\) OR \(subject:/)![1];
    expect(strong).toContain('"thanks for applying"');
    expect(strong).toContain('"aplicarea ta"');
    expect(strong).not.toContain("offer");
    expect(strong).not.toContain("interviu");
    const weak = q.match(/\(subject:\(([^)]*)\) -category:promotions/)![1];
    expect(weak).toContain("interviu");
    expect(weak).toContain("offer");
    expect(q).toContain("from:ejobsesp.ro");
    expect(q).toContain("from:teamtailor-mail.com");
  });

  it("adds inflected Romanian words and body-only rejection phrases to the query", () => {
    const q = buildGmailQuery({ sinceDays: 90 });
    // Gmail matches whole words: "aplicarea" must be listed, "aplicare" alone would not find it.
    expect(q).toContain(" OR aplicarea ");
    expect(q).toContain(" OR interviul");
    expect(q).toContain('"decided not to proceed"');
    // Searched without `subject:` too, so a rejection with an uninformative subject is found by its body.
    expect(q).toContain(') OR "decided not to proceed" OR "not to proceed with your application" OR (');
  });

  it("matches confirmed job-board senders hipo.ro and mta.ejobsesp.ro, including subdomains", () => {
    expect(matchJobEmail({ from: "Echipa <contact@hipo.ro>", subject: "Candidatura ta a fost trimisă" })).toBe(
      "job-board-application:hipo.ro",
    );
    expect(matchJobEmail({ from: "contact@hipo.ro", subject: "Newsletter de carieră" })).toBeNull();
    expect(matchJobEmail({ from: "eJobs <aplicari@mta.ejobsesp.ro>", subject: "Ai aplicat cu succes" })).toBe(
      "job-board-application:ejobsesp.ro",
    );
    expect(matchJobEmail({ from: "x@mta.ejobsesp.ro", subject: "Aplicarea ta la Firma Exemplu" })).toBe(
      "job-board-application:ejobsesp.ro",
    );
    expect(matchJobEmail({ from: "x@notejobsesp.ro", subject: "Lunch?" })).toBeNull();
  });
});

describe("sender rules", () => {
  const rules: SenderRules = {
    watch: ["recruiter@talent.example", "@hiring.example"],
    ignore: ["organizer@employer.example", "@noise.example"],
  };

  it("ignore beats ATS domains and job phrases", () => {
    const invite = { from: "Pat <organizer@employer.example>", subject: "Invitație: Interviu It", rules };
    expect(matchJobEmail(invite)).toBeNull();
    expect(matchJobEmail({ ...invite, rules: NO })).toBe("phrase:interviu");
    expect(matchJobEmail({ from: "x@mail.noise.example", subject: "Thank you for applying", rules })).toBeNull();
    expect(matchJobEmail({ from: "no-reply@noise.example", subject: "x", rules: { watch: [], ignore: ["@noise.example"] } })).toBeNull();
    const both = { watch: ["@greenhouse.io"], ignore: ["@greenhouse.io"] };
    expect(matchJobEmail({ from: "a@greenhouse.io", subject: "Hi", rules: both })).toBeNull();
    expect(matchJobEmail({ from: "a@boards.greenhouse.io", subject: "Hi", rules: { watch: [], ignore: ["@greenhouse.io"] } })).toBeNull();
  });

  it("watch keeps phrase-less mail with a traceable reason", () => {
    expect(matchJobEmail({ from: "Rae <recruiter@talent.example>", subject: "Quick chat?", rules })).toBe(
      "watch:recruiter@talent.example",
    );
    expect(matchJobEmail({ from: "x@jobs.hiring.example", subject: "Hello", rules })).toBe("watch:@hiring.example");
    expect(matchJobEmail({ from: "other@talent.example", subject: "Quick chat?", rules })).toBeNull();
  });

  it("watch does not rescue newsletters, digests or excluded senders", () => {
    expect(matchJobEmail({ from: "recruiter@talent.example", subject: "Weekly digest: jobs", rules })).toBeNull();
    expect(matchJobEmail({ from: "newsletter@hiring.example", subject: "Hello", rules })).toBeNull();
  });

  it("a look-alike domain does not match", () => {
    expect(matchJobEmail({ from: "x@nothiring.example", subject: "Hello", rules })).toBeNull();
    expect(matchJobEmail({ from: "x@hiring.example.evil.test", subject: "Hello", rules })).toBeNull();
    expect(matchJobEmail({ from: "x@notnoise.example", subject: "Thank you for applying", rules })).toBe(
      "phrase:thank you for applying",
    );
  });

  it("adds from:/-from: clauses to the Gmail query", () => {
    const q = buildGmailQuery({ sinceDays: 90, rules });
    expect(q).toContain("-from:organizer@employer.example");
    expect(q).toContain("-from:noise.example");
    expect(q).toContain("OR from:recruiter@talent.example");
    expect(q).toContain("OR from:hiring.example");
    expect(buildGmailQuery({ sinceDays: 90 })).not.toContain("-from:");
  });

  it("stays under the length cap with 30 + 30 maximum-length rules", () => {
    const pad = (i: number, tag: string) => `${tag}${String(i).padStart(2, "0")}${"x".repeat(40)}@sub.example.test`.slice(0, 64);
    const many: SenderRules = {
      watch: Array.from({ length: 30 }, (_, i) => pad(i, "w")),
      ignore: Array.from({ length: 30 }, (_, i) => pad(i, "i")),
    };
    // Gmail documents no limit; the API request is a URL, so keep the whole query well under ~8 KB.
    expect(buildGmailQuery({ sinceDays: 90, rules: many }).length).toBeLessThan(8000);
  });
});

const NO: SenderRules = { watch: [], ignore: [] };
