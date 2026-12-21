import { useEffect, useState, useRef } from "react";
import { useSearchParams, Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { 
  CheckCircle2, 
  Loader2, 
  AlertCircle, 
  Check, 
  Sparkles,
  FileText,
  ArrowRight,
  Download,
  Home,
  Printer,
  Trash2,
  Mail,
  Monitor,
  AlertTriangle,
  RefreshCw,
  Link2
} from "lucide-react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { SEO } from "@/components/seo/SEO";
import { AnalysisResults, type AnalysisData } from "@/components/AnalysisResults";
import { ResumeRecovery } from "@/components/ResumeRecovery";
import { SmartProductRecommendations } from "@/components/SmartProductRecommendations";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  getResumeData, 
  removeResumeData, 
  cleanupExpiredResumeData,
  clearAllResumeData
} from "@/hooks/use-resume-storage";
import { clearLocalResumeCopies } from "@/lib/local-resume-copies";
import { useABConversion } from "@/hooks/use-ab-test";
import { useConversionTracking } from "@/hooks/use-conversion-tracking";
import { useFunnelTracking } from "@/hooks/use-funnel-tracking";
import { usePersonalization } from "@/hooks/use-personalization";
import { parseEdgeFunctionError } from "@/lib/edge-function-errors";
import { buildAnalysisPdf, PdfNotDrawnOnThisDevice, type PdfLike } from "@/lib/analysis-pdf";
import { failureKindOf, invokePaidAnalysis, readSessionOnlyAnswer, type Ask, type RefusalCode } from "@/lib/paid-analysis-run";
import { PRODUCTS } from "@/config/products";
import { PRIVACY_EMAIL, SHARED_ANALYSIS_DAYS } from "@/lib/resume-retention";
import { forgetStashedSessionFor, forgetStashedShare, stashShareFor, stashedSessionIdFor, stashedShareFor } from "@/lib/auth-fragment";

/**
 * AN ANALYSIS THAT RAN OUT OF TIME IS ASKED AGAIN, NOT REPORTED TO SUPPORT
 * (S13-001). analyze-resume answers a model chain that ran out of time 504
 * with retryable: true, and the platform's gateway answers 504 too when a
 * function outlives it. Either way nothing was saved and the purchase was not
 * redeemed, so the buyer is told so in their language and offered Try again.
 */
class AnalysisTimedOut extends Error {}

/**
 * A BUSY OR BRIEFLY UNREACHABLE SERVICE IS ASKED AGAIN, NOT REPORTED TO
 * SUPPORT (S14X-110). A busy model gateway, one out of credit, Stripe or the
 * database unreachable: analyze-resume answers 503 with retryable: true, and
 * nothing was saved or redeemed. The buyer is told the service is busy and the
 * purchase is safe, and Try again asks again, as for a timeout.
 */
class AnalysisBusy extends Error {}

/**
 * A PURCHASE analyze-resume WILL NOT ANALYSE (RC-S13-048): refunded, not a
 * Full Analysis, not found, already used, or a Pro grant it cannot honour.
 * Asking again cannot change it, so the page says which, and offers neither
 * the résumé box nor Try again.
 */
class AnalysisRefused extends Error {
  code: RefusalCode;
  constructor(code: RefusalCode) {
    super(code);
    this.code = code;
  }
}

/** The error a failed analyze-resume call is shown as. */
async function analysisFailure(fnError: unknown, words: { timedOut: string; busy: string }): Promise<Error> {
  const parsed = await parseEdgeFunctionError(fnError, "analyze-resume");
  if (parsed.statusCode === 504) return new AnalysisTimedOut(words.timedOut);
  const failure = await failureKindOf(fnError);
  if (failure.kind === "refused") return new AnalysisRefused(failure.code);
  if (failure.kind === "timedOut") return new AnalysisTimedOut(words.timedOut);
  if (failure.kind === "retryable") return new AnalysisBusy(words.busy);
  return new Error(parsed.description);
}

/** What the page says for each refusal. */
const REFUSAL_WORDS: Readonly<Record<RefusalCode, string>> = {
  purchase_refunded: "paidAnalysis.refused.refunded",
  payment_required: "paidAnalysis.refused.notThisProduct",
  purchase_not_found: "paidAnalysis.refused.notFound",
  session_used: "paidAnalysis.refused.used",
  grant_refused: "paidAnalysis.refused.grant",
  grant_cap: "paidAnalysis.refused.cap",
};

const Success = () => {
  const { t, i18n } = useTranslation();
  // Every ask names the page's language: analyze-resume writes the analysis
  // in it, and falls back to the résumé's only when none is sent (S13-003).
  const { trackAllConversions } = useABConversion();
  const { trackPurchaseCompleted } = useConversionTracking();
  // The funnel's purchase_completed stage was emitted only by the product
  // success page; the $5 analysis -- the main flow -- never reached it, so
  // the stage read zero for every create-checkout purchase even after the
  // writer's duplicate key was fixed (reviewed 2026-09-27).
  const { trackPurchaseCompleted: trackFunnelPurchase } = useFunnelTracking();
  const { updateFromAnalysis } = usePersonalization();
  
  // Analysis progress steps
  const analysisSteps: Array<{id: number; label: string; icon: typeof CheckCircle2}> = [
    { id: 1, label: t('success.steps.payment'), icon: CheckCircle2 },
    { id: 2, label: t('success.steps.parsing'), icon: FileText },
    { id: 3, label: t('success.steps.analysis'), icon: Sparkles },
    { id: 4, label: t('success.steps.generating'), icon: ArrowRight },
  ];


  const [searchParams] = useSearchParams();
  const [isLoading, setIsLoading] = useState(true);
  const [currentStep, setCurrentStep] = useState(1);
  const [needsResume, setNeedsResume] = useState(false);
  const [analysisData, setAnalysisData] = useState<AnalysisData | null>(null);
  const [shareId, setShareId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A purchase analyze-resume refused for good (RC-S13-048): which, and why.
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  const [emailSent, setEmailSent] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [hasTrackedConversion, setHasTrackedConversion] = useState(false);
  const [localDataCleared, setLocalDataCleared] = useState(false);
  const analysisRef = useRef<HTMLDivElement>(null);
  // The résumé the buyer pasted on this page, kept while its analysis can be
  // asked again in place: a reload starts over with no résumé in this tab.
  const pastedResume = useRef<string | null>(null);
  // And the posting pasted with it, when the page asked for one.
  const pastedPosting = useRef<string | undefined>(undefined);
  // The purchase was bought against a posting this page no longer holds
  // (C-S14-010): the résumé box asks for the posting too.
  const [askPosting, setAskPosting] = useState(false);
  // analyze-resume, asked again while another request for this purchase is
  // making the analysis (src/lib/paid-analysis-run.ts). Each ask is written
  // out in full below, with the page's language first in its body.
  const askAnalysis = (ask: Ask) =>
    invokePaidAnalysis(ask, { onWaiting: () => toast({ title: t('paidAnalysis.inProgress') }) });
  const { toast } = useToast();
  const navigate = useNavigate();

  // The Stripe session id: the first script in index.html moves it out of the
  // address before any analytics can record it (src/lib/auth-fragment.ts).
  // Read once, so clearing this browser's data mid-page does not unmount the purchase.
  const [stashedSession] = useState(() => stashedSessionIdFor("/success", null).id);
  const urlSessionId = searchParams.get("session_id");
  const sessionId = urlSessionId || stashedSession;
  const sessionIdStashed = !urlSessionId && !!stashedSession;
  // The share id reads AND deletes this analysis, so the first script keeps it
  // out of the address too (this tab's stash holds it for a reload). It is
  // honoured only for the purchase it was made for (S13-002): a second
  // purchase in this tab takes its own path, never the first one's analysis.
  const [stashedShare] = useState(() => stashedShareFor("/success", urlSessionId || stashedSession));
  const shareIdParam = searchParams.get("share") || stashedShare;

  // Simulate progress steps during loading. The timers are CLEARED when the
  // effect re-runs or the page unmounts (platform sweep L12-06): left pending
  // they fired after unmount (in CI, after jsdom teardown, failing the run
  // with "window is not defined"), and a "Try again" restarted the steps on
  // top of the old timers, so the indicator jumped.
  useEffect(() => {
    if (isLoading && !shareIdParam && sessionId) {
      const stepDurations = [500, 1500, 3000];
      const timers = stepDurations.map((duration, index) =>
        setTimeout(() => setCurrentStep(index + 2), duration));
      return () => timers.forEach(clearTimeout);
    }
  }, [isLoading, shareIdParam, sessionId]);

  // Cleanup expired data on mount
  useEffect(() => {
    cleanupExpiredResumeData();
  }, []);

  /**
   * THE ANALYSIS STAYS ON A RELOAD (S11-016). Once it is shown, the address
   * names it (?share=), beside the session, so a reload, Back or a restored
   * tab loads the saved copy. The page deleted its temporary keys after the
   * analysis and kept only session_id, so every reload said "we need your
   * résumé again" for the product the buyer had just paid for.
   */
  const rememberShareInUrl = (newShareId: unknown) => {
    if (typeof newShareId !== "string" || !newShareId || !sessionId) return;
    // The share id reads and deletes the analysis, so it goes into this tab's
    // stash, not the address, wherever the stash can be written, with the
    // purchase it belongs to.
    if (stashShareFor("/success", newShareId, sessionId)) return;
    // A session id the first script stashed stays out of the address: the
    // tab's stash still holds it for a reload.
    navigate(sessionIdStashed
      ? `/success?share=${encodeURIComponent(newShareId)}`
      : `/success?session_id=${encodeURIComponent(sessionId)}&share=${encodeURIComponent(newShareId)}`, { replace: true });
  };

  /**
   * The analysis this purchase already received, asked of analyze-resume by
   * the session alone (it answers a redeemed session from its saved copy).
   * "shown" when one was shown; "stored" when none exists yet and the
   * purchase's stored résumé is still kept, so the analysis is asked from
   * that copy; "needsResume" otherwise, with askPosting set when the checkout
   * was made with a posting (C-S14-010). "refused" when the purchase can never
   * be analysed (RC-S13-048): the page says why and asks for no résumé.
   */
  const showDeliveredAnalysis = async (stripeSessionId: string): Promise<"shown" | "stored" | "needsResume" | "refused"> => {
    try {
      const answer = await readSessionOnlyAnswer(
        await askAnalysis(() => supabase.functions.invoke("analyze-resume", { body: { language: i18n.language, resumeText: "", sessionId: stripeSessionId } })),
      );
      if (answer.kind === "stored") return "stored";
      if (answer.kind === "refused") {
        setRefusal(answer.code);
        return "refused";
      }
      if (answer.kind === "needsResume") {
        setAskPosting(answer.askPosting);
        return "needsResume";
      }
      const { shareId: savedShareId, emailSent: _emailSent, alreadyDelivered: _delivered, ...analysisResult } = answer.data;
      setAnalysisData(analysisResult as AnalysisData);
      setShareId(typeof savedShareId === "string" ? savedShareId : null);
      setNeedsResume(false);
      rememberShareInUrl(savedShareId);
      return "shown";
    } catch {
      return "needsResume";
    }
  };

  useEffect(() => {
    const runAnalysis = async (resumeText: string, linkedInText?: string, jobDescriptionText?: string, stripeSessionId?: string, fromStored = false) => {
      try {
        console.log("Starting AI analysis...", linkedInText ? "(with LinkedIn)" : "", jobDescriptionText ? "(with Job Description)" : "", fromStored ? "(from the copy stored at checkout)" : "");
        setCurrentStep(3);

        // fromStored: this tab holds no résumé, and analyze-resume reads the
        // one the purchase was bought against (C-S14-010).
        const { data, error: fnError } = await askAnalysis(() => fromStored
          ? supabase.functions.invoke("analyze-resume", { body: { language: i18n.language, resumeText: "", sessionId: stripeSessionId, fromStored: true } })
          : supabase.functions.invoke("analyze-resume", { body: { language: i18n.language, resumeText, linkedInText, jobDescriptionText, sessionId: stripeSessionId } }));

        if (fnError) {
          console.error("Function error:", fnError);
          throw await analysisFailure(fnError, { timedOut: t('success.error.timedOut'), busy: t('paidAnalysis.busy') });
        }

        if (data.error) {
          throw new Error(data.error);
        }

        setCurrentStep(4);
        const { shareId: newShareId, emailSent: wasEmailSent, ...analysisResult } = data;
        setAnalysisData(analysisResult);
        setShareId(newShareId);
        setEmailSent(wasEmailSent || false);
        rememberShareInUrl(newShareId);

        // Save personalization profile for future content generation (only
        // from a résumé this tab holds).
        if (resumeText) updateFromAnalysis(analysisResult, resumeText, linkedInText, jobDescriptionText, stripeSessionId);

        // Track A/B test conversion (paid analysis completed). At the price
        // the catalogue sells it for: this recorded 25 -- the analysis's
        // price in its first week -- on every $5 sale, overstating the main
        // product's funnel revenue five-fold (platform sweep L3-21).
        // A Pro member's included analysis (a pro_ grant) took no money, so
        // it is not recorded as a $5 purchase in the funnel.
        if (!hasTrackedConversion && !sessionId?.startsWith('pro_')) {
          trackAllConversions({ type: 'paid_analysis', hasLinkedIn: data.hasLinkedIn });
          trackPurchaseCompleted('fullAnalysis', PRODUCTS.fullAnalysis.priceUsd, sessionId || undefined);
          trackFunnelPurchase('fullAnalysis', PRODUCTS.fullAnalysis.priceUsd, sessionId || undefined);
          setHasTrackedConversion(true);
        }

        // Clean up stored temp session IDs after successful analysis
        if (sessionId) {
          removeResumeData(`tempSessionId:${sessionId}`);
        }
        removeResumeData("tempSessionId");

        toast({
          title: t('success.toast.paymentSuccess'),
          description: wasEmailSent 
            ? t('success.toast.analysisReadyEmailed', 'Your analysis is ready and has been emailed to you!')
            : data.hasLinkedIn 
              ? t('success.toast.analysisReadyLinkedIn')
              : t('success.toast.analysisReady'),
        });
      } catch (err) {
        console.error("Analysis error:", err);
        if (err instanceof AnalysisRefused) {
          setRefusal(err.code);
          return;
        }
        setError(err instanceof Error ? err.message : t('success.error.generic'));
        toast({
          title: t('success.toast.analysisFailed'),
          description: err instanceof AnalysisTimedOut || err instanceof AnalysisBusy
            ? t('success.toast.analysisFailedRetryDesc')
            : t('success.toast.analysisFailedDesc'),
          variant: "destructive",
        });
      } finally {
        setIsLoading(false);
      }
    };

    const loadAnalysis = async () => {
      // If share ID is provided, load from database via secure RPC function
      if (shareIdParam) {
        try {
          const { data, error: dbError } = await supabase
            .rpc("get_analysis_by_share_id", { share_id_param: shareIdParam });

          if (dbError) throw dbError;

          if (!data || data.length === 0) {
            setError(t('success.error.analysisNotFound', 'Analysis not found. The link may be invalid or expired.'));
            setIsLoading(false);
            return;
          }

          const analysis = data[0];
          setAnalysisData(analysis.analysis_result as unknown as AnalysisData);
          setShareId(analysis.share_id);
          setIsLoading(false);
          return;
        } catch (err) {
          console.error("Error loading shared analysis:", err);
          setError(t('success.error.loadFailed', 'Failed to load analysis.'));
          setIsLoading(false);
          return;
        }
      }

      // Otherwise, run new analysis after checkout
      if (!sessionId) {
        setIsLoading(false);
        return;
      }

      // ONLY THIS PURCHASE'S OWN POINTER (review of C-S14-010). The key that
      // named no purchase was kept for a day like the rest, so an abandoned
      // checkout's résumé and posting on this browser were analysed for a
      // different purchase opened here (the emailed link, another device's
      // payment), and that purchase's own stored copy went unread. Without
      // this purchase's pointer the page asks by the session alone below.
      const tempSessionId = getResumeData(`tempSessionId:${sessionId}`);

      if (!tempSessionId) {
        // No résumé in this tab: an analysis this purchase already received
        // is shown, never a request to regenerate it (S11-016); a purchase
        // with none is made from the copy stored at checkout while it is kept
        // (C-S14-010), and only then asks for the résumé.
        const answer = await showDeliveredAnalysis(sessionId);
        if (answer === "stored") {
          setNeedsResume(false);
          await runAnalysis("", undefined, undefined, sessionId, true);
          return;
        }
        if (answer === "needsResume") setNeedsResume(true);
        setIsLoading(false);
        return;
      }

      // Retrieve resume data from server-side storage (auto-deletes after retrieval)
      try {
        const { data: tempData, error: tempError } = await supabase.rpc('get_temp_resume', {
          p_session_id: tempSessionId
        });

        if (tempError) console.error("Error retrieving temp resume:", tempError);

        // A read that failed is no different from a copy that expired: the
        // buyer may already hold the analysis, so ask for that first.
        if (tempError || !tempData || tempData.length === 0 || !(tempData[0] as any).resume_text) {
          // Data expired or not found: the delivered analysis first (S11-016),
          // then the copy the checkout recorded (C-S14-010).
          const answer = await showDeliveredAnalysis(sessionId);
          if (answer === "stored") {
            setNeedsResume(false);
            await runAnalysis("", undefined, undefined, sessionId, true);
            return;
          }
          if (answer === "needsResume") setNeedsResume(true);
          setIsLoading(false);
          return;
        }

        const storedResume = (tempData[0] as any).resume_text;
        const storedLinkedIn = (tempData[0] as any).linkedin_text;
        const storedJobDescription = (tempData[0] as any).job_description_text;

        setNeedsResume(false);
        await runAnalysis(storedResume, storedLinkedIn || undefined, storedJobDescription || undefined, sessionId);
      } catch (err) {
        console.error("Error loading temp resume:", err);
        setNeedsResume(true);
        setIsLoading(false);
      }
    };

    loadAnalysis();
  }, [sessionId, shareIdParam, toast]);

  // Email sent notification is handled by the response from analyze-resume

  /**
   * The résumé the buyer pasted, sent straight to the analysis (they already
   * paid; it is not stored locally), with the posting when the page asked for
   * one. A timeout or a busy service keeps the text, so Try again asks again in
   * place; a refusal shows why; any other failure lets it go, and Try again
   * reloads to ask for the résumé again.
   */
  const analyzePastedResume = (text: string, posting?: string) => {
    pastedResume.current = text;
    pastedPosting.current = posting;
    setNeedsResume(false);
    setIsLoading(true);
    setCurrentStep(2);
    setError(null);

    void askAnalysis(() => supabase.functions.invoke("analyze-resume", { body: { language: i18n.language, resumeText: text, sessionId, ...(posting ? { jobDescriptionText: posting } : {}) } }))
      .then(async ({ data, error: fnError }) => {
        if (fnError) throw await analysisFailure(fnError, { timedOut: t('success.error.timedOut'), busy: t('paidAnalysis.busy') });
        if (data?.error) throw new Error(data.error);

        pastedResume.current = null;
        pastedPosting.current = undefined;
        const { shareId: newShareId, ...analysisResult } = data;
        setAnalysisData(analysisResult);
        setShareId(newShareId);
        rememberShareInUrl(newShareId);

        toast({
          title: t('success.toast.recoveredReady', 'Analysis ready'),
          description: t('success.toast.recoveredReadyDesc', 'Your resume analysis is ready below.'),
        });
      })
      .catch((err) => {
        console.error("Analysis error:", err);
        if (err instanceof AnalysisRefused) {
          pastedResume.current = null;
          pastedPosting.current = undefined;
          setRefusal(err.code);
          return;
        }
        if (!(err instanceof AnalysisTimedOut || err instanceof AnalysisBusy)) {
          pastedResume.current = null;
          pastedPosting.current = undefined;
        }
        setError(err instanceof Error ? err.message : t('success.error.analyzeFailed', 'Failed to analyze resume'));
        toast({
          title: t('success.toast.analysisFailed', 'Analysis failed'),
          description: t('success.toast.analysisFailedRetryDesc', 'There was an issue analyzing your resume. Please try again.'),
          variant: "destructive",
        });
      })
      .finally(() => setIsLoading(false));
  };

  const handleSaveAsPdf = async () => {
    if (!analysisRef.current) return;

    setIsGeneratingPdf(true);
    try {
      // Dynamic imports to avoid build issues
      const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
        import("html2canvas"),
        import("jspdf"),
      ]);

      // Section by section, each once, drawn as the finished page: no card
      // caught mid-fade, the quantification card included, and a tall section
      // cut into page-sized slices (src/lib/analysis-pdf.ts; H2, S10-061).
      console.log("[PDF] Generating resume analysis PDF section by section...");
      const pdf = await buildAnalysisPdf(analysisRef.current, {
        html2canvas: (el, opts) => html2canvas(el, opts as Parameters<typeof html2canvas>[1]),
        makePdf: () => new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" }) as unknown as PdfLike,
      });

      // Use jsPDF's native save method for reliable direct downloads
      pdf.save("resume-analysis.pdf");

      toast({
        title: t('success.toast.pdfDownloaded'),
        description: t('success.toast.pdfDownloadedDesc'),
      });
    } catch (err) {
      console.error("PDF generation error:", err);
      // A canvas the device could not draw (S14X-112) says so, and how to save it anyway.
      toast({
        title: t('success.toast.pdfFailed'),
        description: err instanceof PdfNotDrawnOnThisDevice ? t('paidAnalysis.pdf.device') : t('success.toast.pdfFailedDesc'),
        variant: "destructive",
      });
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  /**
   * ONLY THE BUYER DELETES (S13-079). The share id is the link anyone can be
   * forwarded, so it alone deletes nothing (20261103130000): the RPC takes
   * '<share id>:<purchase reference>', the purchase this tab or the purchase
   * mail's link carries. An answer other than true deleted nothing, and is
   * not reported as a deletion.
   */
  const handleDeleteData = async () => {
    if (!shareId || !sessionId) return;

    setIsDeleting(true);
    try {
      const { data, error: deleteError } = await supabase.rpc('delete_analysis_by_share_id', {
        p_share_id: `${shareId}:${sessionId}`
      });

      if (deleteError) throw deleteError;
      if (data !== true) throw new Error("The analysis was not deleted");
      // The analysis is gone: this tab no longer names it (S13-002), nor the
      // purchase it was made for. Back to /success would otherwise ask
      // analyze-resume for that purchase, whose saved copy is gone (a 409),
      // and then ask the buyer who just deleted their data for the résumé
      // again; analyze-resume refuses that purchase a second analysis
      // anyway (SESSION_USED). Back now says no session is open.
      forgetStashedShare();
      forgetStashedSessionFor("/success", sessionId);

      toast({
        title: t('success.toast.dataDeleted'),
        description: t('success.toast.dataDeletedDesc'),
      });

      // Redirect to home after deletion
      navigate('/');
    } catch (err) {
      console.error("Delete error:", err);
      toast({
        title: t('success.toast.deleteFailed'),
        description: t('success.toast.deleteFailedDesc'),
        variant: "destructive",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  /**
   * THE SHARE LINK THE REPORT TALKS ABOUT (S13-123). The address bar shows a
   * bare /success (the share id and the session live in this tab's stash),
   * so a copied address opened "No session found" elsewhere. This is the
   * link that opens the analysis anywhere; it reads it and cannot delete it
   * (20261103130000).
   */
  const handleCopyShareLink = async () => {
    if (!shareId) return;
    const link = `${window.location.origin}/success?share=${encodeURIComponent(shareId)}`;
    try {
      await navigator.clipboard.writeText(link);
      toast({ title: t('success.toast.linkCopied'), description: t('success.toast.linkCopiedDesc') });
    } catch {
      window.prompt(t('success.actions.share'), link);
    }
  };

  const handleClearLocalData = () => {
    clearAllResumeData();
    // Every other copy of a résumé this browser keeps (a builder draft, scan
    // history, cached reports) -- /trust promises this button clears them.
    clearLocalResumeCopies();
    // Also clear sessionStorage
    sessionStorage.clear();
    setLocalDataCleared(true);
    toast({
      title: t('success.toast.browserDataCleared', 'Browser data cleared'),
      description: t('success.toast.browserDataClearedDesc', 'All locally stored resume data has been removed from this device.'),
    });
  };

  // A link someone shared names only the analysis; the buyer's own page,
  // reloaded, names the purchase beside it and is still the buyer's view.
  const isSharedView = !!shareIdParam && !sessionId;

  return (
    <div className="min-h-screen bg-background">
      {/* One buyer's page: its own title, in the page's language, and never indexed (S14X-178). */}
      <SEO title={t('paidAnalysis.page.seoTitle')} description={t('paidAnalysis.page.seoDescription')} path="/success" noIndex />
      <Header />
      
      <main className="pt-16">
        <section className="py-16 md:py-24 relative overflow-hidden">
          {/* Background effects */}
          <div className="absolute inset-0 pointer-events-none">
            <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-primary/5 rounded-full blur-[120px]" />
            {analysisData && (
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary/0 via-success to-primary/0" />
            )}
          </div>

          <div className="container relative">
            <div className="max-w-2xl mx-auto text-center">
              {isLoading ? (
                <div className="space-y-8 animate-fade-in">
                  {/* Loading spinner */}
                  <div className="relative inline-flex items-center justify-center">
                    <div className="absolute w-24 h-24 rounded-full border-2 border-primary/20" />
                    <div className="absolute w-24 h-24 rounded-full border-2 border-transparent border-t-primary animate-spin" />
                    <Sparkles className="w-8 h-8 text-primary" />
                  </div>

                  <div>
                    <h1 className="text-3xl md:text-4xl font-bold mb-3">
                      {isSharedView ? t('success.loadingShared') : t('success.loading')}
                    </h1>
                    <p className="text-muted-foreground text-lg">
                      {isSharedView 
                        ? t('success.loadingSharedDesc')
                        : t('success.loadingDesc')}
                    </p>
                  </div>

                  {/* Progress steps */}
                  {!isSharedView && (
                    <div className="max-w-md mx-auto pt-4">
                      <div className="space-y-3">
                        {analysisSteps.map((step) => {
                          const StepIcon = step.icon;
                          const isComplete = currentStep > step.id;
                          const isCurrent = currentStep === step.id;
                          
                          return (
                            <div 
                              key={step.id}
                              className={cn(
                                "flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-300",
                                isComplete && "bg-success/10 border border-success/20",
                                isCurrent && "bg-primary/10 border border-primary/20",
                                !isComplete && !isCurrent && "bg-card/50 border border-border/50 opacity-50"
                              )}
                            >
                              <div className={cn(
                                "w-8 h-8 rounded-lg flex items-center justify-center",
                                isComplete && "bg-success/20 text-success",
                                isCurrent && "bg-primary/20 text-primary",
                                !isComplete && !isCurrent && "bg-muted text-muted-foreground"
                              )}>
                                {isComplete ? (
                                  <Check className="w-4 h-4" />
                                ) : isCurrent ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <StepIcon className="w-4 h-4" />
                                )}
                              </div>
                              <span className={cn(
                                "text-sm font-medium",
                                isComplete && "text-success",
                                isCurrent && "text-primary",
                                !isComplete && !isCurrent && "text-muted-foreground"
                              )}>
                                {step.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : refusal ? (
                <div className="space-y-6 animate-fade-in" data-testid="analysis-refused" role="alert">
                  <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-destructive/10 border border-destructive/20">
                    <AlertCircle className="w-10 h-10 text-destructive" />
                  </div>
                  <h1 className="text-3xl md:text-4xl font-bold">{t('paidAnalysis.refused.title')}</h1>
                  <p className="text-muted-foreground text-lg max-w-md mx-auto">{t(REFUSAL_WORDS[refusal], { email: PRIVACY_EMAIL })}</p>
                  {/* Asking again cannot change a refusal: only the way home. */}
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <Link to="/">
                      <Button variant="outline" size="lg" className="gap-2">
                        <Home className="w-4 h-4" />
                        {t('success.error.backHome')}
                      </Button>
                    </Link>
                  </div>
                </div>
              ) : needsResume ? (
                <div className="animate-fade-in">
                  <ResumeRecovery
                    disabled={isLoading}
                    askPosting={askPosting}
                    onResumeTextReady={analyzePastedResume}
                  />
                </div>
              ) : error ? (
                <div className="space-y-6 animate-fade-in">
                  <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-destructive/10 border border-destructive/20">
                    <AlertCircle className="w-10 h-10 text-destructive" />
                  </div>
                  <h1 className="text-3xl md:text-4xl font-bold">
                    {t('success.error.title')}
                  </h1>
                  <p className="text-muted-foreground text-lg max-w-md mx-auto">{error}</p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    {/* A failed analysis leaves the purchase redeemable --
                        analyze-resume redeems a session only once its analysis
                        exists -- so the buyer can simply ask again. This page
                        used to offer only the way home, after a server that
                        answered every retry with "already used". */}
                    {sessionId && !shareIdParam && (
                      <Button
                        size="lg"
                        className="gap-2"
                        onClick={() => (pastedResume.current ? analyzePastedResume(pastedResume.current, pastedPosting.current) : window.location.reload())}
                      >
                        <RefreshCw className="w-4 h-4" />
                        {t('productSuccess.tryAgain')}
                      </Button>
                    )}
                    <Link to="/">
                      <Button variant="outline" size="lg" className="gap-2">
                        <Home className="w-4 h-4" />
                        {t('success.error.backHome')}
                      </Button>
                    </Link>
                  </div>
                </div>
              ) : (sessionId || shareIdParam) && analysisData ? (
                <div className="space-y-8 mb-12 animate-fade-in">
                  {/* Success header */}
                  <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-gradient-to-br from-success/20 to-success/5 border border-success/20">
                    <CheckCircle2 className="w-10 h-10 text-success" />
                  </div>
                  
                  <div>
                    <h1 className="text-3xl md:text-4xl font-bold mb-3">
                      {isSharedView ? t('success.sharedView') : t('success.toast.analysisReady')}
                    </h1>
                    <p className="text-muted-foreground text-lg">
                      {isSharedView 
                        ? t('success.sharedView')
                        : t('success.loadingDesc')}
                    </p>
                  </div>
                  
                  {/* Public computer warning */}
                  {shareId && !isSharedView && (
                    <div className="max-w-2xl mx-auto">
                      <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-sm">
                        <Monitor className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
                        <div className="text-left">
                          {/* The analysis is kept SHARED_ANALYSIS_DAYS and opens for
                              anyone with its link (S13-027): this said the data
                              expired in an hour. */}
                          <p className="font-medium text-amber-500">{t('success.sharedComputer.title', 'Using a public or shared computer?')}</p>
                          <p className="text-muted-foreground mt-1" data-testid="shared-computer-note">
                            {t('success.sharedComputer.body', "Clear this browser's data when you're done. The analysis itself is kept on our servers for {{days}} days, and anyone with its link can open it until then. Delete it below if you don't want it kept.", { days: SHARED_ANALYSIS_DAYS })}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Action cards */}
                  {shareId && !isSharedView && (
                    <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4 max-w-3xl mx-auto pt-4">
                      {/* Download PDF card */}
                      <div className="p-5 rounded-2xl bg-card/50 backdrop-blur-sm border border-border/50 space-y-3">
                        <div className="flex items-center gap-2 text-sm font-medium">
                          <Printer className="w-4 h-4 text-primary" />
                          {t('success.actions.downloadPdf')}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {t('success.actions.savePdfHint', 'Save your analysis as PDF')}
                        </p>
                        <Button
                          variant="outline"
                          onClick={handleSaveAsPdf}
                          disabled={isGeneratingPdf}
                          className="w-full gap-2"
                          size="sm"
                        >
                          {isGeneratingPdf ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Download className="w-4 h-4" />
                          )}
                          {isGeneratingPdf ? t('success.actions.generating') : t('success.actions.downloadPdf')}
                        </Button>
                      </div>
                      
                      {/* Share link card (S13-123) */}
                      <div className="p-5 rounded-2xl bg-card/50 backdrop-blur-sm border border-border/50 space-y-3">
                        <div className="flex items-center gap-2 text-sm font-medium">
                          <Link2 className="w-4 h-4 text-primary" />
                          {t('success.actions.share')}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {t('success.actions.shareHint', 'Anyone with this link can read the analysis until it is deleted. The link cannot delete it.')}
                        </p>
                        <Button variant="outline" onClick={handleCopyShareLink} className="w-full gap-2" size="sm">
                          <Link2 className="w-4 h-4" />
                          {t('success.actions.copyLink', 'Copy link')}
                        </Button>
                      </div>

                      {/* The mailed card: only when the mail was accepted */}
                      {emailSent && (
                        <div className="p-5 rounded-2xl bg-card/50 backdrop-blur-sm border border-success/30 space-y-3">
                          <div className="flex items-center gap-2 text-sm font-medium text-success">
                            <Mail className="w-4 h-4" />
                            {t('paidAnalysis.page.emailSentTitle')}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {t('paidAnalysis.page.emailSentBody')}
                          </p>
                          <div className="flex items-center gap-2 text-success text-sm">
                            <CheckCircle2 className="w-4 h-4" />
                            {t('paidAnalysis.page.emailSentCheck')}
                          </div>
                        </div>
                      )}

                      {/* This browser's copies */}
                      <div className="p-5 rounded-2xl bg-card/50 backdrop-blur-sm border border-amber-500/20 space-y-3">
                        <div className="flex items-center gap-2 text-sm font-medium">
                          <Monitor className="w-4 h-4 text-amber-500" />
                          {t('paidAnalysis.page.clearTitle')}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {t('paidAnalysis.page.clearBody')}
                        </p>
                        <Button
                          variant="outline"
                          onClick={handleClearLocalData}
                          disabled={localDataCleared}
                          className="w-full gap-2 border-amber-500/50 text-amber-600 hover:bg-amber-500/10"
                          size="sm"
                        >
                          {localDataCleared ? (
                            <>
                              <CheckCircle2 className="w-4 h-4" />
                              {t('paidAnalysis.page.cleared')}
                            </>
                          ) : (
                            <>
                              <Trash2 className="w-4 h-4" />
                              {t('paidAnalysis.page.clearButton')}
                            </>
                          )}
                        </Button>
                      </div>

                      {/* The copy on our servers (GDPR) */}
                      <div className="p-5 rounded-2xl bg-card/50 backdrop-blur-sm border border-destructive/20 space-y-3">
                        <div className="flex items-center gap-2 text-sm font-medium">
                          <Trash2 className="w-4 h-4 text-destructive" />
                          {t('paidAnalysis.page.deleteTitle')}
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {t('paidAnalysis.page.deleteBody')}
                        </p>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              variant="outline"
                              className="w-full gap-2 border-destructive/50 text-destructive hover:bg-destructive hover:text-destructive-foreground"
                              size="sm"
                              disabled={isDeleting}
                            >
                              {isDeleting ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <Trash2 className="w-4 h-4" />
                              )}
                              {isDeleting ? t('success.actions.deleting') : t('paidAnalysis.page.deleteButton')}
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>{t('paidAnalysis.page.deleteConfirmTitle')}</AlertDialogTitle>
                              <AlertDialogDescription>
                                {t('paidAnalysis.page.deleteConfirmBody')}
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>{t('success.actions.cancel')}</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={handleDeleteData}
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                              >
                                {t('paidAnalysis.page.deleteConfirmYes')}
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </div>
                  )}
                  
                  {shareId && isSharedView && (
                    <div className="flex flex-wrap justify-center gap-3">
                      <Button
                        variant="outline"
                        onClick={handleSaveAsPdf}
                        disabled={isGeneratingPdf}
                        className="gap-2"
                        size="lg"
                      >
                        {isGeneratingPdf ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                        {isGeneratingPdf ? t('success.actions.generatingPdf', 'Generating...') : t('success.actions.savePdf', 'Save as PDF')}
                      </Button>
                      {/* A forwarded link carries no purchase, so it cannot delete
                          (S13-079). Nor can a buyer's own older mail: every mail
                          before send-analysis-email 2026-11-03.1 links to this view,
                          so the ways out are the ones that hold a purchase. */}
                      <p className="w-full text-sm text-muted-foreground" data-testid="shared-view-delete-note">
                        {t('success.sharedViewDeleteNote', 'Only the buyer can delete this analysis, and this shared link cannot. If you bought it, delete it from the page your payment opened or from the order in your account, or write to {{email}} from the address you paid with and we will delete it.', { email: PRIVACY_EMAIL })}
                      </p>
                    </div>
                  )}

                  {/* Scroll indicator */}
                  <div className="pt-6 animate-bounce">
                    <div className="flex flex-col items-center gap-2 text-muted-foreground">
                      <span className="text-sm">{t('paidAnalysis.page.scrollHint')}</span>
                      <ArrowRight className="w-4 h-4 rotate-90" />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-6 animate-fade-in">
                  <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-muted border border-border">
                    <FileText className="w-10 h-10 text-muted-foreground" />
                  </div>
                  {/* A copied bare /success lands here in another tab or browser
                      (S13-123): it says how an analysis opens. */}
                  <h1 className="text-3xl md:text-4xl font-bold">{t('success.noSession.title', 'No analysis is open here')}</h1>
                  <p className="text-muted-foreground text-lg">
                    {t('success.noSession.body', 'An analysis opens from its link: the one in your purchase email, or a share link copied from the analysis page. If you have just paid, open the link in your email.')}
                  </p>
                  <Link to="/resume-checker">
                    <Button variant="default" size="lg" className="gap-2">
                      <Sparkles className="w-4 h-4" />
                      {t('paidAnalysis.page.analyzeYourResume')}
                    </Button>
                  </Link>
                </div>
              )}
            </div>
          </div>
        </section>

        {analysisData && (
          <div ref={analysisRef}>
            <AnalysisResults data={analysisData} />
          </div>
        )}
      </main>
      
      <Footer />
    </div>
  );
};

export default Success;
