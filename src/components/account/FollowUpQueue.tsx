/**
 * FOLLOW-UPS TO SEND, ON TODAY (account round 12). lib/follow-up-queue picks
 * the rows and writes the drafts; this lists them, each with its draft one tap
 * from the clipboard and "Mark followed up" beside it. The rows Do next shows
 * are left out, as the Upcoming interviews card leaves out Do next's
 * interviews. Renders nothing when no application is due a follow-up.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { MailCheck } from "lucide-react";
import { date as fmtDate, count as fmtCount } from "@/lib/format";
import { accountViewHref } from "@/lib/account-views";
import { FOLLOW_UP_QUEUE_SHOWN, daysQuiet, followUpQueue, namedFollowUpDraft, type QueueRow } from "@/lib/follow-up-queue";
import { CopyFallback, copyOrFallback } from "@/components/account/CopyFallback";

export interface FollowUpQueueProps<T extends QueueRow> {
  rows: ReadonlyArray<T>;
  /** Rows Do next already carries a follow-up for. */
  shownAbove: ReadonlySet<string>;
  onMarked: (id: string) => void;
  now?: number;
}

export function FollowUpQueue<T extends QueueRow>({ rows, shownAbove, onMarked, now }: FollowUpQueueProps<T>) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  const [open, setOpen] = useState<string | null>(null);
  const [fallback, setFallback] = useState<{ id: string; text: string } | null>(null);
  const due = followUpQueue(rows, shownAbove, now);
  if (due.length === 0) return null;
  const shown = due.slice(0, FOLLOW_UP_QUEUE_SHOWN);
  const tr = (k: string, d: string, o?: Record<string, unknown>) => t(k, d, o) as string;
  return (
    <section className="rounded-2xl border border-border bg-card p-4 mb-6" aria-labelledby="follow-up-queue-title" data-testid="follow-up-queue">
      <h2 id="follow-up-queue-title" className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <MailCheck className="w-4 h-4 text-warning shrink-0" aria-hidden="true" />
        {t("accountView.fuqTitle", { count: due.length, n: fmtCount(due.length, { lng }), defaultValue: due.length === 1 ? "1 follow-up to send" : "{{n}} follow-ups to send" })}
      </h2>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {t("accountView.fuqSub", "Applications quiet for a week or more. Each draft is ready to paste into your own email; it greets the recruiter by name when your notes on the row name them.")}
      </p>
      <ul className="mt-2 space-y-2">
        {shown.map((a) => {
          const when = a.applied_at ? fmtDate(a.applied_at, { lng }) : "";
          const { draft, name } = namedFollowUpDraft(tr, { company: a.company, role: a.role ?? null, notes: a.notes }, when ? t("accountView.followUpWhen", " on {{date}}", { date: when }) : "");
          const rowName = a.role?.trim() ? t("accountView.rowName", "{{role}} at {{company}}", { role: a.role.trim(), company: a.company }) : a.company;
          const isOpen = open === a.id;
          const draftId = `fuq-draft-${a.id}`;
          return (
            <li key={a.id} className="rounded-lg border border-border/60 px-3 py-2" data-fuq-row={a.id}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="min-w-0 font-medium text-foreground">{rowName}</span>
                <span className="text-xs text-warning">{t("accountPage.quietChip", "quiet for {{n}} days", { n: daysQuiet(a, now) })}</span>
                {name && <span className="text-xs text-muted-foreground" data-fuq-to>{t("accountView.fuqTo", "To: {{name}} (from your notes)", { name })}</span>}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void copyOrFallback(draft,
                      t("accountView.followUpCopied", "Follow-up draft copied — paste it into your email."),
                      t("accountView.followUpCopyFailed", "Couldn't copy — select and copy manually."),
                    ).then((ok) => setFallback(ok ? null : { id: a.id, text: draft }));
                  }}
                  aria-label={t("accountView.fuqCopyFor", "Copy follow-up draft: {{name}}", { name: rowName })}
                  className="inline-flex items-center coarse:min-h-11 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                  data-track="account-follow-up-queue-copy"
                >
                  {t("accountView.draftFollowUp", "Copy follow-up draft")}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : a.id)}
                  aria-expanded={isOpen}
                  aria-controls={isOpen ? draftId : undefined}
                  aria-label={t("accountView.fuqReadFor", "Read the draft: {{name}}", { name: rowName })}
                  className="inline-flex items-center coarse:min-h-11 rounded-full border border-border px-3 py-1 text-xs text-foreground hover:bg-muted"
                  data-track="account-follow-up-queue-read"
                >
                  {t("accountView.fuqRead", "Read the draft")}
                </button>
                <button
                  type="button"
                  onClick={() => onMarked(a.id)}
                  aria-label={t("accountView.fuqMarkFor", "Mark followed up: {{name}}", { name: rowName })}
                  className="inline-flex items-center coarse:min-h-11 rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:text-foreground"
                  data-track="account-follow-up-queue-mark"
                >
                  {t("accountPage.markFollowedUp", "Mark followed up")}
                </button>
              </div>
              {isOpen && (
                <textarea
                  id={draftId}
                  readOnly
                  value={draft}
                  rows={7}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label={t("accountView.followUpDraftLabel", "Follow-up email draft for {{company}}", { company: a.company })}
                  className="mt-2 w-full rounded-md border border-border bg-background p-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 coarse:text-base"
                />
              )}
              {fallback?.id === a.id && <CopyFallback text={fallback.text} onClose={() => setFallback(null)} />}
            </li>
          );
        })}
      </ul>
      {due.length > shown.length && (
        <Link to={accountViewHref("applications")} className="mt-2 inline-flex min-h-11 items-center text-xs text-primary hover:underline">
          {t("accountView.fuqMore", { count: due.length - shown.length, n: fmtCount(due.length - shown.length, { lng }), defaultValue: "{{n}} more under Applications" })}
        </Link>
      )}
    </section>
  );
}
