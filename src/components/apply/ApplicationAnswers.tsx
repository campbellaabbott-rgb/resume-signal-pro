// The apply agent's screening-answer step, shared by the account co-pilot and the
// live board. Drafts grounded answers to an application's questions — the REAL ones
// where job-board reads the vendor's form (REAL_QUESTION_PREFIXES, less any vendor
// the owner stopped), else the likely questions inferred from the JD (clearly
// labeled). Every answer is grounded strictly in the resume; unsupported ones are
// flagged for the candidate, never fabricated. The human reviews, edits, and
// pastes into the company's own form — we never auto-submit.
import { useEffect, useRef, useState } from "react";
import { Loader2, Copy, AlertTriangle, MessageSquare, ShieldCheck, ClipboardList, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { MCP_FORM_NOT_READ_HERE } from "@/config/mcp-tools";
import { heldBoardPass } from "@/lib/board-pass";
import { dateTime } from "@/lib/format";
import { toast } from "sonner";
import { resumeFingerprint } from "@/lib/gap-report";

export interface DraftedAnswer { question: string; answer: string; supported: boolean; note: string; anticipated?: boolean; }

/** Vendors whose REAL application form the board function can fetch.
 * Exported so the board page gates its "Prep answers" button on the SAME
 * list — it was hardcoded to greenhouse: there, hiding the feature on Ashby
 * and Recruitee postings the backend had supported since task #201. */
/**
 * Vendors whose REAL application form job-board can read.
 *
 * MIRROR of `realQuestionVendors()` in
 * supabase/functions/_shared/apply-automation.ts, kept in sync by
 * `src/test/real-question-mirror.test.ts` — the same arrangement as
 * SENDABLE_VENDORS and the worker's ADAPTERS, and for the same reason: the
 * table is written for Deno and this is the browser bundle.
 *
 * IT HAD DRIFTED, measured 2026-08-03. This list said greenhouse/ashby/
 * recruitee while the deployed table said ashby/breezy/greenhouse/pinpoint/
 * teamtailor — disagreeing in BOTH directions at once. Postings on the three
 * missing vendors silently fell through to inferred questions, which the kit
 * then labelled as inferred and was honest about, so nothing looked broken; the
 * candidate simply got a guess where the employer's actual form was available.
 */
// teamtailor: left 2026-10-05 with the table's flag (L9-15): job-board's
// application-questions has no Teamtailor branch, so the fetch always
// answered unsupported and cost a round trip per kit.
// Ashby left 2026-11-18 with the owner's stop (OD14-ASHBY): job-board reads an
// Ashby form only by POSTing to a path Ashby's robots file disallows. The
// table still flags it, so the mirror test holds this list to the table LESS
// the stopped vendors (MCP_FORM_NOT_READ_HERE).
export const REAL_QUESTION_PREFIXES: readonly string[] = [
  "breezy:", "greenhouse:", "pinpoint:", "recruitee:",
];

/**
 * WHETHER THE KIT ASKS job-board FOR THIS POSTING'S REAL QUESTIONS: its id
 * opens with a reader's prefix, and its vendor is not one the owner stopped.
 *
 * The stop is read from MCP_FORM_NOT_READ_HERE, the list the connector's
 * mirror already holds equal to agent-mcp's, so the site, the connector and
 * /agents stop the same vendors from one list. A stopped vendor's posting
 * gets what every unread vendor's gets: no request for its form, and, where
 * a kit is drafted, questions inferred from the posting and labelled so.
 */
export function asksForRealQuestions(jobId: string | null | undefined): boolean {
  if (!jobId) return false;
  const vendor = jobId.slice(0, Math.max(0, jobId.indexOf(":")));
  if (!vendor || MCP_FORM_NOT_READ_HERE.includes(vendor)) return false;
  return REAL_QUESTION_PREFIXES.some((p) => jobId.startsWith(p));
}

/**
 * Mirror of `cleanQuestionLabel` in
 * supabase/functions/_shared/application-questions.ts — same reason as the list
 * above, and the same mirror test. Entities are decoded AFTER tags are stripped
 * so an escaped `&lt;p&gt;` in real question text cannot become a tag the strip
 * pass has already walked past.
 */
export function stripLabelMarkup(raw: unknown): string {
  return String(raw ?? "")
    .replace(/<br\s*\/?>|<\/p>|<\/div>|<\/li>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;|&rsquo;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

type TFn = (key: string, fallback: string, opts?: Record<string, unknown>) => string;

/**
 * THE SENTENCE FOR A REFUSED DRAFT, BY WHICH LIMIT FIRED (S12-051).
 *
 * Every 429 read "Busy — try again shortly", so an hour-long allowance (the
 * spend gate's Retry-After: 3600) told the person to retry in a moment, and a
 * spent day sounded like a hiccup. The server's code and Retry-After say
 * which limit it was and how long it lasts; the writing tools' account
 * refusals (401 sign_in_required, 429 daily_limit / monthly_limit with
 * resetsAt) carry their own sentence, which is used as written.
 */
export function answersFailureMessage(
  status: number | undefined,
  body: Record<string, unknown> | null,
  retryAfterSeconds: number | null,
  t: TFn,
  /** The reader's language, for the time an allowance comes back (S14X-255). */
  locale?: string,
): string {
  const code = typeof body?.code === "string" ? body.code : typeof body?.error === "string" ? body.error : "";
  const serverSentence = typeof body?.message === "string" && body.message.trim() ? body.message : null;
  if (status === 401 || code === "sign_in_required") {
    return serverSentence ?? t("applyAnswers.signIn", "Sign in to draft answers. A free account is enough.");
  }
  if (code === "daily_limit" || code === "monthly_limit") {
    if (serverSentence) return serverSentence;
    const at = typeof body?.resetsAt === "string" ? new Date(body.resetsAt) : null;
    const when = at && Number.isFinite(at.getTime()) ? dateTime(at, { lng: locale }) : null;
    return when
      ? t("applyAnswers.limitUntil", "You've used this allowance. You can draft more after {{when}}.", { when })
      : t("applyAnswers.limit", "You've used this allowance for now. Please try again later.");
  }
  if (status === 429 && code === "model_busy") {
    return t("applyAnswers.modelBusy", "The AI service is busy. Please try again in a minute.");
  }
  // EVERYONE'S CEILING, NOT THIS PERSON'S (S14X-205): the spend gate's
  // all-callers and per-network hours are reached by other people, so no
  // limit of theirs is named.
  if (status === 429 && code === "rate_limited_global") {
    return t("writingRefusal.busyEveryone", "This tool is busy for everyone right now. This is not your own limit. Try again later.");
  }
  if (status === 429 && code === "rate_limited_network") {
    return t("writingRefusal.busyNetwork", "This tool is busy for your network right now. This is not your own limit. Try again later.");
  }
  if (status === 429) {
    const minutes = Math.max(1, Math.round((retryAfterSeconds ?? 3600) / 60));
    return minutes >= 120
      ? t("applyAnswers.limitHours", "You've reached the drafting limit for now. Please try again in about {{hours}} hours.", { hours: Math.round(minutes / 60) })
      : t("applyAnswers.limitMinutes", "You've reached the drafting limit for now. Please try again in about {{minutes}} minutes.", { minutes });
  }
  if (status === 503 && code === "ai_unavailable") {
    return t("writingTools.answersAiUnavailable", "The AI service can't take requests right now. Please try again in a few minutes.");
  }
  if (status === 503) {
    return t("applyAnswers.unavailable", "Drafting is unavailable for a minute. Please try again shortly.");
  }
  return t("applyAnswers.failed", "Couldn't draft answers right now.");
}

/** A failed functions.invoke as status, body and Retry-After (the SDK puts the Response on error.context). */
async function readInvokeFailure(error: unknown): Promise<{ status?: number; body: Record<string, unknown> | null; retryAfter: number | null }> {
  const ctx = (error as { context?: Response } | null)?.context;
  if (!ctx || typeof ctx !== "object") return { body: null, retryAfter: null };
  let body: Record<string, unknown> | null = null;
  try { body = await ctx.clone().json(); } catch { body = null; }
  const ra = Number(ctx.headers?.get?.("retry-after"));
  return { status: ctx.status, body, retryAfter: Number.isFinite(ra) && ra > 0 ? ra : null };
}

/**
 * THE ANSWERS ALREADY DRAFTED FOR A JOB, KEPT WHILE THE PAGE IS OPEN (S12-052).
 *
 * The board's Prepare dialog unmounts this component on close and mounts it
 * with autoStart on every open, so each reopen drafted the same job again:
 * another generate-application-answers call, spending the person's daily
 * writing allowance on answers they already had. A draft is now kept here,
 * per job, for the same résumé, posting text and reader's language; a reopen
 * shows it, and "Draft again" asks for a new one. Memory only, never browser
 * storage: it goes with the page, and nothing résumé-derived outlives the tab.
 */
type KeptDraft = {
  resumeText: string;
  language: string;
  jobDescription: string;
  answers: DraftedAnswer[];
  inferred: boolean;
  skipped: Array<{ question: string; class: string }>;
  undrafted: string[];
  /** Questions in a chunk that failed: a draft again asks for them (S14X-119). */
  retryable: string[];
  requirements: string[];
};
const keptDrafts = new Map<string, KeptDraft>();
const KEPT_DRAFTS_MAX = 20;

/**
 * A DRAFT STILL BEING WRITTEN, KEPT WHILE IT RUNS (RC-S12-052). Closing
 * Prepare mid-draft and opening it again mounted a fresh panel that drafted
 * the same job a second time. A reopen with the same résumé, posting and
 * language now waits for the running draft and shows its answers.
 */
type RunningDraft = { resumeText: string; language: string; jobDescription: string; promise: Promise<KeptDraft | null> };
const runningDrafts = new Map<string, RunningDraft>();

function runningDraftFor(key: string, resumeText: string | null, language: string, jobDescription: string): RunningDraft | null {
  const run = runningDrafts.get(key);
  return run && resumeText && run.resumeText === resumeText && run.language === language && run.jobDescription === jobDescription ? run : null;
}

const draftKeyOf = (jobId: string | null | undefined, jobTitle: string, jobCompany: string) =>
  jobId ? `id:${jobId}` : `job:${jobTitle}\u0000${jobCompany}`;

function keptDraftFor(key: string, resumeText: string | null, language: string, jobDescription: string): KeptDraft | null {
  const kept = keptDrafts.get(key);
  return kept && resumeText && kept.resumeText === resumeText && kept.language === language && kept.jobDescription === jobDescription ? kept : null;
}

function keepDraft(key: string, draft: KeptDraft): void {
  keptDrafts.delete(key);
  keptDrafts.set(key, draft);
  while (keptDrafts.size > KEPT_DRAFTS_MAX) keptDrafts.delete(keptDrafts.keys().next().value as string);
}

/**
 * ANSWERS KEPT WITH THE JOB (acct round 1, 2026-12-24, T2). The co-pilot
 * drafts answers on a tracker row; they were memory only, so a reload lost
 * them and a redraft spent the writing allowance again. The co-pilot now
 * keeps them on the row's kit (user_applications.kit.answers), and they are
 * shown again on the next visit, with "Draft again" for new ones.
 */
export type SavedAnswers = {
  answers: DraftedAnswer[];
  inferred: boolean;
  skipped: Array<{ question: string; class: string }>;
  undrafted: string[];
  requirements: string[];
  language: string;
  savedAt: string;
  /** The résumé they were drafted from, by fingerprint (acct round 2): absent on answers saved before. */
  resumeFingerprint?: string;
};

/**
 * True when saved answers name the résumé they were drafted from and it is not
 * the one in use now: the panel says so beside Draft again (acct round 2).
 */
export function savedAnswersFromOlderResume(raw: unknown, resumeText: string | null | undefined): boolean {
  const fp = raw && typeof raw === "object" ? (raw as Partial<SavedAnswers>).resumeFingerprint : undefined;
  const text = (resumeText ?? "").trim();
  return typeof fp === "string" && !!fp && !!text && fp !== resumeFingerprint(text);
}

/** Saved answers as the panel shows them, or null when they can't be read. */
export function savedAnswersOf(raw: unknown): KeptDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<SavedAnswers>;
  if (!Array.isArray(r.answers)) return null;
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()) : []);
  const answers = r.answers.filter((a): a is DraftedAnswer => !!a && typeof a.question === "string" && typeof a.answer === "string");
  return {
    resumeText: "", language: typeof r.language === "string" ? r.language : "", jobDescription: "",
    answers,
    inferred: !!r.inferred,
    skipped: Array.isArray(r.skipped) ? r.skipped.filter((x) => x && typeof x.question === "string").map((x) => ({ question: x.question, class: String(x.class ?? "") })) : [],
    undrafted: strings(r.undrafted),
    retryable: [],
    requirements: strings(r.requirements),
  };
}

function toSavedAnswers(d: KeptDraft): SavedAnswers {
  return { answers: d.answers, inferred: d.inferred, skipped: d.skipped, undrafted: d.undrafted, requirements: d.requirements, language: d.language, savedAt: new Date().toISOString(), ...(d.resumeText.trim() ? { resumeFingerprint: resumeFingerprint(d.resumeText.trim()) } : {}) };
}

/** Forgets every kept draft (tests start from none). */
export function forgetKeptDrafts(): void {
  keptDrafts.clear();
  runningDrafts.clear();
}

export function ApplicationAnswers({
  resumeText,
  jobTitle,
  jobCompany,
  jobDescription,
  jobId,
  jobCategory,
  experienceBand,
  autoStart = false,
  saved,
  onAnswers,
}: {
  resumeText: string | null;
  jobTitle: string;
  jobCompany: string;
  jobDescription?: string | null;
  /** Board posting id (e.g. "greenhouse:stripe:123"). An id asksForRealQuestions
   *  accepts unlocks the posting's REAL questions; anything else falls back to
   *  JD-inference. */
  jobId?: string | null;
  /** Board category slug — steers role-aware drafting emphasis server-side. */
  jobCategory?: string | null;
  /** Board experience band — same purpose. */
  experienceBand?: string | null;
  /** Kick off drafting on mount (e.g. a board modal that opens straight into it). */
  autoStart?: boolean;
  /** Answers kept with this job (the tracker row's kit), shown until a new draft. */
  saved?: unknown;
  /** Told each new draft with answers in it, so the caller can keep it with the job. */
  onAnswers?: (answers: SavedAnswers) => void;
}) {
  const { t, i18n } = useTranslation();
  const draftKey = draftKeyOf(jobId, jobTitle, jobCompany);
  const [fromMemory] = useState(() => keptDraftFor(draftKey, resumeText, i18n.language, jobDescription ?? ""));
  const [kept] = useState(() => fromMemory ?? savedAnswersOf(saved));
  // Saved answers drafted from another résumé say so until a new draft (acct round 2).
  const [olderResume, setOlderResume] = useState(() => !fromMemory && savedAnswersFromOlderResume(saved, resumeText));
  const [loading, setLoading] = useState(false);
  const [answers, setAnswers] = useState<DraftedAnswer[] | null>(kept?.answers ?? null);
  const [inferred, setInferred] = useState(kept?.inferred ?? false);
  const [skipped, setSkipped] = useState<Array<{ question: string; class: string }>>(kept?.skipped ?? []);
  /** Questions past the drafting cap: named back for the person (S12-148). */
  const [undrafted, setUndrafted] = useState<string[]>(kept?.undrafted ?? []);
  /** Questions in a chunk that failed: a draft again asks for them (S14X-119). */
  const [retryable, setRetryable] = useState<string[]>(kept?.retryable ?? []);
  /** Waiting for a draft this job started before this panel opened (RC-S12-052). */
  const [joining, setJoining] = useState(false);
  /** Documents the real form demands (from the ATS form config) — shown as a
   *  pre-flight so the candidate has them ready before they start. */
  const [requirements, setRequirements] = useState<string[]>(kept?.requirements ?? []);
  const started = useRef(!!kept);

  const show = (next: KeptDraft) => {
    setAnswers(next.answers);
    setUndrafted(next.undrafted);
    setRetryable(next.retryable);
    setInferred(next.inferred);
    setSkipped(next.skipped);
    setRequirements(next.requirements);
  };

  /** One request for this job's answers: the draft, or null when it failed (and said so). */
  const requestDraft = async (askedWith: { resumeText: string; language: string; jobDescription: string }): Promise<KeptDraft | null> => {
    let formRequirements: string[] = requirements;
    try {
      // Where job-board reads the vendor's form we fetch the posting's REAL
      // application form (question labels, required flags, document demands)
      // and draft to those exact questions. Everywhere else, a stopped vendor
      // included, we pass no questions and the function infers likely ones
      // from the JD: job-board is asked nothing, so the vendor is sent nothing.
      let questions: Array<{ label: string; required?: boolean; type?: string }> | undefined;
      if (jobId && asksForRealQuestions(jobId)) {
        try {
          const { data: q } = await invokeJobBoard({
            body: { action: "application-questions", id: jobId },
          });
          const qd = q as { supported?: boolean; questions?: Array<{ label?: string; required?: boolean; type?: string }>; requirements?: string[] } | null;
          if (qd?.supported && Array.isArray(qd.questions) && qd.questions.length) {
            questions = qd.questions
              .filter((x): x is { label: string; required?: boolean; type?: string } => typeof x?.label === "string" && !!x.label.trim())
              // Live Recruitee labels arrive as HTML — `<p>` wrappers and `<a>`
              // tags around the very link the question asks you to read. Left
              // alone they render as tag soup in the kit.
              .map((x) => ({ label: stripLabelMarkup(x.label), required: x.required, type: x.type }))
              .filter((x) => x.label !== "");
          }
          if (qd?.supported && Array.isArray(qd.requirements) && qd.requirements.length) {
            formRequirements = qd.requirements.filter((r): r is string => typeof r === "string" && !!r.trim()).slice(0, 6);
            setRequirements(formRequirements);
          }
        } catch {
          // Real-questions fetch is best-effort; fall through to JD-inference.
        }
      }
      // The reader's language goes with the request (S12-026): answers follow
      // the posting's language, the notes the person reads follow this one.
      // A held board pass counts this caller by the pass (S14X-205).
      const { data, error } = await supabase.functions.invoke("generate-application-answers", {
        body: { resumeText, jobTitle, jobCompany, jobDescription, questions, jobCategory, experienceBand, language: askedWith.language, boardPass: heldBoardPass() ?? undefined },
      });
      if (error || !data) {
        const failure = await readInvokeFailure(error);
        toast.error(answersFailureMessage(failure.status, failure.body, failure.retryAfter, t as unknown as TFn, askedWith.language));
        return null;
      }
      const d = data as { answers?: DraftedAnswer[]; inferred?: boolean; skipped?: Array<{ question?: string; class?: string }>; undrafted?: unknown; retryable?: unknown };
      const labels = (v: unknown) => (Array.isArray(v) ? v.filter((q): q is string => typeof q === "string" && !!q.trim()) : []);
      const next: KeptDraft = {
        ...askedWith,
        answers: Array.isArray(d.answers) ? d.answers : [],
        undrafted: labels(d.undrafted),
        retryable: labels(d.retryable),
        inferred: !!d.inferred,
        skipped: Array.isArray(d.skipped)
          ? d.skipped
              .filter((s): s is { question: string; class?: string } => typeof s?.question === "string" && !!s.question.trim())
              .map((s) => ({ question: s.question, class: s.class ?? "" }))
          : [],
        requirements: formRequirements,
      };
      // A draft with questions still to retry is not kept: a reopen asks again.
      if (next.retryable.length === 0) keepDraft(draftKey, next);
      return next;
    } catch {
      toast.error(t("applyAnswers.failed", "Couldn't draft answers right now."));
      return null;
    }
  };

  const draft = async () => {
    if (loading || joining || !resumeText) return;
    setLoading(true);
    const askedWith = { resumeText, language: i18n.language, jobDescription: jobDescription ?? "" };
    const promise = requestDraft(askedWith);
    runningDrafts.set(draftKey, { ...askedWith, promise });
    try {
      const next = await promise;
      if (next) { show(next); setOlderResume(false); }
      if (next && next.answers.length > 0) onAnswers?.(toSavedAnswers(next));
    } finally {
      if (runningDrafts.get(draftKey)?.promise === promise) runningDrafts.delete(draftKey);
      setLoading(false);
    }
  };

  // Optional auto-start once a resume is available. The ref guard makes it fire
  // exactly once even as resumeText resolves.
  // A résumé that arrives after the mount finds a kept draft the same way.
  useEffect(() => {
    if (started.current || !resumeText || answers !== null) return;
    const found = keptDraftFor(draftKey, resumeText, i18n.language, jobDescription ?? "");
    if (found) {
      started.current = true;
      show(found);
      return;
    }
    // A draft this job started before the panel opened: wait for it, never ask twice.
    const running = runningDraftFor(draftKey, resumeText, i18n.language, jobDescription ?? "");
    if (running) {
      started.current = true;
      setJoining(true);
      void running.promise.then((next) => { if (next) show(next); }).finally(() => setJoining(false));
      return;
    }
    if (autoStart) {
      started.current = true;
      void draft();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, resumeText]);

  const draftAgain = (
    <button
      onClick={draft}
      disabled={loading}
      className="shrink-0 inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-60"
    >
      {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />} {t("applyAnswers.draftAgain", "Draft again")}
    </button>
  );

  const copyAll = () => {
    if (!answers) return;
    const text = answers
      .filter((a) => a.answer.trim())
      .map((a) => `Q: ${a.question}\nA: ${a.answer}`)
      .join("\n\n");
    if (text) navigator.clipboard?.writeText(text).then(() => toast.success(t("applyAnswers.copiedAll", "All answers copied")));
  };

  if (!resumeText) return null;

  if (answers === null) {
    return (
      <div className="mt-3 space-y-2">
        {/* The form's document demands render the moment the ATS form loads —
            while the answers are still drafting. */}
        {requirements.length > 0 && (
          <div className="rounded-lg border border-primary/25 bg-primary/5 p-2.5">
            <p className="inline-flex items-center gap-1 text-[11px] font-medium text-foreground">
              <ClipboardList className="w-3 h-3 shrink-0 text-primary" />
              {t("jobsPage.prepHaveReady", "Have these ready — this form asks for them")}
            </p>
            <ul className="mt-1 flex flex-wrap gap-1.5">
              {requirements.map((r, i) => (
                <li key={i} className="text-[11px] px-2 py-0.5 rounded-full bg-background border border-border text-muted-foreground">{r}</li>
              ))}
            </ul>
          </div>
        )}
        {joining ? (
          <p data-testid="answers-joined-draft" className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Loader2 className="w-3 h-3 animate-spin" /> {t("writingTools.answersJoined", "Still drafting the answers you started. They will appear here.")}
          </p>
        ) : (
          <button
            onClick={draft}
            disabled={loading}
            className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1.5 rounded-full border border-primary/40 text-primary hover:bg-primary/10 disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-3 h-3 animate-spin" /> : <MessageSquare className="w-3 h-3" />}
            {t("applyAnswers.draftButton", "Draft this application's questions")}
          </button>
        )}
      </div>
    );
  }

  if (answers.length === 0 && skipped.length === 0 && undrafted.length === 0 && retryable.length === 0) {
    return (
      <div className="mt-3 flex items-start justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">{t("applyAnswers.nothingDraftable", "No auto-draftable questions — the rest are yours to complete honestly.")}</p>
        {draftAgain}
      </div>
    );
  }

  const gaps = answers.filter((a) => !a.supported).length;
  // A letter, essay or résumé rewrite is handed back as its own kind (S14X-090).
  const writing = skipped.filter((s) => s.class === "writing");
  const yours = skipped.filter((s) => s.class !== "writing");

  return (
    <div className="mt-3 space-y-2">
      {requirements.length > 0 && (
        <div className="rounded-lg border border-primary/25 bg-primary/5 p-2.5">
          <p className="inline-flex items-center gap-1 text-[11px] font-medium text-foreground">
            <ClipboardList className="w-3 h-3 shrink-0 text-primary" />
            {t("jobsPage.prepHaveReady", "Have these ready — this form asks for them")}
          </p>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {requirements.map((r, i) => (
              <li key={i} className="text-[11px] px-2 py-0.5 rounded-full bg-background border border-border text-muted-foreground">{r}</li>
            ))}
          </ul>
        </div>
      )}
      {answers.length > 0 && (
        <>
          {/* The honesty guarantee, made visible: every answer is fact-checked
              against the résumé on the server (S12-062), and one that names
              anything the résumé does not state is flagged, never shipped as
              "supported". */}
          {gaps === 0 ? (
            <p className="inline-flex items-center gap-1 text-[11px] font-medium text-success">
              <ShieldCheck className="w-3 h-3 shrink-0" /> {t("applyAnswers.allGrounded", "Our check found no credential, degree, figure, employer or job title in these answers that your résumé does not show.")}
            </p>
          ) : (
            <p className="inline-flex items-start gap-1 text-[11px] font-medium text-warning">
              <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" /> {t("applyAnswers.someNeedInput", "{{gaps}} of {{total}} need your input — we flagged them instead of inventing anything.", { gaps, total: answers.length })}
            </p>
          )}
          {olderResume && (
            <p className="text-xs text-warning" data-answers-older-resume>
              {t("accountView.answersOlderResume", "Drafted from an earlier version of your résumé. Draft again to use the one you match with now.")}
            </p>
          )}
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] text-muted-foreground">
              {inferred
                ? t("applyAnswers.inferredIntro", "Likely questions for this role (we did not read this employer's form) — grounded in your résumé. Review before you paste.")
                : t("applyAnswers.realIntro", "This application's real questions, drafted from your résumé. Review before you paste.")}
            </p>
            <div className="shrink-0 flex flex-col items-end gap-1">
              <button
                onClick={copyAll}
                className="shrink-0 inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
              >
                <Copy className="w-3 h-3" /> {t("applyAnswers.copyAll", "Copy all")}
              </button>
              {draftAgain}
            </div>
          </div>
          {answers.map((a, i) => (
            <div key={i} className="rounded-lg border border-border/60 bg-background p-2.5">
              <div className="flex items-start gap-1.5">
                <p className="flex-1 text-[12px] font-medium text-foreground">{a.question}</p>
                <button
                  onClick={() => navigator.clipboard?.writeText(a.answer).then(() => toast.success(t("applyAnswers.copied", "Copied")))}
                  className="shrink-0 text-muted-foreground hover:text-foreground"
                  aria-label={t("applyAnswers.copyAnswer", "Copy answer")}
                >
                  <Copy className="w-3 h-3" />
                </button>
              </div>
              <p className="mt-1 text-[12px] text-muted-foreground whitespace-pre-wrap">{a.answer}</p>
              {!a.supported && (
                <p className="mt-1 inline-flex items-start gap-1 text-[11px] text-warning">
                  <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
                  {a.note || t("applyAnswers.addSpecifics", "Add specifics from your own experience — we won't invent them.")}
                </p>
              )}
            </div>
          ))}
        </>
      )}
      {undrafted.length > 0 && (
        <div className="rounded-lg border border-border/60 bg-muted/40 p-2.5" data-testid="answers-undrafted">
          <p className="text-[11px] font-medium text-foreground">{t("applyAnswers.undraftedTitle", "Not drafted — answer these yourself")}</p>
          <p className="text-[11px] text-muted-foreground">{t("applyAnswers.undraftedBody", "We draft a limited number of questions per application, and these were left for you.")}</p>
          <ul className="mt-1.5 space-y-0.5">
            {undrafted.map((q, i) => (
              <li key={i} className="text-[11px] text-muted-foreground">• {q}</li>
            ))}
          </ul>
        </div>
      )}
      {retryable.length > 0 && (
        <div className="rounded-lg border border-warning/40 bg-warning/5 p-2.5" data-testid="answers-retryable">
          <div className="flex items-start justify-between gap-2">
            <p className="text-[11px] font-medium text-foreground">{t("writingTools.answersRetryTitle", "We couldn't draft these just now")}</p>
            {answers.length === 0 && draftAgain}
          </div>
          <p className="text-[11px] text-muted-foreground">{t("writingTools.answersRetryBody", "Something went wrong while drafting them. Draft again to try these questions again.")}</p>
          <ul className="mt-1.5 space-y-0.5">
            {retryable.map((q, i) => (
              <li key={i} className="text-[11px] text-muted-foreground">• {q}</li>
            ))}
          </ul>
        </div>
      )}
      {writing.length > 0 && (
        <div className="rounded-lg border border-border/60 bg-muted/40 p-2.5" data-testid="answers-writing">
          <p className="text-[11px] font-medium text-foreground">{t("writingTools.answersWritingTitle", "Longer writing, not drafted here")}</p>
          <p className="text-[11px] text-muted-foreground">{t("writingTools.answersWritingBody", "These ask for a letter, an essay or a rewritten résumé, which this step doesn't write. Use the cover letter or tailored résumé tools, or write them yourself.")}</p>
          <ul className="mt-1.5 space-y-0.5">
            {writing.map((s, i) => (
              <li key={i} className="text-[11px] text-muted-foreground">• {s.question}</li>
            ))}
          </ul>
        </div>
      )}
      {yours.length > 0 && (
        <div className="rounded-lg border border-border/60 bg-muted/40 p-2.5">
          <p className="text-[11px] font-medium text-foreground">{t("applyAnswers.yoursTitle", "You'll answer these yourself")}</p>
          <p className="text-[11px] text-muted-foreground">{t("applyAnswers.yoursBody", "These look like questions about you — your identity, work authorization, salary or demographics — so we left them for you. The check reads the words and can miss a question about you, even a plainly worded one: read every answer before you send.")}</p>
          <ul className="mt-1.5 space-y-0.5">
            {yours.map((s, i) => (
              <li key={i} className="text-[11px] text-muted-foreground">• {s.question}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
