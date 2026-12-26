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
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Check, ExternalLink, FileUp, Loader2, RotateCcw, Sparkles, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { chipsWorthShowing } from "../../../../supabase/functions/job-fit/chip-filter";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  accountMatchingResume, heldClickLimit, fitTierOf, holdClickLimit, forgetKeptResume, keepOnDevice, keptResume, MIN_RESUME_CHARS, readResumeFile,
  saveMatchingResume, scoreAgainstText, scoreOneJob, FIT_DESC_RETRY_MS, KEPT_RESUME_DAYS, MIN_PASTED_DESCRIPTION_CHARS, type FitOutcome,
} from "./fit-check";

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
  /**
   * The posting's own description, when the scorer holds none. `fresh` asks
   * past an earlier empty read (the board's cache of "none"): the panel asks
   * again while it shows the paste box (FIT_DESC_RETRY_MS).
   */
  description?: (fresh?: boolean) => Promise<string | null> | string | null;
  /** Every answer, so the page can show it on the card too. */
  onScored?: (jobId: string, outcome: FitOutcome, resume: string) => void;
  /** "Tailor my résumé for this": the page's own tailoring path, with its sign-in rule; with the description pasted here, if any. */
  onTailor: (job: FitCheckJob, description?: string) => void;
  signedIn: boolean;
  /** The signed-in account, where "Keep it for next time" saves the résumé; null keeps it on this device. */
  userId?: string | null;
  /**
   * "Full report": the scanner hand-off. false when the posting could not be
   * handed over. `description` is the one the reader pasted here, when the
   * board had none.
   */
  onFullReport: (job: FitCheckJob, resume: string | null, description?: string) => Promise<boolean> | boolean;
  /**
   * The page already knows the board has no description for this posting
   * (its pane or its page loaded and found none, or an earlier check said so):
   * the panel opens straight on "Open the posting" and the paste box, and
   * spends no scoring call first.
   */
  noDescription?: boolean;
  /** The employer's own page for this posting, for "Open the posting". */
  postingUrl?: string | null;
  /** Said under the result once a résumé was added here (the board: every card now shows its fit). */
  addedNote?: string;
  /**
   * The answer the page already holds for this posting with the résumé it
   * holds (the board's ranking scored it): shown at once, nothing asked again.
   */
  known?: FitOutcome | null;
  /** Tests inject the scorers. */
  score?: typeof scoreOneJob;
  scorePasted?: typeof scoreAgainstText;
}

type Phase = "finding" | "need" | "reading" | "scoring" | "result";

export function FitCheckPanel(props: FitCheckPanelProps) {
  const { job, onClose, phone, findResume, onResumeAdded, description, onScored, onTailor, signedIn, userId = null, onFullReport, addedNote, known, noDescription = false, postingUrl, score = scoreOneJob, scorePasted = scoreAgainstText } = props;
  const { t, i18n } = useTranslation();
  const [phase, setPhase] = useState<Phase>("finding");
  const [outcome, setOutcome] = useState<FitOutcome | null>(null);
  const [resume, setResume] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ title: string; description: string } | null>(null);
  const [paste, setPaste] = useState("");
  const [added, setAdded] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportFailed, setReportFailed] = useState(false);
  // "Keep it for next time": where this résumé is kept beyond the tab, if anywhere.
  const [kept, setKept] = useState<"device" | "account" | "none" | "saving" | "failed" | null>(null);
  // THE DESCRIPTION IS STILL BEING ASKED FOR (round 9): while the panel's
  // later asks (FIT_DESC_RETRY_MS) run, it says so, and "we couldn't get it,
  // paste it" is said only once the last ask came back empty.
  const [askedOut, setAskedOut] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  // THE PASTE BOX OPENS ITSELF WHEN A FILE CANNOT BE READ (round 10): a
  // scanned or image-only PDF is refused with "paste your résumé text", and
  // the box to paste it into sat closed under "Or paste your résumé text".
  const [pasteOpen, setPasteOpen] = useState(false);
  const pasteBox = useRef<HTMLTextAreaElement>(null);
  const [focusPaste, setFocusPaste] = useState(0);
  // Once the need screen is back with the box open, the cursor is in it: one paste.
  useEffect(() => {
    if (focusPaste === 0 || phase !== "need" || !pasteOpen) return;
    pasteBox.current?.focus();
  }, [focusPaste, phase, pasteOpen]);
  // THE POSTING'S DESCRIPTION, PASTED HERE (round 3) when the board has none:
  // the box, whether the last change was a paste (a paste scores at once),
  // and the text the answer on show was scored from (the full report's too).
  const [descPaste, setDescPaste] = useState("");
  const [descShort, setDescShort] = useState(false);
  const [descUsed, setDescUsed] = useState<string | null>(null);
  const justPasted = useRef(false);
  const descBox = useRef<HTMLTextAreaElement>(null);
  // "Open the posting" was pressed: the reader is away copying its description.
  const awayForPosting = useRef(false);
  const descPasteNow = useRef("");
  descPasteNow.current = descPaste;
  // The run that is current: an answer for a closed or replaced panel is dropped.
  const run = useRef(0);
  const jobId = job?.id ?? null;
  // The panel is described by the posting and by its answer, so a screen
  // reader says the answer on opening, not only when the live region changes.
  const subId = useId();
  const statusId = useId();
  // FOCUS GOES BACK TO WHAT OPENED THE PANEL (round 3): the wide-screen dialog
  // has no Radix trigger, so Escape left focus on the page's body and a
  // keyboard reader started again from the top. The control that had focus
  // when the panel opened, or that posting's card if the list re-rendered it.
  const opener = useRef<{ el: HTMLElement | null; jobId: string | null }>({ el: null, jobId: null });
  if (job && opener.current.jobId !== job.id && typeof document !== "undefined") {
    const a = document.activeElement as HTMLElement | null;
    opener.current = { el: a && a !== document.body ? a : null, jobId: job.id };
  }
  const returnFocus = (e: Event) => {
    const { el, jobId: from } = opener.current;
    opener.current = { el: null, jobId: null };
    // Its card's own fit control first (the tier, or Check fit), never the
    // title link that comes before it in the card (round 4).
    const card = from ? `[data-job-id="${CSS.escape(from)}"]` : null;
    const back = el?.isConnected ? el
      : card ? document.querySelector<HTMLElement>(`${card} [data-fit-chip], ${card} [data-fit-check]`) ?? document.querySelector<HTMLElement>(`${card} a[href]`) : null;
    if (back) { e.preventDefault(); back.focus(); }
  };

  const scoreWith = useCallback(async (text: string, forJob: FitCheckJob, token: number) => {
    // NO DESCRIPTION, AND THE PAGE KNOWS IT: no call that can only say so.
    if (noDescription) {
      setOutcome({ kind: "unscored", reason: "no_description" });
      setPhase("result");
      return;
    }
    // THIS TAB'S CHECK FIT WAS REFUSED A MOMENT AGO (round 6): said at once,
    // with no "Scoring…" and no call that can only be refused again.
    const held = heldClickLimit();
    if (held) {
      setOutcome({ kind: "limited", window: held.window, resetAt: held.resetAt });
      setPhase("result");
      return;
    }
    setPhase("scoring");
    setOutcome(null);
    const o = await score({ jobId: forJob.id, resumeText: text, description });
    if (o.kind === "limited") holdClickLimit(o.window, Date.now(), o.resetAt);
    // THE ANSWER REACHES THE CARD EVEN WHEN THE PANEL IS GONE (round 4). A
    // reader who added a résumé and closed the panel before the score landed
    // got a dropped answer, and the job they checked, pinned first, went back
    // to "Check fit": the board's ranking pass scores only the list it
    // fetched. The page keys the answer by posting and résumé, so a late one
    // is still true; only the panel's own display is for the run on show.
    onScored?.(forJob.id, o, text);
    if (run.current !== token) return;
    setOutcome(o);
    setPhase("result");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [score, description, onScored, noDescription]);

  useEffect(() => {
    const token = ++run.current;
    setProblem(null);
    setReportFailed(false);
    setAdded(false);
    setPaste("");
    setPasteOpen(false);
    setKept(null);
    setAskedOut(false);
    setDescPaste("");
    setDescShort(false);
    setDescUsed(null);
    awayForPosting.current = false;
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
    setKept(null);
    setAdded(true);
    onResumeAdded(clean);
    // A description pasted here already: the new résumé is scored against it.
    if (descUsed) { await scoreDescription(descUsed, clean); return; }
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
    if ("error" in read) {
      setProblem(read.error);
      setPhase("need");
      setPasteOpen(true);
      setFocusPaste((n) => n + 1);
      return;
    }
    await adoptResume(read.text);
  };

  // Whether the résumé on show is kept already: on this device, or as the account's matching résumé.
  // KEPT WITHOUT ASKING, SIGNED OUT (round 5). "Keep it for next time" was a
  // press every new visitor had to find, and a visitor who missed it added
  // the résumé again on every visit. Signed out, the résumé the panel scores
  // with is now kept in this browser for KEPT_RESUME_DAYS at once, said in
  // one line beside "Forget it" (one press removes it, and then the old
  // "Keep it for next time" is back). Signed in, the account's matching
  // résumé is still only written on the reader's press.
  useEffect(() => {
    if (phase !== "result" || !resume || kept !== null) return;
    let live = true;
    void (async () => {
      let where: "device" | "account" | "none" = keptResume() === resume.trim() ? "device"
        : userId && (await accountMatchingResume(userId)) === resume.trim() ? "account" : "none";
      if (where === "none" && !userId && keepOnDevice(resume)) where = "device";
      if (!live) return;
      setKept((k) => (k === null ? where : k));
    })();
    return () => { live = false; };
  }, [phase, resume, kept, userId]);

  // BACK ONLINE, SCORED WITHOUT A PRESS (round 10): an offline failure is
  // retried the moment the browser says the connection is back.
  const offlineFailed = phase === "result" && outcome?.kind === "failed" && outcome.cause === "offline";
  useEffect(() => {
    if (!offlineFailed) return;
    const back = () => retryRef.current();
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, [offlineFailed]);

  const waitingForDescription = phase === "result" && outcome?.kind === "unscored" && outcome.reason === "no_description" && !!resume && !descUsed;
  const stillAsking = waitingForDescription && !!description && !askedOut;

  // ASKED AGAIN, NOT GIVEN UP ON (round 7): see FIT_DESC_RETRY_MS. The paste
  // box stays ready meanwhile; a description that comes back is scored at
  // once, unless the reader has started on the box themselves.
  useEffect(() => {
    if (!waitingForDescription || !description || !job) return;
    let live = true;
    const token = run.current;
    const timers = FIT_DESC_RETRY_MS.map((ms, i) => setTimeout(async () => {
      if (!live) return;
      let text: string | null = null;
      try { text = await description(true); } catch { text = null; }
      if (!live || run.current !== token) return;
      if (!text || text.trim().length < MIN_PASTED_DESCRIPTION_CHARS) {
        // The last ask came back empty: only now is the reader asked to paste it.
        if (i === FIT_DESC_RETRY_MS.length - 1) setAskedOut(true);
        return;
      }
      live = false;
      timers.forEach(clearTimeout);
      // The reader is pasting it already: their box is left alone, and the panel stops saying it is still asking.
      if (descPasteNow.current.trim()) { setAskedOut(true); return; }
      void scoreDescription(text);
    }, ms));
    return () => { live = false; timers.forEach(clearTimeout); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitingForDescription, jobId]);

  // BACK FROM THE POSTING, THE BOX IS READY (round 7): the reader who opened
  // the employer's page to copy its description comes back to a focused paste
  // box, so one paste (Ctrl/Cmd+V) scores it, with no click to find the box.
  useEffect(() => {
    if (!waitingForDescription) return;
    const back = () => {
      if (!awayForPosting.current || document.visibilityState === "hidden") return;
      awayForPosting.current = false;
      const box = descBox.current;
      if (box && !box.value) { box.focus({ preventScroll: true }); box.scrollIntoView?.({ block: "nearest" }); }
    };
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => { window.removeEventListener("focus", back); document.removeEventListener("visibilitychange", back); };
  }, [waitingForDescription]);

  const keep = async () => {
    if (!resume) return;
    if (!userId) { setKept(keepOnDevice(resume) ? "device" : "failed"); return; }
    setKept("saving");
    setKept((await saveMatchingResume(userId, resume)) ? "account" : "failed");
  };
  const forget = () => { forgetKeptResume(); setKept("none"); };

  const fullReport = async () => {
    if (!job || reportBusy) return;
    setReportBusy(true);
    setReportFailed(false);
    let ok = false;
    try { ok = await (descUsed ? onFullReport(job, resume, descUsed) : onFullReport(job, resume)); } catch { ok = false; }
    setReportBusy(false);
    if (!ok) setReportFailed(true);
  };

  const retry = () => {
    if (!job || !resume) return;
    if (descUsed) { void scoreDescription(descUsed); return; }
    void scoreWith(resume, job, run.current);
  };
  const retryRef = useRef(retry);
  retryRef.current = retry;

  // The reader's paste of the posting's description, scored against the résumé held.
  const scoreDescription = async (text: string, against: string | null = resume) => {
    if (!job || !against) return;
    const clean = text.trim();
    if (clean.length < MIN_PASTED_DESCRIPTION_CHARS) { setDescShort(true); return; }
    setDescShort(false);
    const token = run.current;
    setPhase("scoring");
    setOutcome(null);
    const o = await scorePasted({ jobId: job.id, resumeText: against, text: clean });
    onScored?.(job.id, o, against);
    if (run.current !== token) return;
    setDescUsed(clean);
    setOutcome(o);
    setPhase("result");
  };

  const otherResume = () => {
    setProblem(null);
    setKept(null);
    setPaste("");
    setPhase("need");
  };

  const title = t("fitCheck.title", "Your fit for this job");
  // A POSTING WITH NO EMPLOYER NAME (round 10): some boards name none, and the
  // subtitle read "Nurse Practitioner at" (Hindi: "में Nurse Practitioner").
  // Then the title alone.
  const subtitle = !job ? "" : job.company?.trim()
    ? t("fitCheck.subtitle", "{{title}} at {{company}}", { title: job.title, company: job.company.trim() })
    : job.title;

  const busyLine = (text: string) => (
    <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground" data-fit-busy="">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> {text}
    </p>
  );

  const reportButton = (variant: "secondary" | "default" = "secondary") => (
    <Button variant={variant} wrap className="w-full sm:w-auto" disabled={reportBusy} onClick={() => void fullReport()} data-fit-report="">
      {reportBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileText className="h-4 w-4" aria-hidden="true" />}
      {t("fitCheck.fullReport", "Full report")}
    </Button>
  );

  /** A clock time in the reader's language: "4:15 PM", or "Thu 4:15 PM" for a day away. */
  const clock = (at: number, withDay: boolean): string => {
    try {
      return new Intl.DateTimeFormat(i18n.language || "en", withDay ? { weekday: "short", hour: "numeric", minute: "2-digit" } : { hour: "numeric", minute: "2-digit" }).format(new Date(at));
    } catch {
      return new Date(at).toLocaleTimeString("en", { hour: "numeric", minute: "2-digit" });
    }
  };

  const resultBody = (): ReactNode => {
    if (!outcome) return null;
    if (outcome.kind === "score") {
      const tier = fitTierOf(outcome.pct);
      // CHIPS THAT NAME A SKILL (round 11): job-fit leaves out generic words
      // and job names from 2026-12-26.1; the same filter here covers a build
      // that predates it. A list left empty by it says nothing, rather than
      // "none of this posting's keywords", which the score would contradict.
      const have = chipsWorthShowing(outcome.matched, job?.title), lack = chipsWorthShowing(outcome.missing, job?.title);
      return (
        <div className="space-y-3">
          {/* THE TIER ALONE, AS ON THE CARD (round 4). "Strong match · Keyword
              fit 28 out of 100" read as a contradiction (28 sounds like a fail);
              the number is the tier's tooltip, as it is on the card. */}
          <p className="text-base font-semibold text-foreground">
            <span className={tier === "strong" ? "text-success" : tier === "possible" ? "text-warning" : "text-muted-foreground"} data-fit-tier={tier} data-fit-pct={outcome.pct}
              title={t("boardUi.fitScoreTip", { defaultValue: "Keyword fit score {{pct}} out of 100: how far this posting's recognised keywords and your résumé overlap, lowered when the posting asks for more years than your résumé shows. It is not the share of the posting's keywords you already have.", pct: outcome.pct })}>
              {tier === "strong" ? t("jobsPage.matchStrong", "Strong match") : tier === "possible" ? t("jobsPage.matchPossible", "Possible match") : t("jobsPage.matchStretch", "Stretch")}
            </span>
          </p>
          {have.length > 0 ? (
            <div>
              <p className="text-xs font-semibold text-foreground">{t("fitCheck.have", "You already have")}</p>
              <ul className="mt-1 flex flex-wrap gap-1.5" data-fit-have="">
                {have.map((k) => <li key={k} className="rounded-md bg-success/10 px-2 py-0.5 text-xs text-success">{k}</li>)}
              </ul>
            </div>
          ) : outcome.matched.length > 0 ? null : (
            <p className="text-xs text-muted-foreground">{t("fitCheck.noneMatched", "None of this posting's keywords are in your résumé yet.")}</p>
          )}
          {lack.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-foreground">{t("fitCheck.missing", "Add to compete, if you have them")}</p>
              <ul className="mt-1 flex flex-wrap gap-1.5" data-fit-missing="">
                {lack.map((k) => <li key={k} className="rounded-md border border-dashed border-border px-2 py-0.5 text-xs text-foreground">{k}</li>)}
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
            : stillAsking
            ? <span className="flex items-center gap-2" data-fit-still-asking=""><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{t("fitCheck.stillAsking", "Still getting this job's description…")}</span>
            // Asked, and asked again (round 7), and still none: said plainly,
            // naming the employer, with the two ways on (round 11). About 10
            // of 478 Workday listings measured never carry one.
            : t("listing.fitNoDescriptionSite", "{{company}}'s site doesn't share this job's full description. Paste it from the posting to score it, or apply there.", { company: job?.company || t("listing.fitTheEmployer", "The employer") })}
        </p>
      );
    }
    if (outcome.kind === "limited") {
      return (
        <p className="text-sm text-foreground" data-fit-limited={outcome.window}>
          {outcome.resetAt
            ? outcome.window === "24h"
              ? t("fitCheck.limitedDayAt", { defaultValue: "You've used today's free fit checks. They come back by {{time}}; the full report still works now.", time: clock(outcome.resetAt, true) })
              : t("fitCheck.limitedHourAt", { defaultValue: "You've used this hour's free fit checks. They come back by {{time}}; the full report still works now.", time: clock(outcome.resetAt, false) })
            : outcome.window === "24h"
            ? t("fitCheck.limitedDay", "You've used today's free fit checks. They come back within a day; the full report still works now.")
            : t("fitCheck.limitedHour", "You've used this hour's free fit checks. They come back within the hour; the full report still works now.")}
        </p>
      );
    }
    return (
      <div className="space-y-2" data-fit-failed={outcome.cause ?? ""}>
        <p className="text-sm text-foreground">
          {outcome.cause === "offline"
            ? t("fitCheck.failedOffline", "You're offline. We'll score it when you're back online.")
            : outcome.cause === "timeout"
            ? t("fitCheck.failedSlow", "That took too long, likely a slow connection. Try again.")
            : t("fitCheck.failed", "We couldn't score this just now. That's on our side, not your résumé.")}
        </p>
        <Button variant="outline" size="sm" onClick={retry}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" /> {t("fitCheck.retry", "Try again")}
        </Button>
      </div>
    );
  };

  /**
   * WHERE THE RÉSUMÉ IS KEPT. Signed out it is kept in this browser for
   * KEPT_RESUME_DAYS without a press (round 5), said on the need screen
   * before it is added, with "Forget my résumé" under every answer; signed in,
   * "Keep it for next time" makes it the account's matching résumé, read on
   * every device.
   */
  const keepRow = (): ReactNode => {
    if (!resume || kept === null) return null;
    if (kept === "account") {
      return <p className="flex items-center gap-1.5 text-xs text-muted-foreground" data-fit-kept="account"><Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />{t("fitCheck.keptAccount", "Saved to your account. Every device scores with it.")}</p>;
    }
    // KEPT, AND SAID BEFORE IT WAS ADDED (round 9): the need screen says the
    // résumé is kept in this browser for KEPT_RESUME_DAYS, with Forget it any
    // time; under the answer only "Forget my résumé" stays, one press, beside
    // "Use a different résumé" (resumeLinks). The boxed "Kept in this browser
    // only" line and the Google offer with its Terms line are gone from the
    // answer: 33 words a new visitor read before closing it.
    if (kept === "device") return null;
    return (
      <div className="space-y-1" data-fit-keep="">
        <Button variant="outline" size="sm" wrap className="w-full sm:w-auto" disabled={kept === "saving"} onClick={() => void keep()} data-fit-keep-button="">
          {kept === "saving" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {t("fitCheck.keep", "Keep it for next time")}
        </Button>
        <p className="text-[11px] text-muted-foreground">
          {kept === "failed"
            ? t("fitCheck.keepFailed", "That didn't save. Your résumé is still here for this tab; try again.")
            : userId
            ? t("fitCheck.keepAccountNote", "Saves it as your account's matching résumé.")
            : t("fitCheck.keepDeviceNote", { defaultValue: "Stays in this browser for {{days}} days. Forget it any time.", days: KEPT_RESUME_DAYS })}
        </p>
      </div>
    );
  };

  /**
   * NO DESCRIPTION IS NOT A DEAD END (round 3). The board could not get this
   * posting's text (a Workday board that serves none, say), and the full
   * report cannot score it either, so it is not offered: the employer's own
   * page is, in a new tab, with a box to paste its description into. A paste
   * scores at once; typing waits for "Score it".
   */
  const pasteDescription = (): ReactNode => (
    <div className="space-y-2" data-fit-paste-description="">
      {postingUrl && (
        <Button asChild variant={stillAsking ? "outline" : "default"} wrap className="w-full sm:w-auto">
          <a href={postingUrl} target="_blank" rel="noopener noreferrer" onClick={() => { awayForPosting.current = true; }} data-fit-open-posting="">
            <ExternalLink className="h-4 w-4" aria-hidden="true" /> {t("fitCheck.openPosting", "Open the posting")}
            <span className="sr-only"> {t("fitCheck.newTab", "(opens in a new tab)")}</span>
          </a>
        </Button>
      )}
      <label className="block">
        <span className="text-xs font-semibold text-foreground">{t("fitCheck.pasteDescLabel", "Paste its description")}</span>
        <textarea
          ref={descBox}
          value={descPaste}
          onPaste={() => { justPasted.current = true; }}
          onChange={(e) => {
            const v = e.target.value;
            setDescPaste(v);
            setDescShort(false);
            if (justPasted.current) {
              justPasted.current = false;
              if (v.trim().length >= MIN_PASTED_DESCRIPTION_CHARS) void scoreDescription(v);
            }
          }}
          rows={5}
          placeholder={t("fitCheck.pasteDescPlaceholder", "Paste the job description here")}
          className="mt-1 w-full rounded-lg border border-border bg-background p-2.5 text-xs coarse:text-base focus:outline-none focus:ring-2 focus:ring-primary/40"
          data-fit-desc-box=""
        />
      </label>
      {descShort && (
        <p role="alert" className="text-xs text-destructive">{t("fitCheck.pasteDescShort", "That's too short for a job description. Paste all of it.")}</p>
      )}
      <Button size="sm" variant={postingUrl ? "outline" : "default"} disabled={descPaste.trim().length === 0} onClick={() => void scoreDescription(descPaste)} data-fit-desc-score="">
        {t("fitCheck.pasteDescScore", "Score it")}
      </Button>
    </div>
  );

  const resumeLinks = (): ReactNode => (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      <button type="button" onClick={otherResume} className="text-xs text-primary underline underline-offset-2">
        {t("fitCheck.otherResume", "Use a different résumé")}
      </button>
      {kept === "device" && (
        <button type="button" onClick={forget} className="text-xs text-muted-foreground underline underline-offset-2" data-fit-forget="">
          {t("fitCheck.forgetResume", "Forget my résumé")}
        </button>
      )}
    </div>
  );

  const actions = (): ReactNode => {
    if (phase !== "result" || !outcome || !job) return null;
    if (outcome.kind === "unscored" && outcome.reason === "no_description") {
      return (
        <div className="space-y-3">
          {resume && pasteDescription()}
          {keepRow()}
          {resumeLinks()}
        </div>
      );
    }
    // Nothing in common is not a résumé to tailor toward this posting: Tailor
    // is offered only over at least one keyword the résumé already has (round 8).
    const canTailor = outcome.kind === "score" && outcome.matched.length > 0;
    return (
      <div className="space-y-2">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {canTailor && (
            <Button wrap className="w-full sm:w-auto" onClick={() => (descUsed ? onTailor(job, descUsed) : onTailor(job))} data-fit-tailor="">
              <Sparkles className="h-4 w-4" aria-hidden="true" /> {t("fitCheck.tailor", "Tailor my résumé for this")}
            </Button>
          )}
          {!(outcome.kind === "failed" && outcome.cause === "offline") && reportButton(canTailor ? "secondary" : "default")}
        </div>
        {canTailor && (
          <p className="text-xs text-muted-foreground">
            {signedIn
              ? t("fitCheck.tailorNote", "Never invents experience.")
              : t("fitCheck.tailorNoteSignedOut", "Free with an account. Never invents experience.")}
          </p>
        )}
        {keepRow()}
        {reportFailed && (
          <p role="alert" className="text-xs text-destructive">
            {t("fitCheck.fullReportFailed", "We couldn't load this posting's description for the full report. Open it on the employer's site and paste it into the scanner.")}
          </p>
        )}
        {resumeLinks()}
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
        <Button onClick={() => fileInput.current?.click()} wrap className="w-full sm:w-auto">
          <FileUp className="h-4 w-4" aria-hidden="true" /> {t("fitCheck.chooseFile", "Choose your résumé file")}
        </Button>
        <p className="mt-2 text-xs text-muted-foreground">{t("fitCheck.dropHint", "or drop a PDF, Word (.docx) or text file here")}</p>
      </div>
      <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-foreground" data-fit-linkedin="">
        {t("fitCheck.linkedin", "Have a LinkedIn profile? On LinkedIn open your profile → More → Save to PDF, then drop that PDF here.")}
      </p>
      <details className="text-xs" open={pasteOpen} onToggle={(e) => setPasteOpen(e.currentTarget.open)} data-fit-paste-resume="">
        <summary className="cursor-pointer text-primary underline underline-offset-2">{t("fitCheck.pasteToggle", "Or paste your résumé text")}</summary>
        <label className="mt-2 block">
          <span className="sr-only">{t("fitCheck.pasteLabel", "Your résumé text")}</span>
          <textarea
            ref={pasteBox}
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            rows={6}
            placeholder={t("fitCheck.pastePlaceholder", "Paste your résumé here")}
            className="w-full rounded-lg border border-border bg-background p-2.5 text-xs coarse:text-base focus:outline-none focus:ring-2 focus:ring-primary/40"
            data-fit-resume-box=""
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
      <p className="text-[11px] text-muted-foreground" data-fit-privacy="">
        {userId
          ? t("fitCheck.privacy", "Used only to score jobs, and kept in this tab unless you choose to keep it.")
          : t("fitCheck.privacyKept", { defaultValue: "Used only to score jobs. Kept in this browser for {{days}} days so you add it once; Forget it any time.", days: KEPT_RESUME_DAYS })}
      </p>
    </div>
  );

  const body = (
    <div className="space-y-4">
      <div id={statusId} role="status" aria-live="polite" aria-atomic="true" data-fit-status={phase}>
        {phase === "finding" && busyLine(t("fitCheck.finding", "Finding your résumé…"))}
        {phase === "reading" && busyLine(t("fitCheck.reading", "Reading your résumé…"))}
        {phase === "scoring" && busyLine(t("fitCheck.scoring", "Scoring your résumé against this posting…"))}
        {phase === "result" && resultBody()}
      </div>
      {phase === "need" && needBody}
      {actions()}
      {/* AFTER THE NEXT STEP, NOT BEFORE IT (round 5): "Close this and every
          job on the board shows your fit" sat between "no description" and
          "Open the posting", the one thing to do. Not said over a refusal or a
          failure: "every job shows your fit" is then not true. */}
      {phase === "result" && added && addedNote && outcome && outcome.kind !== "limited" && outcome.kind !== "failed" && <p className="text-xs text-muted-foreground" data-fit-added="">{addedNote}</p>}
    </div>
  );

  const open = !!job;
  const change = (o: boolean) => { if (!o) { run.current++; onClose(); } };

  if (phone) {
    return (
      <Sheet open={open} onOpenChange={change}>
        <SheetContent side="bottom" title={title} description={<span id={subId}>{subtitle}</span>} aria-describedby={`${subId} ${statusId}`} onCloseAutoFocus={returnFocus} data-fit-panel="sheet">
          {body}
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className="max-h-[85vh] max-w-md overflow-y-auto" aria-describedby={`${subId} ${statusId}`} onCloseAutoFocus={returnFocus} data-fit-panel="dialog">
        <div>
          <DialogTitle className="text-base font-semibold">{title}</DialogTitle>
          <DialogDescription className="mt-0.5 text-sm text-muted-foreground"><span id={subId}>{subtitle}</span></DialogDescription>
        </div>
        {body}
      </DialogContent>
    </Dialog>
  );
}
