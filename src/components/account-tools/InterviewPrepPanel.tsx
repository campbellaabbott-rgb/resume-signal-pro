/**
 * INTERVIEW PREP FOR A TRACKER ROW AT "INTERVIEWING" (account, 2026-12-19).
 *
 * Under the row, one button opens a prep sheet built from the posting text
 * saved on the row and the résumé matching uses (lib/interview-prep): the
 * posting's own must-haves and nice-to-haves, the résumé line that evidences
 * each (quoted as written) or a plain "not on your résumé yet", the board's
 * facts about the employer, and five questions drawn from the posting's own
 * requirements by fixed templates. The sheet copies as plain text and prints
 * as one page.
 *
 * READS. The employer facts come from the page's one set of tracker reads
 * (useTrackerIntel, handed in as `intel`): nothing about the employer is read
 * twice. On open, one application-fit call (deterministic, the account's
 * existing hourly allowance) names the posting's recognised terms; without
 * its answer the evidence is found by the requirement's own words. That
 * answer is kept for this tab per row and résumé. Nothing is written and
 * nothing is sent to the employer or anyone else.
 */
import { useEffect, useMemo, useState } from "react";
import { OPEN_PREP_EVENT, notesLine, prepAnchorId } from "@/lib/account-views";
import { useTranslation } from "react-i18next";
import { Activity, ClipboardCopy, GraduationCap, Loader2, Printer, Quote, CircleDashed } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { buildPrep, topicOf, type PrepItem, type PrepModel, type PrepQuestion } from "@/lib/interview-prep";
import { rowIntel, type IntelRow } from "@/lib/tracker-intel";
import { resumeFingerprint } from "@/lib/gap-report";
import { interviewLabel } from "@/lib/interview-time";
import { LayoffFilingChip } from "@/components/jobs/LayoffFilingLine";
import { ToolBoundary } from "@/components/account-tools/ToolBoundary";
import { PastePostingBox } from "@/components/account-tools/PastePostingBox";
import { ReadTimeout, readResumeRole, withTimeout } from "@/lib/market-sample";
import type { TrackerIntel } from "@/components/account/TrackerRowIntel";

/** interview_at is a day (stored at midnight UTC, printed as that day in every zone) or, since round 11, a day and a time (printed in the viewer's zone): lib/interview-time. */
const interviewDay = (iso: string, lng: string) => interviewLabel(iso, lng);

/** The years fit-terms reads off the résumé's own employment dates, per résumé, for this tab. */
const yearsCache = new Map<string, number | null>();

export interface PrepRow extends IntelRow {
  id: string;
  company: string;
  role?: string | null;
  interview_at?: string | null;
  /** The member's own notes on the row (U10): read-only here, the sheet's last section. */
  notes?: string | null;
}

export interface InterviewPrepPanelProps {
  app: PrepRow;
  /** The résumé matching uses (or the version sent with this application). */
  resumeText: string | null;
  /** The page's one set of employer reads (useTrackerIntel). */
  intel: TrackerIntel;
  /** Open on mount (e.g. when InterviewsHub jumps to the row). */
  defaultOpen?: boolean;
  /** Saves a pasted posting on the row (T3): offered where the sheet has none. */
  onPosting?: (text: string) => Promise<boolean>;
}

type Fit = { matched: string[]; missing: string[] };
const fitKey = (rowId: string, resume: string, posting: string) => `rb:prep-fit:${rowId}:${resumeFingerprint(resume)}:${resumeFingerprint(posting)}`;

function readFit(key: string): Fit | null {
  try {
    const raw = sessionStorage.getItem(key);
    const v = raw ? JSON.parse(raw) as Fit : null;
    return v && Array.isArray(v.matched) && Array.isArray(v.missing) ? v : null;
  } catch { return null; }
}

export type PrepFitAnswer = { fit: Fit } | { fail: "limit" | "timeout" | "failed" };

/**
 * application-fit's recognised terms for this posting and résumé, or why
 * not: its hourly allowance is spent (429, said and never retried by
 * itself), it took longer than READ_TIMEOUT_MS, or it did not answer.
 */
export async function fetchPrepFit(posting: string, resume: string, jobId?: string | null): Promise<PrepFitAnswer> {
  try {
    const { data, error } = await withTimeout(supabase.functions.invoke("application-fit", { body: { jobPosting: posting, resumeText: resume, ...(jobId ? { jobId } : {}) } }));
    const d = (data as { success?: boolean; data?: { matched?: unknown; missing?: unknown } } | null);
    if (error || !d?.success || !d.data) {
      const status = (error as { context?: { status?: unknown } } | null)?.context?.status;
      return { fail: status === 429 ? "limit" : "failed" };
    }
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
    return { fit: { matched: list(d.data.matched), missing: list(d.data.missing) } };
  } catch (e) {
    return { fail: e instanceof ReadTimeout ? "timeout" : "failed" };
  }
}

/**
 * THE RÉSUMÉ LINE TO ANSWER A QUESTION FROM (T14, acct round 9): the evidence
 * the sheet already found for the requirement the question is about, quoted
 * as written; for a gap, the line on that same requirement that comes
 * closest. Null for "why us", the years question, and a requirement the
 * résumé shows nothing for. No new read: the PrepItems already hold it.
 */
export function questionEvidence(q: PrepQuestion, m: Pick<PrepModel, "must" | "nice">): string | null {
  if (!q.topic || q.kind === "why" || q.kind === "years") return null;
  const topic = q.topic.toLowerCase();
  const items = q.kind === "nice" ? [...m.nice, ...m.must] : [...m.must, ...m.nice];
  const hit = items.find((it) => it.evidence && (q.kind === "gap"
    ? (it.missingTerms[0] ?? "").toLowerCase() === topic
    : topicOf(it).toLowerCase() === topic));
  return hit?.evidence ?? null;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** The panel inside its own error boundary: a throw shows "couldn't load — Try again", never a blank page. */
export function InterviewPrepPanel(props: InterviewPrepPanelProps) {
  return <ToolBoundary tool="interview-prep"><InterviewPrepBody {...props} /></ToolBoundary>;
}

function InterviewPrepBody({ app, resumeText, intel, defaultOpen = false, onPosting }: InterviewPrepPanelProps) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language;
  // Opened by the Interviews card: on arrival from #prep-<id>, or by its event when this view is already mounted.
  const [open, setOpen] = useState(() => defaultOpen || (typeof window !== "undefined" && window.location.hash === `#${prepAnchorId(app.id)}`));
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent<string>).detail === app.id) setOpen(true); };
    window.addEventListener(OPEN_PREP_EVENT, on);
    return () => window.removeEventListener(OPEN_PREP_EVENT, on);
  }, [app.id]);
  const posting = (app.job_posting ?? "").trim();
  const resume = (resumeText ?? "").trim();
  const canFit = posting.length >= 100 && resume.length >= 100;
  const key = canFit ? fitKey(app.id, resume, posting) : "";
  const [fit, setFit] = useState<Fit | null | undefined>(() => (key ? readFit(key) ?? undefined : null));
  const [fitFail, setFitFail] = useState<"limit" | "timeout" | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [copying, setCopying] = useState(false);
  // The résumé's years, from its employment dates (fit-terms, unmetered), so a
  // years question is asked only when the résumé shows fewer than the posting asks.
  const yearsKey = resume.length >= 100 ? resumeFingerprint(resume) : "";
  const [years, setYears] = useState<number | null | undefined>(() => (yearsKey && yearsCache.has(yearsKey) ? yearsCache.get(yearsKey) : undefined));
  useEffect(() => {
    if (!open || !yearsKey || !canFit || app.status !== "interviewing") return;
    if (yearsCache.has(yearsKey)) { setYears(yearsCache.get(yearsKey)); return; }
    let cancelled = false;
    void readResumeRole(resume).then((r) => {
      const y = typeof r.years === "number" ? r.years : null;
      yearsCache.set(yearsKey, y);
      if (!cancelled) setYears(y);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, yearsKey, app.status]);

  useEffect(() => {
    if (!canFit) { setFit(null); setFitFail(null); return; }
    if (!open || app.status !== "interviewing") return;
    const cached = readFit(key);
    if (cached) { setFit(cached); setFitFail(null); return; }
    // An answer for another row or résumé, an earlier attempt, or an unmounted panel is dropped.
    let cancelled = false;
    setFit(undefined);
    setFitFail(null);
    void fetchPrepFit(posting, resume, app.job_id).then((a) => {
      if (cancelled) return;
      if ("fit" in a) {
        setFit(a.fit);
        try { sessionStorage.setItem(key, JSON.stringify(a.fit)); } catch { /* private mode */ }
      } else {
        // The sheet still builds, from the requirements' own words.
        setFit(null);
        setFitFail(a.fail);
      }
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, key, app.status, attempt]);

  const model: PrepModel | null = useMemo(
    () => (open && posting && fit !== undefined ? buildPrep(posting, resume, fit, years ?? null) : null),
    [open, posting, resume, fit, years],
  );

  if (app.status !== "interviewing") return null;

  const info = rowIntel(app, intel.curveOf, (tok) => intel.growthOf(tok) ?? null, intel.verdict);
  const filing = info.token ? intel.layoffOf(info.token) : undefined;
  const title = app.role
    ? t("accountTools.prepTitle", "Interview prep: {{role}} at {{company}}", { role: app.role, company: app.company })
    : t("accountTools.prepTitleCompany", "Interview prep: {{company}}", { company: app.company });

  const questionText = (q: PrepQuestion) => {
    switch (q.kind) {
      case "evidence": return t("accountTools.prepQEvidence", "Tell me about a time you worked with {{topic}}. What did you do, and what was the result?", { topic: q.topic });
      case "gap": return t("accountTools.prepQGap", "This role asks for {{topic}}. How would you get up to speed, and what have you done that comes closest?", { topic: q.topic });
      case "depth": return t("accountTools.prepQDepth", "How have you used {{topic}}, and what would you do differently next time?", { topic: q.topic });
      case "nice": return t("accountTools.prepQNice", "The posting also mentions {{topic}}. What experience have you had with it?", { topic: q.topic });
      case "years": return t("accountTools.prepQYears", "The posting asks for {{n}}+ years. Which of your roles count, and what did you own in them?", { n: q.years });
      default: return t("accountTools.prepQWhy", "Why {{company}}, and why this role now?", { company: app.company });
    }
  };

  // The row's own notes (who the recruiter is, what was said), as typed.
  const myNotes = (app.notes ?? "").trim();
  /** The sheet as plain text: what Copy puts on the clipboard and Print lays out. */
  const sheetText = (m: PrepModel): string => {
    const out: string[] = [title];
    if (app.interview_at) out.push(t("accountTools.prepWhen", "Interview: {{when}}", { when: interviewDay(app.interview_at, lng) }));
    const section = (head: string, items: PrepItem[]) => {
      if (items.length === 0) return;
      out.push("", head);
      for (const it of items) {
        out.push(`- ${it.text}`);
        out.push(it.evidence
          ? `  ${t("accountTools.prepEvidence", "Your résumé:")} "${it.evidence}"`
          : `  ${t("accountTools.prepNoEvidence", "Not on your résumé yet. Prepare a real example, or say how you'd learn it.")}`);
      }
    };
    section(t("accountTools.prepMustTitle", "What they require"), m.must);
    section(t("accountTools.prepNiceTitle", "Nice to have"), m.nice);
    out.push("", t("accountTools.prepSignalTitle", "About the employer"));
    out.push(info.activelyHiring ? t("accountTools.prepHiring", "Actively hiring: more roles listed, or roles filled and staying down, on this employer's own job board.") : t("accountTools.prepNoSignal", "No hiring signal on record for this employer."));
    if (info.pay) out.push(t("accountTools.prepPay", "Pay stated in the posting: {{pay}}", { pay: info.pay }));
    out.push("", t("accountTools.prepQuestionsTitle", "Questions to expect"));
    m.questions.forEach((q, i) => {
      out.push(`${i + 1}. ${questionText(q)}`);
      const ev = questionEvidence(q, m);
      if (ev) out.push(`   ${t("accountTools.prepStartFrom", "Start from your résumé:")} "${ev}"`);
    });
    if (myNotes) out.push("", t("accountTools.prepNotesTitle", "Your notes"), myNotes);
    return out.join("\n");
  };

  const copy = async (m: PrepModel) => {
    if (copying) return;
    setCopying(true);
    try {
      if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
      await navigator.clipboard.writeText(sheetText(m));
      toast.success(t("accountTools.prepCopied", "Prep sheet copied."));
    } catch {
      toast.error(t("accountTools.prepCopyFailed", "Couldn't copy. Select the text and copy it."));
    } finally {
      setCopying(false);
    }
  };

  const print = (m: PrepModel) => {
    // A blocked pop-up still leaves the sheet on the clipboard.
    const w = window.open("", "_blank", "width=800,height=900");
    if (!w) { void copy(m); return; }
    const lines = sheetText(m).split("\n");
    w.document.write(`<!doctype html><html lang="${escapeHtml(lng)}"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>body{font:14px/1.45 system-ui,sans-serif;margin:24px;max-width:720px}h1{font-size:18px;margin:0 0 8px}pre{white-space:pre-wrap;font:inherit}@page{margin:16mm}</style></head><body><h1>${escapeHtml(lines[0])}</h1><pre>${escapeHtml(lines.slice(1).join("\n"))}</pre></body></html>`);
    w.document.close();
    w.focus();
    w.print();
  };

  const itemList = (head: string, items: PrepItem[], kind: "must" | "nice") => items.length === 0 ? null : (
    <div data-prep={kind}>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">{head}</h4>
      <ul className="space-y-2">
        {items.map((it) => (
          <li key={it.text} className="rounded-lg border border-border bg-background px-3 py-2" data-evidenced={it.evidence ? "yes" : "no"}>
            <p className="text-sm text-foreground">{it.text}</p>
            {it.evidence ? (
              <p className="mt-1 flex items-start gap-1.5 text-xs text-success">
                <Quote className="mt-0.5 w-3 h-3 shrink-0" />
                <span><span className="font-semibold">{t("accountTools.prepEvidence", "Your résumé:")}</span> <q className="text-foreground">{it.evidence}</q></span>
              </p>
            ) : resume ? (
              <p className="mt-1 flex items-start gap-1.5 text-xs text-warning">
                <CircleDashed className="mt-0.5 w-3 h-3 shrink-0" />
                <span>{t("accountTools.prepNoEvidence", "Not on your résumé yet. Prepare a real example, or say how you'd learn it.")}</span>
              </p>
            ) : null}
            {it.missingTerms.length > 0 && (
              <p className="mt-0.5 text-xs text-muted-foreground">{t("accountTools.prepMissingTerms", "Not named on your résumé: {{terms}}", { terms: it.missingTerms.join(", ") })}</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div className="mt-2 scroll-mt-28" data-testid="interview-prep" id={prepAnchorId(app.id)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex min-h-9 coarse:min-h-11 items-center gap-1.5 rounded-lg border border-primary/40 bg-card px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10"
      >
        <GraduationCap className="w-3.5 h-3.5" />
        {open ? t("accountTools.prepClose", "Hide interview prep") : t("accountTools.prepOpen", "Prepare for this interview")}
      </button>

      {open && (
        <section className="mt-2 rounded-xl border border-border bg-card p-3 sm:p-4" aria-label={title}>
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {app.interview_at && (
            <p className="text-xs text-muted-foreground">{t("accountTools.prepWhen", "Interview: {{when}}", { when: interviewDay(app.interview_at, lng) })}</p>
          )}
          {notesLine(myNotes) && (
            <p className="mt-1 text-xs text-muted-foreground break-words" data-prep-notes>
              <span className="font-semibold">{t("accountTools.prepNotesLine", "Your notes:")}</span> {notesLine(myNotes)}
            </p>
          )}

          {!posting ? (
            <div data-prep="no-posting">
              <p className="mt-2 text-sm text-muted-foreground">{t("accountTools.prepNoPosting", "Save the job posting on this application and we'll build your prep from its requirements.")}</p>
              {onPosting && <PastePostingBox onSave={onPosting} />}
            </div>
          ) : !model ? (
            <p role="status" className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />
              {t("accountTools.prepLoading", "Reading the posting…")}
            </p>
          ) : (
            <div className="mt-3 space-y-4">
              {fitFail && (
                <p className="text-xs text-warning" data-prep-fit={fitFail}>
                  {fitFail === "limit"
                    ? t("accountTools.prepFitLimit", "The hourly fit-check allowance is used up, so requirements are matched by their own words for now. It comes back within the hour.")
                    : t("accountTools.prepFitFailed", "We couldn't check the posting's terms just now, so requirements are matched by their own words.")}
                  {fitFail !== "limit" && (
                    <>{" "}<button type="button" onClick={() => setAttempt((n) => n + 1)} className="font-semibold text-primary hover:underline">{t("accountTools.prepRetry", "Try again")}</button></>
                  )}
                </p>
              )}
              {!resume && <p className="text-xs text-muted-foreground">{t("accountTools.prepNoResume", "Add your résumé to see which of these requirements it already shows.")}</p>}
              {model.source === "phrases" && <p className="text-xs text-muted-foreground">{t("accountTools.prepFromPhrases", "This posting has no requirements heading, so these are the lines whose own wording says required or preferred.")}</p>}
              {model.source === "none" && <p className="text-xs text-muted-foreground">{t("accountTools.prepNoneFound", "This posting doesn\'t list its requirements in a way we can read. Read the posting itself before the interview.")}</p>}
              {itemList(t("accountTools.prepMustTitle", "What they require"), model.must, "must")}
              {itemList(t("accountTools.prepNiceTitle", "Nice to have"), model.nice, "nice")}

              <div data-prep="employer">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">{t("accountTools.prepSignalTitle", "About the employer")}</h4>
                <div className="flex flex-col gap-1 text-xs">
                  {info.activelyHiring ? (
                    <span className="inline-flex items-center gap-1 font-medium text-success" data-prep-signal="hiring"><Activity className="w-3 h-3 shrink-0" />{t("accountTools.prepHiring", "Actively hiring: more roles listed, or roles filled and staying down, on this employer's own job board.")}</span>
                  ) : (
                    <span className="text-muted-foreground" data-prep-signal="none">{t("accountTools.prepNoSignal", "No hiring signal on record for this employer.")}</span>
                  )}
                  {filing && <span data-prep-signal="layoff"><LayoffFilingChip row={filing} /></span>}
                  {info.pay && <span className="text-foreground" data-prep-signal="pay">{t("accountTools.prepPay", "Pay stated in the posting: {{pay}}", { pay: info.pay })}</span>}
                </div>
              </div>

              {/* Hidden when the only question is "why us": every interview asks it, so it is no prep (ease audit 2026-12-19). */}
              {model.questions.some((q) => q.kind !== "why") && <div data-prep="questions">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-1.5">{t("accountTools.prepQuestionsTitle", "Questions to expect")}</h4>
                <ol className="list-decimal space-y-1.5 pl-5 text-sm text-foreground">
                  {model.questions.map((q, i) => {
                    const ev = questionEvidence(q, model);
                    return (
                      <li key={`${q.kind}-${i}`}>
                        {questionText(q)}
                        {ev && (
                          <span className="mt-0.5 flex items-start gap-1.5 text-xs text-muted-foreground" data-prep-start-from>
                            <Quote className="mt-0.5 w-3 h-3 shrink-0" />
                            <span><span className="font-semibold">{t("accountTools.prepStartFrom", "Start from your résumé:")}</span> <q className="text-foreground">{ev}</q></span>
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>}

              <div className="flex flex-col gap-2 sm:flex-row">
                <button type="button" onClick={() => void copy(model)} disabled={copying} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
                  <ClipboardCopy className="w-4 h-4" />{t("accountTools.prepCopy", "Copy prep sheet")}
                </button>
                <button type="button" onClick={() => print(model)} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted">
                  <Printer className="w-4 h-4" />{t("accountTools.prepPrint", "Print")}
                </button>
              </div>
              <p className="text-xs text-muted-foreground">{t("accountTools.prepPrivate", "Built from this application and your résumé. Nothing is sent to the employer or anyone else.")}</p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
