import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getApplication } from "@/lib/applications";
import { NotesForm } from "@/components/notes-form";
import { DeleteButton } from "@/components/delete-button";
import { STATUS_LABEL } from "@/components/status";

export default function ApplicationPage({ params }: PageProps<"/applications/[id]">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Loading...</p>}>
      <Detail params={params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/signin");
  const app = await getApplication(userId, id);
  if (!app) notFound();

  const fmt = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <Link href="/" className="text-sm text-blue-700 hover:underline dark:text-blue-400">
        Back to board
      </Link>
      <header>
        <h1 className="text-2xl font-semibold">{app.company}</h1>
        <p className="text-zinc-600 dark:text-zinc-400">{app.role}</p>
        <p className="mt-2 flex items-center gap-2 text-sm">
          <span className="rounded-full bg-zinc-200 px-2.5 py-0.5 font-medium dark:bg-zinc-800">
            {STATUS_LABEL[app.status]}
          </span>
          {app.statusManuallySet && <span className="text-zinc-500">set by hand</span>}
          {app.appliedAt && <span className="text-zinc-500">Applied {fmt.format(app.appliedAt)}</span>}
        </p>
      </header>

      <NotesForm id={app.id} notes={app.notes ?? ""} />

      <section aria-labelledby="timeline">
        <h2 id="timeline" className="mb-3 text-lg font-semibold">Email timeline</h2>
        {app.emailEvents.length === 0 ? (
          <p className="text-sm text-zinc-500">No emails linked to this application.</p>
        ) : (
          <ol className="flex flex-col gap-3 border-l border-zinc-300 pl-4 dark:border-zinc-700">
            {app.emailEvents.map((ev) => (
              <li key={ev.id}>
                <p className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                  <time dateTime={ev.receivedAt.toISOString()}>{fmt.format(ev.receivedAt)}</time>
                  <span className="rounded bg-zinc-100 px-1.5 dark:bg-zinc-800">{STATUS_LABEL[ev.classifiedStatus]}</span>
                </p>
                {/* Email content is untrusted: rendered as plain text only. */}
                <p className="font-medium break-words">{ev.subject}</p>
                {ev.snippet && <p className="text-sm break-words text-zinc-600 dark:text-zinc-400">{ev.snippet}</p>}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="border-t border-zinc-200 pt-4 dark:border-zinc-800">
        <DeleteButton id={app.id} company={app.company} />
      </section>
    </div>
  );
}
