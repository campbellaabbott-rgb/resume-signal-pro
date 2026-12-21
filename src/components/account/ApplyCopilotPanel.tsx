// Apply co-pilot — batch application prep. The agent does the WORK (tailors a
// resume + cover letter to each saved posting, grounded against the user's
// real resume); the human stays in control of the SUBMIT (applies on the
// company's own site). No auto-submission — that would violate the ATS
// vendors' terms and hurt the candidate. Pro feature; per-item prep for
// everyone lives in ApplyKitPanel.
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { AlertTriangle, Sparkles, Loader2, ExternalLink, ChevronDown, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ApplicationAnswers } from "@/components/apply/ApplicationAnswers";
import { ApplyAssistantResults, type ApplyPackageData } from "@/components/ApplyAssistantResults";
import { CardErrorBoundary } from "@/components/CardErrorBoundary";
import { normalizeBuilderResume } from "@/types/resume-builder";
import { toast } from "sonner";
import { writingRefusalOf, writingRefusalText } from "@/lib/writing-refusal";

type TFn = (key: string, fallback: string, vars?: Record<string, unknown>) => string;

/**
 * A 429 that is not the writing allowance, worded by the server's code and
 * Retry-After (wave 4 round 2 review; S12-051 for the co-pilot): the model
 * spend gate's hour (Retry-After 3600) is not "try tomorrow", and a busy
 * service is not a spent limit. "Tomorrow" only when nothing says otherwise.
 */
export function copilotLimitText(body: Record<string, unknown> | null, retryAfterSeconds: number | null, t: TFn): string {
  const code = typeof body?.code === "string" ? body.code : typeof body?.error === "string" ? body.error : "";
  if (code === "rate_limited_global" || code === "rate_limited_network" || code === "model_busy" || code === "limiter_unavailable") {
    return t("accountPage.acBusy", "The AI service is busy — the ones prepped so far are saved. Try the rest in a few minutes.");
  }
  if (retryAfterSeconds && retryAfterSeconds > 0) {
    const minutes = Math.max(1, Math.round(retryAfterSeconds / 60));
    return minutes >= 120
      ? t("accountPage.acLimitHours", "Generation limit reached — the ones prepped so far are saved. Try the rest in about {{hours}} hours.", { hours: Math.round(minutes / 60) })
      : t("accountPage.acLimitMinutes", "Generation limit reached — the ones prepped so far are saved. Try the rest in about {{minutes}} minutes.", { minutes });
  }
  return t("accountPage.acDailyLimit", "Daily generation limit reached — the ones prepped so far are saved. Try the rest tomorrow.");
}

/** A failed invoke's body and Retry-After (the SDK puts the Response on error.context). */
async function limitTextOf(error: unknown, t: TFn): Promise<string> {
  const ctx = (error as { context?: Response } | null)?.context;
  let body: Record<string, unknown> | null = null;
  let retryAfter: number | null = null;
  try {
    const ra = Number(ctx?.headers?.get?.("retry-after"));
    retryAfter = Number.isFinite(ra) && ra > 0 ? ra : null;
    const copy = ctx && typeof ctx.clone === "function" ? ctx.clone() : ctx;
    const parsed = copy && typeof copy.json === "function" ? await copy.json() : null;
    body = parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : null;
  } catch {
    body = null;
  }
  return copilotLimitText(body, retryAfter, t);
}

/**
 * WHETHER A 402 IS A PURCHASE QUESTION (S13-084). generate-apply-package
 * answers 402 two ways: { requiresPurchase: true } when the caller has no
 * plan or kit purchase, and { retryable: false } when the AI gateway has run
 * out of credits. The panel told a paying member "Batch prep needs Pro" for
 * the second; only the first is that.
 */
export async function purchaseRequiredOf(error: unknown): Promise<boolean> {
  const ctx = (error as { context?: Response } | null)?.context;
  try {
    const copy = ctx && typeof ctx.clone === "function" ? ctx.clone() : ctx;
    const parsed = copy && typeof copy.json === "function" ? await copy.json() : null;
    return !!parsed && typeof parsed === "object" && (parsed as { requiresPurchase?: unknown }).requiresPurchase === true;
  } catch {
    return false;
  }
}

/**
 * AN AI OUTAGE, NOT A PURCHASE (S14X-109). The writers answer the AI
 * provider running out of credits as 503 { code: "ai_unavailable" } (older
 * builds sent a 402 without requiresPurchase); either way the batch stops and
 * says the service is down, never "needs Pro".
 */
export async function aiOutageOf(error: unknown): Promise<boolean> {
  const ctx = (error as { context?: Response } | null)?.context;
  const status = ctx?.status;
  if (status !== 402 && status !== 503) return false;
  try {
    const copy = ctx && typeof ctx.clone === "function" ? ctx.clone() : ctx;
    const parsed = copy && typeof copy.json === "function" ? await copy.json() : null;
    const b = (parsed && typeof parsed === "object" ? parsed : {}) as { code?: unknown; requiresPurchase?: unknown };
    return status === 503 ? b.code === "ai_unavailable" : b.requiresPurchase !== true;
  } catch {
    return false;
  }
}

export interface CopilotApp {
  id: string;
  company: string;
  role: string;
  job_posting?: string | null;
  apply_url?: string | null;
  status: string;
  scan_id?: string | null;
  fit_pct?: number | null;
  kit?: unknown;
  /** Board posting id (e.g. "greenhouse:stripe:123") — lets us fetch the REAL
   *  application questions for Greenhouse jobs instead of inferring them. */
  job_id?: string | null;
}

// Same qualitative buckets as the board: full JDs are keyword-dense, so a
// strong same-field resume covers ~20%+ of recognized terms. Show a word, not
// a raw percentage that reads as "bad" to a layperson.
function fitTier(pct: number | null | undefined): { key: string; label: string; cls: string } | null {
  if (typeof pct !== "number") return null;
  if (pct >= 20) return { key: "accountPage.acStrong", label: "Strong match", cls: "bg-success/10 text-success" };
  if (pct >= 10) return { key: "accountPage.acPossible", label: "Possible match", cls: "bg-warning/10 text-warning" };
  return { key: "accountPage.acStretch", label: "Stretch", cls: "bg-muted text-muted-foreground" };
}

const appsTable = () => (supabase as unknown as { from: (t: string) => any }).from("user_applications");

/** Saves a kit onto its row: false for an error, a row that did not change, or no answer. */
async function saveKit(appId: string, kit: Record<string, unknown>): Promise<boolean> {
  try {
    const { data, error } = await appsTable().update({ kit, kit_generated_at: new Date().toISOString() }).eq("id", appId).select("id");
    return !error && Array.isArray(data) && data.length > 0;
  } catch { return false; }
}

function toKit(raw: unknown): (ApplyPackageData & { coverLetter?: string }) | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!r.tailoredResume) return null;
  const jm = (r.jobMetadata ?? {}) as Record<string, unknown>;
  return {
    ...(r as unknown as ApplyPackageData),
    tailoredResume: normalizeBuilderResume(r.tailoredResume as Record<string, unknown>),
    // Defensive defaults: a truncated/legacy stored kit missing these would
    // otherwise crash ApplyAssistantResults (which reads jobMetadata.company
    // etc. directly). Belt-and-suspenders with the CardErrorBoundary below.
    jobMetadata: { company: String(jm.company ?? ""), roleTitle: String(jm.roleTitle ?? ""), applyMethodHint: String(jm.applyMethodHint ?? "") },
    skillGaps: Array.isArray(r.skillGaps) ? (r.skillGaps as string[]) : [],
    checklist: Array.isArray(r.checklist) ? (r.checklist as string[]) : [],
    coverLetter: typeof r.coverLetter === "string" ? r.coverLetter : undefined,
  };
}

// The agent's screening-answer step lives in the shared ApplicationAnswers
// component (also used by the live board). Here we feed it each saved app.

export function ApplyCopilotPanel({
  apps: savedApps,
  resumeFor,
  proActive,
  onKit,
  onStatus,
}: {
  apps: CopilotApp[];
  resumeFor: (app: CopilotApp) => string | null;
  proActive: boolean;
  onKit: (appId: string, kit: unknown) => void;
  onStatus: (appId: string, status: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; company: string } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  // A KIT THE DATABASE DID NOT TAKE (2026-12-21). The failed save was ignored:
  // the row read "Prepped" and the kit was gone on reload. It stays here, on
  // screen and marked not saved, until its save lands; only the save is tried
  // again, never the writing.
  const [unsaved, setUnsaved] = useState<Record<string, Record<string, unknown>>>({});
  const [savingKit, setSavingKit] = useState<string | null>(null);
  const hasUnsaved = Object.keys(unsaved).length > 0;
  useEffect(() => {
    if (!hasUnsaved) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsaved]);
  const apps = useMemo(() => savedApps.map((a) => (unsaved[a.id] ? { ...a, kit: unsaved[a.id] } : a)), [savedApps, unsaved]);
  const kitSaved = (id: string, kit: Record<string, unknown>) => {
    setUnsaved((prev) => { const { [id]: _saved, ...rest } = prev; return rest; });
    onKit(id, kit);
  };
  const retrySave = async (id: string) => {
    const kit = unsaved[id];
    if (!kit || savingKit) return;
    setSavingKit(id);
    const ok = await saveKit(id, kit);
    setSavingKit(null);
    if (!ok) { toast.error(t("accountView.kitStillNotSaved", "Still not saved. Copy what you need, then try again.")); return; }
    kitSaved(id, kit);
    toast.success(t("accountView.kitSaved", "Kit saved."));
  };

  // Ready to prep = still only saved, with a posting description and a resume to
  // tailor. A job already applied to needs no prepping (2026-12-21).
  const preppable = useMemo(
    () => apps.filter((a) => a.status === "saved" && (a.job_posting?.trim().length ?? 0) > 30 && (resumeFor(a)?.trim().length ?? 0) >= 50),
    [apps, resumeFor],
  );
  // Prep strongest fit first: if the daily generation limit cuts the batch
  // short, the best-matched jobs are the ones that got prepped, not whichever
  // happened to be saved first. Unknown fit sorts last (treated as -1).
  // A kit without its cover letter (a limit stopped it, or it was made
  // before the co-pilot wrote letters) is still owed one (S11-038).
  const missingLetter = (a: CopilotApp) => !!a.kit && !toKit(a.kit)?.coverLetter;
  const pending = preppable
    .filter((a) => !unsaved[a.id] && (!a.kit || missingLetter(a)))
    .sort((a, b) => (b.fit_pct ?? -1) - (a.fit_pct ?? -1));
  // A kit made earlier stays here to open whatever became of the job.
  const prepped = apps.filter((a) => a.kit);
  const total = new Set([...preppable, ...prepped].map((a) => a.id)).size;

  if (total === 0) return null;

  const prepAll = async () => {
    if (!proActive || busy) return;
    setBusy(true);
    let succeeded = 0; // kits that now carry their letter — not skips, refusals, or failures
    // A kit made and saved this run whose letter could not be written
    // (S13-084): progress, said as such, never "nothing new to prep".
    let savedWithoutLetter = 0;
    // A kit from an earlier run whose letter failed again (S14X-267): still
    // owed, and said so, never "couldn't be tailored".
    let lettersStillOwed = 0;
    // A refusal already told the member why the batch stopped.
    let told = false;
    let i = 0;
    for (const a of pending) {
      setProgress({ done: i, total: pending.length, company: a.company });
      i++;
      const resumeText = resumeFor(a);
      if (!resumeText) continue;
      let stop = false;
      try {
        // The tailored résumé, unless this job already has its kit.
        let kit = a.kit && typeof a.kit === "object" ? (a.kit as Record<string, unknown>) : null;
        const madeNow = !kit;
        if (!kit) {
          const { data, error } = await supabase.functions.invoke("generate-apply-package", {
            body: { resumeText, jobPostingText: a.job_posting, jobTitle: a.role, jobCompany: a.company },
          });
          if (error) {
            // On a non-2xx the SDK nulls `data` and puts the Response on
            // error.context — that's the only place the real status lives.
            const status = (error as { context?: { status?: number } })?.context?.status;
            if (status === 402 || (status === 503 && await aiOutageOf(error))) {
              told = true;
              toast.error(status === 402 && await purchaseRequiredOf(error)
                ? t("accountPage.acNeedsPro", "Batch prep needs Pro. Upgrade to prep applications in bulk.")
                : t("accountPage.acAiUnavailable", "The AI service can't take requests right now. What was prepped so far is saved; try the rest later."));
              break;
            }
            // The account's writing allowance (a day's or a month's), or an
            // ended session: said with when it comes back, and the batch stops.
            const refusal = await writingRefusalOf(error);
            if (refusal) { told = true; toast.error(writingRefusalText(refusal, (k, d, v) => t(k, d, v), i18n.language)); break; }
            if (status === 429) { told = true; toast.error(await limitTextOf(error, (k, d, v) => t(k, d, v))); break; }
            // A plan or limiter that could not be read (S14X-169): busy, try later.
            if (status === 503) { told = true; toast.error(copilotLimitText({ code: "limiter_unavailable" }, null, (k, d, v) => t(k, d, v))); break; }
            continue; // 422 grounding refusal or transient — skip this one, keep going
          }
          if (!(data as { success?: boolean } | null)?.success) continue;
          kit = data as Record<string, unknown>;
        }
        // THE COVER LETTER THE CO-PILOT PROMISES (S11-038). Every kit used to
        // come without one. It is written by generate-cover-letter, which
        // runs the figure check and the contact guard and counts the call
        // through its model spend gate (this account's own allowance).
        const { data: letterData, error: letterError } = await supabase.functions.invoke("generate-cover-letter", {
          body: { resumeText, jobDescription: a.job_posting, jobTitle: a.role, jobCompany: a.company, tone: "professional" },
        });
        const letter = !letterError ? (letterData as { data?: { coverLetter?: unknown } } | null)?.data?.coverLetter : null;
        const letterRefusal = letterError ? await writingRefusalOf(letterError) : null;
        if (letterRefusal) {
          toast.error(writingRefusalText(letterRefusal, (k, d, v) => t(k, d, v), i18n.language));
          stop = true;
          told = true;
        } else if (letterError && (letterError as { context?: { status?: number } })?.context?.status === 429) {
          toast.error(await limitTextOf(letterError, (k, d, v) => t(k, d, v)));
          stop = true;
          told = true;
        } else if (letterError && await aiOutageOf(letterError)) {
          // The letter writer's outage stops the batch as the kit's does (S14X-267).
          toast.error(t("accountPage.acAiUnavailable", "The AI service can't take requests right now. What was prepped so far is saved; try the rest later."));
          stop = true;
          told = true;
        }
        const full = typeof letter === "string" && letter.trim() ? { ...kit, coverLetter: letter } : kit;
        // Persist the kit so it survives reloads and never re-charges; one
        // without its letter is asked for the letter alone next time.
        if (!(await saveKit(a.id, full))) {
          // Kept on screen, said, and the batch stops: the next kit would be
          // written against a database that is not taking them.
          setUnsaved((prev) => ({ ...prev, [a.id]: full }));
          setOpenId(a.id);
          toast.error(t("accountView.kitNotSaved", "This kit isn't saved yet. Copy or download it now: it is lost if you leave this page."));
          told = true;
          break;
        }
        kitSaved(a.id, full);
        if (full !== kit) succeeded++;
        else if (madeNow) savedWithoutLetter++;
        else lettersStillOwed++;
      } catch {
        // network hiccup — leave it pending, next run picks it up
      }
      if (stop) break;
      await new Promise((r) => setTimeout(r, 900)); // gentle pacing
    }
    setProgress(null);
    setBusy(false);
    if (succeeded > 0) {
      toast.success(t("accountPage.acPreppedToast", "Prepped {{count}} applications — review and apply below.", { count: succeeded }));
    }
    if (savedWithoutLetter > 0) {
      toast(t("accountPage.acSavedNoLetter", "Tailored résumés saved: {{count}}. Their cover letters couldn't be written this time; run prep again to add them.", { count: savedWithoutLetter }));
    }
    if (lettersStillOwed > 0) {
      toast(t("writingTools.lettersStillOwed", "Cover letters still to write: {{count}}. Run prep again to add them.", { count: lettersStillOwed }));
    }
    if (succeeded === 0 && savedWithoutLetter === 0 && lettersStillOwed === 0 && !told) {
      toast(t("accountPage.acNothingNew", "Nothing new to prep — the saved postings couldn't be tailored (missing description or grounding check). Add a job posting and try again."));
    }
  };

  return (
    <div className="rounded-2xl border border-primary/25 bg-primary/5 p-5 mb-6">
      <div className="flex items-center gap-2 mb-1">
        <Sparkles className="w-4 h-4 text-primary" />
        <h2 className="font-semibold text-foreground text-sm">{t("accountPage.acTitle", "Application co-pilot")}</h2>
        <span className="ml-auto text-xs text-muted-foreground">{t("accountPage.acPreppedCount", "{{done}}/{{total}} prepped", { done: prepped.filter((a) => !unsaved[a.id]).length, total })}</span>
      </div>
      <p className="text-[11px] text-muted-foreground mb-3">
        {t("accountPage.acBlurb", "We tailor a resume + cover letter to each saved posting — grounded against your real resume, no invented facts. You review and apply on the company's own site.")}
      </p>

      {pending.length > 0 && (
        proActive ? (
          <button
            onClick={prepAll}
            disabled={busy}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 disabled:opacity-60 transition-colors"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {busy && progress
              ? t("accountPage.acPrepProgress", "Prepping {{i}} of {{total}} — {{company}}…", { i: progress.done + 1, total: progress.total, company: progress.company })
              : t("accountPage.acPrepAll", "Prep {{count}} tailored applications", { count: pending.length })}
          </button>
        ) : (
          <Link to="/pricing" className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-primary/40 text-primary text-sm font-semibold hover:bg-primary/10 transition-colors">
            <Sparkles className="w-4 h-4" />
            {t("accountPage.acGoPro", "Go Pro to batch-prep {{count}} saved jobs", { count: pending.length })}
          </Link>
        )
      )}

      {prepped.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {prepped.map((a) => {
            const kit = toKit(a.kit);
            const isOpen = openId === a.id;
            const tier = fitTier(a.fit_pct);
            return (
              <div key={a.id} className="border border-border/60 rounded-lg bg-card">
                <div className="flex items-center gap-2 px-3 py-2">
                  {unsaved[a.id]
                    ? <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0" />
                    : <CheckCircle2 className="w-3.5 h-3.5 text-success shrink-0" />}
                  <button onClick={() => setOpenId(isOpen ? null : a.id)} className="flex-1 min-w-0 text-left">
                    <span className="text-sm font-medium text-foreground truncate block">
                      {a.company}{a.role ? <span className="text-muted-foreground font-normal"> · {a.role}</span> : null}
                    </span>
                  </button>
                  {tier && (
                    <span className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${tier.cls}`} title={t("accountPage.acFitTitle", "{{pct}}% of the posting's recognized keywords are in your resume", { pct: a.fit_pct })}>
                      {t(tier.key, tier.label)}
                    </span>
                  )}
                  {a.apply_url && (
                    <a
                      href={a.apply_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => a.status === "saved" && onStatus(a.id, "applied")}
                      className="shrink-0 inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-full bg-primary text-primary-foreground font-semibold"
                    >
                      {t("accountPage.acApply", "Apply")} <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  <button onClick={() => setOpenId(isOpen ? null : a.id)} aria-label={t("accountPage.acToggleKit", "Toggle kit")} className="text-muted-foreground shrink-0">
                    <ChevronDown className={`w-4 h-4 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                  </button>
                </div>
                {unsaved[a.id] && (
                  <div className="mx-3 mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2" role="alert" data-kit-unsaved>
                    <p className="flex-1 min-w-[12rem] text-xs text-foreground">{t("accountView.kitNotSaved", "This kit isn't saved yet. Copy or download it now: it is lost if you leave this page.")}</p>
                    <button
                      type="button"
                      onClick={() => void retrySave(a.id)}
                      disabled={savingKit !== null || busy}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-60"
                    >
                      {savingKit === a.id && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                      {t("accountView.kitSaveAgain", "Try saving again")}
                    </button>
                  </div>
                )}
                {isOpen && kit && (
                  <div className="px-3 pb-3 pt-1 border-t border-border/50">
                    <CardErrorBoundary section="apply-kit">
                      <ApplyAssistantResults data={kit} coverLetter={kit.coverLetter} />
                    </CardErrorBoundary>
                    <CardErrorBoundary section="application-answers">
                      <ApplicationAnswers
                        resumeText={resumeFor(a)}
                        jobTitle={a.role}
                        jobCompany={a.company}
                        jobDescription={a.job_posting}
                        jobId={a.job_id}
                      />
                    </CardErrorBoundary>
                  </div>
                )}
                {isOpen && !kit && (
                  <p className="px-3 pb-3 text-[11px] text-muted-foreground">{t("accountPage.acKitUnreadable", "This kit couldn't be read — regenerate it from the tracker row below.")}</p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
