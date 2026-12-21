// Freelance Boost — guided flow that turns freelance/gig/side-hustle projects
// into a recruiter-grade experience section. Flow: intake (free, saved
// locally) → checkout → return with session_id → generate → results.
// Intake questions and formulas come from the launch-kit playbook; the
// structure decision happens server-side, deterministically.
//
// NO LONGER SOLD (owner decision 2026-10-17): Freelance Boost and Transition
// Pro were removed like the other cut products, and they are not part of
// Pro. The page says so, is not indexed, and offers no buy button; a past
// buyer's link (session_id) still opens the intake and generates what was
// bought, and a browser that bought here still sees how to open it.

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { parseFailureCopyFromError } from "@/lib/parse-failure-copy";
import { useSearchParams, Link } from "react-router-dom";
import { Briefcase, Plus, Trash2, Loader2, Check, Copy, ArrowRight, RotateCcw } from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { FREELANCE_PURCHASE_KEY } from "@/lib/purchase-proofs";
import { forgetStashedSessionFor, stashedSessionIdFor } from "@/lib/auth-fragment";

interface ProjectIntake {
  clientType: string; problem: string; deliverable: string; toolsSkills: string;
  outcome: string; duration: string; paymentBand: string; repeatOrReferral: string;
}
const emptyProject = (): ProjectIntake => ({ clientType: "", problem: "", deliverable: "", toolsSkills: "", outcome: "", duration: "", paymentBand: "", repeatOrReferral: "" });

interface BoostResult {
  structure: string; structureNote: string; header: string; scopeStatement: string;
  projects: Array<{ clientLabel: string; relevance: number; bullets: string[]; keywordsCovered: string[] }>;
  transitionParagraph: string; gapHandling: string;
  keywordCoverage: { covered: string[]; total: number } | null;
  // Transition Pro ($59) extras — absent on the base product
  transitionCoverLetter?: string;
  linkedinAbout?: string;
}

const DRAFT_KEY = "freelanceBoostIntake";
/**
 * THAT THIS BROWSER BOUGHT (sweep S8-016; wave 3 review). The purchase existed
 * only in the success URL: back on /freelance-boost without it, a $29 or $59
 * buyer was shown the buy buttons again. This keeps only the time of the
 * purchase, never its id: the id loads the buyer's result for anyone who has
 * it, so a stored one showed it to the next person on a shared browser. With
 * the mark and no link, the page offers no buy button and asks for the link
 * from the purchase email; the result loads only from that link.
 */
export const PURCHASE_KEY = FREELANCE_PURCHASE_KEY;
/** How long the mark keeps the buy buttons away. */
export const PURCHASE_MEMORY_MS = 7 * 86_400_000;
const readBoughtHere = (): boolean => {
  try {
    const at = Number((JSON.parse(localStorage.getItem(PURCHASE_KEY) ?? "null") as { at?: unknown } | null)?.at);
    const age = Date.now() - at;
    if (Number.isFinite(age) && age >= 0 && age < PURCHASE_MEMORY_MS) return true;
    localStorage.removeItem(PURCHASE_KEY);
  } catch {
    try { localStorage.removeItem(PURCHASE_KEY); } catch { /* storage blocked */ }
  }
  return false;
};

type Situation = "primary" | "alongside" | "returning";
type WorkMode = "freelance" | "fractional";
interface IntakeDraft {
  projects: ProjectIntake[];
  targetRole: string;
  jobPosting: string;
  employmentTimeline: string;
  situation: Situation;
  workMode: WorkMode;
}

/**
 * The saved intake, read ONCE, before anything can write over it.
 *
 * THE BUG THIS REPLACES (platform sweep L3-16). Restore, persist and generate
 * were three mount effects, run in that order. Restore only SCHEDULED its
 * setState calls; persist then wrote the initial EMPTY form over the saved
 * draft; generate read the now-empty draft and said "Your intake answers
 * weren't found on this device". The form below then showed only the two buy
 * buttons, so every Freelance Boost buyer paid, got nothing, and was walked
 * into paying again. Reading the draft in the state initialisers means the
 * first render already holds it, and nothing ever writes the empty form.
 * Guarded: localStorage access throws when site data is blocked.
 */
function readDraft(): Partial<IntakeDraft> | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    return d && typeof d === "object" ? d as Partial<IntakeDraft> : null;
  } catch {
    return null;
  }
}

const draftIsComplete = (d: Partial<IntakeDraft> | null): d is IntakeDraft =>
  !!d && Array.isArray(d.projects) && d.projects.some((p) => p?.deliverable?.trim()) && typeof d.targetRole === "string" && d.targetRole.trim().length > 0;

export default function FreelanceBoost() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const { toast } = useToast();

  const [saved] = useState(readDraft);
  const [projects, setProjects] = useState<ProjectIntake[]>(() =>
    Array.isArray(saved?.projects) && saved.projects.length ? saved.projects.map((p) => ({ ...emptyProject(), ...p })) : [emptyProject()]);
  const [targetRole, setTargetRole] = useState(() => saved?.targetRole ?? "");
  const [jobPosting, setJobPosting] = useState(() => saved?.jobPosting ?? "");
  const [employmentTimeline, setEmploymentTimeline] = useState(() => saved?.employmentTimeline ?? "");
  const [situation, setSituation] = useState<Situation>(() => saved?.situation ?? "alongside");
  // 'fractional' switches generation to executive-portfolio rules: umbrella
  // entry, per-engagement scope, P&L/headcount vocabulary — same product,
  // different translation.
  const [workMode, setWorkMode] = useState<WorkMode>(() => (saved?.workMode === "fractional" ? "fractional" : "freelance"));
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<BoostResult | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  // A purchase the generator refused for good (S13-048): refunded, or not a
  // paid Freelance Boost. Generate cannot change that, so neither the "your
  // purchase is safe, press Generate" line nor the already-paid box is shown.
  const [purchaseClosed, setPurchaseClosed] = useState(false);
  const [importText, setImportText] = useState("");
  const [importing, setImporting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  // Persist draft (the first run writes back exactly what was read).
  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ projects, targetRole, jobPosting, employmentTimeline, situation, workMode }));
    } catch { /* storage blocked: the form still works for this visit */ }
  }, [projects, targetRole, jobPosting, employmentTimeline, situation, workMode]);

  // Returned from checkout with a paid session (or a Pro grant) → the
  // purchase. This browser bought one before, without the link → no buy
  // buttons, and the link from the email to see it.
  // The first script in index.html moves session_id out of the address
  // before any analytics records it. THE STASHED ID IS HONOURED UNTIL ITS
  // PURCHASE IS DELIVERED (S13-082): a paid purchase with nothing generated
  // yet is found again by a reload, a tab restore, the app's own reload on a
  // failed chunk, or a later visit in the tab, so its buyer is never shown
  // the buy buttons. The stash keeps one id per path, so another payment
  // return in the tab (a $5 Full Analysis) does not evict it. Once the
  // section is on screen the stash forgets a Stripe purchase's id, and this
  // page keeps it only while it stays open (the stash used to keep it for
  // good, so every later visit to the page in the tab showed the old
  // purchase and never the buy buttons). A later visit after delivery is a
  // new visit: the "bought on this device" box, whose link from the
  // purchase email (stripe-webhook mails it) shows it again.
  // A PRO MEMBER'S GRANT (pro_<id>) IS KEPT after delivery, until the tab
  // closes: create-product-checkout minted it and mailed nothing, so no email
  // link could bring its section back. Nothing here starts a new purchase:
  // the product is no longer sold (the header above).
  const [stashedSession] = useState(() => stashedSessionIdFor("/freelance-boost", null).id);
  const urlSession = params.get("session_id") || stashedSession;
  const [boughtHere] = useState(readBoughtHere);
  const sessionId = urlSession;
  useEffect(() => {
    if (!urlSession) return;
    try { localStorage.setItem(PURCHASE_KEY, JSON.stringify({ at: Date.now() })); } catch { /* storage blocked: the link still works */ }
  }, [urlSession]);
  // DELIVERED: the section is on screen, so the stash lets a Stripe
  // purchase's id go (a stash holding another purchase's id keeps it). A
  // grant stays: no purchase email names it.
  useEffect(() => {
    if (result && sessionId && !sessionId.startsWith("pro_")) forgetStashedSessionFor("/freelance-boost", sessionId);
  }, [result, sessionId]);
  const generate = async (d: IntakeDraft) => {
    if (!sessionId) return;
    setGenerating(true);
    setGenError(null);
    try {
      const { data, error } = await supabase.functions.invoke("generate-freelance-boost", {
        body: {
          sessionId,
          projects: d.projects.filter((p: ProjectIntake) => p.deliverable.trim()),
          targetRole: d.targetRole,
          jobPosting: d.jobPosting || undefined,
          employmentTimeline: d.employmentTimeline || undefined,
          freelanceWasPrimary: d.situation === "primary",
          overlapsEmployment: d.situation === "alongside",
          returningToFullTime: d.situation === "returning",
          totalClientsOverall: d.projects.length,
          workMode: d.workMode === "fractional" ? "fractional" : "freelance",
        },
      });
      if (error || !data?.success) {
        // On a non-2xx the SDK puts the Response on error.context: the server's
        // own sentence ("Your purchase is safe — press Generate to try again")
        // is in its body, not in error.message.
        let message: string | undefined = data?.error;
        let refunded = false;
        const status = (error as { context?: Response } | null)?.context?.status;
        if (error) {
          try {
            const body = await (error as { context?: Response }).context?.json();
            message = message || body?.error;
            refunded = body?.refunded === true;
          } catch { /* no body */ }
        }
        // THE TWO ANSWERS GENERATE CANNOT CHANGE (S13-048): a refund, and a
        // link that holds no paid Freelance Boost. Said as they are, with no
        // "press Generate" and no already-paid box.
        // A Pro plan's included Boost (a pro_ link) and a checkout are refused
        // for different reasons (the fixer's review): the plan's grant when
        // the plan has ended, is in its trial, or the link predates grants
        // naming their account; a checkout when its payment has not completed
        // (a delayed bank payment still processing) or the link is not a
        // Boost's. The server's own sentence is shown when it says more than
        // "Payment required".
        if (status === 402) {
          setPurchaseClosed(true);
          const said = message && !/^payment required$/i.test(message.trim()) ? message.trim() : "";
          setGenError(refunded
            ? `${message || "This purchase was refunded, so it can no longer be delivered."} If you think this is a mistake, reply to your purchase email.`
            : sessionId.startsWith("pro_")
              ? `${said || "This Freelance Boost came with a Pro plan, and that plan can't open it right now."} If your plan is active, sign in with the account that holds it and open Freelance Boost again: a link made before an update opens that way. If the plan has ended or is still in its trial, this link no longer opens. Nothing was charged here.`
              : "This link doesn't hold a completed Freelance Boost payment, so there is nothing to generate yet, and nothing was charged here. A bank payment can take a few days to go through, and you'll get an email when it does. Otherwise, open the link in your purchase email, or reply to that email.");
          return;
        }
        // The request itself was incomplete: the answers above, not the purchase.
        if (status === 400) {
          setGenError("Some answers the section needs are missing. Add your target role and at least one project above, then generate again.");
          return;
        }
        throw new Error(message || "Generation failed");
      }
      setResult(data.data as BoostResult);
    } catch (e) {
      const m = e instanceof Error ? e.message : "Generation failed";
      setGenError(/purchase is safe/i.test(m) ? m : `${m} — your purchase is safe; press "Generate my section" below to try again.`);
    } finally {
      setGenerating(false);
    }
  };

  const autoRunRef = useRef(false);
  useEffect(() => {
    if (!sessionId || autoRunRef.current) return;
    autoRunRef.current = true;
    void (async () => {
      // ALREADY GENERATED UNDER THIS PURCHASE: the saved section, on any
      // device (the purchase email's button opens this link). It used to ask
      // a buyer on a new device for the intake again and generate a second
      // time (commercial-readiness 2026-10-08, item 3; sweep S8-016).
      try {
        const { data } = await supabase.functions.invoke("recover-purchase", { body: { sessionId } });
        const savedSection = data?.found
          ? (data.purchases as Array<{ productType?: string; generatedContent?: unknown }> | undefined)
              ?.find((p) => (p.productType === "freelance_boost" || p.productType === "freelance_transition_pro") && p.generatedContent)
              ?.generatedContent
          : null;
        if (savedSection) {
          setResult(savedSection as BoostResult);
          return;
        }
      } catch { /* no saved copy reachable: generate as before */ }
      if (draftIsComplete(saved)) {
        void generate(saved);
      } else {
        setGenError("Your intake answers weren't found on this device. Fill in the form below and press \"Generate my section\" — your purchase is saved to this link, and you won't be charged again.");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  const generateFromForm = () => {
    void generate({ projects, targetRole, jobPosting, employmentTimeline, situation, workMode });
  };

  // REGENERATE (S12-105): the page promised "we'll regenerate it free" and
  // offered no way to. The same purchase writes again from the answers on
  // this device; without them, the form opens to be filled in first.
  const regenerate = () => {
    const d = { projects, targetRole, jobPosting, employmentTimeline, situation, workMode };
    setResult(null);
    if (draftIsComplete(d)) {
      void generate(d);
    } else {
      setGenError(t("freelanceBoost.regenerateNeedsAnswers", "Your answers aren't on this device. Fill in the form below and press \"Generate my section\" — your purchase covers it."));
    }
  };

  const applyImport = (data: { projects: ProjectIntake[]; suggestedTargetRole: string; employmentTimeline: string; sourceGuess: string }) => {
    if (data.projects.length) {
      // Fill empty slots first, then append up to 5 total
      const existing = projects.filter(p => p.deliverable.trim());
      setProjects([...existing, ...data.projects].slice(0, 5).map(p => ({ ...emptyProject(), ...p })));
    }
    if (data.suggestedTargetRole && !targetRole.trim()) setTargetRole(data.suggestedTargetRole);
    if (data.employmentTimeline && !employmentTimeline.trim()) setEmploymentTimeline(data.employmentTimeline);
    toast({
      title: `Imported ${data.projects.length} project${data.projects.length === 1 ? "" : "s"}${data.sourceGuess !== "unknown" ? ` from your ${data.sourceGuess} profile` : ""}`,
      description: "Review each card — fill in outcomes and problems where the profile didn't say. Empty boxes mean we didn't guess.",
    });
    setImportOpen(false);
    setImportText("");
  };

  const runImport = async (text: string) => {
    setImporting(true);
    try {
      // The purchase this link holds: the importer runs only for a Freelance Boost buyer.
      const { data, error } = await supabase.functions.invoke("import-freelance-profile", { body: { profileText: text, sessionId } });
      if (error || !data?.success) {
        // A refusal's own sentence is in the answer's body; error.message is
        // always "Edge Function returned a non-2xx status code".
        const answer = (error as { context?: Response } | null)?.context;
        const body = typeof answer?.json === "function" ? await answer.json().catch(() => null) as { error?: string } | null : null;
        throw new Error(data?.error || body?.error || "Try pasting the text directly.");
      }
      if (!data.data.projects.length) {
        toast({ title: "Nothing importable found", description: "The text didn't contain recognizable projects — the manual form below works just as well.", variant: "destructive" });
        return;
      }
      applyImport(data.data);
    } catch (e) {
      toast({ title: "Import failed", description: e instanceof Error ? e.message : "Try pasting the text directly.", variant: "destructive" });
    } finally {
      setImporting(false);
    }
  };

  const importPdf = async (file: File | undefined | null) => {
    if (!file) return;
    setImporting(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const { data, error } = await supabase.functions.invoke("parse-pdf", { body: formData });
      const refused = error ? await parseFailureCopyFromError(t, error) : null;
      if (refused) {
        toast({ ...refused, variant: "destructive" });
        setImporting(false);
        return;
      }
      const text = (data as { text?: string })?.text;
      if (error || !text) throw new Error("Couldn't read that PDF — try pasting the text instead.");
      await runImport(text);
    } catch (e) {
      toast({ title: "Import failed", description: e instanceof Error ? e.message : "Try pasting the text directly.", variant: "destructive" });
      setImporting(false);
    }
  };

  const intakeComplete = targetRole.trim().length > 1 && projects.some(p => p.deliverable.trim() && p.clientType.trim());

  const copySection = () => {
    if (!result) return;
    const text = [
      `${result.header}`,
      result.scopeStatement,
      ...(result.projects ?? []).flatMap(p => (p.bullets ?? []).map(b => `• ${b}`)),
    ].filter(Boolean).join("\n");
    navigator.clipboard.writeText(text);
    toast({ title: "Copied", description: "Experience section copied — paste it into your resume." });
  };

  const field = (label: string, value: string, set: (v: string) => void, placeholder: string, textarea = false) => (
    <label className="block">
      <span className="text-xs font-medium text-foreground">{label}</span>
      {textarea
        ? <Textarea value={value} onChange={e => set(e.target.value)} placeholder={placeholder} className="mt-1 min-h-[60px] text-sm" />
        : <Input value={value} onChange={e => set(e.target.value)} placeholder={placeholder} className="mt-1 text-sm" />}
    </label>
  );

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title={t("freelanceBoost.noLongerSoldTitle", "Freelance Boost is no longer sold")}
        description={t("freelanceBoost.noLongerSoldMeta", "Freelance Boost and Transition Pro are no longer sold. If you bought one, the link in your purchase email keeps working.")}
        path="/freelance-boost"
        noIndex
      />
      <Header />
      <main className="pt-20 pb-20">
        <div className="container max-w-3xl">
          <div className="text-center mb-10">
            <h1 className="text-3xl md:text-4xl font-bold mb-3">Your freelance work counts.<br />Make recruiters see it.</h1>
            <p className="text-muted-foreground max-w-xl mx-auto">
              Freelance Boost turns your projects, contracts, and side hustles into recruiter-grade resume experience —
              built for career changers who've already done the work, just not the job title.
            </p>
            <p className="text-sm text-muted-foreground max-w-xl mx-auto mt-2">
              Also built for <span className="text-foreground font-medium">fractional and interim leaders</span> — concurrent
              engagements framed as the portfolio they are, never as job-hopping.
            </p>
          </div>

          {/* NO LONGER SOLD: said to everyone who arrives without a purchase link. */}
          {!sessionId && (
            <div role="note" data-no-longer-sold className="rounded-2xl border border-border bg-muted/40 p-5 mb-8 text-center">
              <p className="font-semibold text-foreground mb-1">{t("freelanceBoost.noLongerSoldTitle", "Freelance Boost is no longer sold")}</p>
              <p className="text-sm text-muted-foreground max-w-xl mx-auto">
                {t("freelanceBoost.noLongerSoldBody", "Freelance Boost and Transition Pro are no longer sold, and they are not part of Pro. If you bought one, open the link in your purchase email: it keeps working. A free account now writes a tailored résumé, cover letter and interview prep for a job each day.")}
              </p>
              <Link to="/pricing" className="inline-block mt-3 text-sm text-primary hover:underline">{t("freelanceBoost.seePricing", "See what is on sale")}</Link>
            </div>
          )}

          {/* Results */}
          {generating && (
            <div className="rounded-2xl border border-border bg-card p-10 text-center mb-8">
              <Loader2 className="w-6 h-6 animate-spin text-primary mx-auto mb-3" />
              <p className="text-sm text-foreground font-medium">Translating your projects into {targetRole || "your target field"}'s language…</p>
              <p className="text-xs text-muted-foreground mt-1">Structure, bullets, keywords — about 15 seconds.</p>
            </div>
          )}
          {genError && (
            <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 mb-8">
              <p className="text-sm text-foreground">{genError}</p>
            </div>
          )}
          {result && (
            <div className="rounded-2xl border-2 border-primary/40 bg-card p-6 mb-10">
              <div className="flex items-center justify-between gap-2 mb-1">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Your experience section</p>
                <Button size="sm" variant="outline" onClick={copySection} className="gap-1.5"><Copy className="w-3.5 h-3.5" />Copy</Button>
              </div>
              <p className="text-xs text-muted-foreground mb-4">{result.structureNote}</p>
              <div className="bg-white text-neutral-900 rounded-lg p-6 font-serif text-sm leading-relaxed">
                <p className="font-bold">{result.header}</p>
                {result.scopeStatement && <p className="italic text-neutral-600 text-[13px] mt-0.5">{result.scopeStatement}</p>}
                <ul className="list-disc ml-4 mt-2 space-y-1">
                  {(result.projects ?? []).flatMap((p, i) => (p.bullets ?? []).map((b, j) => <li key={`${i}-${j}`}>{b}</li>))}
                </ul>
              </div>
              {result.keywordCoverage && result.keywordCoverage.total > 0 && (
                <p className="text-xs text-muted-foreground mt-3">
                  <span className="font-semibold text-foreground">Posting keywords covered ({result.keywordCoverage.total}):</span>{" "}
                  {result.keywordCoverage.covered.join(", ")} — each verified to appear in the posting you provided.
                </p>
              )}
              {result.gapHandling && <p className="text-xs text-muted-foreground mt-2"><span className="font-semibold text-foreground">Dates & overlap:</span> {result.gapHandling}</p>}
              {result.transitionParagraph && (
                <div className="mt-4 rounded-lg border border-border p-3">
                  <p className="text-xs font-semibold text-foreground mb-1">Cover-letter transition paragraph</p>
                  <p className="text-xs text-muted-foreground">{result.transitionParagraph}</p>
                </div>
              )}
              {result.transitionCoverLetter && (
                <div className="mt-4 rounded-lg border border-primary/30 bg-primary/5 p-3">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <p className="text-xs font-semibold text-foreground">Complete transition cover letter <span className="text-primary">(Transition Pro)</span></p>
                    <Button size="sm" variant="ghost" className="h-6 text-xs" onClick={() => navigator.clipboard?.writeText(result.transitionCoverLetter!)}>Copy</Button>
                  </div>
                  <p className="text-xs text-muted-foreground whitespace-pre-line">{result.transitionCoverLetter}</p>
                </div>
              )}
              {result.linkedinAbout && (
                <div className="mt-4 rounded-lg border border-primary/30 bg-primary/5 p-3">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <p className="text-xs font-semibold text-foreground">LinkedIn About section <span className="text-primary">(Transition Pro)</span></p>
                    <Button size="sm" variant="ghost" className="h-6 text-xs" onClick={() => navigator.clipboard?.writeText(result.linkedinAbout!)}>Copy</Button>
                  </div>
                  <p className="text-xs text-muted-foreground whitespace-pre-line">{result.linkedinAbout}</p>
                </div>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    // Hand the generated section to the builder: consolidated
                    // structures become one entry; projects_section becomes
                    // one entry per project. Appended to any existing draft.
                    try {
                      sessionStorage.setItem("rb_boost_insert", JSON.stringify({
                        header: result.header,
                        structure: result.structure,
                        scopeStatement: result.scopeStatement,
                        projects: (result.projects ?? []).map(p => ({ clientLabel: p.clientLabel, bullets: p.bullets })),
                      }));
                    } catch { /* session unavailable — button still navigates */ }
                    window.location.href = "/builder";
                  }}
                >
                  Insert into my resume (builder) <ArrowRight className="w-3.5 h-3.5 ml-1" />
                </Button>
                <Button size="sm" variant="outline" asChild><Link to="/resume-checker?utm_source=freelance_boost">Scan the result free <ArrowRight className="w-3.5 h-3.5 ml-1" /></Link></Button>
                {sessionId && (
                  <Button size="sm" variant="outline" onClick={regenerate} disabled={generating} className="gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5" />
                    {t("freelanceBoost.regenerate", "Regenerate")}
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Intake: only for a purchase (its link, or the browser that bought it). */}
          {!result && !generating && (sessionId || boughtHere) && (
            <>
              {/* Profile import — paste-your-own-data, deliberately not a fake
                  "Connect Upwork" integration (no platform offers profile APIs).
                  The importer reads the purchase this link holds (M-S14-058),
                  so it is offered only beside one; a browser that bought here
                  without the link fills the cards in by hand. */}
              {sessionId && (
              <div className="rounded-2xl border border-primary/25 bg-primary/5 p-5 mb-6">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-foreground text-sm">Start faster: import from your profile</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Copy your Upwork, Fiverr, or portfolio profile text (or upload LinkedIn's "Save to PDF") — we'll pre-fill the project cards for you to review.
                    </p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setImportOpen(!importOpen)}>
                    {importOpen ? "Close" : "Import"}
                  </Button>
                </div>
                {importOpen && (
                  <div className="mt-3 space-y-2">
                    <Textarea
                      value={importText}
                      onChange={e => setImportText(e.target.value)}
                      placeholder="Paste your full profile text here — gigs, portfolio items, reviews, everything…"
                      className="min-h-[120px] text-sm"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" onClick={() => runImport(importText)} disabled={importing || importText.trim().length < 80} className="gap-1.5">
                        {importing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                        Extract projects
                      </Button>
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border text-xs cursor-pointer hover:border-primary/40 transition-colors">
                        or upload profile PDF
                        <input type="file" accept=".pdf,application/pdf" className="sr-only" onChange={e => { importPdf(e.target.files?.[0]); e.target.value = ""; }} />
                      </label>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Only what's in your text gets used — fields your profile doesn't answer stay empty for you to fill. Nothing is fetched from any platform.
                    </p>
                  </div>
                )}
              </div>
              )}

              <div className="rounded-2xl border border-border bg-card p-5 mb-6">
                <h2 className="font-semibold text-foreground mb-3">1. Your target</h2>
                <div className="space-y-3">
                  {field("Target role or field", targetRole, setTargetRole, "e.g. UX Designer, Staff Accountant, Marketing Manager")}
                  {field("Job posting (optional — makes keywords exact)", jobPosting, setJobPosting, "Paste the posting you're aiming at", true)}
                  {field("Employment timeline (for honest date/overlap handling)", employmentTimeline, setEmploymentTimeline, "e.g. Marketing Coordinator at BrandCo 2021–present; freelancing nights/weekends since 2023", true)}
                  <div>
                    <span className="text-xs font-medium text-foreground">Which fits best?</span>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {([["alongside", "Freelancing alongside a job"], ["primary", "Freelance is my main work"], ["returning", "Freelancer returning to full-time"]] as const).map(([id, label]) => (
                        <button key={id} onClick={() => setSituation(id)} className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${situation === id ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/40"}`}>{label}</button>
                      ))}
                    </div>
                    <p className="text-xs font-semibold text-foreground mt-3 mb-1">What kind of independent work?</p>
                    <div className="flex flex-wrap gap-1.5">
                      {([["freelance", "Freelance / gigs / projects"], ["fractional", "Fractional or interim leadership"]] as const).map(([id, label]) => (
                        <button key={id} onClick={() => setWorkMode(id)} className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${workMode === id ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/40"}`}>{label}</button>
                      ))}
                    </div>
                    {workMode === "fractional" && (
                      <p className="text-[11px] text-muted-foreground mt-1.5">
                        Fractional mode writes an executive portfolio: umbrella entry, per-engagement scope (P&L, budget, headcount),
                        and concurrent engagements framed as the portfolio they are — never as job-hopping.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-card p-5 mb-6">
                <div className="flex items-center justify-between mb-1">
                  <h2 className="font-semibold text-foreground">2. Your projects <span className="text-xs text-muted-foreground font-normal">(up to 5 — no resume needed)</span></h2>
                  {projects.length < 5 && (
                    <Button size="sm" variant="outline" onClick={() => setProjects([...projects, emptyProject()])} className="gap-1"><Plus className="w-3.5 h-3.5" />Add project</Button>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mb-4">Every question is answerable even if you think your work "doesn't count." It counts.</p>
                <div className="space-y-6">
                  {projects.map((p, i) => {
                    const set = (k: keyof ProjectIntake) => (v: string) => setProjects(projects.map((pp, j) => j === i ? { ...pp, [k]: v } : pp));
                    return (
                      <div key={i} className="rounded-xl border border-border/60 p-4">
                        <div className="flex items-center justify-between mb-3">
                          <p className="text-xs font-semibold text-foreground flex items-center gap-1.5"><Briefcase className="w-3.5 h-3.5 text-primary" />Project {i + 1}</p>
                          {projects.length > 1 && (
                            <button onClick={() => setProjects(projects.filter((_, j) => j !== i))} aria-label="Remove project" className="text-muted-foreground/50 hover:text-destructive"><Trash2 className="w-3.5 h-3.5" /></button>
                          )}
                        </div>
                        <div className="grid sm:grid-cols-2 gap-3">
                          {field("Who was it for? (industry + size is enough)", p.clientType, set("clientType"), 'e.g. "a 10-person dental practice"')}
                          {field("What problem did they have before you?", p.problem, set("problem"), "No website; bookings were phone-only")}
                          {field("What exactly did you deliver?", p.deliverable, set("deliverable"), "Site, campaign, analysis, app, content, bookkeeping…")}
                          {field("Tools, skills, or methods used", p.toolsSkills, set("toolsSkills"), "Figma, Webflow, client interviews")}
                          {field("What changed because of your work?", p.outcome, set("outcome"), "Numbers if known; else faster/cheaper/more customers")}
                          {field("How long did it take, and when?", p.duration, set("duration"), "3 weeks, spring 2025")}
                          {field("Roughly paid? (framing only, never displayed)", p.paymentBand, set("paymentBand"), "$500–1k / $1–5k / unpaid")}
                          {field("Did they come back, refer you, or say anything quotable?", p.repeatOrReferral, set("repeatOrReferral"), "Retained for 2 more projects")}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Proof before purchase: what the transformation actually looks
                  like. Clearly labeled illustrative — the formula shown is the
                  real one the engine applies, but this is not a customer's data. */}
              <div className="rounded-2xl border border-border bg-card p-5 mb-6">
                <p className="text-sm font-semibold text-foreground mb-3">What the transformation looks like</p>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-destructive mb-1.5">What freelancers write</p>
                    <p className="text-xs text-muted-foreground italic">"Made websites for various small businesses. Did some Shopify stores and helped with their online marketing."</p>
                  </div>
                  <div className="rounded-xl border border-success/30 bg-success/5 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-success mb-1.5">What recruiters read</p>
                    <ul className="space-y-1.5">
                      <li className="text-xs text-foreground">• Designed and shipped 9 responsive Shopify storefronts for retail and service clients over 14 months</li>
                      <li className="text-xs text-foreground">• Rebuilt a bakery chain's e-commerce checkout, replacing a manual phone-order process</li>
                      <li className="text-xs text-foreground">• Retained by 4 clients for follow-on marketing engagements</li>
                    </ul>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground mt-3">
                  Illustrative example. Every bullet follows the same formula — target-field verb + deliverable + scope + outcome —
                  but yours are built <span className="text-foreground font-medium">only from your real intake answers</span>. If you give us no
                  metric, we don't invent one; an honest bullet beats a fabricated one, always.
                </p>
              </div>

              {sessionId && purchaseClosed ? null : sessionId ? (
                // ALREADY PAID: this link carries the purchase, so the only
                // action offered is generating it -- never the buy buttons,
                // whose click would charge the buyer a second time.
                <div className="rounded-2xl border-2 border-primary bg-card p-6 text-center">
                  <p className="font-semibold text-foreground mb-1">3. Generate your experience section — already paid</p>
                  <p className="text-xs text-muted-foreground mb-4 max-w-md mx-auto">
                    Your purchase is saved to this link. Check your answers above, then generate. You won't be charged again.
                  </p>
                  <Button onClick={generateFromForm} disabled={generating || !intakeComplete} className="gap-1.5">
                    {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    Generate my section (already paid)
                  </Button>
                  {!intakeComplete && (
                    <p className="text-[11px] text-muted-foreground mt-2">Add your target role and at least one project (who it was for + what you delivered).</p>
                  )}
                </div>
              ) : boughtHere ? (
                // BOUGHT ON THIS DEVICE, NO LINK: the result loads only from
                // the purchase email's link, never for whoever opens the page.
                <div className="rounded-2xl border-2 border-primary bg-card p-6 text-center">
                  <p className="font-semibold text-foreground mb-1">{t("freelanceBoost.boughtHereTitle")}</p>
                  <p className="text-xs text-muted-foreground max-w-md mx-auto">{t("freelanceBoost.openYourLink")}</p>
                </div>
              ) : null}
            </>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
