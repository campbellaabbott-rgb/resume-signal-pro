// Opt-in resume version saving for signed-in users. This is the ONLY place
// resume content is ever stored, and only because the user explicitly asked —
// the free scan's "never stored" promise stays intact. Versions power the
// application tracker's "which version lands interviews" view in /account.

import { useState } from "react";
import { Link } from "react-router-dom";
import { Trans, useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { roundedFloor, useBoardTotals } from "@/hooks/use-board-totals";
import { count as fmtCount } from "@/lib/format";
import { FREE_REPORT_SIGNUP_NEXT } from "./FreeReportSignupNudge";

export function SaveResumeVersion({
  resumeText,
  score,
  reportId,
}: {
  resumeText: string;
  score?: number;
  reportId?: string;
}) {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  // THE BOARD'S OWN COUNT, AND WHAT IT REALLY DOES (S12-136). The pitch said
  // the board "ranks all ~40,000 live openings" against the résumé: the board
  // serves about a million, and it scores the page of openings the person is
  // looking at, not all of them. The live floor, or no number at all.
  const totals = useBoardTotals();
  const boardLine = totals
    ? t("saveResume.boardFitWithCount", "Save this résumé and the job board scores each opening you look at against it — over {{n}} live openings to browse", { n: fmtCount(roundedFloor(totals.jobs)) })
    : t("saveResume.boardFit", "Save this résumé and the job board scores each opening you look at against it");
  // The suggested name is in the page's language (acct 12-22: " — scored N" was English everywhere).
  const [label, setLabel] = useState(() => {
    const date = new Date().toLocaleDateString(i18n.language || "en", { month: "short", day: "numeric" });
    return score != null ? t("saveResume.defaultLabelScored", "{{date}} — scored {{score}}", { date, score }) : date;
  });
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  if (!user) {
    // The post-scan account hook: concrete features, at peak conviction. The
    // sign-up lands on /account, which offers to save the résumé this tab
    // scanned (S12-025: it was lost at sign-up).
    return (
      <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 mb-6" data-save-resume-signed-out>
        <p className="text-sm font-semibold text-foreground mb-1.5">{t("saveResume.signedOutTitle", "Keep this scan working for you")}</p>
        <ul className="text-xs text-muted-foreground space-y-1 mb-3">
          <li>• {boardLine}</li>
          <li>• {t("saveResume.signedOutSearches", "Save searches (\"remote healthcare\") and see how many new postings match since you last looked")}</li>
          <li>• {t("saveResume.signedOutTracker", "Bookmark jobs and your application tracker fills itself — fit scores included")}</li>
          <li>• {t("saveResume.signedOutKeeps", "After you sign in, your account page offers to save this résumé")}</li>
        </ul>
        <Link
          to={`/auth?next=${encodeURIComponent(FREE_REPORT_SIGNUP_NEXT)}`}
          className="inline-flex items-center px-4 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors"
        >
          {t("saveResume.signedOutCta", "Create a free account")}
        </Link>
      </div>
    );
  }

  const save = async () => {
    setState("saving");
    // Versions ARE user_scans rows (applications already link to them via
    // scan_id and /account computes per-version interview stats). Saving a
    // version = inserting a scan row that also carries the document text —
    // the explicit opt-in exception to "never stored".
    const { error } = await (supabase.from as unknown as (t: string) => {
      insert: (row: object) => PromiseLike<{ error: unknown }>;
    })("user_scans").insert({
      user_id: user.id,
      ats_score: score ?? 0,
      label: label.trim().slice(0, 80) || t("saveResume.untitled", "Untitled version"),
      resume_text: resumeText,
      report_id: reportId ?? null,
    });
    setState(error ? "error" : "saved");
  };

  if (state === "saved") {
    return (
      <div className="rounded-2xl border border-success/30 bg-success/5 p-4 mb-6">
        <p className="text-sm font-semibold text-foreground mb-0.5">{t("saveResume.savedTitle", "Version saved")}</p>
        <p className="text-xs text-muted-foreground">
          <Trans
            i18nKey="saveResume.savedBody"
            defaults="Find it under <account>your account</account> — tag your applications with it to track which version gets interviews. Delete it any time."
            components={{ account: <Link to="/account?view=resume" className="text-primary underline" /> }}
          />
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-card/60 p-4 mb-6">
      <p className="text-sm font-semibold text-foreground mb-0.5">{t("saveResume.saveTitle", "Save this résumé version")}</p>
      <p className="text-xs text-muted-foreground mb-3">
        {t("saveResume.versionExplainer", "Stored in your account until you delete it, because you asked. It powers fit scores on the openings you browse on the job board, automatic fit scores on tracked applications, and the which-version-lands-interviews view. Every other copy of a résumé we keep, and for how long, is listed on our Trust page.")}
      </p>
      <div className="flex gap-2">
        {/* SH-07: the box was named only by an English hint that vanishes as
            the reader types. It is named, and hinted, by the account page's
            own key for naming a version, which all nine languages carry. */}
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={80}
          placeholder={t("accountPage.namePlaceholder", "Name this version…")}
          aria-label={t("accountPage.namePlaceholder", "Name this version…")}
          className="flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground"
        />
        <button
          onClick={save}
          disabled={state === "saving"}
          className="px-4 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors disabled:opacity-60"
        >
          {state === "saving" ? t("saveResume.saving", "Saving…") : t("saveResume.saveButton", "Save version")}
        </button>
      </div>
      {state === "error" && (
        <p className="text-xs text-destructive mt-2" role="alert">{t("saveResume.saveFailed", "Couldn't save this version. Please try again.")}</p>
      )}
    </div>
  );
}
