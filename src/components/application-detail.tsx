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

  return (
    <div className="flex flex-col">
      <div className="flex items-start gap-2 px-6 pt-5 pb-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl leading-tight font-semibold break-words">{app.company}</h1>
          <p className="mt-0.5 text-ink-3 break-words">{app.role}</p>
        </div>
        <DetailMenu id={app.id} company={app.company} />
        {inDrawer && <DrawerClose />}
      </div>
      <div className="flex flex-col gap-5 px-6 pb-6">
        <StatusSelect id={app.id} status={app.status} />
        <dl className="grid grid-cols-2 gap-4">
          <div>
            <dt className="label">Applied</dt>
            <dd className="mt-1 font-mono">{app.appliedAt ? fmt.format(app.appliedAt) : "Not set"}</dd>
          </div>
          <div>
            <dt className="label">Last activity</dt>
            <dd className="mt-1 font-mono">{app.lastEventAt ? fmt.format(app.lastEventAt) : "No emails yet"}</dd>
          </div>
        </dl>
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
        <NotesForm id={app.id} notes={app.notes ?? ""} />
        <section aria-labelledby="timeline">
          <h2 id="timeline" className="mb-3 text-[13px] font-semibold">Emails</h2>
          {app.emailEvents.length === 0 ? (
            <p className="text-ink-3">No emails linked to this application.</p>
          ) : (
            <ol className="flex flex-col gap-3.5">
              {app.emailEvents.map((ev) => (
                <li key={ev.id} className="flex gap-3">
                  <span
                    className={`mt-1.5 size-2 flex-none rounded-full ${STATUS_DOT[ev.classifiedStatus]}`}
                    role="img"
                    aria-label={STATUS_LABEL[ev.classifiedStatus]}
                  />
                  <div className="min-w-0">
                    {/* Email content is untrusted: rendered as plain text only. */}
                    <p className="font-medium break-words">{ev.subject}</p>
                    <time dateTime={ev.receivedAt.toISOString()} className="mt-0.5 block font-mono text-xs text-ink-2">
                      {fmt.format(ev.receivedAt)}
                    </time>
                    {ev.snippet && <p className="mt-1 break-words text-ink-3">{ev.snippet}</p>}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
