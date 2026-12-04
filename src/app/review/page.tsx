// Static skeleton for a future Gmail sync review queue. No data, no actions.
export const metadata = { title: "Sync review" };

export default function ReviewPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-7 px-5 py-8 sm:px-10 sm:py-10">
      <header className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1 basis-72">
          <p className="font-mono text-xs tracking-wider text-ink-2 uppercase">Gmail sync</p>
          <h1 className="mt-1.5 font-display text-4xl leading-tight font-semibold tracking-tight">Nothing to review yet</h1>
          <p className="mt-2 max-w-lg leading-normal text-ink-2">
            We read these emails and suggest what changed. Nothing moves on your pipeline until you approve it.
          </p>
        </div>
        <button type="button" disabled className="btn-primary h-11 px-4">Approve all sure matches</button>
      </header>

      <section role="status" className="flex flex-col items-center gap-3 rounded-card border border-line bg-surface px-6 py-10 text-center">
        <h2 className="font-display text-xl font-semibold">All caught up</h2>
        <p className="max-w-sm text-ink-2">Suggested changes from your inbox will appear here once review is available.</p>
      </section>

      {/* Item layout preview: actions only, no email content. */}
      <section aria-labelledby="actions-h" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-5">
        <h2 id="actions-h" className="font-mono text-[11px] font-medium tracking-wider text-ink-2 uppercase">Actions on each suggestion</h2>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled className="btn-secondary">Not job-related</button>
          <button type="button" disabled className="btn-secondary">Edit</button>
          <button type="button" disabled className="btn-secondary">Ignore</button>
          <button type="button" disabled className="btn-primary">Approve</button>
        </div>
      </section>

      <p className="text-[13px] leading-normal text-ink-2">
        Ignoring hides that one email. You can choose to ignore a whole sender, but senders tied to an active application are never muted.
      </p>
    </main>
  );
}
