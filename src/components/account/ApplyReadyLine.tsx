/**
 * READY TO APPLY, ON A SAVED ROW (account round 11). lib/account-views'
 * applyReadySteps decides the steps from the row; this says them, with ONE
 * button for the next one, so a saved job is one tap from moving.
 *
 *  - posting: "Paste the posting" opens the row's fit box with focus in it.
 *  - resume:  "Add your résumé" goes to the Résumé view.
 *  - fit:     "Check my fit" runs the row's keyword fit on the stored posting
 *             at once (no paste, no AI).
 *  - kit:     "Make my application kit" opens the row's Details, where the kit is.
 * All done: "Ready to apply", and the posting's own link when the row has one.
 * A row with no link (added by hand, round 12) gets "I applied: mark it" instead,
 * so the line still ends in one tap that moves the row.
 */
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, Circle, ExternalLink, Loader2 } from "lucide-react";
import { accountViewHref, applyReadySteps, type ReadyRow, type ReadyStepKey } from "@/lib/account-views";

export interface ApplyReadyLineProps {
  rowId: string;
  row: ReadyRow;
  hasResume: boolean;
  kitOffered: boolean;
  /** The row's fit is being measured now. */
  checking?: boolean;
  applyUrl?: string | null;
  onPaste: () => void;
  onCheckFit: () => void;
  onKit: () => void;
  onApplyOpen?: () => void;
  /** Moves the row to Applied: offered when the row has no posting link to open (round 12). */
  onMarkApplied?: () => void;
}

export function ApplyReadyLine({ rowId, row, hasResume, kitOffered, checking, applyUrl, onPaste, onCheckFit, onKit, onApplyOpen, onMarkApplied }: ApplyReadyLineProps) {
  const { t } = useTranslation();
  const ready = applyReadySteps(row, { hasResume, kitOffered });
  if (!ready) return null;
  const label: Record<ReadyStepKey, string> = {
    posting: t("accountView.readyPosting", "Posting saved"),
    resume: t("accountView.readyResume", "Your résumé"),
    fit: t("accountView.readyFit", "Fit checked"),
    kit: t("accountView.readyKit", "Application kit made"),
  };
  const headId = `ready-${rowId}`;
  const btn = "inline-flex items-center gap-1 coarse:min-h-11 rounded-full border border-primary/40 px-2.5 py-0.5 text-xs font-semibold text-primary hover:bg-primary/10";
  const action = (() => {
    switch (ready.next) {
      case "posting": return <button type="button" onClick={onPaste} className={btn}>{t("accountView.readyDoPosting", "Paste the posting")}</button>;
      case "resume": return <Link to={accountViewHref("resume")} className={btn}>{t("accountView.readyDoResume", "Add your résumé")}</Link>;
      case "fit": return checking
        ? <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" role="status"><Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />{t("accountView.rowFitChecking", "checking your fit…")}</span>
        : <button type="button" onClick={onCheckFit} className={btn}>{t("accountView.readyDoFit", "Check my fit")}</button>;
      case "kit": return <button type="button" onClick={onKit} className={btn}>{t("accountView.readyDoKit", "Make my application kit")}</button>;
      default: return applyUrl
        ? <a href={applyUrl} target="_blank" rel="noopener noreferrer" onClick={onApplyOpen} className={btn}>{t("accountView.readyDoApply", "Open the posting to apply")}<ExternalLink className="w-3 h-3" aria-hidden="true" /></a>
        : onMarkApplied
        ? <button type="button" onClick={onMarkApplied} className={btn} data-track="account-ready-mark-applied">{t("accountView.readyDoMarkApplied", "I applied: mark it")}</button>
        : null;
    }
  })();
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1" role="group" aria-labelledby={headId} data-apply-ready={ready.next ?? "ready"}>
      <span id={headId} className="text-xs font-medium text-foreground">
        {ready.next
          ? t("accountView.readyCount", "Before you apply: {{done}} of {{total}} done", { done: ready.done, total: ready.total })
          : t("accountView.readyAll", "Ready to apply")}
      </span>
      <ul className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
        {ready.steps.map((s) => (
          <li key={s.key} className={`inline-flex items-center gap-0.5 ${s.done ? "text-success" : ""}`} data-ready-step={s.key} data-done={s.done ? "" : undefined}>
            {s.done ? <Check className="w-3 h-3" aria-hidden="true" /> : <Circle className="w-2.5 h-2.5" aria-hidden="true" />}
            <span>{label[s.key]}</span>
            {" "}<span className="sr-only">{s.done ? t("accountView.readyDoneSr", "(done)") : t("accountView.readyToDoSr", "(to do)")}</span>
          </li>
        ))}
      </ul>
      {action}
    </div>
  );
}
