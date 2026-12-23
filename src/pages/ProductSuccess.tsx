import { useEffect, useState, useCallback, useRef } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { productFeatures } from "@/lib/product-features";
import { useReportEnumLabel } from "@/hooks/use-report-enum-label";
import { 
  CheckCircle2, 
  Loader2, 
  FileText,
  MessageSquare,
  Crown,
  Package,
  Sparkles,
  ArrowRight,
  Mail,
  Clock,
  Upload,
  Download,
  Zap,
  Home,
  HelpCircle,
  Copy,
  Check,
  AlertCircle,
  Target,
  TrendingUp,
  Lightbulb,
  RefreshCw,
  ShieldCheck,
  Brain,
  Calendar,
  Coins,
  Send
} from "lucide-react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { LiveMatches } from "@/components/LiveMatches";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PRODUCTS, ProductId } from "@/config/products";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useConversionTracking } from "@/hooks/use-conversion-tracking";
import { reachedInThisTab, useFunnelTracking } from "@/hooks/use-funnel-tracking";
import { clearReferralCode } from "@/hooks/use-affiliate-auth";
import { getResumeFromSession, hasResumeInSession, getMultiColumnDetectedFromSession } from "@/hooks/use-session-resume";
import { InterviewCoach } from "@/components/InterviewCoach";
import { CareerPathSimulator } from "@/components/CareerPathSimulator";
import { ATSDefenseResults, type ATSDefenseData } from "@/components/ATSDefenseResults";
import { CareerSnapshotResults } from "@/components/CareerSnapshotResults";
import { GraduateGamePlanResults } from "@/components/GraduateGamePlanResults";
import { ApplyAssistantResults, ApplyPackageData } from "@/components/ApplyAssistantResults";
import { normalizeBuilderResume } from "@/types/resume-builder";
import { parseEdgeFunctionError } from "@/lib/edge-function-errors";
import { AIGenerationProgress } from "@/components/AIGenerationProgress";
import { CREDITS_UPDATED_EVENT, fetchProvenCredits, rememberCreditSession } from "@/hooks/use-scan-credits";
import { maskEmail, stashedSessionIdFor } from "@/lib/auth-fragment";
import { VERIFY_REFUSAL_RETRIES, type VerifyRefusal, openPage, productPageForPaste, verifyRefusalOf } from "@/lib/purchase-verify-refusal";
import { AUTH_SUPPORT_EMAIL } from "@/config/auth-providers";
import { readTextFile } from "@/lib/resumeText";
import { parseFailureCopyFromError } from "@/lib/parse-failure-copy";

// Map product keys to icons
const productIcons: Record<string, React.ElementType> = {
  basicKeywordFix: FileText,
  coverLetter: FileText,
  premiumPackage: Crown,
  careerBundle: Package,
  fullAnalysis: Sparkles,
  scanPack: Zap,
  atsDefense: ShieldCheck,
  careerSnapshot: Brain,
  graduateGamePlan: Target,
  interviewCoach: MessageSquare,
  careerPathSimulator: TrendingUp,
  applyAssistant: Send,
};

// Product-specific next steps and how-it-works info. Title/description text lives in
// src/i18n/locales/*.json under productSuccess.info.<key>.* — only the icons and the
// step count live here. See getProductInfo() below.
const productInfoIcons: Record<string, { nextSteps: React.ElementType[] }> = {
  basicKeywordFix: { nextSteps: [Target, FileText, TrendingUp] },
  coverLetter: { nextSteps: [FileText, Copy, Mail] },
  premiumPackage: { nextSteps: [FileText, Copy, Mail] },
  atsDefense: { nextSteps: [ShieldCheck, Target, FileText] },
  careerBundle: { nextSteps: [Upload, Mail, Zap] },
  scanPack: { nextSteps: [Upload, Zap, Mail] },
  careerSnapshot: { nextSteps: [Target, Brain, FileText] },
  graduateGamePlan: { nextSteps: [CheckCircle2, Target, Calendar] },
  interviewCoach: { nextSteps: [MessageSquare, Target, TrendingUp] },
  careerPathSimulator: { nextSteps: [TrendingUp, Target, Calendar] },
  applyAssistant: { nextSteps: [FileText, Send, Download] }
};

function getProductInfo(t: (key: string, options?: Record<string, unknown>) => unknown, key: string) {
  const icons = productInfoIcons[key];
  if (!icons) return null;
  return {
    howItWorks: t(`productSuccess.info.${key}.howItWorks`, { returnObjects: true }) as string[],
    nextSteps: icons.nextSteps.map((icon, i) => ({
      icon,
      title: t(`productSuccess.info.${key}.nextSteps.${i}.title`) as string,
      description: t(`productSuccess.info.${key}.nextSteps.${i}.description`) as string,
    })),
    deliveryTime: t(`productSuccess.info.${key}.deliveryTime`) as string,
    deliveryMethod: t(`productSuccess.info.${key}.deliveryMethod`) as string,
  };
}

interface KeywordData {
  missingKeywords: Array<{ keyword: string; importance: string; category: string; suggestion: string }>;
  industryKeywords: Array<{ keyword: string; relevance: string }>;
  actionVerbs: Array<{ current: string | null; suggested: string; context: string }>;
  skillGaps: Array<{ skill: string; reason: string; howToAdd: string }>;
  overallScore: number;
  summary: string;
}

interface CoverLetterData {
  coverLetter: string;
  openingLine: string;
  keySkillsHighlighted: string[];
  personalizedElements: string[];
  suggestedSubjectLine: string;
  alternateOpenings: string[];
}

interface PremiumPackageData {
  resume: {
    rewrittenResume: string;
    professionalSummary: string;
    keyChanges: Array<{ section: string; before: string; after: string; reason: string }>;
    addedKeywords: string[];
    atsScore: { before: number; after: number; improvement: string };
    highlights: string[];
  };
  coverLetter: {
    coverLetter: string;
    openingLine: string;
    keySkillsHighlighted: string[];
    suggestedSubjectLine: string;
  };
  originalResume: string;
  jobDetails: { title: string; company: string };
}

/**
 * THE PRODUCTS WHOSE SAVED COPY THIS PAGE RENDERS AS IT IS (sweep S8-009):
 * verify-product-purchase is asked for it, and generates it from the résumé
 * the checkout bound when nothing is saved yet. The tab's own résumé is only
 * the fallback when the server holds none.
 *
 * THE PREMIUM PACKAGE AND THE COVER LETTER ARE AMONG THEM (S11-018, S11-054).
 * They were streamed from the tab: the streamed copy ran neither the contact
 * guard nor the figure check, and the webhook (or, after a page-first claim,
 * the retry sweep) generated a second copy of every sale, so the buyer paid
 * for two generations and kept two different documents. Now one deliverer
 * makes each, with the non-stream generator that runs both checks, and this
 * page renders the saved copy.
 */
/**
 * The Coach and the Career Path, handed the saved copy (RC-S12-042). Typed
 * loosely here so the page compiles whether or not the widget's own type
 * names the prop yet; the widget shows the copy in place of its first call.
 */
type WithSavedCopy<P> = Omit<P, 'savedCopy'> & { savedCopy?: unknown };
const CoachWithCopy = InterviewCoach as unknown as React.ComponentType<WithSavedCopy<React.ComponentProps<typeof InterviewCoach>>>;
const PathWithCopy = CareerPathSimulator as unknown as React.ComponentType<WithSavedCopy<React.ComponentProps<typeof CareerPathSimulator>>>;

export const SERVER_RENDERED: ReadonlySet<string> = new Set(['basicKeywordFix', 'atsDefense', 'careerSnapshot', 'graduateGamePlan', 'applyAssistant', 'premiumPackage', 'coverLetter']);
/**
 * The waits between asks while the server is still making the product
 * (S11-140): up to five minutes, the window verify-product-purchase reports a
 * generation in progress for (GENERATION_IN_PROGRESS_MS). The page used to
 * stop after about a minute and then regenerate from the tab's résumé while
 * the server was still generating. verify-product-purchase allows 30 calls an
 * hour per address: these are 14 asks a load, so a load and a reload stay
 * inside it, spaced out as the wait grows.
 */
export const VERIFY_POLL_DELAYS_MS: readonly number[] = [
  5000, 10000, 15000, 20000, 25000, 30000, 30000, 30000, 30000, 30000, 30000, 30000, 15000,
];

/** The language the buyer reads, as i18next stored it. */
const uiLanguage = (): string => { try { return localStorage.getItem('i18nextLng') || 'en'; } catch { return 'en'; } };

export default function ProductSuccess() {
  const { t } = useTranslation();
  // A fixed-choice value (the Keyword Fix importance) in the reader's language (S11-149).
  const enumLabel = useReportEnumLabel();
  const [searchParams] = useSearchParams();
  const [isVerifying, setIsVerifying] = useState(true);
  const [verificationError, setVerificationError] = useState<string | null>(null);
  // Why verify-product-purchase refused (S13-048): only an answer that asking
  // again can change offers Try again, and none says "your purchase is safe"
  // to a refunded, withdrawn or unpaid one.
  const [verifyRefusal, setVerifyRefusal] = useState<VerifyRefusal>('unknown');
  // A pasted purchase link (S13-128, and a link verify could not read).
  const [pastedReference, setPastedReference] = useState("");
  const [pasteRefused, setPasteRefused] = useState(false);
  const [generatedContent, setGeneratedContent] = useState<KeywordData | CoverLetterData | PremiumPackageData | ATSDefenseData | null>(null);
  const [atsDefenseData, setAtsDefenseData] = useState<ATSDefenseData | null>(null);
  // Captured alongside atsDefenseData so ATSDefenseResults can run the same
  // deterministic parse simulation shown on the free scan results page.
  const [atsDefenseResumeText, setAtsDefenseResumeText] = useState<string | null>(null);
  const [atsDefenseMultiColumnDetected, setAtsDefenseMultiColumnDetected] = useState<boolean | undefined>(undefined);
  const [careerSnapshotData, setCareerSnapshotData] = useState<any>(null);
  const [graduateGamePlanData, setGraduateGamePlanData] = useState<any>(null);
  const [scanCreditsResult, setScanCreditsResult] = useState<{ credits: number; email: string } | null>(null);
  // interviewCoach / careerPathSimulator are self-contained widgets that fetch their
  // own content on demand (same components used for free on the scan results page) —
  // they just need the resume text, not a pre-generated payload.
  const [coachResumeText, setCoachResumeText] = useState<string | null>(null);
  // The Coach's or the Career Path's saved copy (RC-S12-042): the copy mailed
  // at payment, shown by the widget in place of its first generation.
  const [coachSavedCopy, setCoachSavedCopy] = useState<unknown>(null);
  const [applyPackageData, setApplyPackageData] = useState<ApplyPackageData | null>(null);
  const [applyCoverLetter, setApplyCoverLetter] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'resume' | 'coverLetter'>('resume');
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();
  const { trackPurchaseCompleted } = useConversionTracking();
  const { trackPurchaseCompleted: trackFunnelPurchase } = useFunnelTracking();
  // A Pro member's included tool (a pro_ grant) took no money: it is not a
  // sale at the catalogue price in either ledger (wave-2 handoff; Success.tsx
  // already refused it for the full analysis).
  const recordPurchase = useCallback((key: string | null, priceUsd: number | undefined, id: string | null) => {
    if (!key || priceUsd === undefined || !id || id.startsWith('pro_')) return;
    trackPurchaseCompleted(key, priceUsd, id);
    trackFunnelPurchase(key, priceUsd, id);
  }, [trackPurchaseCompleted, trackFunnelPurchase]);
  
  // Resume recovery state
  const [isRecoveryMode, setIsRecoveryMode] = useState(false);
  const [recoveryResumeText, setRecoveryResumeText] = useState("");
  const [recoveryJobDescription, setRecoveryJobDescription] = useState("");
  const [recoveryTargetRoles, setRecoveryTargetRoles] = useState<string[]>(['']);
  const [recoveryFile, setRecoveryFile] = useState<File | null>(null);
  const [isParsingFile, setIsParsingFile] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // Email recovery state
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [isRecoveringByEmail, setIsRecoveringByEmail] = useState(false);
  const [showEmailRecovery, setShowEmailRecovery] = useState(false);
  
  // The product is still being made by the server after the page stopped
  // asking (S11-140): it is mailed when ready, never regenerated from this tab.
  const [stillBeingMade, setStillBeingMade] = useState(false);
  // A delivered, mailed or otherwise closed order with no saved copy
  // (S14X-111): nothing is being made, so the buyer is told so and given the
  // form, never "still being made".
  const [closedNoCopy, setClosedNoCopy] = useState(false);
  // An order nothing can make yet (S12-054): an Apply Assistant bought with
  // no job posting. The buyer is told what is missing and how to send it,
  // never to close the tab and wait for a mail that cannot come.
  const [needsJobPosting, setNeedsJobPosting] = useState(false);
  // A retired product paid after it stopped being sold (S12-169): recorded,
  // not made; the owner settles it by hand.
  const [retiredSale, setRetiredSale] = useState(false);
  // Whether the purchase has an address the confirmation mail goes to.
  const [buyerEmailOnFile, setBuyerEmailOnFile] = useState(false);

  // The Stripe session id: the first script in index.html moves it out of the
  // address before any analytics can record it (src/lib/auth-fragment.ts).
  const [stashedSession] = useState(() => stashedSessionIdFor("/product-success", null).id);
  const sessionId = searchParams.get("session_id") || stashedSession;
  const productKey = searchParams.get("product") as ProductId | null;
  
  // Get product details
  const product = productKey && PRODUCTS[productKey] ? PRODUCTS[productKey] : null;
  // The catalogue names the scan pack "(10 Credits)", but a buyer chooses 5 to
  // 100: the count shown is what THIS purchase bought, in the credits box.
  const productDisplayName = product
    ? (productKey === 'scanPack' ? product.name.replace(/\s*\(\d+\s+credits?\)\s*$/i, '') : product.name)
    : '';
  const Icon = productKey ? productIcons[productKey] || Sparkles : Sparkles;
  const info = productKey ? getProductInfo(t, productKey) : null;

  // Try to recover resume from session storage
  const attemptSessionRecovery = useCallback(async () => {
    if (hasResumeInSession()) {
      const sessionData = getResumeFromSession();
      if (sessionData.resumeText) {
        console.log('[ProductSuccess] Found resume in session storage, attempting regeneration');
        setRecoveryResumeText(sessionData.resumeText);
        return sessionData.resumeText;
      }
    }
    return null;
  }, []);

  /**
   * A saved copy, put where this product's view reads it. False when the
   * product has no view for a saved copy or the copy is empty. The coach and
   * the simulator are widgets that make their own, handed the saved copy.
   */
  const applySavedContent = useCallback((content: any): boolean => {
    if (!content || typeof content !== 'object') return false;
    if (productKey === 'atsDefense') {
      setAtsDefenseData(content);
      // The ATS Parse Simulation runs on the résumé this tab scanned, with
      // the layout flag its upload measured (S11-055): the saved report
      // alone left the simulation and its PDF section out.
      const tabResume = getResumeFromSession().resumeText;
      if (tabResume) {
        setAtsDefenseResumeText(tabResume);
        setAtsDefenseMultiColumnDetected(getMultiColumnDetectedFromSession());
      }
    }
    else if (productKey === 'careerSnapshot') setCareerSnapshotData(content);
    else if (productKey === 'graduateGamePlan') setGraduateGamePlanData(content);
    else if (productKey === 'interviewCoach' || productKey === 'careerPathSimulator') {
      // The saved copy is the buyer's (RC-S12-042): the widget shows it and
      // makes nothing. The tab's résumé, when it holds one, lets them ask for more.
      setCoachSavedCopy(content);
      setCoachResumeText(getResumeFromSession().resumeText || '');
    }
    else if (productKey === 'applyAssistant') {
      setApplyPackageData({ ...content, tailoredResume: normalizeBuilderResume(content.tailoredResume) });
      setApplyCoverLetter(content.coverLetter || null);
    } else if (productKey === 'basicKeywordFix' || productKey === 'coverLetter' || productKey === 'premiumPackage') {
      setGeneratedContent(content);
    } else return false;
    return true;
  }, [productKey]);

  // Regenerate content with provided resume text
  const regenerateContent = useCallback(async (resumeText: string, jobDescription?: string, targetRoles?: string[]) => {
    // No purchase reference, nothing to generate for (S13-128): every
    // generator refuses a request that names no purchase.
    if (!sessionId) return false;
    if (!resumeText || resumeText.length < 50) {
      toast({
        title: "Resume too short",
        description: "Please provide a complete resume with at least 50 characters.",
        variant: "destructive"
      });
      return false;
    }

    // Apply Assistant needs two parallel calls and a required (not optional) job
    // description, so it doesn't fit the single-endpoint pattern below — handled
    // as its own branch that returns early.
    if (productKey === 'applyAssistant') {
      if (!jobDescription || jobDescription.trim().length < 30) {
        toast({
          title: "Job posting required",
          description: "Paste the job description you're applying to (at least 30 characters) before generating.",
          variant: "destructive"
        });
        return false;
      }

      setIsRegenerating(true);
      try {
        const [packageResult, coverLetterResult] = await Promise.all([
          supabase.functions.invoke('generate-apply-package', {
            body: { resumeText, jobPostingText: jobDescription, sessionId, language: (() => { try { return localStorage.getItem('i18nextLng') || 'en'; } catch { return 'en'; } })() }
          }),
          // The session names the purchase: the letter is counted against
          // the Apply Assistant's own daily allowance, never the free tool's
          // shared hourly one that strangers can spend.
          supabase.functions.invoke('generate-cover-letter', {
            body: { resumeText, jobDescription, jobTitle: 'Target Position', tone: 'professional', sessionId, language: (() => { try { return localStorage.getItem('i18nextLng') || 'en'; } catch { return 'en'; } })() }
          })
        ]);

        if (packageResult.error || !packageResult.data?.success) {
          const parsedError = await parseEdgeFunctionError(packageResult.error || new Error(packageResult.data?.error || 'Generation failed'));
          toast({ title: parsedError.title, description: parsedError.description, variant: "destructive" });
          return false;
        }

        // Normalize tailoredResume: the AI never includes an `id` per experience/
        // education entry (that's a client-only concern for React keys), so using
        // the raw response directly would give every entry the same undefined key.
        setApplyPackageData({
          ...(packageResult.data as ApplyPackageData),
          tailoredResume: normalizeBuilderResume(packageResult.data.tailoredResume),
        });
        if (!coverLetterResult.error && coverLetterResult.data?.data?.coverLetter) {
          setApplyCoverLetter(coverLetterResult.data.data.coverLetter);
        }
        setIsRecoveryMode(false);
        toast({ title: "Application Package Ready!", description: "Your tailored resume and cover letter are ready below." });
        return true;
      } catch (err) {
        console.error('Apply Assistant regeneration failed:', err);
        toast({ title: "Error", description: "Something went wrong. Please try again.", variant: "destructive" });
        return false;
      } finally {
        setIsRegenerating(false);
      }
    }

    setIsRegenerating(true);

    try {
      let endpoint = '';
      // sessionId is set for EVERY product, not per-branch. The paid-only
      // generators verify it via assertPaidSession, and setting it in one place
      // means a newly-gated endpoint cannot be forgotten in its own branch —
      // which is precisely how the non-stream generators went ungated while
      // their streaming twins were fixed. Harmless where it is not read.
      // The buyer's language, once, for every product (S8-074): only the
      // Apply Assistant branch passed it, so a recovered report came back in
      // English whatever the buyer read.
      let body: Record<string, unknown> = { resumeText, sessionId, language: uiLanguage() };

      if (productKey === 'basicKeywordFix') {
        endpoint = 'generate-keyword-fix';
        if (jobDescription) body.jobDescription = jobDescription;
      } else if (productKey === 'coverLetter') {
        endpoint = 'generate-cover-letter';
        body.jobTitle = 'Target Position';
        body.tone = 'professional';
        if (jobDescription) body.jobDescription = jobDescription;
      } else if (productKey === 'premiumPackage') {
        endpoint = 'generate-premium-package';
        body.jobTitle = 'Target Position';
        if (jobDescription) body.jobDescription = jobDescription;
      } else if (productKey === 'atsDefense') {
        endpoint = 'generate-ats-defense';
        body.sessionId = sessionId;
        // Filter out empty role strings
        const validRoles = (targetRoles || []).filter(r => r.trim().length > 0);
        body.targetRoles = validRoles;
        body.allowRegeneration = true; // Flag to bypass session-used check for recovery
        if (jobDescription) body.jobDescription = jobDescription;
      } else if (productKey === 'careerSnapshot') {
        endpoint = 'generate-career-snapshot';
        if (jobDescription) body.jobDescription = jobDescription;
      } else if (productKey === 'graduateGamePlan') {
        endpoint = 'generate-graduate-gameplan';
        if (jobDescription) body.jobDescription = jobDescription;
      } else if (productKey === 'interviewCoach') {
        endpoint = 'generate-interview-coach';
        if (jobDescription) body.jobDescription = jobDescription;
      } else if (productKey === 'careerPathSimulator') {
        endpoint = 'generate-career-path';
        if (jobDescription) body.jobDescription = jobDescription;
      }

      if (!endpoint) {
        toast({
          title: "Unsupported product",
          description: "Content generation is not available for this product.",
          variant: "destructive"
        });
        return false;
      }

      console.log(`[ProductSuccess] Regenerating content via ${endpoint}`);
      
      const { data, error } = await supabase.functions.invoke(endpoint, { body });

      if (error) {
        console.error('Regeneration error:', error);
        const parsedError = await parseEdgeFunctionError(error);
        toast({
          title: parsedError.title,
          description: parsedError.description,
          variant: "destructive"
        });
        return false;
      }

      // Handle ATS Defense response (has .report)
      if (productKey === 'atsDefense' && data?.report) {
        setAtsDefenseData(data.report);
        // No layout/position data when resumeText came from manual paste/upload
        // recovery rather than the original PDF parse.
        setAtsDefenseResumeText(resumeText);
        setAtsDefenseMultiColumnDetected(undefined);
        setIsRecoveryMode(false);
        toast({
          title: "ATS Defense Report Generated!",
          description: "Your comprehensive analysis is ready below.",
        });
        return true;
      }

      // Handle Career Snapshot response
      if (productKey === 'careerSnapshot' && data?.data) {
        setCareerSnapshotData(data.data);
        setIsRecoveryMode(false);
        toast({
          title: "Career Snapshot Generated!",
          description: "Your career intelligence report is ready below.",
        });
        return true;
      }

      // Handle Graduate Game Plan response
      if (productKey === 'graduateGamePlan' && data?.data) {
        setGraduateGamePlanData(data.data);
        setIsRecoveryMode(false);
        toast({
          title: "Graduate Game Plan Generated!",
          description: "Your action plan is ready below.",
        });
        return true;
      }

      if (data?.data || data?.success) {
        setGeneratedContent(data.data || data);
        setIsRecoveryMode(false);
        toast({
          title: "Content Generated!",
          description: "Your analysis is ready below.",
        });
        return true;
      }

      return false;
    } catch (err) {
      console.error('Regeneration failed:', err);
      toast({
        title: "Error",
        description: "Something went wrong. Please try again.",
        variant: "destructive"
      });
      return false;
    } finally {
      setIsRegenerating(false);
    }
  }, [productKey, sessionId, toast]);

  // Handle file upload for recovery
  const handleRecoveryFileUpload = useCallback(async (file: File) => {
    setRecoveryFile(file);
    setIsParsingFile(true);

    try {
      if (file.type === "text/plain") {
        // In the encoding it was saved in (S14X-283): a UTF-16 file read as
        // UTF-8 came back with a NUL beside every letter. Text that is still
        // not readable is refused in the reader's words, as the landing does.
        const { text, garbled } = await readTextFile(file);
        if (garbled) {
          toast({
            title: t('ingestParsers.refusal.txtUnreadable'),
            description: t('ingestParsers.refusal.txtUnreadableDescription'),
            variant: "destructive",
          });
          setRecoveryFile(null);
          return;
        }
        setRecoveryResumeText(text);
        setIsParsingFile(false);
        return;
      }

      if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
        const formData = new FormData();
        formData.append("file", file);
        
        const { data, error } = await supabase.functions.invoke("parse-pdf", { body: formData });
        
        if (error) throw error;
        if (data?.success && data?.text) {
          setRecoveryResumeText(data.text);
        } else {
          throw new Error("Failed to parse PDF");
        }
      } else if (file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || 
                 file.name.toLowerCase().endsWith(".docx")) {
        const formData = new FormData();
        formData.append("file", file);
        
        const { data, error } = await supabase.functions.invoke("parse-docx", { body: formData });
        
        if (error) throw error;
        if (data?.success && data?.text) {
          setRecoveryResumeText(data.text);
        } else {
          throw new Error("Failed to parse document");
        }
      } else {
        // Unrecognized type (legacy .doc, .rtf, .odt, etc.) — without this,
        // none of the branches above run and the file sits "selected" with no
        // text ever extracted and no indication anything went wrong.
        toast({
          title: t('homepage.toast.unsupportedFileType'),
          description: t('homepage.toast.unsupportedFileTypeDescription'),
          variant: "destructive",
        });
        setRecoveryFile(null);
      }
    } catch (error) {
      console.error('File parsing error:', error);
      // A buyer whose file was refused is told what is wrong with it, not
      // "Edge Function returned a non-2xx status code" (2026-12-20).
      const refused = await parseFailureCopyFromError(t, error);
      toast({
        title: refused?.title ?? t('homepage.toast.docParsingFailed'),
        description: refused?.description ?? t('homepage.toast.docParsingFailedDescription'),
        variant: "destructive"
      });
      setRecoveryFile(null);
    } finally {
      setIsParsingFile(false);
    }
  }, [toast, t]);

  // THE SAVED COPY OF A PURCHASE, PUT ON THE PAGE. recover-purchase answers
  // with every row saved under a reference; the one for this page's product
  // is shown. False when there is none (the caller decides what follows).
  // The scan products have no stored blob to restore: they are not in the map.
  const applyRecoveredPurchase = (purchases: Array<{ productType?: string; generatedContent?: unknown }> | undefined): boolean => {
    const productTypeMap: Record<string, string> = {
      basicKeywordFix: 'basic_keyword_fix',
      coverLetter: 'cover_letter',
      premiumPackage: 'premium_package',
      atsDefense: 'ats_defense',
      careerSnapshot: 'career_snapshot',
      graduateGamePlan: 'graduate_gameplan',
      applyAssistant: 'apply_assistant',
      interviewCoach: 'interview_coach',
      careerPathSimulator: 'career_path_simulator',
    };
    const targetType = productTypeMap[productKey || ''];
    const content = targetType
      ? (purchases ?? []).find((p) => p?.productType === targetType && p?.generatedContent)?.generatedContent as any
      : null;
    if (!content) return false;
    // The same setters verify-product-purchase's copy goes through.
    if (!applySavedContent(content)) setGeneratedContent(content);
    return true;
  };

  // OPENED FROM THE PURCHASE EMAIL, ON ANY DEVICE (commercial-readiness
  // 2026-10-08, item 3). The mail's button carries the session; when the
  // product was already made and saved under it, that copy is shown, not an
  // upload form on a device that never held the resume, and nothing is made
  // twice. Best-effort: a failed lookup falls through to what the page did.
  const showSavedPurchase = async (reference: string): Promise<boolean> => {
    try {
      const { data, error } = await supabase.functions.invoke('recover-purchase', { body: { sessionId: reference } });
      if (error || !data?.found) return false;
      return applyRecoveredPurchase(data.purchases);
    } catch {
      return false;
    }
  };

  // Ref to track if verification has run to prevent double-execution
  const verificationStartedRef = useRef(false);

  useEffect(() => {
    async function verifyAndGenerate() {
      // Prevent double-execution
      if (verificationStartedRef.current) {
        console.log('[ProductSuccess] Verification already started, skipping');
        return;
      }
      
      if (!sessionId) {
        setIsVerifying(false);
        return;
      }

      verificationStartedRef.current = true;

      // An owner re-delivery is not a Stripe session, so verify-product-
      // purchase cannot read it: its saved copy is the purchase.
      if (sessionId.startsWith('manual_regen_')) {
        if (!(await showSavedPurchase(sessionId))) setIsRecoveryMode(true);
        setIsVerifying(false);
        return;
      }

      try {
        // The saved copy, or one made from the résumé the checkout bound
        // (S8-009). While the webhook is still making it the answer is
        // inProgress, and the page asks again rather than making it twice.
        let data: Record<string, any> | null = null;
        let error: { message: string } | null = null;
        for (let tries = 0; ; tries++) {
          const answer = await supabase.functions.invoke('verify-product-purchase', {
            body: { sessionId, generateContent: SERVER_RENDERED.has(productKey ?? '') }
          });
          // A later ask refused (its hourly budget, a blip) after the purchase
          // was confirmed in progress: keep that answer and take the same path
          // as when the asks run out, never "could not verify" for a paid one.
          if (answer.error && data?.inProgress) break;
          data = answer.data as Record<string, any> | null;
          error = answer.error as { message: string } | null;
          // Only a product shown from the saved copy waits for it: the Coach and
          // the Career Path widgets make their own (review of S11-054).
          if (error || !data?.inProgress || !SERVER_RENDERED.has(productKey ?? '') || tries >= VERIFY_POLL_DELAYS_MS.length) break;
          await new Promise((r) => setTimeout(r, VERIFY_POLL_DELAYS_MS[tries]));
        }

        if (error) {
          console.error('Verification error:', error);
          setVerifyRefusal(await verifyRefusalOf(error));
          setVerificationError(error.message);
          setIsVerifying(false);
          return;
        }
        setBuyerEmailOnFile(Boolean(data?.customerEmail));
        // A SALE ONLY ONCE (S13-130): in the tab that started the checkout, or
        // when this answer was the purchase's first use. The purchase email
        // opened again, here or on another device, is a revisit; the scan
        // pack and the Coach / Career Path branches below recorded every one.
        // A scan pack counts what it bought at the catalogue's price a credit,
        // not the catalogue's 10-credit $2 whatever was chosen.
        let scanCreditsBought = 0;
        const countSale = () => {
          if (!productKey || !product) return;
          if (!(reachedInThisTab('checkout_started') || data?.isFirstUse !== false)) return;
          const perPack = (product as { credits?: number }).credits;
          const value = productKey === 'scanPack' && scanCreditsBought > 0 && perPack
            ? Math.round((scanCreditsBought * product.priceUsd / perPack) * 100) / 100
            : product.priceUsd;
          recordPurchase(productKey, value, sessionId);
          clearReferralCode();
        };
        // The roles an ATS Defense buyer named at checkout (S11-074): the
        // recovery form starts from them, and a fallback generation sends them.
        const boughtRoles: string[] = Array.isArray(data?.targetRoles)
          ? (data!.targetRoles as unknown[]).filter((r): r is string => typeof r === 'string' && r.trim().length > 0).slice(0, 3)
          : [];
        if (boughtRoles.length) setRecoveryTargetRoles(boughtRoles);

        // STILL BEING MADE AFTER FIVE MINUTES OF ASKING (S11-140): the server
        // is generating it and mails it when it is ready. Nothing is made
        // again from this tab's résumé while that generation runs.
        // A RÉSUMÉ WAS BOUND AND THE SERVER COULD NOT MAKE IT YET (review of
        // S11-054): the delivery is left generation_failed and the retry sweep
        // makes it from that résumé, saves it and mails it. A copy made here
        // from this tab's résumé would be a second generation and a second,
        // different document. Said the same way as one still being made.
        // NOTHING CAN MAKE IT (S12-054, S12-169): the server says what is
        // missing, or that the product is no longer sold. Checked before the
        // "still being made" answer, which promised a mail that never came.
        if (data?.retired === true && !data?.generatedContent) {
          setRetiredSale(true);
          setIsVerifying(false);
          return;
        }
        if (data?.needsJobPosting === true && !data?.generatedContent) {
          setNeedsJobPosting(true);
          setIsVerifying(false);
          return;
        }

        // CLOSED, AND NO COPY KEPT (S14X-111): the order was delivered, mailed
        // or refunded, so nothing is being made and no mail is coming. The
        // form makes it again; checked before "still being made".
        if (data?.closedNoCopy === true && !data?.generatedContent && SERVER_RENDERED.has(productKey ?? '')) {
          setClosedNoCopy(true);
          setIsRecoveryMode(true);
          setIsVerifying(false);
          return;
        }

        const sweepMakesIt = !data?.generatedContent && data?.hasResumeData === true && SERVER_RENDERED.has(productKey ?? '');
        if (SERVER_RENDERED.has(productKey ?? '') && ((data?.inProgress && !data?.generatedContent) || sweepMakesIt)) {
          setStillBeingMade(true);
          if (productKey && product && (reachedInThisTab('checkout_started') || data.isFirstUse !== false)) {
            recordPurchase(productKey, product.priceUsd, sessionId);
            clearReferralCode();
          }
          setIsVerifying(false);
          return;
        }

        // SCAN CREDITS: CONFIRMED WHOEVER CREDITED THEM (register L3-05). The
        // webhook almost always claims a scan-pack purchase first, and the
        // verifier then answers with no generated content, so the
        // confirmation below used to run almost never: buyers saw no count
        // (or the catalogue's "10"), no balance, and were offered a scan pack
        // again on their next scan while their credits sat unused. Now the
        // Stripe session id from this URL is kept as the browser's proof of
        // the purchase (the scanner spends credits only for a proof), and the
        // count shown is what this purchase bought, read back from the server.
        if (productKey === 'scanPack') {
          rememberCreditSession(sessionId);
          const proven = await fetchProvenCredits([sessionId]);
          const fromContent = data?.generatedContent && typeof data.generatedContent === 'object' && 'credits' in data.generatedContent
            ? Number((data.generatedContent as { credits: number }).credits) || 0
            : 0;
          // THE ADDRESS THE SERVER SHOWS, NEVER MORE (Account UX spec 7). This
          // page opens from a bearer link anyone can be forwarded, so the
          // purchase's address is masked unless the server said this signed-in
          // visitor proved that mailbox (customerEmailMasked false); an older
          // server that does not say is masked here. Nothing is written to
          // this browser's storage from the answer: the next person to buy here
          // must not find this buyer's address in their checkout.
          const serverEmail = typeof data?.customerEmail === 'string' ? data.customerEmail.trim() : '';
          const shownEmail = serverEmail
            ? (data?.customerEmailMasked === false ? serverEmail : maskEmail(serverEmail))
            : proven?.email
              ? (proven.signedIn && proven.mailboxProven ? proven.email : maskEmail(proven.email))
              : '';
          scanCreditsBought = proven?.bought || fromContent;
          setScanCreditsResult({ credits: scanCreditsBought, email: shownEmail });
          window.dispatchEvent(new CustomEvent(CREDITS_UPDATED_EVENT));
        }

        // ALREADY MADE AND SAVED, and verify-product-purchase answered
        // without it (a product it does not render, or a reference it cannot
        // read): recover-purchase's saved copy, not a second generation.
        if (!data?.generatedContent && productKey !== 'scanPack' && await showSavedPurchase(sessionId)) {
          // A sale only in the tab that started this checkout (the webhook
          // finished first). The purchase email opened later, here or on
          // another device, is a revisit: the trackers dedupe per tab and per
          // visitor, never per session. A Pro grant is not a sale (recordPurchase).
          if (productKey && product && reachedInThisTab('checkout_started')) {
            recordPurchase(productKey, product.priceUsd, sessionId);
          }
          setIsVerifying(false);
          return;
        }

        // The server's copy, rendered into the product's own view (S8-009).
        // verify-product-purchase now answers the saved copy whatever the page
        // asked, so a revisit from the purchase email lands here too: it is a
        // sale only in the tab that started the checkout, or when this answer
        // was the purchase's first use (the email-ops rule above, wave 3
        // integration).
        if (productKey !== 'scanPack' && data?.generatedContent && applySavedContent(data.generatedContent)) {
          if (productKey && product && (reachedInThisTab('checkout_started') || data.isFirstUse !== false)) {
            recordPurchase(productKey, product.priceUsd, sessionId);
            clearReferralCode();
          }
          setIsVerifying(false);
          return;
        }
        if (productKey === 'scanPack' && data?.generatedContent) {
          setGeneratedContent(data.generatedContent);
          countSale();
          setIsVerifying(false);
          return;
        }
        
        // Nothing saved and nothing bound to make it from: the premium package
        // and the cover letter are made from this tab's résumé by the same
        // checked, non-stream generators (S11-018), or the form asks for it.
        if ((productKey === 'premiumPackage' || productKey === 'coverLetter') && !data?.generatedContent) {
          const sessionData = getResumeFromSession();
          if (sessionData.resumeText) {
            const success = await regenerateContent(sessionData.resumeText, sessionData.jobDescriptionText || undefined);
            if (!success) setIsRecoveryMode(true);
          } else {
            setIsRecoveryMode(true);
          }
        }

        // For basicKeywordFix without generated content, try recovery
        if (productKey === 'basicKeywordFix' && !data?.generatedContent) {
          console.log('[ProductSuccess] No content generated for keyword fix, attempting recovery');
          const recoveredText = await attemptSessionRecovery();
          if (recoveredText) {
            const success = await regenerateContent(recoveredText);
            if (!success) {
              setIsRecoveryMode(true);
            }
          } else {
            setIsRecoveryMode(true);
          }
        }
        
        // Handle ATS Defense - generate content with session ID
        if (productKey === 'atsDefense') {
          console.log('[ProductSuccess] Generating ATS Defense report');
          const sessionData = getResumeFromSession();
          if (sessionData.resumeText) {
            const { data: atsData, error: atsError } = await supabase.functions.invoke('generate-ats-defense', {
              body: {
                sessionId,
                resumeText: sessionData.resumeText,
                // The checks saved with the report read the layout this tab measured (RC-S12-031).
                multiColumnDetected: getMultiColumnDetectedFromSession() === true,
                targetRoles: boughtRoles,
                language: (() => { try { return localStorage.getItem('i18nextLng') || 'en'; } catch { return 'en'; } })()
              }
            });

            if (atsError) {
              console.error('ATS Defense generation error:', atsError);
              const parsedError = await parseEdgeFunctionError(atsError);
              toast({
                title: parsedError.title,
                description: parsedError.description,
                variant: "destructive"
              });
              setIsRecoveryMode(true);
            } else if (atsData?.report) {
              setAtsDefenseData(atsData.report);
              setAtsDefenseResumeText(sessionData.resumeText);
              setAtsDefenseMultiColumnDetected(getMultiColumnDetectedFromSession());
            } else {
              setIsRecoveryMode(true);
            }
          } else {
            setIsRecoveryMode(true);
          }
        }
        
        // Handle Career Snapshot - generate content with resume
        if (productKey === 'careerSnapshot') {
          console.log('[ProductSuccess] Generating Career Snapshot');
          const sessionData = getResumeFromSession();
          if (sessionData.resumeText) {
            const { data: snapshotData, error: snapshotError } = await supabase.functions.invoke('generate-career-snapshot', {
              body: {
                sessionId, // proves the purchase to the now-gated endpoint
                resumeText: sessionData.resumeText,
                jobDescription: sessionData.jobDescriptionText || undefined,
                language: (() => { try { return localStorage.getItem('i18nextLng') || 'en'; } catch { return 'en'; } })()
              }
            });
            
            if (snapshotError) {
              console.error('Career Snapshot generation error:', snapshotError);
              const parsedError = await parseEdgeFunctionError(snapshotError);
              toast({
                title: parsedError.title,
                description: parsedError.description,
                variant: "destructive"
              });
              setIsRecoveryMode(true);
            } else if (snapshotData?.data) {
              setCareerSnapshotData(snapshotData.data);
            } else {
              setIsRecoveryMode(true);
            }
          } else {
            setIsRecoveryMode(true);
          }
        }

        // Handle Apply Assistant - needs BOTH resumeText and a job posting (reuses
        // the same jobDescriptionText session field the free scan's job-match
        // feature already populates). Unlike other products, a missing job
        // description isn't optional here — fall into recovery mode so the user
        // gets prompted for it explicitly.
        if (productKey === 'applyAssistant') {
          console.log('[ProductSuccess] Generating Apply Assistant package');
          const sessionData = getResumeFromSession();
          if (sessionData.resumeText && sessionData.jobDescriptionText) {
            const [packageResult, coverLetterResult] = await Promise.all([
              supabase.functions.invoke('generate-apply-package', {
                body: {
                  resumeText: sessionData.resumeText,
                  jobPostingText: sessionData.jobDescriptionText,
                  sessionId,
                  language: (() => { try { return localStorage.getItem('i18nextLng') || 'en'; } catch { return 'en'; } })()
                }
              }),
              // The session names the purchase (see the regeneration path above).
              supabase.functions.invoke('generate-cover-letter', {
                body: {
                  resumeText: sessionData.resumeText,
                  jobDescription: sessionData.jobDescriptionText,
                  jobTitle: 'Target Position',
                  tone: 'professional',
                  sessionId,
                  language: (() => { try { return localStorage.getItem('i18nextLng') || 'en'; } catch { return 'en'; } })()
                }
              })
            ]);

            if (packageResult.error || !packageResult.data?.success) {
              console.error('Apply Assistant generation error:', packageResult.error || packageResult.data?.error);
              const parsedError = await parseEdgeFunctionError(packageResult.error || new Error(packageResult.data?.error || 'Generation failed'));
              toast({
                title: parsedError.title,
                description: parsedError.description,
                variant: "destructive"
              });
              setIsRecoveryMode(true);
            } else {
              setApplyPackageData({
                ...(packageResult.data as ApplyPackageData),
                tailoredResume: normalizeBuilderResume(packageResult.data.tailoredResume),
              });
              if (!coverLetterResult.error && coverLetterResult.data?.data?.coverLetter) {
                setApplyCoverLetter(coverLetterResult.data.data.coverLetter);
              }
            }
          } else {
            setIsRecoveryMode(true);
          }
        }

        // Handle Graduate Game Plan - generate content with resume
        if (productKey === 'graduateGamePlan') {
          console.log('[ProductSuccess] Generating Graduate Game Plan');
          const sessionData = getResumeFromSession();
          if (sessionData.resumeText) {
            const { data: gameplanData, error: gameplanError } = await supabase.functions.invoke('generate-graduate-gameplan', {
              body: {
                sessionId, // proves the purchase to the now-gated endpoint
                resumeText: sessionData.resumeText,
                jobDescription: sessionData.jobDescriptionText || undefined,
                language: (() => { try { return localStorage.getItem('i18nextLng') || 'en'; } catch { return 'en'; } })()
              }
            });
            
            if (gameplanError) {
              console.error('Graduate Game Plan generation error:', gameplanError);
              const parsedError = await parseEdgeFunctionError(gameplanError);
              toast({
                title: parsedError.title,
                description: parsedError.description,
                variant: "destructive"
              });
              setIsRecoveryMode(true);
            } else if (gameplanData?.data) {
              setGraduateGamePlanData(gameplanData.data);
            } else {
              setIsRecoveryMode(true);
            }
          } else {
            setIsRecoveryMode(true);
          }
        }
        
        // Handle Interview Coach / Career Path Simulator — these are self-contained
        // widgets (the same ones shown for free on the scan results page) that fetch
        // their own content lazily on user interaction. We only need to hand them the
        // resume text; calling the edge function here ourselves would generate content
        // nobody can see, since there was no render path consuming it.
        if (productKey === 'interviewCoach' || productKey === 'careerPathSimulator') {
          const sessionData = getResumeFromSession();
          if (sessionData.resumeText) {
            setCoachResumeText(sessionData.resumeText);
          } else {
            setIsRecoveryMode(true);
          }
        }
        
        countSale();
      } catch (err) {
        console.error('Verification failed:', err);
        setVerificationError('Failed to verify purchase');
      } finally {
        setIsVerifying(false);
      }
    }

    verifyAndGenerate();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, productKey]);

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast({ title: "Copied!", description: "Content copied to clipboard" });
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      toast({ title: "Failed to copy", variant: "destructive" });
    }
  };

  // The letter as a plain-text file (RC-S12-043).
  const downloadLetter = (text: string) => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cover-letter.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  // Determine if we should show generation progress
  const showGenerationProgress = isVerifying && (
    productKey === 'basicKeywordFix' || 
    productKey === 'coverLetter' || 
    productKey === 'premiumPackage' ||
    productKey === 'atsDefense' ||
    productKey === 'careerSnapshot' ||
    productKey === 'graduateGamePlan' ||
    productKey === 'interviewCoach' ||
    productKey === 'careerPathSimulator'
  );

  // NOTHING CAN MAKE IT YET (S12-054) OR AT ALL (S12-169). Each says what
  // happened and what comes next, and neither tells the buyer to wait for a
  // mail with the product in it.
  if (needsJobPosting || retiredSale) {
    const name = productDisplayName || t('productSuccess.yourContent');
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="pt-32 pb-20">
          <div className="container max-w-2xl text-center" data-testid={needsJobPosting ? "needs-job-posting" : "retired-sale"}>
            <div className="space-y-4">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-primary/10 border border-primary/30">
                <AlertCircle className="w-8 h-8 text-primary" />
              </div>
              {needsJobPosting ? (
                <>
                  <h1 className="text-2xl font-bold">{t('productSuccess.needsJobPosting.title', 'Your {{product}} needs the job posting', { product: name })}</h1>
                  <p className="text-muted-foreground">
                    {t('productSuccess.needsJobPosting.body', 'It is made for one job posting, and none was attached to this purchase, so it could not be made automatically. You will not be charged again.')}
                  </p>
                  <p className="text-muted-foreground">
                    {buyerEmailOnFile
                      ? t('productSuccess.needsJobPosting.emailed', 'We are emailing the address you paid with to ask for it. Reply to that email with the posting (the link or the text) and we will make it and send it to you.')
                      : t('productSuccess.needsJobPosting.noEmail', 'Email {{support}} with this page\'s order reference and the job posting (the link or the text), and we will make it and send it to you.', { support: AUTH_SUPPORT_EMAIL })}
                  </p>
                </>
              ) : (
                <>
                  <h1 className="text-2xl font-bold">{t('productSuccess.retiredSale.title', '{{product}} is no longer sold', { product: name })}</h1>
                  <p className="text-muted-foreground">
                    {t('productSuccess.retiredSale.body', 'Your payment is recorded, but this product stopped being sold before the payment went through, so nothing was made automatically. We have been told and will contact you at the address you paid with.')}
                  </p>
                </>
              )}
              {sessionId && (
                <p className="text-xs text-muted-foreground break-all">
                  {t('productSuccess.orderReference', 'Order reference: {{reference}}', { reference: sessionId })}
                </p>
              )}
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  // STILL BEING MADE (S11-140). The server is generating this purchase and
  // mails it when it is ready; the page says so instead of making a second
  // copy from this tab's résumé.
  if (stillBeingMade) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="pt-32 pb-20">
          <div className="container max-w-2xl text-center" data-testid="still-being-made">
            <div className="space-y-4">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-primary/10 border border-primary/30">
                <Clock className="w-8 h-8 text-primary" />
              </div>
              <h1 className="text-2xl font-bold">{t('productSuccess.stillBeingMade.title', { product: productDisplayName || t('productSuccess.yourContent') })}</h1>
              <p className="text-muted-foreground">
                {buyerEmailOnFile ? t('productSuccess.stillBeingMade.emailed') : t('productSuccess.stillBeingMade.refresh')}
              </p>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (isVerifying) {
    // Show AI generation progress for content products
    if (showGenerationProgress) {
      return (
        <div className="min-h-screen bg-background">
          <Header />
          <AIGenerationProgress 
            isVisible={true} 
            productName={product?.name || t('productSuccess.yourContent')}
          />
          <Footer />
        </div>
      );
    }

    // Standard verification for other products
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="pt-32 pb-20">
          <div className="container max-w-2xl text-center">
            <div className="space-y-6 animate-fade-in">
              <div className="relative inline-flex items-center justify-center">
                <div className="absolute w-20 h-20 rounded-full border-2 border-primary/20" />
                <div className="absolute w-20 h-20 rounded-full border-2 border-transparent border-t-primary animate-spin" />
                <CheckCircle2 className="w-8 h-8 text-primary" />
              </div>
              <h1 className="text-2xl font-bold">{t('productSuccess.verifyingPurchase')}</h1>
              <p className="text-muted-foreground">
                {t('productSuccess.confirmingPayment')}
              </p>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (!product || !info) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="pt-32 pb-20">
          <div className="container max-w-2xl text-center">
            <div className="space-y-6">
              <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-muted border border-border">
                <HelpCircle className="w-10 h-10 text-muted-foreground" />
              </div>
              <h1 className="text-3xl font-bold">{t('productSuccess.purchaseNotFound')}</h1>
              <p className="text-muted-foreground">
                {t('productSuccess.purchaseNotFoundDescription')}
              </p>
              <Button asChild size="lg">
                <Link to="/">
                  <Home className="w-4 h-4 mr-2" />
                  {t('productSuccess.goToHome')}
                </Link>
              </Button>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const isKeywordFix = productKey === 'basicKeywordFix';
  const isCoverLetter = productKey === 'coverLetter';
  const isPremiumPackage = productKey === 'premiumPackage';
  const isAtsDefense = productKey === 'atsDefense';
  const isCareerSnapshot = productKey === 'careerSnapshot';
  const isGraduateGamePlan = productKey === 'graduateGamePlan';
  const isInterviewCoach = productKey === 'interviewCoach';
  const isCareerPathSimulator = productKey === 'careerPathSimulator';
  const isApplyAssistant = productKey === 'applyAssistant';
  const keywordData = isKeywordFix ? generatedContent as KeywordData : null;
  const coverLetterData = isCoverLetter ? generatedContent as CoverLetterData : null;
  const premiumData = isPremiumPackage ? generatedContent as PremiumPackageData : null;

  return (
    <div className="min-h-screen bg-background">
      <Header />
      
      <main className="pt-16 pb-20">
        {/* NO REFERENCE, OR A REFUSAL (S13-128, S13-048): no "Payment
            Successful" or "Thank You" over a link that names no purchase or
            one verify refused; the reason, and what can open it. */}
        {(!sessionId || (verificationError && !isVerifying)) ? (
          <section className="py-12" data-testid={!sessionId ? "no-purchase-reference" : "purchase-refusal"}>
            <div className="container max-w-2xl">
              <div className="p-8 rounded-2xl bg-muted/50 border border-border text-center">
                <AlertCircle className="w-12 h-12 text-destructive mx-auto mb-4" />
                <h1 className="text-2xl font-bold mb-2">
                  {!sessionId ? t('productSuccess.noReference.title', 'This link is missing its purchase reference')
                    : verifyRefusal === 'rate_limited' ? t('productSuccess.refusal.rateLimited.title', 'Too many checks just now')
                    : verifyRefusal === 'refunded' ? t('productSuccess.refusal.refunded.title', 'This purchase was refunded')
                    : verifyRefusal === 'withdrawn' ? t('productSuccess.refusal.withdrawn.title', 'This purchase is no longer available')
                    : verifyRefusal === 'sign_in_again' ? t('productSuccess.refusal.signInAgain.title', 'Sign in to open this')
                    : verifyRefusal === 'busy' ? t('productSuccess.refusal.busy.title', "We couldn't check this purchase just now")
                    : verifyRefusal === 'unpaid' ? t('productSuccess.refusal.unpaid.title', "This payment hasn't completed")
                    : verifyRefusal === 'not_found' ? t('productSuccess.refusal.notFound.title', "We couldn't find this purchase")
                    : t('productSuccess.couldNotVerify')}
                </h1>
                <p className="text-muted-foreground mb-6">
                  {!sessionId ? t('productSuccess.noReference.body', 'A purchase opens from the link in its email, which carries a purchase reference. Paste that link, or the reference itself, below. Nothing here charges you again.')
                    : verifyRefusal === 'rate_limited' ? t('productSuccess.refusal.rateLimited.body', 'Too many purchase checks came from this connection in the last hour. Nothing is wrong with your purchase. Try again later, or open the link from your purchase email on another connection.')
                    : verifyRefusal === 'refunded' ? t('productSuccess.refusal.refunded.body', 'The payment for this purchase was refunded, so it no longer opens. If you think this is a mistake, reply to your purchase email.')
                    : verifyRefusal === 'withdrawn' ? t('productSuccess.refusal.withdrawn.body', 'It came with a plan that is no longer active, or the payment behind it was refunded, so it no longer opens. If you think this is a mistake, contact support.')
                    : verifyRefusal === 'sign_in_again' ? t('productSuccess.refusal.signInAgain.body', 'This link was made before an update to how a plan opens its included tools. Sign in with the account that holds your plan, then open the tool again from its page. While your plan is active it is included, and nothing is charged.')
                    : verifyRefusal === 'busy' ? t('productSuccess.refusal.busy.body', "The payment provider didn't answer in time. Your purchase is safe. Wait a moment and try again.")
                    : verifyRefusal === 'unpaid' ? t('productSuccess.refusal.unpaid.body', "The payment has not been confirmed. Some bank payments take a few days, and you'll get an email when it goes through. If you left the checkout before paying, nothing was charged.")
                    : verifyRefusal === 'not_found' ? t('productSuccess.refusal.notFound.body', "This link doesn't match a purchase we can read: it may be cut short or have expired. If you just paid, wait a moment and try again. Otherwise paste the whole link from your purchase email below, or contact support.")
                    : t('productSuccess.couldNotVerifyDescription')}
                </p>
                {(!sessionId || verifyRefusal === 'not_found') && (
                  <form
                    className="space-y-3 text-left mb-6"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const href = productPageForPaste(pastedReference, productKey);
                      if (!href) { setPasteRefused(true); return; }
                      openPage(href);
                    }}
                  >
                    <label htmlFor="purchase-reference" className="text-sm font-medium">
                      {t('productSuccess.noReference.pasteLabel', 'Your purchase link or reference')}
                    </label>
                    <Input
                      id="purchase-reference"
                      type="text"
                      value={pastedReference}
                      onChange={(e) => { setPastedReference(e.target.value); setPasteRefused(false); }}
                      placeholder={t('productSuccess.recovery.sessionIdPlaceholder')}
                    />
                    {pasteRefused && (
                      <p role="alert" className="text-sm text-destructive">
                        {t('productSuccess.noReference.notALink', "That doesn't contain a purchase reference. Paste the whole link from your purchase email.")}
                      </p>
                    )}
                    <Button type="submit" className="w-full" disabled={!pastedReference.trim()}>
                      {t('productSuccess.noReference.open', 'Open my purchase')}
                    </Button>
                  </form>
                )}
                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                  {sessionId && VERIFY_REFUSAL_RETRIES[verifyRefusal] && (
                    <Button onClick={() => window.location.reload()}>{t('productSuccess.tryAgain')}</Button>
                  )}
                  {sessionId && verifyRefusal === 'sign_in_again' && (
                    <Button asChild data-testid="sign-in-again">
                      <a href="/auth">{t('productSuccess.refusal.signInAgain.button', 'Sign in')}</a>
                    </Button>
                  )}
                  <Button variant="outline" asChild>
                    <a href="mailto:resumeboostersupp@gmail.com">{t('productSuccess.contactSupport')}</a>
                  </Button>
                </div>
              </div>
            </div>
          </section>
        ) : (
        <>
        {/* Success Header */}
        <section className="py-12 relative overflow-hidden">
          <div className="absolute inset-0 pointer-events-none">
            <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-success/10 rounded-full blur-[100px]" />
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-success/0 via-success to-success/0" />
          </div>

          <div className="container max-w-3xl relative">
            <div className="text-center space-y-6 animate-fade-in">
              {/* Success icon */}
              <div className="inline-flex items-center justify-center w-24 h-24 rounded-3xl bg-gradient-to-br from-success/20 to-success/5 border border-success/30">
                <CheckCircle2 className="w-12 h-12 text-success" />
              </div>

              <div>
                <Badge variant="secondary" className="mb-4 bg-success/10 text-success border-success/30">
                  Payment Successful
                </Badge>
                <h1 className="text-3xl md:text-4xl font-bold mb-3">
                  Thank You for Your Purchase!
                </h1>
                <p className="text-lg text-muted-foreground">
                  You've purchased the <span className="text-foreground font-semibold">{productDisplayName}</span>
                </p>
              </div>

              {/* Product summary card */}
              <div className="max-w-md mx-auto p-6 rounded-2xl bg-card border border-border">
                <div className="flex items-center gap-4 mb-4">
                  <div className="w-14 h-14 rounded-xl bg-primary/10 flex items-center justify-center">
                    <Icon className="w-7 h-7 text-primary" />
                  </div>
                  <div className="text-left">
                    <h3 className="font-bold text-lg">{productDisplayName}</h3>
                    <p className="text-sm text-muted-foreground">{product.description}</p>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-4 border-t border-border">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Clock className="w-4 h-4" />
                    <span>{info.deliveryTime}</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Mail className="w-4 h-4" />
                    <span>{info.deliveryMethod}</span>
                  </div>
                </div>
              </div>

              {/* Scan pack / career bundle credits confirmation */}
              {scanCreditsResult && (
                <div className="max-w-md mx-auto p-6 rounded-2xl bg-success/5 border border-success/30 text-left">
                  <div className="flex items-center gap-2 mb-2">
                    <Coins className="w-5 h-5 text-success" />
                    <h3 className="font-bold text-lg text-success">
                      {scanCreditsResult.credits > 0
                        ? t('productSuccess.creditsAdded', { count: scanCreditsResult.credits })
                        : t('scanCredits.yourScanCredits')}
                    </h3>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {scanCreditsResult.email && (
                      <>
                        {t('productSuccess.creditsLiveOn')}{" "}
                        <span className="font-medium text-foreground">{scanCreditsResult.email}</span>.{" "}
                      </>
                    )}
                    {t('productSuccess.creditsBalancePrefix')} <strong>{t('productSuccess.myCredits')}</strong> {t('productSuccess.creditsBalanceSuffix')}
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>
        </>
        )}

        {/* Generated Content Section - Keyword Fix */}
        {isKeywordFix && keywordData && (
          <section className="py-12 border-t border-border/50">
            <div className="container max-w-4xl">
              <div className="text-center mb-8">
                <Badge className="mb-4 bg-primary/10 text-primary border-primary/30">
                  <Sparkles className="w-3 h-3 mr-1" />
                  {t('productSuccess.resultsReady')}
                </Badge>
                <h2 className="text-2xl font-bold mb-2">{t('productSuccess.keywordAnalysisResults')}</h2>
                <p className="text-muted-foreground">{keywordData.summary}</p>
              </div>

              {/* Score */}
              <div className="max-w-sm mx-auto mb-8 p-6 rounded-2xl bg-card border border-border text-center">
                <div className="text-5xl font-bold text-primary mb-2">{keywordData.overallScore}%</div>
                <div className="text-sm text-muted-foreground">{t('productSuccess.currentKeywordScore')}</div>
              </div>

              {/* Missing Keywords */}
              {keywordData.missingKeywords?.length > 0 && (
                <div className="mb-8">
                  <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                    <Target className="w-5 h-5 text-destructive" />
                    Missing Keywords to Add
                  </h3>
                  <div className="grid gap-3">
                    {(keywordData.missingKeywords ?? []).slice(0, 10).map((kw, i) => (
                      <div key={i} className="p-4 rounded-xl bg-card border border-border">
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <div className="flex items-center gap-2 mb-1">
                              <span className="font-semibold">{kw.keyword}</span>
                              <Badge variant={kw.importance === 'critical' ? 'destructive' : kw.importance === 'high' ? 'default' : 'secondary'} className="text-xs">
                                {enumLabel(kw.importance)}
                              </Badge>
                              <Badge variant="outline" className="text-xs">{kw.category}</Badge>
                            </div>
                            <p className="text-sm text-muted-foreground">{kw.suggestion}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Action Verbs */}
              {keywordData.actionVerbs?.length > 0 && (
                <div className="mb-8">
                  <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                    <TrendingUp className="w-5 h-5 text-primary" />
                    Stronger Action Verbs
                  </h3>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {(keywordData.actionVerbs ?? []).slice(0, 6).map((verb, i) => (
                      <div key={i} className="p-4 rounded-xl bg-card border border-border">
                        <div className="flex items-center gap-2 mb-2">
                          {verb.current && (
                            <>
                              <span className="text-muted-foreground line-through">{verb.current}</span>
                              <ArrowRight className="w-4 h-4 text-muted-foreground" />
                            </>
                          )}
                          <span className="font-semibold text-success">{verb.suggested}</span>
                        </div>
                        <p className="text-xs text-muted-foreground">{verb.context}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Skill Gaps */}
              {keywordData.skillGaps?.length > 0 && (
                <div className="mb-8">
                  <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                    <Lightbulb className="w-5 h-5 text-warning" />
                    Skill Gaps to Address
                  </h3>
                  <div className="grid gap-3">
                    {(keywordData.skillGaps ?? []).slice(0, 5).map((gap, i) => (
                      <div key={i} className="p-4 rounded-xl bg-card border border-border">
                        <div className="font-semibold mb-1">{gap.skill}</div>
                        <p className="text-sm text-muted-foreground mb-2">{gap.reason}</p>
                        <p className="text-sm text-success">{gap.howToAdd}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Generated Content Section - Cover Letter */}
        {isCoverLetter && coverLetterData && (
          <section className="py-12 border-t border-border/50">
            <div className="container max-w-3xl">
              <div className="text-center mb-8">
                <Badge className="mb-4 bg-primary/10 text-primary border-primary/30">
                  <Sparkles className="w-3 h-3 mr-1" />
                  {t('productSuccess.coverLetterReady')}
                </Badge>
                <h2 className="text-2xl font-bold mb-2">{t('productSuccess.personalizedCoverLetter')}</h2>
                {coverLetterData.suggestedSubjectLine && (
                  <p className="text-muted-foreground">
                    {t('productSuccess.suggestedSubject')} <span className="text-foreground">{coverLetterData.suggestedSubjectLine}</span>
                  </p>
                )}
              </div>

              {/* Cover Letter Content */}
              <div className="relative">
                <div className="absolute top-4 right-4 z-10 flex gap-2">
                  <Button 
                    variant="secondary" 
                    size="sm"
                    onClick={() => copyToClipboard(coverLetterData.coverLetter)}
                    className="gap-2"
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copied ? t('analysisResults.copied') : t('analysisResults.copy')}
                  </Button>
                  {/* The download the product page promises (RC-S12-043). */}
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => downloadLetter(coverLetterData.coverLetter)}
                    className="gap-2"
                    data-rb-download-letter
                  >
                    <Download className="w-4 h-4" />
                    {t('pastBuyers.downloadLetter')}
                  </Button>
                </div>
                <div className="p-6 md:p-8 rounded-2xl bg-card border border-border">
                  <div className="prose prose-sm max-w-none dark:prose-invert whitespace-pre-wrap">
                    {coverLetterData.coverLetter}
                  </div>
                </div>
              </div>

              {/* Key Skills Highlighted */}
              {coverLetterData.keySkillsHighlighted?.length > 0 && (
                <div className="mt-6">
                  <h3 className="text-sm font-semibold text-muted-foreground mb-3">{t('productSuccess.keySkillsHighlighted')}</h3>
                  <div className="flex flex-wrap gap-2">
                    {coverLetterData.keySkillsHighlighted.map((skill, i) => (
                      <Badge key={i} variant="secondary">{skill}</Badge>
                    ))}
                  </div>
                </div>
              )}

              {/* Alternate Openings */}
              {coverLetterData.alternateOpenings?.length > 0 && (
                <div className="mt-6 p-4 rounded-xl bg-muted/50 border border-border">
                  <h3 className="text-sm font-semibold mb-3">{t('productSuccess.alternativeOpeningLines')}</h3>
                  <ul className="space-y-2">
                    {coverLetterData.alternateOpenings.map((opening, i) => (
                      <li key={i} className="text-sm text-muted-foreground flex items-start gap-2">
                        <span className="text-primary font-bold">{i + 1}.</span>
                        <span>"{opening}"</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Generated Content Section - Premium Package */}
        {isPremiumPackage && premiumData && (
          <section className="py-12 border-t border-border/50">
            <div className="container max-w-4xl">
              <div className="text-center mb-8">
                <Badge className="mb-4 bg-primary/10 text-primary border-primary/30">
                  <Crown className="w-3 h-3 mr-1" />
                  {t('productSuccess.premiumPackageReady')}
                </Badge>
                <h2 className="text-2xl font-bold mb-2">{t('productSuccess.optimizedDocuments')}</h2>
                <p className="text-muted-foreground">
                  {t('productSuccess.tailoredFor', { role: premiumData.jobDetails?.title || t('productSuccess.yourTargetRole') })}
                  {premiumData.jobDetails?.company ? ` ${t('productSuccess.atCompany', { company: premiumData.jobDetails.company })}` : ''}
                </p>
              </div>

              {/* ATS Score Improvement */}
              {premiumData.resume?.atsScore && (
                <div className="max-w-md mx-auto mb-8 p-6 rounded-2xl bg-card border border-border">
                  <div className="flex items-center justify-center gap-6">
                    <div className="text-center">
                      <div className="text-3xl font-bold text-muted-foreground">{premiumData.resume.atsScore.before}%</div>
                      <div className="text-xs text-muted-foreground">{t('productSuccess.before')}</div>
                    </div>
                    <ArrowRight className="w-6 h-6 text-primary" />
                    <div className="text-center">
                      <div className="text-5xl font-bold text-success">{premiumData.resume.atsScore.after}%</div>
                      <div className="text-xs text-muted-foreground">{t('productSuccess.after')}</div>
                    </div>
                  </div>
                  <p className="text-sm text-center text-muted-foreground mt-4">{premiumData.resume.atsScore.improvement}</p>
                </div>
              )}

              {/* Tab Navigation */}
              <div className="flex justify-center gap-2 mb-6">
                <Button
                  variant={activeTab === 'resume' ? 'default' : 'outline'}
                  onClick={() => setActiveTab('resume')}
                  className="gap-2"
                >
                  <FileText className="w-4 h-4" />
                  Optimized Resume
                </Button>
                <Button
                  variant={activeTab === 'coverLetter' ? 'default' : 'outline'}
                  onClick={() => setActiveTab('coverLetter')}
                  className="gap-2"
                >
                  <Mail className="w-4 h-4" />
                  Cover Letter
                </Button>
              </div>

              {/* Resume Tab */}
              {activeTab === 'resume' && premiumData.resume && (
                <div className="space-y-6">
                  {/* Key Changes */}
                  {premiumData.resume.keyChanges?.length > 0 && (
                    <div className="mb-6">
                      <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
                        <TrendingUp className="w-5 h-5 text-success" />
                        Key Improvements Made
                      </h3>
                      <div className="grid gap-3">
                        {premiumData.resume.keyChanges.slice(0, 5).map((change, i) => (
                          <div key={i} className="p-4 rounded-xl bg-card border border-border">
                            <div className="flex items-center gap-2 mb-2">
                              <Badge variant="outline">{change.section}</Badge>
                            </div>
                            <div className="grid md:grid-cols-2 gap-4 text-sm">
                              <div>
                                <span className="text-muted-foreground">Before: </span>
                                <span className="line-through text-muted-foreground/70">{change.before}</span>
                              </div>
                              <div>
                                <span className="text-success">After: </span>
                                <span>{change.after}</span>
                              </div>
                            </div>
                            <p className="text-xs text-muted-foreground mt-2">{change.reason}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Added Keywords */}
                  {premiumData.resume.addedKeywords?.length > 0 && (
                    <div className="mb-6">
                      <h3 className="text-sm font-semibold text-muted-foreground mb-3">{t('productSuccess.keywordsAdded')}</h3>
                      <div className="flex flex-wrap gap-2">
                        {premiumData.resume.addedKeywords.map((kw, i) => (
                          <Badge key={i} variant="secondary" className="bg-success/10 text-success border-success/30">{kw}</Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Rewritten Resume */}
                  <div className="relative">
                    <div className="absolute top-4 right-4 z-10">
                      <Button 
                        variant="secondary" 
                        size="sm"
                        onClick={() => copyToClipboard(premiumData.resume.rewrittenResume)}
                        className="gap-2"
                      >
                        {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        {copied ? t('analysisResults.copied') : t('productSuccess.copyResume')}
                      </Button>
                    </div>
                    <div className="p-6 md:p-8 rounded-2xl bg-card border border-border">
                      <h3 className="font-semibold mb-4 text-primary">{t('productSuccess.yourOptimizedResume')}</h3>
                      <div className="prose prose-sm max-w-none dark:prose-invert whitespace-pre-wrap font-mono text-sm">
                        {premiumData.resume.rewrittenResume}
                      </div>
                    </div>
                  </div>

                  {/* Typeset delivery: the same content as a real document.
                      Seeds the builder (which parses + applies professional
                      PDF/DOCX typography) instead of leaving the $25
                      deliverable as text on a webpage. */}
                  <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                    <div>
                      <p className="text-sm font-semibold text-foreground">Turn this into a typeset document</p>
                      <p className="text-xs text-muted-foreground">Open your rewritten resume in the free builder — professionally formatted PDF and Word export, ready to send.</p>
                    </div>
                    <Button
                      size="sm"
                      className="shrink-0"
                      onClick={() => {
                        // A one-shot seed the builder reads and removes (RC-S12-110): the
                        // scanned résumé every other tool reads stays as it is.
                        try { sessionStorage.setItem('rb_builder_seed', premiumData.resume.rewrittenResume); } catch { /* ignore */ }
                        window.location.href = '/builder';
                      }}
                    >
                      Open in builder →
                    </Button>
                  </div>
                </div>
              )}

              {/* Cover Letter Tab */}
              {activeTab === 'coverLetter' && premiumData.coverLetter && (
                <div className="space-y-6">
                  {premiumData.coverLetter.suggestedSubjectLine && (
                    <p className="text-center text-muted-foreground">
                      {t('productSuccess.suggestedSubject')} <span className="text-foreground">{premiumData.coverLetter.suggestedSubjectLine}</span>
                    </p>
                  )}

                  <div className="relative">
                    <div className="absolute top-4 right-4 z-10">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => copyToClipboard(premiumData.coverLetter.coverLetter)}
                        className="gap-2"
                      >
                        {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        {copied ? t('analysisResults.copied') : t('productSuccess.copyLetter')}
                      </Button>
                    </div>
                    <div className="p-6 md:p-8 rounded-2xl bg-card border border-border">
                      <div className="prose prose-sm max-w-none dark:prose-invert whitespace-pre-wrap">
                        {premiumData.coverLetter.coverLetter}
                      </div>
                    </div>
                  </div>

                  {premiumData.coverLetter.keySkillsHighlighted?.length > 0 && (
                    <div>
                      <h3 className="text-sm font-semibold text-muted-foreground mb-3">{t('productSuccess.keySkillsHighlighted')}</h3>
                      <div className="flex flex-wrap gap-2">
                        {premiumData.coverLetter.keySkillsHighlighted.map((skill, i) => (
                          <Badge key={i} variant="secondary">{skill}</Badge>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Generated Content Section - ATS Defense */}
        {isAtsDefense && atsDefenseData && (
          <section className="py-12 border-t border-border/50">
            <div className="container max-w-4xl">
              <div className="text-center mb-8">
                <Badge className="mb-4 bg-primary/10 text-primary border-primary/30">
                  <ShieldCheck className="w-3 h-3 mr-1" />
                  {t('productSuccess.atsDefenseReady')}
                </Badge>
                <h2 className="text-2xl font-bold mb-2">{t('productSuccess.atsDefenseCompleteReport')}</h2>
                <p className="text-muted-foreground">
                  {t('productSuccess.atsDefenseSubtitle')}
                </p>
              </div>

              <ATSDefenseResults
                data={atsDefenseData}
                resumeText={atsDefenseResumeText || undefined}
                multiColumnDetected={atsDefenseMultiColumnDetected}
              />
            </div>
          </section>
        )}

        {/* Generated Content Section - Career Snapshot */}
        {isCareerSnapshot && careerSnapshotData && (
          <section className="py-12 border-t border-border/50">
            <div className="container max-w-4xl">
              <div className="text-center mb-8">
                <Badge className="mb-4 bg-primary/10 text-primary border-primary/30">
                  <Brain className="w-3 h-3 mr-1" />
                  {t('productSuccess.careerIntelligenceReady')}
                </Badge>
                <h2 className="text-2xl font-bold mb-2">{t('productSuccess.yourCareerSnapshot')}</h2>
                <p className="text-muted-foreground">
                  {t('productSuccess.careerSnapshotSubtitle')}
                </p>
              </div>

              <CareerSnapshotResults data={careerSnapshotData} />
            </div>
          </section>
        )}

        {/* Generated Content Section - Graduate Game Plan */}
        {isGraduateGamePlan && graduateGamePlanData && (
          <section className="py-12 border-t border-border/50">
            <div className="container max-w-4xl">
              <div className="text-center mb-8">
                <Badge className="mb-4 bg-primary/10 text-primary border-primary/30">
                  <Target className="w-3 h-3 mr-1" />
                  {t('productSuccess.gamePlanReady')}
                </Badge>
                <h2 className="text-2xl font-bold mb-2">{t('productSuccess.graduateGamePlan')}</h2>
                <p className="text-muted-foreground">
                  {t('productSuccess.gamePlanSubtitle')}
                </p>
              </div>

              <GraduateGamePlanResults data={graduateGamePlanData} />
            </div>
          </section>
        )}

        {/* Generated Content Section - Apply Assistant */}
        {isApplyAssistant && applyPackageData && (
          <section className="py-12 border-t border-border/50">
            <div className="container max-w-4xl">
              <div className="text-center mb-8">
                <Badge className="mb-4 bg-primary/10 text-primary border-primary/30">
                  <Send className="w-3 h-3 mr-1" />
                  {t('productSuccess.applicationPackageReady')}
                </Badge>
                <h2 className="text-2xl font-bold mb-2">{t('productSuccess.applyAssistant')}</h2>
                <p className="text-muted-foreground">
                  {t('productSuccess.applyAssistantSubtitle')}
                </p>
              </div>

              <ApplyAssistantResults data={applyPackageData} coverLetter={applyCoverLetter || undefined} />
            </div>
          </section>
        )}

        {/* Generated Content Section - Interview Coach / Career Path Simulator */}
        {(isInterviewCoach || isCareerPathSimulator) && (coachResumeText || coachSavedCopy) && (
          <section className="py-12 border-t border-border/50">
            <div className="container max-w-4xl">
              <div className="text-center mb-8">
                <Badge className="mb-4 bg-primary/10 text-primary border-primary/30">
                  <Sparkles className="w-3 h-3 mr-1" />
                  {t('productSuccess.sessionReady')}
                </Badge>
                <h2 className="text-2xl font-bold mb-2">
                  {isInterviewCoach ? t('productSuccess.interviewCoach') : t('productSuccess.careerPathSimulator')}
                </h2>
                <p className="text-muted-foreground">
                  {isInterviewCoach
                    ? t('productSuccess.interviewCoachSubtitle')
                    : t('productSuccess.careerPathSimulatorSubtitle')}
                </p>
              </div>

              {isInterviewCoach ? (
                <CoachWithCopy resumeText={coachResumeText ?? ''} isPremium sessionId={sessionId} savedCopy={coachSavedCopy ?? undefined} />
              ) : (
                <PathWithCopy resumeText={coachResumeText ?? ''} isPremium sessionId={sessionId} savedCopy={coachSavedCopy ?? undefined} />
              )}
            </div>
          </section>
        )}

        {/* AI Generation Progress Overlay for Recovery Mode */}
        <AIGenerationProgress 
          isVisible={isRegenerating} 
          productName={product?.name || t('productSuccess.yourContent')}
        />

        {/* A refused verification is said in place of the success header
            above (S13-048), never under "Payment Successful". */}

        {/* No Generated Content - Show Inline Upload Recovery */}
        {(isKeywordFix || isCoverLetter || isPremiumPackage || isAtsDefense || isCareerSnapshot || isGraduateGamePlan || isInterviewCoach || isCareerPathSimulator || isApplyAssistant) && !generatedContent && !atsDefenseData && !careerSnapshotData && !graduateGamePlanData && !coachResumeText && !coachSavedCopy && !applyPackageData && !verificationError && !isVerifying && !isRegenerating && !!sessionId && (
          <section className="py-12 border-t border-border/50">
            <div className="container max-w-2xl">
              <div className="p-8 rounded-2xl bg-muted/50 border border-border">
                    {closedNoCopy && (
                      <p className="mb-6 rounded-xl border border-border bg-background p-4 text-sm text-foreground" data-testid="closed-no-copy">
                        {t('pastBuyers.closedNoCopy')}
                      </p>
                    )}
                    <div className="text-center mb-6">
                      <Upload className="w-12 h-12 text-primary mx-auto mb-4" />
                      <h3 className="text-xl font-semibold mb-2">
                        {isCareerSnapshot ? t('productSuccess.recovery.titleCareerSnapshot') :
                         isGraduateGamePlan ? t('productSuccess.recovery.titleGraduateGamePlan') :
                         isAtsDefense ? t('productSuccess.recovery.titleAtsDefense') :
                         isPremiumPackage ? t('productSuccess.recovery.titlePremiumPackage') :
                         isCoverLetter ? t('productSuccess.recovery.titleCoverLetter') :
                         isInterviewCoach ? t('productSuccess.recovery.titleInterviewCoach') :
                         isCareerPathSimulator ? t('productSuccess.recovery.titleCareerPathSimulator') :
                         isApplyAssistant ? t('productSuccess.recovery.titleApplyAssistant') :
                         t('productSuccess.recovery.titleKeywordFix')}
                      </h3>
                      <p className="text-muted-foreground">
                        {isCareerSnapshot ?
                          t('productSuccess.recovery.descCareerSnapshot') :
                         isGraduateGamePlan ?
                          t('productSuccess.recovery.descGraduateGamePlan') :
                         isAtsDefense ?
                          t('productSuccess.recovery.descAtsDefense') :
                         isPremiumPackage ?
                          t('productSuccess.recovery.descPremiumPackage') :
                         isCoverLetter ?
                          t('productSuccess.recovery.descCoverLetter') :
                         isInterviewCoach ?
                          t('productSuccess.recovery.descInterviewCoach') :
                         isCareerPathSimulator ?
                          t('productSuccess.recovery.descCareerPathSimulator') :
                         isApplyAssistant ?
                          t('productSuccess.recovery.descApplyAssistant') :
                          t('productSuccess.recovery.descKeywordFix')}
                      </p>
                    </div>

                    {/* Email Recovery Option */}
                    {!showEmailRecovery ? (
                      <div className="text-center mb-6 p-4 rounded-xl bg-primary/5 border border-primary/20">
                        <p className="text-sm text-muted-foreground mb-2">
                          {t('productSuccess.recovery.alreadyPurchased')}
                        </p>
                        <Button
                          variant="link"
                          className="text-primary p-0 h-auto"
                          onClick={() => setShowEmailRecovery(true)}
                        >
                          {t('productSuccess.recovery.recoverResultsLink')}
                        </Button>
                      </div>
                    ) : (
                      <div className="mb-6 p-4 rounded-xl bg-card border border-border">
                        <div className="flex items-center justify-between mb-4">
                          <h4 className="font-medium flex items-center gap-2">
                            <Mail className="w-4 h-4" />
                            {t('productSuccess.recovery.recoverPreviousPurchase')}
                          </h4>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setShowEmailRecovery(false)}
                          >
                            {t('productSuccess.recovery.cancel')}
                          </Button>
                        </div>
                        <p className="text-sm text-muted-foreground mb-3">
                          {t('productSuccess.recovery.pasteLinkHelper')}
                        </p>
                        <div className="space-y-3">
                          <Input
                            type="text"
                            placeholder={t('productSuccess.recovery.sessionIdPlaceholder')}
                            value={recoveryEmail}
                            onChange={(e) => setRecoveryEmail(e.target.value)}
                          />
                          <Button
                            className="w-full gap-2"
                            disabled={!recoveryEmail || isRecoveringByEmail}
                            onClick={async () => {
                              setIsRecoveringByEmail(true);
                              try {
                                // Accept either a raw session ID or a pasted confirmation-email
                                // URL containing ?session_id=... — extract it either way.
                                const sessionIdMatch = recoveryEmail.match(/session_id=([^&\s]+)/);
                                const recoverySessionId = sessionIdMatch ? sessionIdMatch[1] : recoveryEmail.trim();

                                const { data, error } = await supabase.functions.invoke('recover-purchase', {
                                  body: { sessionId: recoverySessionId }
                                });
                                
                                if (error) throw error;
                                
                                if (data?.found && data?.purchases?.length > 0) {
                                  // The saved copy for this page's product
                                  // (scan credits are recovered from the
                                  // "My Credits" widget instead).
                                  if (applyRecoveredPurchase(data.purchases)) {
                                    setShowEmailRecovery(false);
                                    toast({
                                      title: t('productSuccess.recovery.contentRecoveredTitle'),
                                      description: t('productSuccess.recovery.contentRecoveredDescription'),
                                    });
                                  } else {
                                    toast({
                                      title: t('productSuccess.recovery.noMatchingContentTitle'),
                                      description: t('productSuccess.recovery.noMatchingContentDescription'),
                                      variant: "destructive"
                                    });
                                  }
                                } else {
                                  toast({
                                    title: t('productSuccess.recovery.noPurchasesFoundTitle'),
                                    description: t('productSuccess.recovery.noPurchasesFoundDescription'),
                                    variant: "destructive"
                                  });
                                }
                              } catch (err) {
                                console.error('Recovery error:', err);
                                toast({
                                  title: t('productSuccess.recovery.recoveryFailedTitle'),
                                  description: t('productSuccess.recovery.recoveryFailedDescription'),
                                  variant: "destructive"
                                });
                              } finally {
                                setIsRecoveringByEmail(false);
                              }
                            }}
                          >
                            {isRecoveringByEmail ? (
                              <>
                                <Loader2 className="w-4 h-4 animate-spin" />
                                {t('productSuccess.recovery.lookingUp')}
                              </>
                            ) : (
                              <>
                                <Mail className="w-4 h-4" />
                                {t('productSuccess.recovery.recoverMyResults')}
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Requirements checklist */}
                    <div className="p-4 rounded-xl bg-primary/5 border border-primary/20 mb-4">
                      <h4 className="text-sm font-medium mb-3 flex items-center gap-2">
                        <FileText className="w-4 h-4 text-primary" />
                        {t('productSuccess.recovery.whatYouNeed')}
                      </h4>
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 text-sm">
                          <div className={cn(
                            "w-5 h-5 rounded-full flex items-center justify-center text-xs",
                            recoveryResumeText.length >= 50 ? "bg-success text-success-foreground" : "bg-muted text-muted-foreground"
                          )}>
                            {recoveryResumeText.length >= 50 ? <Check className="w-3 h-3" /> : '1'}
                          </div>
                          <span className={recoveryResumeText.length >= 50 ? "text-success" : ""}>
                            {t('productSuccess.recovery.resumeLabel')} <Badge variant="destructive" className="text-[10px] ml-1">{t('productSuccess.recovery.required')}</Badge>
                          </span>
                        </div>
                        {(isCoverLetter || isPremiumPackage || isAtsDefense) && (
                          <div className="flex items-center gap-2 text-sm">
                            <div className={cn(
                              "w-5 h-5 rounded-full flex items-center justify-center text-xs",
                              recoveryJobDescription.length > 50 ? "bg-success text-success-foreground" : "bg-muted text-muted-foreground"
                            )}>
                              {recoveryJobDescription.length > 50 ? <Check className="w-3 h-3" /> : '2'}
                            </div>
                            <span className={recoveryJobDescription.length > 50 ? "text-success" : ""}>
                              {t('productSuccess.recovery.jobDescriptionLabel')} <Badge variant="secondary" className="text-[10px] ml-1">{t('productSuccess.recovery.recommended')}</Badge>
                            </span>
                          </div>
                        )}
                        {isAtsDefense && (
                          <div className="flex items-center gap-2 text-sm">
                            <div className={cn(
                              "w-5 h-5 rounded-full flex items-center justify-center text-xs",
                              recoveryTargetRoles.some(r => r.trim().length > 0) ? "bg-success text-success-foreground" : "bg-muted text-muted-foreground"
                            )}>
                              {recoveryTargetRoles.some(r => r.trim().length > 0) ? <Check className="w-3 h-3" /> : '3'}
                            </div>
                            <span className={recoveryTargetRoles.some(r => r.trim().length > 0) ? "text-success" : ""}>
                              {t('productSuccess.recovery.targetRolesLabel')} <Badge variant="secondary" className="text-[10px] ml-1">{t('productSuccess.recovery.optional')}</Badge>
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* File Upload */}
                    <div className="space-y-4">
                      <label htmlFor="product-success-recovery-file" className="text-sm font-medium text-foreground flex items-center gap-2">
                        <FileText className="w-4 h-4" />
                        {t('productSuccess.recovery.yourResume')}
                        <Badge variant="destructive" className="text-[10px]">{t('productSuccess.recovery.required')}</Badge>
                      </label>
                      {/* A label around a focusable input (S14X-180): a div with
                          onClick around a display:none input was out of reach of
                          Tab and of a screen reader. */}
                      <label
                        htmlFor="product-success-recovery-file"
                        className={cn(
                          "relative block rounded-xl border-2 border-dashed p-6 text-center transition-colors cursor-pointer focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2",
                          recoveryFile ? "border-success bg-success/5" : "border-border hover:border-primary/50 hover:bg-primary/5"
                        )}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          const file = e.dataTransfer.files?.[0];
                          if (file) handleRecoveryFileUpload(file);
                        }}
                      >
                        <input
                          id="product-success-recovery-file"
                          ref={fileInputRef}
                          type="file"
                          accept=".pdf,.docx,.txt"
                          className="sr-only"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            // Cleared, so the same file picked again once it is unlocked is read again.
                            e.target.value = "";
                            if (file) handleRecoveryFileUpload(file);
                          }}
                        />
                        {isParsingFile ? (
                          <div className="flex items-center justify-center gap-2">
                            <Loader2 className="w-5 h-5 animate-spin text-primary" />
                            <span>{t('productSuccess.recovery.parsingFile')}</span>
                          </div>
                        ) : recoveryFile ? (
                          <div className="flex items-center justify-center gap-2 text-success">
                            <CheckCircle2 className="w-5 h-5" />
                            <span>{recoveryFile.name}</span>
                          </div>
                        ) : (
                          <div>
                            <Upload className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
                            <p className="font-medium">{t('productSuccess.recovery.dropOrUpload')}</p>
                            <p className="text-sm text-muted-foreground">{t('productSuccess.recovery.fileTypes')}</p>
                          </div>
                        )}
                      </label>

                      <div className="relative">
                        <div className="absolute inset-0 flex items-center">
                          <div className="w-full border-t border-border" />
                        </div>
                        <div className="relative flex justify-center text-xs uppercase">
                          <span className="bg-muted/50 px-2 text-muted-foreground">{t('productSuccess.recovery.orPasteText')}</span>
                        </div>
                      </div>

                      <Textarea
                        placeholder={t('productSuccess.recovery.pasteResumePlaceholder')}
                        value={recoveryResumeText}
                        onChange={(e) => setRecoveryResumeText(e.target.value)}
                        className="min-h-[150px] resize-none"
                      />

                      {/* Target Roles - ATS Defense specific */}
                      {isAtsDefense && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-sm font-medium text-foreground">
                              {t('productSuccess.recovery.targetJobTitles')}
                              <span className="text-muted-foreground font-normal ml-1">{t('productSuccess.recovery.upToThree')}</span>
                            </label>
                            <Badge variant="secondary" className="text-xs">
                              {t('productSuccess.recovery.multiRoleOptimization')}
                            </Badge>
                          </div>
                          <div className="space-y-2">
                            {recoveryTargetRoles.map((role, index) => (
                              <div key={index} className="flex gap-2">
                                <Input
                                  placeholder={index === 0 ? t('productSuccess.recovery.roleExample1') : index === 1 ? t('productSuccess.recovery.roleExample2') : t('productSuccess.recovery.roleExample3')}
                                  value={role}
                                  onChange={(e) => {
                                    const newRoles = [...recoveryTargetRoles];
                                    newRoles[index] = e.target.value;
                                    setRecoveryTargetRoles(newRoles);
                                  }}
                                />
                                {index > 0 && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => {
                                      setRecoveryTargetRoles(recoveryTargetRoles.filter((_, i) => i !== index));
                                    }}
                                    className="shrink-0"
                                  >
                                    <span className="sr-only">{t('productSuccess.recovery.removeRole')}</span>
                                    ×
                                  </Button>
                                )}
                              </div>
                            ))}
                            {recoveryTargetRoles.length < 3 && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setRecoveryTargetRoles([...recoveryTargetRoles, ''])}
                                className="w-full"
                              >
                                {t('productSuccess.recovery.addAnotherTargetRole')}
                              </Button>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {t('productSuccess.recovery.targetRolesHelper')}
                          </p>
                        </div>
                      )}

                      {/* Job Description - for ATS Defense and other products */}
                      {(isAtsDefense || isKeywordFix || isCoverLetter || isPremiumPackage || isApplyAssistant) && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <label className="text-sm font-medium text-foreground flex items-center gap-2">
                              <Target className="w-4 h-4" />
                              {isApplyAssistant ? t('productSuccess.recovery.jobPosting') : t('productSuccess.recovery.targetJobDescription')}
                              <Badge variant={isApplyAssistant ? 'destructive' : 'secondary'} className="text-[10px]">
                                {isApplyAssistant ? t('productSuccess.recovery.required') : isCoverLetter || isPremiumPackage ? t('productSuccess.recovery.recommended') : t('productSuccess.recovery.optional')}
                              </Badge>
                            </label>
                          </div>
                          <Textarea
                            placeholder={isApplyAssistant
                              ? t('productSuccess.recovery.jobPostingPlaceholder')
                              : t('productSuccess.recovery.jobDescriptionPlaceholder')}
                            value={recoveryJobDescription}
                            onChange={(e) => setRecoveryJobDescription(e.target.value)}
                            className="min-h-[100px] resize-none"
                          />
                          <p className="text-xs text-muted-foreground">
                            {isApplyAssistant
                              ? t('productSuccess.recovery.jobPostingHelper')
                              : t('productSuccess.recovery.jobDescriptionHelper')}
                          </p>
                        </div>
                      )}

                      <Button
                        size="lg"
                        className="w-full gap-2"
                        disabled={
                          !recoveryResumeText || recoveryResumeText.length < 50 || isRegenerating ||
                          (isApplyAssistant && recoveryJobDescription.trim().length < 30)
                        }
                        onClick={() => {
                          if (isInterviewCoach || isCareerPathSimulator) {
                            // These are self-contained widgets that generate their own
                            // content on demand — just hand them the resume text.
                            setCoachResumeText(recoveryResumeText);
                          } else {
                            regenerateContent(
                              recoveryResumeText,
                              recoveryJobDescription || undefined,
                              isAtsDefense ? recoveryTargetRoles : undefined
                            );
                          }
                        }}
                      >
                        {isRegenerating ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            {t('productSuccess.recovery.generating')}
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-4 h-4" />
                            {t('productSuccess.recovery.generate', { item: isKeywordFix ? t('productSuccess.recovery.itemKeywordAnalysis') :
                                      isPremiumPackage ? t('productSuccess.recovery.itemPremiumPackage') :
                                      isAtsDefense ? t('productSuccess.recovery.itemAtsDefenseReport') :
                                      isCareerSnapshot ? t('productSuccess.recovery.itemCareerSnapshotReport') :
                                      isGraduateGamePlan ? t('productSuccess.recovery.itemGraduateGamePlanReport') :
                                      isInterviewCoach ? t('productSuccess.recovery.itemInterviewQuestions') :
                                      isCareerPathSimulator ? t('productSuccess.recovery.itemCareerPaths') :
                                      isApplyAssistant ? t('productSuccess.recovery.itemApplicationPackage') :
                                      t('productSuccess.recovery.itemCoverLetter') })}
                          </>
                        )}
                      </Button>

                      {recoveryResumeText && recoveryResumeText.length < 50 && (
                        <p className="text-sm text-destructive text-center">
                          {t('productSuccess.recovery.resumeTooShort')}
                        </p>
                      )}
                    </div>
              </div>
            </div>
          </section>
        )}

        {/* How It Works */}
        <section className="py-12 border-t border-border/50">
          <div className="container max-w-3xl">
            <div className="text-center mb-8">
              <h2 className="text-2xl font-bold mb-2">{t('productSuccess.howItWorksTitle')}</h2>
              <p className="text-muted-foreground">{t('productSuccess.howItWorksSubtitle')}</p>
            </div>

            <div className="space-y-4">
              {info.howItWorks.map((step, index) => (
                <div 
                  key={index}
                  className="flex items-start gap-4 p-4 rounded-xl bg-card/50 border border-border/50"
                >
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm">
                    {index + 1}
                  </div>
                  <p className="text-foreground pt-1">{step}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Next Steps */}
        <section className="py-12 border-t border-border/50">
          <div className="container max-w-3xl">
            <div className="text-center mb-8">
              <h2 className="text-2xl font-bold mb-2">{t('productSuccess.nextStepsTitle')}</h2>
              <p className="text-muted-foreground">{t('productSuccess.nextStepsSubtitle')}</p>
            </div>

            <div className="grid md:grid-cols-3 gap-4 mb-8">
              {info.nextSteps.map((step, index) => {
                const StepIcon = step.icon;
                return (
                  <div 
                    key={index}
                    className={cn(
                      "relative p-5 rounded-2xl border transition-all hover:shadow-lg",
                      index === 0 
                        ? "bg-primary/5 border-primary/30" 
                        : "bg-card border-border"
                    )}
                  >
                    {index === 0 && (
                      <Badge className="absolute -top-2 left-4 bg-primary text-primary-foreground text-xs">
                        Start Here
                      </Badge>
                    )}
                    <div className={cn(
                      "w-10 h-10 rounded-lg flex items-center justify-center mb-3",
                      index === 0 ? "bg-primary/20" : "bg-accent"
                    )}>
                      <StepIcon className={cn(
                        "w-5 h-5",
                        index === 0 ? "text-primary" : "text-muted-foreground"
                      )} />
                    </div>
                    <h3 className="font-semibold mb-1">{step.title}</h3>
                    <p className="text-sm text-muted-foreground">{step.description}</p>
                  </div>
                );
              })}
            </div>

            {/* Main CTA */}
            <div className="text-center space-y-4">
              <Button asChild size="lg" className="gap-2 shadow-lg shadow-primary/20">
                <Link to="/resume-checker">
                  <Sparkles className="w-4 h-4" />
                  {(isKeywordFix || isCoverLetter || isPremiumPackage) && generatedContent ? 'Scan Another Resume' : 'Get Started Now'}
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </Button>
              {/* Only when the purchase carries an address: an anonymous buyer
                  with none is sent nothing, and was told otherwise (L6-25). */}
              {buyerEmailOnFile && (
                <p className="text-sm text-muted-foreground">
                  A confirmation email has been sent to your inbox
                </p>
              )}
            </div>
          </div>
        </section>

        {/* What's Included */}
        <section className="py-12 border-t border-border/50">
          <div className="container max-w-3xl">
            <div className="text-center mb-8">
              <h2 className="text-2xl font-bold mb-2">{t('productSuccess.whatsIncluded')}</h2>
              <p className="text-muted-foreground">{t('productSuccess.everythingYouGet', { name: product.name })}</p>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              {productFeatures(t, productKey ?? "", product.features).map((feature, index) => (
                <div 
                  key={index}
                  className="flex items-center gap-3 p-3 rounded-lg bg-card/50 border border-border/50"
                >
                  <CheckCircle2 className="w-5 h-5 text-success flex-shrink-0" />
                  <span className="text-sm">{feature}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Feature 6: now that they have an improved resume, show live openings
            to spend it on — closes the paid → board → next-application loop. */}
        {(() => {
          let matchResume = recoveryResumeText || coachResumeText || atsDefenseResumeText || "";
          if (matchResume.length < 100) { try { matchResume = sessionStorage.getItem("rb_resume_text") || sessionStorage.getItem("rb_resume_for_fit") || ""; } catch { /* ignore */ } }
          if (matchResume.trim().length < 100) return null;
          let industry = "";
          try { industry = sessionStorage.getItem("rb_scan_industry") || ""; } catch { /* ignore */ }
          return (
            <section className="py-12 border-t border-border/50">
              <div className="container max-w-3xl">
                <LiveMatches resumeText={matchResume} industry={industry} />
              </div>
            </section>
          );
        })()}

        {/* Help Section */}
        <section className="py-12 border-t border-border/50">
          <div className="container max-w-2xl text-center">
            <div className="p-6 rounded-2xl bg-card border border-border">
              <HelpCircle className="w-8 h-8 text-muted-foreground mx-auto mb-3" />
              <h3 className="font-semibold mb-2">{t('productSuccess.needHelp')}</h3>
              <p className="text-sm text-muted-foreground mb-4">
                {t('productSuccess.needHelpDescription')}
              </p>
              <Button variant="outline" asChild>
                <a href="mailto:resumeboostersupp@gmail.com">
                  <Mail className="w-4 h-4 mr-2" />
                  {t('productSuccess.contactSupport')}
                </a>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
