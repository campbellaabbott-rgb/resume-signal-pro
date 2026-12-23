/**
 * THE FOLLOW-UP CHIP ON A QUIET APPLICATION (account tracker).
 *
 * The tracker already marked a row in Applied that had not moved for seven
 * days ("quiet for N days · Mark followed up"), and the Do next strip carried
 * a Copy follow-up draft for the first three. This improves the row's own
 * chip rather than adding a second one: every such row now has a "Follow up"
 * button that opens the same draft (accountView.followUpDraft, grounded in the
 * row's company, role and date only) in a box ready to copy, with the copy and
 * the "Mark followed up" marker beside it. Nothing is sent: the person pastes
 * the draft into their own email.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Copy, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { date as fmtDate } from "@/lib/format";
import { daysQuiet, needsFollowUp, type FollowUpRow } from "@/lib/follow-up";

export interface NudgeRow extends FollowUpRow { id: string; company: string | null; role: string | null }

export function FollowUpNudge({ app, onMarked, now }: { app: NudgeRow; onMarked: (id: string) => void; now?: number }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  if (!needsFollowUp(app, now)) return null;
  const n = daysQuiet(app, now);
  // "I applied … on <date>" is the application's own date (applied_at, the day
  // it left Saved). status_changed_at is the last stage change, which for a
  // row moved back to Applied is not the day the person applied: with no
  // applied_at the letter names no date.
  const when = app.applied_at ? fmtDate(app.applied_at, { lng: i18n.language }) : "";
  const draft = t("accountView.followUpDraft",
    "Subject: Following up on my {{role}} application\n\nHi {{company}} team,\n\nI applied for the {{role}} role{{when}} and remain very interested. I'd welcome any update on where the process stands — and I'm happy to provide anything further that would be useful.\n\nThank you for your time.",
    { role: app.role ?? "", company: app.company ?? "", when: when ? t("accountView.followUpWhen", " on {{date}}", { date: when }) : "" });
  // No clipboard (an older browser, a page not served over https) throws
  // before any promise exists: it is the same "copy it by hand" answer.
  const copy = () => {
    const failed = () => toast.error(t("accountView.followUpCopyFailed", "Couldn't copy — select and copy manually."));
    try {
      if (!navigator.clipboard?.writeText) { failed(); return; }
      void navigator.clipboard.writeText(draft).then(
        () => toast.success(t("accountView.followUpCopied", "Follow-up draft copied — paste it into your email.")),
        failed,
      );
    } catch { failed(); }
  };
  return (
    <div className="mt-1" data-testid="follow-up-nudge">
      <p className="text-xs text-warning flex flex-wrap items-center gap-x-2 gap-y-1">
        <span>{t("accountPage.quietChip", "quiet for {{n}} days", { n })}</span>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex items-center gap-1 rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 font-semibold text-warning hover:bg-warning/20"
        >
          <MailCheck className="w-3 h-3" />
          {t("accountView.followUpChip", "Follow up")}
        </button>
        <button type="button" className="underline hover:text-foreground" onClick={() => onMarked(app.id)}>
          {t("accountPage.markFollowedUp", "Mark followed up")}
        </button>
      </p>
      {open && (
        <div className="mt-2 rounded-lg border border-border bg-background p-2.5" data-testid="follow-up-draft">
          <textarea
            readOnly
            value={draft}
            rows={7}
            onFocus={(e) => e.currentTarget.select()}
            aria-label={t("accountView.followUpDraftLabel", "Follow-up email draft for {{company}}", { company: app.company ?? "" })}
            className="w-full rounded-md border border-border bg-card p-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <button type="button" onClick={copy} className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90">
              <Copy className="w-3 h-3" /> {t("accountView.draftFollowUp", "Copy follow-up draft")}
            </button>
            <span className="text-xs text-muted-foreground">{t("accountView.followUpHint", "Paste it into your own email to the recruiter or hiring manager.")}</span>
          </div>
        </div>
      )}
    </div>
  );
}
