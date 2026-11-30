"use client";

import { requestAdd } from "@/components/add-application";
import { requestSync } from "@/components/sync-pill";

export function EmptyState({ unclassified = 0, classifierConfigured = true }: { unclassified?: number; classifierConfigured?: boolean }) {
  const waiting = unclassified > 0;
  return (
    <section className="flex min-h-[420px] flex-col items-center justify-center gap-3 rounded-card border border-line bg-surface px-6 py-12 text-center">
      <div className="flex size-14 items-center justify-center rounded-[14px] bg-accent-soft text-accent">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="M3 7l9 6 9-6" />
        </svg>
      </div>
      <h2 className="mt-2 text-xl font-semibold">
        {waiting ? "Your synced emails are not classified yet" : "Sync Gmail to find your applications"}
      </h2>
      <p className="max-w-sm leading-normal text-ink-3">
        {waiting
          ? classifierConfigured
            ? "Sync again to classify them and fill your board."
            : "Add an API key (Anthropic, Gemini or Groq) to .env to classify them and fill your board."
          : "We scan job-related emails and sort them into your board."}
      </p>
      <button type="button" onClick={requestSync} className="btn-primary mt-3 h-10 gap-2 px-[18px]">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
          <path d="M21 3v5h-5" />
        </svg>
        Sync Gmail
      </button>
      <button type="button" onClick={requestAdd} className="cursor-pointer rounded p-2 text-[13px] font-medium text-accent-ink hover:underline">
        Add manually
      </button>
    </section>
  );
}
