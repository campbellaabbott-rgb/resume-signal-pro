// Per-application apply kit, launched from the Account tracker. Pro members
// generate the kit their plan includes (the gated function accepts their
// JWT). The $7 Apply Assistant is retired (owner decision 2026-10-11) and the
// free preview that sold it is retired with it (NB-10), so a member without
// Pro is offered nothing here.
//
// THE KIT IS KEPT ON ITS ROW (acct round 1, 2026-12-24, T1/T5). It lived in
// this component's state only: a reload lost it, the button read "Generate
// kit" again and a second press spent another of the day's five. It is now
// saved to user_applications.kit the way the co-pilot saves its kits, and a
// kit already on the row (made here or by the co-pilot) is shown at once.
// Every refusal is said as what it is, never "Generation failed — try again".

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, FileText, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ApplyAssistantResults } from "@/components/ApplyAssistantResults";
import { CardErrorBoundary } from "@/components/CardErrorBoundary";
import { aiOutageOf, purchaseRequiredOf, saveKit, toKit } from "@/lib/account-kit";
import { PastePostingBox } from "@/components/account-tools/PastePostingBox";
import { toast } from "sonner";
import { writingRefusalOf, writingRefusalText } from "@/lib/writing-refusal";

type TFn = (key: string, fallback: string, vars?: Record<string, unknown>) => string;

interface ApplyKitPanelProps {
  jobPosting: string;
  resumeText: string;
  proActive: boolean;
  /** The tracker row the kit belongs to: with it the kit is saved and shown again. */
  appId?: string;
  /** The kit already on the row (user_applications.kit). */
  savedKit?: unknown;
  /** Told once a kit is saved on the row, so the page (and the co-pilot) see it. */
  onKit?: (appId: string, kit: Record<string, unknown>) => void;
  jobTitle?: string;
  jobCompany?: string;
  /** Saves a pasted posting on the row; offered when the row has none. */
  onPosting?: (text: string) => Promise<boolean>;
}

/**
 * What the row kit says for a refused generate-apply-package call that is not
 * the writing allowance (writingRefusalOf answers those). Never throws.
 */
export async function rowKitFailureText(error: unknown, t: TFn): Promise<string> {
  const ctx = (error as { context?: Response } | null)?.context;
  const status = ctx?.status;
  if (status === 402 || status === 503) {
    if (status === 402 && await purchaseRequiredOf(error)) return t("accountView.kitNeedsPro", "Application kits come with Pro, and Pro isn't active on this account right now.");
    if (await aiOutageOf(error)) return t("accountView.kitAiDown", "The AI service can't take requests right now. Try again later.");
    return t("accountView.kitBusy", "The AI service is busy. Try again in a few minutes.");
  }
  let body: Record<string, unknown> | null = null;
  try {
    const copy = ctx && typeof ctx.clone === "function" ? ctx.clone() : ctx;
    const parsed = copy && typeof copy.json === "function" ? await copy.json() : null;
    body = parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : null;
  } catch { body = null; }
  if (status === 422) return t("accountView.kitGroundingRefused", "We didn't deliver this kit: it kept adding details your résumé doesn't show. Try making it again.");
  if (status === 429) {
    const code = typeof body?.code === "string" ? body.code : typeof body?.error === "string" ? body.error : "";
    const ra = Number(ctx?.headers?.get?.("retry-after"));
    if (!/global|network|busy|limiter/.test(code) && Number.isFinite(ra) && ra > 0) {
      return t("accountView.kitTryInMinutes", "Too many requests just now. Try again in about {{minutes}} minutes.", { minutes: Math.max(1, Math.round(ra / 60)) });
    }
    return t("accountView.kitBusy", "The AI service is busy. Try again in a few minutes.");
  }
  return t("accountPage.akGenFailed", "Generation failed — try again.");
}

export function ApplyKitPanel({ jobPosting, resumeText, proActive, appId, savedKit, onKit, jobTitle, jobCompany, onPosting }: ApplyKitPanelProps) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  // A kit made here whose save the database did not take: kept on screen,
  // marked, and only the save is tried again (the co-pilot's rule).
  const [unsaved, setUnsaved] = useState<Record<string, unknown> | null>(null);
  // A kit made here with no row to save it to.
  const [local, setLocal] = useState<Record<string, unknown> | null>(null);
  const [savingAgain, setSavingAgain] = useState(false);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const shownRaw = unsaved ?? local ?? savedKit ?? null;
  const kit = toKit(shownRaw);

  const keep = async (raw: Record<string, unknown>) => {
    if (!appId) { setLocal(raw); return; }
    if (await saveKit(appId, raw)) {
      setUnsaved(null);
      onKit?.(appId, raw);
      return;
    }
    setUnsaved(raw);
    toast.error(t("accountView.kitNotSaved", "This kit isn't saved yet. Copy or download it now: it is lost if you leave this page."));
  };

  const retrySave = async () => {
    if (!unsaved || !appId || savingAgain) return;
    setSavingAgain(true);
    const ok = await saveKit(appId, unsaved);
    setSavingAgain(false);
    if (!ok) { toast.error(t("accountView.kitStillNotSaved", "Still not saved. Copy what you need, then try again.")); return; }
    const raw = unsaved;
    setUnsaved(null);
    onKit?.(appId, raw);
    toast.success(t("accountView.kitSaved", "Kit saved."));
  };

  const generateAsPro = async () => {
    if (generating) return;
    setGenerating(true);
    try {
      const { data, error } = await supabase.functions.invoke("generate-apply-package", {
        body: { resumeText, jobPostingText: jobPosting, ...(jobTitle ? { jobTitle } : {}), ...(jobCompany ? { jobCompany } : {}) },
      });
      if (error || !(data as { success?: boolean } | null)?.success) {
        // The account's writing allowance is used up, or the session ended:
        // said with when it comes back, never as a failure to retry now.
        const refusal = error ? await writingRefusalOf(error) : null;
        if (refusal) { toast.error(writingRefusalText(refusal, (k, d, v) => t(k, d, v), i18n.language)); return; }
        toast.error(error ? await rowKitFailureText(error, (k, d, v) => t(k, d, v)) : t("accountPage.akGenFailed", "Generation failed — try again."));
        return;
      }
      // A kit that held a cover letter or drafted answers before (the
      // co-pilot's) keeps them: they were written for this job, not this kit.
      const before = savedKit && typeof savedKit === "object" ? (savedKit as Record<string, unknown>) : null;
      const raw = {
        ...(data as Record<string, unknown>),
        ...(typeof before?.coverLetter === "string" ? { coverLetter: before.coverLetter } : {}),
        ...(before?.answers ? { answers: before.answers } : {}),
      };
      if (!toKit(raw)) { toast.error(t("accountPage.akGenFailed", "Generation failed — try again.")); return; }
      await keep(raw);
    } catch {
      toast.error(t("accountPage.akGenFailed", "Generation failed — try again."));
    } finally {
      setGenerating(false);
    }
  };

  const hasPosting = !!jobPosting && jobPosting.trim().length >= 30;
  if (!resumeText || resumeText.trim().length < 50) return null;
  // With no posting the button shows only where the posting can be pasted.
  if (!hasPosting && !onPosting) return null;
  // THE APPLY ASSISTANT IS RETIRED (owner decision 2026-10-11), and so is the
  // preview that sold it: a member without Pro is offered nothing here. Pro
  // members still generate the kit their plan includes.
  if (!proActive) return null;

  const generateButton = (label: string, again: boolean) => (
    <button
      onClick={generateAsPro}
      disabled={generating || !!unsaved}
      className={again
        ? "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-50"
        : "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold disabled:opacity-50"}
    >
      {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : again ? <RefreshCw className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
      {generating ? t("accountPage.akGenerating", "Tailoring your resume… (~30s)") : label}
    </button>
  );

  return (
    <div className="mt-2">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded-full border border-primary/40 text-primary hover:bg-primary/10 transition-colors"
      >
        <FileText className="w-3 h-3" />
        {kit && !unsaved ? t("accountView.kitOpen", "Your application kit for this job") : t("accountPage.akButton", "Application kit — tailored resume for this job")}
      </button>

      {open && (
        <div className="mt-3 pt-3 border-t border-border/50" data-row-kit>
          {!hasPosting ? (
            <PastePostingBox onSave={onPosting!} />
          ) : kit ? (
            <>
              {unsaved && (
                <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2" role="alert" data-kit-unsaved>
                  <AlertTriangle className="w-3.5 h-3.5 text-warning shrink-0" aria-hidden="true" />
                  <p className="flex-1 min-w-[12rem] text-xs text-foreground">{t("accountView.kitNotSaved", "This kit isn't saved yet. Copy or download it now: it is lost if you leave this page.")}</p>
                  <button
                    type="button"
                    onClick={() => void retrySave()}
                    disabled={savingAgain}
                    className="inline-flex min-h-9 coarse:min-h-11 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted disabled:opacity-60"
                  >
                    {savingAgain && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                    {t("accountView.kitSaveAgain", "Try saving again")}
                  </button>
                </div>
              )}
              <CardErrorBoundary section="row-apply-kit">
                <ApplyAssistantResults data={kit} coverLetter={kit.coverLetter} />
              </CardErrorBoundary>
              {!unsaved && <div className="mt-2">{generateButton(t("accountView.kitMakeAgain", "Make it again"), true)}</div>}
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              {shownRaw && <p className="w-full text-[11px] text-muted-foreground">{t("accountView.kitUnreadableHere", "The kit saved on this job couldn't be read. Make it again to replace it.")}</p>}
              {generateButton(t("accountPage.akGenerate", "Generate kit (included in Pro)"), false)}
              <span className="text-[11px] text-muted-foreground">
                {t("accountPage.akBlurb", "Tailored resume + gap list + checklist, fact-checked against your real resume.")}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
