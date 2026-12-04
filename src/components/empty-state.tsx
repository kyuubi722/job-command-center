"use client";

import Link from "next/link";
import { AddApplication } from "@/components/add-application";
import { requestSync, useSyncPhase } from "@/components/sync-pill";

/** Zero applications: first sync running, access expired, or nothing found yet. */
export function EmptyState({ unclassified = 0, classifierConfigured = true }: { unclassified?: number; classifierConfigured?: boolean }) {
  const phase = useSyncPhase();
  const waiting = unclassified > 0;

  if (phase === "syncing") {
    return (
      <section aria-labelledby="empty-h" className="flex flex-col gap-8">
        <header className="flex max-w-xl flex-col gap-2.5">
          <p className="font-mono text-xs tracking-wider text-ink-2 uppercase">First sync</p>
          <h1 id="empty-h" className="font-display text-[28px] leading-[1.1] font-semibold tracking-tight md:text-[40px]">
            Finding your applications in Gmail…
          </h1>
          <p className="leading-normal text-ink-2">You can leave this page; we’ll keep going and show what we find.</p>
        </header>
        <div aria-hidden className="overflow-hidden rounded-card border border-line bg-surface">
          {[62, 48, 70, 55, 40].map((w, i) => (
            <div key={w} className={`flex animate-pulse flex-col gap-1.5 px-5 py-[18px] motion-reduce:animate-none ${i ? "border-t border-line" : ""}`}>
              <span className="h-3 rounded-md bg-sunken" style={{ width: `${w}%` }} />
              <span className="h-2.5 w-[35%] rounded-md bg-sunken" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="empty-h" className="flex max-w-xl flex-col items-start gap-3.5 py-10 md:py-16">
      {phase === "reauth" && (
        <div role="alert" className="mb-4 flex w-full flex-wrap items-center gap-x-5 gap-y-3 rounded-card border border-warn-line bg-warn-bg p-5">
          <div className="min-w-48 flex-1">
            <p className="font-semibold text-warn-ink">Gmail access expired</p>
            <p className="mt-0.5 leading-normal text-ink-2">We can’t see new emails until you reconnect.</p>
          </div>
          <Link href="/signin" className="inline-flex h-10 items-center rounded-control bg-warn-ink px-4 font-semibold text-warn-bg">
            Reconnect
          </Link>
        </div>
      )}
      <span aria-hidden className="inline-flex size-[52px] items-center justify-center rounded-[14px] border border-line-strong bg-sunken text-ink-2">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="M3 7l9 6 9-6" />
        </svg>
      </span>
      <h1 id="empty-h" className="font-display text-[28px] leading-[1.1] font-semibold tracking-tight md:text-4xl">
        {waiting ? "Your synced emails are not classified yet" : "Sync Gmail to find your applications"}
      </h1>
      <p className="leading-normal text-ink-2">
        {waiting
          ? classifierConfigured
            ? "Sync again to classify them and fill your pipeline."
            : "Add an API key (Anthropic, Gemini or Groq) to .env to classify them and fill your pipeline."
          : "We scan job-related emails and sort them into your pipeline. You can also add one by hand."}
      </p>
      <div className="mt-1.5 flex flex-wrap gap-2.5">
        <AddApplication />
        <button type="button" onClick={requestSync} className="btn-secondary h-10 gap-2 px-[18px]">
          {waiting ? "Sync again" : "Sync Gmail"}
        </button>
      </div>
    </section>
  );
}
