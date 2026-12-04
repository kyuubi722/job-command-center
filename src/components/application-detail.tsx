import { notFound } from "next/navigation";
import { daysSince, getApplication } from "@/lib/applications";
import { FOLLOW_UP_AFTER_DAYS, STATUS_DOT, STATUS_LABEL, needsFollowUp } from "@/components/status";
import { NotesForm } from "@/components/notes-form";
import { StatusSelect } from "@/components/status-select";
import { DetailMenu } from "@/components/detail-menu";
import { DrawerClose } from "@/components/drawer";

const fmt = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

/** Shared card detail, rendered inside the drawer (`?app=`) and on the full page (`/applications/[id]`). */
export async function ApplicationDetail({
  userId,
  id,
  inDrawer,
}: {
  userId: string;
  id: string;
  inDrawer: boolean;
}) {
  const app = await getApplication(userId, id);
  if (!app) {
    if (inDrawer) {
      return <p className="p-6 text-ink-3">This application no longer exists.</p>;
    }
    notFound();
  }

  const last = app.lastEventAt ?? app.appliedAt ?? app.createdAt;
  const quietDays = daysSince(last);
  const followUp = needsFollowUp(app.status, quietDays);
  const daysInProcess = app.appliedAt ? String(daysSince(app.appliedAt)) : "Not set";

  return (
    <div className="@container flex flex-col gap-6 p-5 @lg:p-6">
      <header className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="font-display text-3xl leading-tight font-semibold tracking-tight break-words @lg:text-4xl">{app.company}</h1>
          <p className="mt-1.5 text-ink-2 break-words">{app.role}</p>
        </div>
        {/* Skeleton: no Gmail thread link is stored yet. */}
        <button type="button" disabled className="btn-secondary">Open thread in Gmail</button>
        <DetailMenu id={app.id} company={app.company} />
        {inDrawer && <DrawerClose />}
      </header>
      <StatusSelect id={app.id} status={app.status} />
      {app.statusManuallySet && (
        <p className="text-[13px] text-ink-2">Status set by hand. Email updates will not change it.</p>
      )}
      {followUp && (
        <div className="flex items-center gap-2 rounded-control bg-warn-bg px-3 py-2.5 font-medium text-warn-ink">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
          Follow up: quiet for {quietDays}d (over {FOLLOW_UP_AFTER_DAYS}d)
        </div>
      )}
      <div className="flex flex-col gap-6 @3xl:flex-row @3xl:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          {/* Skeleton: next steps are not extracted from emails yet. */}
          <section aria-labelledby="next-h" className="flex flex-wrap items-center gap-4 rounded-card border border-accent/40 bg-accent-soft p-5">
            <div className="min-w-0 flex-1 basis-56">
              <h2 id="next-h" className="font-mono text-[11px] font-medium tracking-wider text-accent-ink uppercase">Next step</h2>
              <p className="mt-1.5 font-semibold">Nothing scheduled yet</p>
              <p className="mt-1 text-ink-2">Interviews and deadlines found in your emails will show up here.</p>
            </div>
            <button type="button" disabled className="btn-secondary">Add to calendar</button>
          </section>
          <section aria-labelledby="tl-h">
            <h2 id="tl-h" className="mb-3.5 font-display text-[15px] font-semibold text-ink-2">Timeline</h2>
            <div className="mb-6">
              <h3 className="sr-only">Notes</h3>
              <NotesForm id={app.id} notes={app.notes ?? ""} />
            </div>
            {app.emailEvents.length === 0 ? (
              <p className="text-ink-3">No emails linked to this application.</p>
            ) : (
              <ol className="flex flex-col">
                {app.emailEvents.map((ev) => (
                  <li key={ev.id} className="grid grid-cols-[28px_1fr] gap-3">
                    <div className="flex flex-col items-center">
                      <span className="inline-flex size-7 items-center justify-center rounded-full border border-line bg-surface">
                        <span
                          className={`size-2.5 rounded-full ${STATUS_DOT[ev.classifiedStatus]}`}
                          role="img"
                          aria-label={STATUS_LABEL[ev.classifiedStatus]}
                        />
                      </span>
                      <span className="min-h-4 w-px flex-1 bg-line" aria-hidden />
                    </div>
                    <div className="min-w-0 pt-0.5 pb-5">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        {/* Email content is untrusted: rendered as plain text only. */}
                        <p className="font-medium break-words">{ev.subject}</p>
                        <time dateTime={ev.receivedAt.toISOString()} className="font-mono text-xs text-ink-2">
                          {fmt.format(ev.receivedAt)}
                        </time>
                      </div>
                      {ev.snippet && <p className="mt-1 break-words text-ink-3">{ev.snippet}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
        <aside aria-label="Application facts" className="@3xl:w-72 @3xl:flex-none">
          <dl className="grid grid-cols-2 gap-4 rounded-card border border-line bg-surface p-5">
            <div>
              <dt className="label mb-1">Applied</dt>
              <dd className="m-0 font-mono">{app.appliedAt ? fmt.format(app.appliedAt) : "Not set"}</dd>
            </div>
            <div>
              <dt className="label mb-1">Days in process</dt>
              <dd className="m-0 font-mono">{daysInProcess}</dd>
            </div>
            <div>
              <dt className="label mb-1">Last activity</dt>
              <dd className="m-0 font-mono">{app.lastEventAt ? fmt.format(app.lastEventAt) : "No emails yet"}</dd>
            </div>
            {/* Skeleton: contacts are not tracked yet. */}
            <div>
              <dt className="label mb-1">Contact</dt>
              <dd className="m-0 text-ink-3">Not tracked yet</dd>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  );
}
