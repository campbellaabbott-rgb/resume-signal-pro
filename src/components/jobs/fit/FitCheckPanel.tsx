/**
 * THE CHECK FIT PANEL: the answer where the click was (owner, 2026-12-22).
 *
 * With a résumé the board already holds, one click: the panel opens already
 * scoring, and says the tier, the keywords matched and the ones missing, and
 * the next step (tailor the résumé for this posting; or the full report).
 * Without one, two: the panel asks for it once (a file, dropped or chosen, or
 * pasted text, with the LinkedIn "Save to PDF" route spelled out), scores
 * this posting the moment it is read, and hands it to the page so every later
 * Check fit is one click.
 *
 * A sheet from the bottom on a phone, a dialog on a wide screen: both Radix
 * dialogs, so focus moves in, Escape closes, and focus returns to the button.
 * The result is a polite live region, so it is announced when it lands.
 * Nothing here navigates; a failure says what happened and offers a retry.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FileUp, Loader2, RotateCcw, Sparkles, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { fitTierOf, MIN_RESUME_CHARS, readResumeFile, scoreOneJob, type FitOutcome } from "./fit-check";

export interface FitCheckJob { id: string; title: string; company: string }

export interface FitCheckPanelProps {
  /** The posting being checked; null closes the panel. */
  job: FitCheckJob | null;
  onClose: () => void;
  /** Bottom sheet below lg, dialog above. */
  phone: boolean;
  /** The résumé the page already holds, or null to ask for one. */
  findResume: () => Promise<string | null>;
  /** A résumé read here: the page keeps it and lights up its own fit (the board's For you). */
  onResumeAdded: (text: string) => void;
  /** The posting's own description, when the scorer holds none. */
  description?: () => Promise<string | null> | string | null;
  /** Every answer, so the page can show it on the card too. */
  onScored?: (jobId: string, outcome: FitOutcome, resume: string) => void;
  /** "Tailor my résumé for this": the page's own tailoring path, with its sign-in rule. */
  onTailor: (job: FitCheckJob) => void;
  signedIn: boolean;
  /** "Full report": the scanner hand-off. false when the posting could not be handed over. */
  onFullReport: (job: FitCheckJob, resume: string | null) => Promise<boolean> | boolean;
  /** Said under the result once a résumé was added here (the board: every card now shows its fit). */
  addedNote?: string;
  /**
   * The answer the page already holds for this posting with the résumé it
   * holds (the board's ranking scored it): shown at once, nothing asked again.
   */
  known?: FitOutcome | null;
  /** Tests inject the scorer. */
  score?: typeof scoreOneJob;
}

type Phase = "finding" | "need" | "reading" | "scoring" | "result";

export function FitCheckPanel(props: FitCheckPanelProps) {
  const { job, onClose, phone, findResume, onResumeAdded, description, onScored, onTailor, signedIn, onFullReport, addedNote, known, score = scoreOneJob } = props;
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>("finding");
  const [outcome, setOutcome] = useState<FitOutcome | null>(null);
  const [resume, setResume] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ title: string; description: string } | null>(null);
  const [paste, setPaste] = useState("");
  const [added, setAdded] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportFailed, setReportFailed] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  // The run that is current: an answer for a closed or replaced panel is dropped.
  const run = useRef(0);
  const jobId = job?.id ?? null;

  const scoreWith = useCallback(async (text: string, forJob: FitCheckJob, token: number) => {
    setPhase("scoring");
    setOutcome(null);
    const o = await score({ jobId: forJob.id, resumeText: text, description });
    if (run.current !== token) return;
    setOutcome(o);
    setPhase("result");
    onScored?.(forJob.id, o, text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [score, description, onScored]);

  useEffect(() => {
    const token = ++run.current;
    setProblem(null);
    setReportFailed(false);
    setAdded(false);
    setPaste("");
    if (!job) return;
    setPhase("finding");
    setOutcome(null);
    void (async () => {
      let held: string | null = null;
      try { held = await findResume(); } catch { held = null; }
      if (run.current !== token) return;
      setResume(held);
      if (!held) { setPhase("need"); return; }
      // Already scored by the page with this résumé: no second call on the allowance.
      if (known) { setOutcome(known); setPhase("result"); return; }
      await scoreWith(held, job, token);
    })();
    // One run per opened posting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);

  const adoptResume = async (text: string) => {
    if (!job) return;
    const clean = text.trim();
    if (clean.length < MIN_RESUME_CHARS) {
      setProblem({ title: t("fitCheck.tooShortTitle", "Not enough text"), description: t("fitCheck.tooShort", "We need more of your résumé to score against. Paste the whole thing, or choose the file.") });
      return;
    }
    setProblem(null);
    setResume(clean);
    setAdded(true);
    onResumeAdded(clean);
    await scoreWith(clean, job, run.current);
  };

  const onFile = async (file: File | undefined) => {
    if (!file || !job) return;
    const token = run.current;
    setProblem(null);
    setPhase("reading");
    const read = await readResumeFile(file, t as never);
    if (fileInput.current) fileInput.current.value = "";
    if (run.current !== token) return;
    if ("error" in read) { setProblem(read.error); setPhase("need"); return; }
    await adoptResume(read.text);
  };

  const fullReport = async () => {
    if (!job || reportBusy) return;
    setReportBusy(true);
    setReportFailed(false);
    let ok = false;
    try { ok = await onFullReport(job, resume); } catch { ok = false; }
    setReportBusy(false);
    if (!ok) setReportFailed(true);
  };

  const retry = () => {
    if (!job || !resume) return;
    void scoreWith(resume, job, run.current);
  };

  const otherResume = () => {
    setProblem(null);
    setPaste("");
    setPhase("need");
  };

  const title = t("fitCheck.title", "Your fit for this job");
  const subtitle = job ? t("fitCheck.subtitle", "{{title}} at {{company}}", { title: job.title, company: job.company }) : "";

  const busyLine = (text: string) => (
    <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground" data-fit-busy="">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> {text}
    </p>
  );

  const reportButton = (variant: "secondary" | "default" = "secondary") => (
    <Button variant={variant} className="w-full sm:w-auto" disabled={reportBusy} onClick={() => void fullReport()} data-fit-report="">
      {reportBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileText className="h-4 w-4" aria-hidden="true" />}
      {t("fitCheck.fullReport", "Full report")}
    </Button>
  );

  const resultBody = (): ReactNode => {
    if (!outcome) return null;
    if (outcome.kind === "score") {
      const tier = fitTierOf(outcome.pct);
      return (
        <div className="space-y-3">
          <p className="text-base font-semibold text-foreground">
            <span className={tier === "strong" ? "text-success" : tier === "possible" ? "text-warning" : "text-muted-foreground"} data-fit-tier={tier}>
              {tier === "strong" ? t("jobsPage.matchStrong", "Strong match") : tier === "possible" ? t("jobsPage.matchPossible", "Possible match") : t("jobsPage.matchStretch", "Stretch")}
            </span>
            <span className="ml-2 text-xs font-normal text-muted-foreground" title={t("boardUi.fitScoreTip", { defaultValue: "Keyword fit score {{pct}} out of 100: how far this posting's recognised keywords and your résumé overlap, lowered when the posting asks for more years than your résumé shows. It is not the share of the posting's keywords you already have.", pct: outcome.pct })}>
              {t("fitCheck.scoreLine", { defaultValue: "Keyword fit {{pct}} out of 100", pct: outcome.pct })}
            </span>
          </p>
          {outcome.matched.length > 0 ? (
            <div>
              <p className="text-xs font-semibold text-foreground">{t("fitCheck.have", "You already have")}</p>
              <ul className="mt-1 flex flex-wrap gap-1.5" data-fit-have="">
                {outcome.matched.map((k) => <li key={k} className="rounded-md bg-success/10 px-2 py-0.5 text-xs text-success">{k}</li>)}
              </ul>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">{t("fitCheck.noneMatched", "None of this posting's keywords are in your résumé yet.")}</p>
          )}
          {outcome.missing.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-foreground">{t("fitCheck.missing", "Add to compete, if you have them")}</p>
              <ul className="mt-1 flex flex-wrap gap-1.5" data-fit-missing="">
                {outcome.missing.map((k) => <li key={k} className="rounded-md border border-dashed border-border px-2 py-0.5 text-xs text-foreground">{k}</li>)}
              </ul>
            </div>
          )}
        </div>
      );
    }
    if (outcome.kind === "unscored") {
      return (
        <p className="text-sm text-foreground" data-fit-unscored={outcome.reason}>
          {outcome.reason === "no_resume_terms"
            ? t("fitCheck.unscoredResume", "The scorer recognised no skill or tool in your résumé (it reads English keywords only), so there was nothing to compare. Try another file, or the full report.")
            : outcome.reason === "no_recognised_terms"
            ? t("fitCheck.unscoredTerms", "We hold this posting's description, but the scorer recognised no skill or tool in it (it reads English keywords only). That is no score, not a low one.")
            : t("fitCheck.unscoredNoDescription", "We couldn't get this posting's description, so there was nothing to score against. That is no score, not a low one.")}
        </p>
      );
    }
    if (outcome.kind === "limited") {
      return (
        <p className="text-sm text-foreground" data-fit-limited={outcome.window}>
          {outcome.window === "24h"
            ? t("fitCheck.limitedDay", "You've used today's free fit checks. They come back within a day; the full report still works now.")
            : t("fitCheck.limitedHour", "You've used this hour's free fit checks. They come back within the hour; the full report still works now.")}
        </p>
      );
    }
    return (
      <div className="space-y-2" data-fit-failed="">
        <p className="text-sm text-foreground">{t("fitCheck.failed", "We couldn't score this just now. That's on our side, not your résumé.")}</p>
        <Button variant="outline" size="sm" onClick={retry}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" /> {t("fitCheck.retry", "Try again")}
        </Button>
      </div>
    );
  };

  const actions = (): ReactNode => {
    if (phase !== "result" || !outcome || !job) return null;
    // Nothing in common is not a résumé to tailor toward this posting.
    const canTailor = outcome.kind === "score" && (outcome.pct > 0 || outcome.matched.length > 0);
    return (
      <div className="space-y-2">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {canTailor && (
            <Button className="w-full sm:w-auto" onClick={() => onTailor(job)} data-fit-tailor="">
              <Sparkles className="h-4 w-4" aria-hidden="true" /> {t("fitCheck.tailor", "Tailor my résumé for this")}
            </Button>
          )}
          {reportButton(canTailor ? "secondary" : "default")}
        </div>
        {canTailor && (
          <p className="text-xs text-muted-foreground">
            {signedIn
              ? t("fitCheck.tailorNote", "Rewrites your summary and bullets toward this posting's keywords. It never invents experience.")
              : t("fitCheck.tailorNoteSignedOut", "Rewrites your summary and bullets toward this posting's keywords, never inventing experience. Free with an account: sign in and it starts.")}
          </p>
        )}
        {reportFailed && (
          <p role="alert" className="text-xs text-destructive">
            {t("fitCheck.fullReportFailed", "We couldn't load this posting's description for the full report. Open it on the employer's site and paste it into the scanner.")}
          </p>
        )}
        <button type="button" onClick={otherResume} className="text-xs text-primary underline underline-offset-2">
          {t("fitCheck.otherResume", "Use a different résumé")}
        </button>
      </div>
    );
  };

  const needBody = (
    <div className="space-y-3" data-fit-need="">
      <div>
        <p className="text-sm font-semibold text-foreground">{t("fitCheck.needTitle", "Add your résumé once")}</p>
        <p className="text-xs text-muted-foreground">{t("fitCheck.needBody", "We'll score this job now, and every job on the board after it.")}</p>
      </div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); void onFile(e.dataTransfer.files?.[0]); }}
        className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${dragOver ? "border-primary bg-primary/10" : "border-primary/40 bg-primary/5"}`}
        data-fit-drop=""
      >
        <input
          ref={fileInput}
          type="file"
          accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="fit-file-input"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        <Button onClick={() => fileInput.current?.click()} className="w-full sm:w-auto">
          <FileUp className="h-4 w-4" aria-hidden="true" /> {t("fitCheck.chooseFile", "Choose your résumé file")}
        </Button>
        <p className="mt-2 text-xs text-muted-foreground">{t("fitCheck.dropHint", "or drop a PDF, Word (.docx) or text file here")}</p>
      </div>
      <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-foreground" data-fit-linkedin="">
        {t("fitCheck.linkedin", "Have a LinkedIn profile? On LinkedIn open your profile → More → Save to PDF, then drop that PDF here.")}
      </p>
      <details className="text-xs">
        <summary className="cursor-pointer text-primary underline underline-offset-2">{t("fitCheck.pasteToggle", "Or paste your résumé text")}</summary>
        <label className="mt-2 block">
          <span className="sr-only">{t("fitCheck.pasteLabel", "Your résumé text")}</span>
          <textarea
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            rows={6}
            placeholder={t("fitCheck.pastePlaceholder", "Paste your résumé here")}
            className="w-full rounded-lg border border-border bg-background p-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        </label>
        <Button size="sm" className="mt-2" disabled={paste.trim().length === 0} onClick={() => void adoptResume(paste)}>
          {t("fitCheck.pasteUse", "Score this job")}
        </Button>
      </details>
      {problem && (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs">
          <p className="font-semibold text-destructive">{problem.title}</p>
          <p className="text-foreground">{problem.description}</p>
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">{t("fitCheck.privacy", "Kept in this browser tab only, to score jobs. It isn't saved to an account.")}</p>
    </div>
  );

  const body = (
    <div className="space-y-4">
      <div role="status" aria-live="polite" aria-atomic="true" data-fit-status={phase}>
        {phase === "finding" && busyLine(t("fitCheck.finding", "Finding your résumé…"))}
        {phase === "reading" && busyLine(t("fitCheck.reading", "Reading your résumé…"))}
        {phase === "scoring" && busyLine(t("fitCheck.scoring", "Scoring your résumé against this posting…"))}
        {phase === "result" && resultBody()}
        {phase === "result" && added && addedNote && <p className="mt-2 text-xs text-muted-foreground" data-fit-added="">{addedNote}</p>}
      </div>
      {phase === "need" && needBody}
      {actions()}
      {phase === "need" && (
        <div className="border-t border-border pt-3">
          <p className="mb-2 text-xs text-muted-foreground">{t("fitCheck.fullReportNote", "Prefer the complete scan? The full report checks your résumé against this posting on the scanner.")}</p>
          {reportButton()}
          {reportFailed && (
            <p role="alert" className="mt-2 text-xs text-destructive">
              {t("fitCheck.fullReportFailed", "We couldn't load this posting's description for the full report. Open it on the employer's site and paste it into the scanner.")}
            </p>
          )}
        </div>
      )}
    </div>
  );

  const open = !!job;
  const change = (o: boolean) => { if (!o) { run.current++; onClose(); } };

  if (phone) {
    return (
      <Sheet open={open} onOpenChange={change}>
        <SheetContent side="bottom" title={title} description={subtitle} data-fit-panel="sheet">
          {body}
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className="max-h-[85vh] max-w-md overflow-y-auto" data-fit-panel="dialog">
        <div>
          <DialogTitle className="text-base font-semibold">{title}</DialogTitle>
          <DialogDescription className="mt-0.5 text-sm text-muted-foreground">{subtitle}</DialogDescription>
        </div>
        {body}
      </DialogContent>
    </Dialog>
  );
}
