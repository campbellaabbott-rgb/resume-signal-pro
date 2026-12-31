import { useState, useEffect, useCallback, useRef, useMemo, lazy, Suspense } from "react";
import { scansPerDayFor } from "@/config/scan-allowance";
import { useTranslation } from "react-i18next";
import { SEO } from "@/components/seo/SEO";
import { useSearchParams } from "react-router-dom";
import { useScrollDepth } from "@/hooks/use-scroll-depth";
import { useTimeOnPage } from "@/hooks/use-time-on-page";
import { useFunnelTracking } from "@/hooks/use-funnel-tracking";
import { takeJdHandoff } from "@/lib/jd-handoff";
import { stashedSessionIdFor } from "@/lib/auth-fragment";
import { scannableJobDescription } from "@/lib/job-description-input";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { ResumeUploader } from "@/components/ResumeUploader";
import { AnalysisPreview } from "@/components/AnalysisPreview";
import { SocialProof } from "@/components/SocialProof";
import { AtsCoverage } from "@/components/AtsCoverage";
import { LiveScanStats } from "@/components/LiveScanStats";
import { Footer } from "@/components/Footer";
import { FAQ } from "@/components/FAQ";
import { ComparisonTable } from "@/components/ComparisonTable";
import { ValueComparison } from "@/components/ValueComparison";
// The report UI (~4,300 lines plus chart/diff deps) only renders after a scan
// completes — keeping it out of the landing bundle cuts first-paint JS for the
// visitors most likely to bounce. Same for the post-scan modals below.
const FreeKeywordResults = lazy(() =>
  import("@/components/FreeKeywordResults").then((m) => ({ default: m.FreeKeywordResults }))
);
import { StickyBottomCTA } from "@/components/StickyBottomCTA";
import { FinalCTA } from "@/components/FinalCTA";
const RateLimitUpsell = lazy(() =>
  import("@/components/RateLimitUpsell").then((m) => ({ default: m.RateLimitUpsell }))
);
const TailoredResumeModal = lazy(() =>
  import("@/components/TailoredResumeModal").then((m) => ({ default: m.TailoredResumeModal }))
);
import { ResumeLanguageSuggestion } from "@/components/ResumeLanguageSuggestion";
import { CardErrorBoundary } from "@/components/CardErrorBoundary";
import { PartialResultsNotice } from "@/components/PartialResultsNotice";
import { ReportBoundary } from "@/components/ReportBoundary";
import { useAuth } from "@/contexts/AuthContext";
import { supabase as supabaseClient } from "@/integrations/supabase/client";
const ProductSelectionModal = lazy(() =>
  import("@/components/ProductSelectionModal").then((m) => ({ default: m.ProductSelectionModal }))
);

import { LazySection } from "@/components/LazySection";

import { type JobEntry } from "@/components/JobSelector";

import { HowItWorks } from "@/components/HowItWorks";
import { PRODUCTS } from "@/config/products";
import { AgentMatchesPanel } from "@/components/AgentMatchesPanel";
import { TrustIndicators } from "@/components/TrustIndicators";
import { WhatYouGetSection } from "@/components/WhatYouGetSection";
import { WhyNotChatGPT } from "@/components/WhyNotChatGPT";

import { FloatingUploadButton, FloatingSeeReportButton } from "@/components/FloatingUploadButton";
import { CheckoutOverlay, type CheckoutStep } from "@/components/CheckoutOverlay";
import { FreeReportSignupNudge } from "@/components/FreeReportSignupNudge";
import { checkoutRefusalOfBody } from "@/lib/checkout-refusal";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { scanRefusalCopy, uploadFailureCopy, type ScanRefusalInput } from "@/lib/scan-refusal";
import { resumeFileKind } from "@/lib/upload-file-kind";
import { DownloadReportButton } from "@/components/DownloadReportButton";
import { useCurrency } from "@/hooks/use-currency";
import { useScanCredits, creditSessions, CREDITS_UPDATED_EVENT } from "@/hooks/use-scan-credits";
import { rememberPreStoredResume, forgetPreStoredResume, askToSignInFirst, checkoutPrefillEmail } from "@/hooks/use-product-checkout";
import { loadAuthStrings } from "@/i18n/auth/load";
import { supabase } from "@/integrations/supabase/client";
import { checkoutContext, getVisitorId } from "@/lib/track-transport";
import { consentWasRequired, purchaseTerms, purchaseTermsUnused } from "@/lib/purchase-terms";
import { useBackForwardRestore } from "@/hooks/use-back-forward-restore";
import { resilientCallers, callEdgeFunctionWithRetry, scanFailureKind, shouldRetryScan } from "@/lib/resilient-edge-function";
import { writingToolToast } from "@/lib/writing-refusal";
import { parseFailureCopy, parseNoticeCopy } from "@/lib/parse-failure-copy";
import { readTextFile } from "@/lib/resumeText";
import { MAX_RESUME_LENGTH } from "@/lib/resume-validation";
import { outcomeWasStored, type ScanOutcomeRpcAnswer } from "@/lib/scan-outcome-answer";
import { prepareJobAnalysisScan } from "@/lib/job-analysis-scan";
import { parseEdgeFunctionError } from "@/lib/edge-function-errors";
import { 
  cleanupExpiredResumeData, 
  setResumeData, 
  removeResumeData, 
  setCheckoutRedirect,
  setupUnloadCleanup 
} from "@/hooks/use-resume-storage";
import {
  saveResumeToSession,
  getResumeFromSession,
  clearResumeSession,
  hasResumeInSession,
  setMultiColumnDetectedInSession,
  getMultiColumnDetectedFromSession
} from "@/hooks/use-session-resume";
import { useConversionTracking } from "@/hooks/use-conversion-tracking";
import { useErrorTracking } from "@/hooks/use-error-tracking";
import { useAffiliateTracking, getStoredReferralCode } from "@/hooks/use-affiliate-auth";
import { useStreamingScan, type StreamProgress, clearAllClientScanCaches } from "@/hooks/use-streaming-scan";
import { useScanPrefetch } from "@/hooks/use-scan-prefetch";
import { LANGUAGE_COUNT } from "@/i18n/languages";
import { asFallbackReport, parseNoteFor, streamFallbackDeadline } from "@/lib/scan-fallback";
import { scanMarketFor, scanMarketOptions } from "@/config/scan-markets";
import { textFingerprint } from "@/lib/builder-import";
const ScanFeedback = lazy(() =>
  import("@/components/ScanFeedback").then((m) => ({ default: m.ScanFeedback }))
);

// How many industries the scanner's detection table holds (register L4-09:
// the structured data said 59 beside a table of 58). The table is 78 KB
// gzipped, too heavy to import into the homepage for one number, so the
// count lives here and a test holds it equal to the table itself:
// src/test/the-homepage-states-the-scanners-own-industry-count.test.ts.
const DETECTED_INDUSTRY_COUNT = 58;

/**
 * THE BOARD RANKS THE NEWEST SCAN (sweep MATCH-08). A résumé dropped on the
 * board is kept in this tab and outranks the homepage's scan stash in the
 * board's search for a résumé to rank by. A visitor who dropped an older
 * résumé there, then scanned a newer one here, had the board rank jobs
 * against the older one. A fresh scan here takes the board's drop out of the
 * tab, so the board reads this scan's stash next. Tab storage only, in the
 * visitor's own browser: nothing the platform keeps changes, and the newer
 * résumé is still in the tab under the scan's own key.
 */
const BOARD_DROP_KEY = "rb_board_resume";
function boardRanksTheNewestScan(): void {
  try { sessionStorage.removeItem(BOARD_DROP_KEY); } catch { /* storage blocked: nothing to take out */ }
}

/**
 * THE MAIL'S OUTCOME LINK ASKS BEFORE IT RECORDS (S10-153). The scan-report
 * email links here with ?outcome=&rid=, and the page used to record that
 * answer as it loaded. Mail scanners and link previews open every link in a
 * message, so a scanner's visit was stored as the person's answer. The link
 * now only picks the answer; it is stored when the person presses the button
 * below, as the market-pulse confirmation does. The person's own answer is
 * still recorded, and can be changed before it is.
 */
const EMAILED_OUTCOMES = [
  { id: "interview", labelKey: "scanOutcome.interview" },
  { id: "no_response", labelKey: "scanOutcome.noResponse" },
  { id: "rejected", labelKey: "scanOutcome.rejected" },
] as const;
type EmailedOutcome = { reportId: string; outcome: string };

/**
 * The only report ids the scan-report mail writes into its links: it checks
 * each one against this same shape before it builds a link
 * (send-scan-report/index.ts, where it reads the report id). The card prints
 * the id in its title, so anything else in the address is text a stranger
 * wrote, and such a link shows no card at all.
 */
const EMAILED_REPORT_ID = /^[A-Za-z0-9]{6,32}$/;

/** The answer an outcome link carries, or null when the address carries none the mail could have written. */
function emailedOutcomeFrom(search: string): EmailedOutcome | null {
  const params = new URLSearchParams(search);
  const outcome = params.get("outcome");
  const reportId = params.get("rid") ?? "";
  if (!outcome || !EMAILED_REPORT_ID.test(reportId) || !EMAILED_OUTCOMES.some((o) => o.id === outcome)) return null;
  return { reportId, outcome };
}

/** The link's two parameters leave the address once the person has answered or declined. */
function forgetOutcomeLink(): void {
  const params = new URLSearchParams(window.location.search);
  params.delete("outcome");
  params.delete("rid");
  window.history.replaceState({}, "", window.location.pathname + (params.toString() ? `?${params}` : ""));
}

function EmailedOutcomeConfirm({ asked, onDone }: { asked: EmailedOutcome; onDone: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [outcome, setOutcome] = useState(asked.outcome);
  const [busy, setBusy] = useState(false);

  const save = () => {
    setBusy(true);
    // The one visitor id, from the chokepoint, as the in-report buttons send it.
    const visitor = getVisitorId();
    // The thanks is for a stored answer only (S13-057): a refusal or an error
    // says nothing was recorded, in the visitor's language, and the card stays.
    (supabase.rpc as unknown as (fn: string, args: object) => PromiseLike<unknown>)(
      "record_scan_outcome",
      { p_report_id: asked.reportId, p_outcome: outcome, p_ip: visitor },
    ).then(
      (res) => {
        toast(outcomeWasStored(res as ScanOutcomeRpcAnswer)
          ? { title: t("scanOutcome.recorded") }
          : { title: t("scanOutcome.notSaved"), variant: "destructive" });
        if (outcomeWasStored(res as ScanOutcomeRpcAnswer)) onDone();
      },
      () => toast({ title: t("scanOutcome.notSaved"), variant: "destructive" }),
    ).then(() => setBusy(false));
  };

  return (
    <section className="container max-w-2xl pt-4" data-emailed-outcome>
      <div className="rounded-2xl border border-primary/30 bg-card p-4">
        <p className="text-sm font-semibold text-foreground mb-0.5">
          {t("homeScan.outcome.title", { reportId: asked.reportId })}
        </p>
        <p className="text-xs text-muted-foreground mb-3">{t("homeScan.outcome.body")}</p>
        <div className="flex flex-wrap gap-2 mb-3">
          {EMAILED_OUTCOMES.map((o) => (
            <button
              key={o.id}
              type="button"
              disabled={busy}
              aria-pressed={outcome === o.id}
              onClick={() => setOutcome(o.id)}
              className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
                outcome === o.id
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"
              }`}
            >
              {t(o.labelKey)}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={save}
            className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 disabled:opacity-60 transition-colors"
          >
            {t("homeScan.outcome.save")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onDone}
            className="inline-flex items-center justify-center px-4 py-2 rounded-lg border border-border text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            {t("homeScan.outcome.dismiss")}
          </button>
        </div>
      </div>
    </section>
  );
}

interface FreeKeywordResult {
  detectedLanguage?: { code: string; name: string } | null;
  /** The scanner did not read the whole résumé (S13-008); absent on older responses. */
  resumeTruncated?: boolean;
  /** The résumé's language is one the scan does not grade, or unknown (S13-024); null when it grades it. */
  languageNotice?: { reason?: string; language?: string | null; name?: string | null } | null;
  candidateName?: string | null;
  currentRole?: string;
  industry: string;
  atsScoreEstimate: number;
  industryScoreInsight?: {
    weightsApplied: string;
    strongestArea: string;
    weakestArea: string;
    industryMustHaves: { item: string; present: boolean }[];
  };
  formatGrade: string;
  formatIssue: string;
  resumeLength: { currentPages: number; recommendedPages: number; verdict: "too_short" | "just_right" | "too_long" };
  wordCount?: { current: number; idealMin: number; idealMax: number; verdict: "too_few" | "ideal" | "too_many" };
  experienceLevel?: { level: "entry" | "mid" | "senior" | "executive"; yearsEstimate: string };
  sectionCheck?: { hasContact: boolean; hasSummary: boolean; hasExperience: boolean; hasEducation: boolean; hasSkills: boolean; missingSections: string[]; sectionQuality?: { summary?: "strong" | "adequate" | "thin" | "missing"; experience?: "strong" | "adequate" | "thin" | "missing"; skills?: "strong" | "adequate" | "thin" | "missing"; education?: "strong" | "adequate" | "thin" | "missing" } };
  contactInfo?: { hasEmail: boolean; hasPhone: boolean; hasLinkedIn: boolean; missingItems: string[] };
  topStrength?: { title: string; description: string };
  quantificationScore?: { score: number; verdict: "weak" | "average" | "strong"; tip: string };
  actionVerbGrade?: { grade: string; issue: string };
  readabilityScore?: { score: number; verdict: "hard_to_read" | "readable" | "easy_to_scan"; issue: string };
  bulletImpactScore?: { score: number; verdict: "responsibility_heavy" | "balanced" | "achievement_focused"; tip: string };
  keywordDensity?: { level: "sparse" | "moderate" | "dense"; explanation: string };
  improvementPotential?: { level: "low" | "medium" | "high"; estimatedScoreIncrease: number; topPriority: string };
  redFlags: { issue: string; impact: string; severity?: "critical" | "moderate" | "minor" }[];
  keywords: { keyword: string; reason: string; frequencyWeight?: number; suggestedSection?: 'summary' | 'experience' | 'skills' }[];
  topSkipReasons?: string[];
  powerWords?: Array<string | { word: string; why: string }>;
  weakPhrases?: { phrase: string; suggestion: string }[];
  timelineAnalysis?: { avgTenure: string; progression: "stagnant" | "steady" | "rapid" | "unclear"; hasGaps: boolean; gapNote?: string; totalYears: string };
  industryBenchmark?: { industryAvg: number; comparison: "below" | "at" | "above"; percentile: string };
  quickWins?: { fix: string; timeEstimate: string; impact: "low" | "medium" | "high"; scoreImpact?: number; category?: string }[];
  sampleRewrite?: { before: string; after: string; improvement: string };
  careerSituation?: {
    situation: "career_changer" | "returning_to_workforce" | "military_transition" | "recent_grad" | "standard";
    confidence: "high" | "medium" | "low";
    indicators: string[];
    tailoredAdvice: { tip: string; priority: "critical" | "important" | "helpful"; example?: string }[];
    situationSummary: string;
  };
  // Job matching fields (when job description is provided)
  jobMatchScore?: number;
  jobMatchGrade?: "A" | "B" | "C" | "D";
  matchingSkills?: string[];
  missingSkills?: string[];
  missingSkillsDetailed?: {
    skill: string;
    category: "hard_skill" | "soft_skill" | "tool" | "certification" | "methodology";
    importance: "critical" | "important" | "nice_to_have";
    isImplicit: boolean;
    fixSuggestion: string;
  }[];
  experienceFit?: "underqualified" | "good_fit" | "overqualified";
  titleAlignment?: "poor" | "partial" | "strong";
  jobMatchSummary?: string;
  applicationRecommendation?: {
    recommendation: "strong_apply" | "apply_with_changes" | "apply_as_stretch" | "do_not_apply";
    reasoning: string;
    confidence: "high" | "medium" | "low";
  };
  skillGapActions?: {
    action: string;
    priority: "must_have" | "should_have" | "nice_to_have";
    timeframe: string;
  }[];
  competitiveAssessment?: {
    likelyPosition: "top_candidate" | "competitive" | "middle_of_pack" | "unlikely_to_advance";
    strengthVsField: string;
    weaknessVsField: string;
  };
  formatRecommendation?: {
    recommendedStyle: "traditional" | "modern" | "creative" | "hybrid";
    layoutAdvice: {
      columns: "one_column" | "two_column";
      useColor: boolean;
      visualElements: "minimal" | "moderate" | "rich";
      rationale: string;
    };
    industryNorms: { norm: string; importance: "must_have" | "recommended" | "optional" }[];
    avoidList: string[];
    currentFormatAssessment: {
      isAppropriate: boolean;
      mainIssue: string;
      quickFix: string;
    };
    templateSuggestion: string;
  };
  personalizedCareerInsights?: {
    suggestedHeadline: string;
    nextRoleSuggestions: { title: string; fit: "natural_progression" | "lateral_move" | "stretch_goal"; gapToClose: string }[];
    uniqueValue: string;
    interviewTalkingPoints: { achievement: string; storyAngle: string }[];
    hiddenStrengths: string[];
    personalBrand: { currentBrand: string; idealBrand: string; brandGap: string };
    salaryInsight: { estimatedRange: string; marketPosition: "below_market" | "at_market" | "above_market"; leveragePoints: string[] };
    personalizedEncouragement: string;
  };
  // Enhanced analysis fields (new)
  resumeType?: {
    type: 'chronological' | 'executive_summary' | 'ats_optimized' | 'outreach_referral' | 'hybrid';
    label: string;
    description: string;
    atsRelevance: 'high' | 'medium' | 'low';
    scoringAdjustment: string;
  };
  seniorityLevel?: string;
  dualScore?: {
    atsCompatibility: number;
    recruiterImpact: number;
    atsNote: string;
    recruiterNote: string;
  };
  calibratedLanguage?: {
    headline: string;
    overallTone: 'warning' | 'optimization' | 'praise';
    scoreContext: string;
  };
  usageRecommendations?: {
    channel: string;
    suitability: 'excellent' | 'good' | 'limited' | 'not_recommended';
    note: string;
  }[];
  credibilityIssues?: {
    type: 'date_inconsistency' | 'timeline_overlap' | 'impossible_timeline' | 'gap';
    severity: 'high' | 'medium' | 'low';
    description: string;
    location?: string;
  }[];
  eliteSignals?: {
    type: 'brand_company' | 'large_deal' | 'founding_role' | 'quota_consistency' | 'career_progression';
    signal: string;
    strength: 'high' | 'medium';
  }[];
  contentLocations?: {
    quota?: {
      exists: boolean;
      locations: string[];
      suggestion: string;
    };
    metrics?: {
      exists: boolean;
      locations: string[];
      suggestion: string;
    };
  };
  industryDetection?: {
    detected: string;
    confidence: 'high' | 'medium' | 'low';
    signals: string[];
    aiSuggested?: string;
    detectedRole?: string | null;
    seniorityLevel?: string;
    yearsEstimate?: string | null;
    alternativeIndustries?: string[];
  };
  // Pre-detected weak bullets — quoted directly from the resume
  weakBulletsDetected?: { text: string; role: string; reason: string }[];
  unquantifiedBulletsDetected?: { text: string; role: string }[];
  bulletQuantRate?: number;
  projectedScore?: number | null;
  /** The one fix list the projection is read from (S13-058); absent on older responses. */
  scoreProjection?: { from?: number; to?: number; gain?: number; fixes?: Array<{ kind?: string; label?: unknown; impact?: unknown; minutes?: number }> } | null;
  // Market intelligence
  marketIntelligence?: {
    country: string;
    countryName: string;
    countrySource: string;
    hotSkills: string[];
    risingKeywords: string[];
    cvNorms: string[];
    salaryContext: string | null;
    marketSummary: string;
  };
  skillsRecency?: {
    agingSkills: string[];
    freshSkills: string[];
    freshnessScore: number;
    hasAgingSignals: boolean;
  };
  careerTrajectory?: {
    trajectory: string;
    promotionCount: number;
    industryTransitionDetected: boolean;
    fromIndustry: string | null;
    progressionSummary: string;
  };
  atsSystem?: { system: string; name: string; parsingStrength: string } | null;
  competitiveGap?: {
    missingHighFrequency: string[];
    presentHighFrequency: string[];
    gapScore: number;
  };
  gatedKeywords?: Array<{ keyword: string; category: string; gated: true }>;
  detectionQualityScore?: number;
  resumeTimeline?: {
    totalExperienceMonths: number;
    hasSignificantGap: boolean;
    hasShortTenures: boolean;
    gapPeriods: Array<{ afterTitle: string; monthsGap: number }>;
    averageTenureMonths: number;
    rolesDetected: number;
    summary: string;
  };
  // 10 reporting improvements (batch 1)
  scoreBreakdown?: { keywords: number; format: number; quantification: number };
  additionalRewrites?: Array<{ before: string; after: string; improvement: string }>;
  nextBestAction?: { action: string; why: string; estimatedImpact: string } | null;
  recruiterFirstPassSummary?: string | null;
  formatGradeDrivers?: Array<{ driver: string; impact: string }>;
  // 10 new reporting improvements (batch 2)
  atsParsedPreview?: string;
  peerPercentile?: number;
  applicationPassRate?: number;
  titleLevelMismatch?: { detected: boolean; claimedLevel: string; bulletLevel: string; icVerbs: string[]; tip: string } | null;
  toneAudit?: { passiveCount: number; activeCount: number; firstPersonCount: number; passiveRatio: number; verdict: 'too_passive' | 'mixed' | 'active' };
  sectionWordCounts?: Record<string, { current: number; idealMin: number; idealMax: number; verdict: 'too_few' | 'ideal' | 'too_many' }>;
  // Personalization & coverage batch
  subIndustry?: { id: string; label: string; matchedSignals: string[] } | null;
  jdTargetIndustry?: string | null;
  industryBlend?: { primary: string; secondary: string; primaryPct: number; secondaryPct: number } | null;
  interviewLikelihood?: { band: 'strong' | 'moderate' | 'low' | 'very_low'; composite: number; topFactor: string };
  competitorSilhouette?: {
    archetype: { quantifiedBullets: number; leadershipSignals: number; keywordCoveragePct: number };
    user: { quantifiedBullets: number; leadershipSignals: number; keywordCoveragePct: number };
  };
  fixRoadmap?: {
    steps: Array<{ order: number; step: string; minutes: number; scoreImpact: number; projectedScoreAfter: number }>;
    totalMinutes: number;
    finalProjectedScore: number;
  };
  // Enterprise reporting batch
  reportVerdict?: string | null;
  dualIndustryComparison?: {
    primary: { industry: string; score: number; keywordCoveragePct: number; benchmarkMedian: number };
    secondary: { industry: string; score: number; keywordCoveragePct: number; benchmarkMedian: number };
  } | null;
  premiumTeaser?: { rewritePreview: string; totalRewritesAvailable: number } | null;
  reportCompleteness?: number;
  partialResults?: boolean;
  partialReason?: string;
  /** A backup report whose own reply hid the sections it left empty. */
  partialHidden?: boolean;
  parseQuality?: { verdict: 'good' | 'fair' | 'poor'; wordCount: number; issues: string[] };
  // Emitted by the scan backend but previously never declared here NOR mapped
  // below, so the cards that read them stayed permanently dark (caught only
  // once the real `tsc -p tsconfig.app.json` gate was run).
  countryStandards?: import("@/components/ReportInsightCards").CountryStandardsData | null;
  platformProfileDetected?: { signals: string[] } | null;
  // Emitted by the AI (the `atsCompatibility` object in the analysis schema);
  // reaches the report via the ...result spread and drives the ATS-parsing card.
  atsCompatibility?: { overallRating: string; topIssue?: string; bestFor?: string; worstFor?: string } | null;
  executiveScopeCheck?: {
    level: string;
    signals: { teamSize: string | null; budgetOrPL: string | null; revenueImpact: string | null; boardExposure: boolean; strategicLanguage: boolean };
    presentCount: number;
    missing: string[];
  } | null;
  resumeTriggeredQuestions?: Array<{ question: string; trigger: string; howToPrepare: string }>;
  recruiterPanel?: {
    screener: { verdict: string; wouldPass?: boolean };
    hiringManager: { verdict: string; biggestDoubt?: string };
    hrScreener: { verdict: string; levelRead?: string };
  } | null;
  weakestBullets?: Array<{ original: string; grade: string; issues: string[]; rewrite: string | null; rewriteTemplate?: string | null }>;
  careerChangeBridge?: {
    fromField: string; toField: string; carryOver: string[];
    needsReframing: Array<{ current: string; reframed: string }>;
    gapToClose: string;
  } | null;
  scoreAudit?: { total: number; items: Array<{ label: string; earned: number; possible: number; detail: string }> } | null;
  benchmarkIndustry?: string | null;
  industryNeedsConfirmation?: boolean;
  industryTransition?: { historical: string; recent: string } | null;
  freelanceGuidance?: {
    positioning: string;
    projectsAsExperience: Array<{ project: string; presentAs: string }>;
    employerTransition?: string;
  } | null;
  realBenchmark?: { n: number; median: number; p25: number; p75: number; industry: string } | null;
  industrySpecificChecks?: { industry: string; items: Array<{ label: string; present: boolean; note: string }> } | null;
  reportMeta?: { reportId: string; engineVersion: string; generatedAt: string; industry: string; industryConfidence: string; detectionSource?: string; benchmarkSource: string } | null;
  scoreBand?: { low: number; high: number } | null;
  keywordSource?: { source: 'job_description' | 'onet' | 'model'; occupation?: string; code?: string } | null;
}

const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024; // Matches parse-pdf/parse-docx's server-side limit

// `landing` renders this same page (real scanner included) under a head-term
// SEO route like /resume-checker — unique title/description/FAQ per query
// intent, one scan implementation. See src/data/tool-landings.ts.

/** The report kept across a sign-in started from it (S14X-019), and for how long. */
const PENDING_REPORT_KEY = "rb_pending_report";
const PENDING_REPORT_MAX_MS = 30 * 60 * 1000;

// Brings the free results into view once React has painted them. The page can
// be gone by the time the timer fires (a closed tab, a finished test), so a
// missing document means there is nothing to scroll and nothing was viewed.
function scrollToFreeResults(onShown?: () => void): void {
  setTimeout(() => {
    if (typeof document === "undefined") return;
    document.getElementById("free-results")?.scrollIntoView({ behavior: "smooth" });
    onShown?.();
  }, 100);
}

const Index = ({ landing }: { landing?: import("@/data/tool-landings").ToolLanding } = {}) => {
  const { t, i18n } = useTranslation();

  // Spanish landing routes flip the whole app chrome to Spanish — the visitor
  // searched in Spanish; showing an English page under a Spanish URL would be
  // a bait-and-switch. Reverting on unmount would fight the manual language
  // switcher, so we only set, never unset.
  useEffect(() => {
    if (landing?.lang === "es" && i18n.language !== "es") {
      i18n.changeLanguage("es");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landing?.lang]);
  const { session } = useAuth();
  // Per-scan user context: stated intent + target role, confirmed labels.
  const [scanContext, setScanContext] = useState<{
    situation: string | null;
    targetRole: string;
    confirmedIndustry: string | null;
    confirmedExperience: string | null;
  }>({ situation: null, targetRole: "", confirmedIndustry: null, confirmedExperience: null });

  // Signed-in users start already-calibrated: remembered context prefills the scan.
  useEffect(() => {
    if (!session) return;
    supabaseClient
      .from("user_profiles")
      .select("situation, target_role, confirmed_industry, confirmed_experience")
      .eq("user_id", session.user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        setScanContext(prev => ({
          situation: prev.situation ?? (data as { situation?: string }).situation ?? null,
          targetRole: prev.targetRole || ((data as { target_role?: string }).target_role ?? ""),
          confirmedIndustry: prev.confirmedIndustry ?? (data as { confirmed_industry?: string }).confirmed_industry ?? null,
          confirmedExperience: prev.confirmedExperience ?? (data as { confirmed_experience?: string }).confirmed_experience ?? null,
        }));
      });
  }, [session]);

  const persistScanContext = (ctx: Partial<typeof scanContext>) => {
    const next = { ...scanContext, ...ctx };
    setScanContext(next);
    if (session) {
      supabaseClient.from("user_profiles").upsert({
        user_id: session.user.id,
        situation: next.situation,
        target_role: next.targetRole || null,
        confirmed_industry: next.confirmedIndustry,
        confirmed_experience: next.confirmedExperience,
        updated_at: new Date().toISOString(),
      }).then(({ error }) => { if (error) console.warn("[ScanContext] persist failed:", error.message); });
    }
  };
  const [isLoading, setIsLoading] = useState(false);
  const [isFreeScanLoading, setIsFreeScanLoading] = useState(false);
  const [isCheckoutLoading, setIsCheckoutLoading] = useState(false);
  // WHICH CHECKOUT PRESS IS STILL WANTED (S12-108, CP-035). Close on the
  // overlay only hid it: the hand-off already in flight went on and sent the
  // buyer to Stripe seconds later. Every press takes a number, Close moves the
  // number on, and each step after an await checks it is still the wanted one.
  const checkoutAttemptRef = useRef(0);
  const [checkoutStep, setCheckoutStep] = useState<CheckoutStep>('verifying');
  const [checkoutError, setCheckoutError] = useState<string | undefined>();
  const [checkoutUrl, setCheckoutUrl] = useState<string | undefined>(); // Store URL for fallback
  const [resumeText, setResumeText] = useState<string>("");
  // Only computed for PDF uploads (needs position data from text extraction);
  // undefined for pasted text / DOCX, where the ATS parse simulator skips the
  // layout check entirely rather than guessing.
  const [resumeMultiColumnDetected, setResumeMultiColumnDetectedState] = useState<boolean | undefined>(undefined);
  // Persists alongside the state update so the flag survives into the post-checkout
  // success page (same browser session) for ATS Defense's parse simulation, without
  // needing to re-parse the file or pass it through the checkout/webhook pipeline.
  const setResumeMultiColumnDetected = (value: boolean | undefined) => {
    setResumeMultiColumnDetectedState(value);
    setMultiColumnDetectedInSession(value);
  };
  const [linkedInText, setLinkedInText] = useState<string>("");
  const [jobDescriptionText, setJobDescriptionText] = useState<string>("");
  // ISO-2 country the candidate is applying TO. Empty = auto-detect from the
  // résumé (phone/city) or IP. Set when the user is targeting a specific
  // market, so they get that market's standards instead of their residence's.
  // A country page's "Scan my CV" link names its market (?market=JP,
  // S14X-032): preselected when it is one the scanner has standards for.
  const [targetCountry, setTargetCountry] = useState<string>(() => {
    try { return scanMarketFor(new URLSearchParams(window.location.search).get("market")) ?? ""; } catch { return ""; }
  });
  // The uploaded file's email and phone sit only in its page header, as
  // parse-docx reports it (RC-S13-036): the report's parse check warns.
  const [contactOnlyInHeader, setContactOnlyInHeader] = useState(false);
  // THE RÉSUMÉ ON SCREEN, NUMBERED (NB-15). A pick, a Clear or an edited
  // draft moves it on; a scan started for an earlier résumé drops its
  // answer, its toasts and its history row instead of showing that report
  // under a different résumé.
  const resumeSeqRef = useRef(0);
  // What a reader who signed in from the report was about to do (S14X-019).
  const [pendingIntent, setPendingIntent] = useState<'tailor' | 'interview' | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  // THE PAGE'S RÉSUMÉ IS THE ONE THE UPLOADER SHOWS (register S11-030). Each
  // file read is numbered: an answer for a file the visitor has since
  // replaced or cleared is dropped. The two signals tell the uploader to drop
  // its picked file (a failed read, Clear) and to empty its paste box (Clear).
  const parseSeqRef = useRef(0);
  const [uploadResetSignal, setUploadResetSignal] = useState(0);
  const [pasteResetSignal, setPasteResetSignal] = useState(0);
  // The text the current résumé state holds, for the draft handler to tell a
  // real edit from the same draft sent again (S11-031).
  const resumeTextRef = useRef("");
  const [showFloatingScan, setShowFloatingScan] = useState(false); // Only true after fresh upload / paste-ready
  const [floatingScanTrigger, setFloatingScanTrigger] = useState(0);
  const [freeKeywordResult, setFreeKeywordResult] = useState<FreeKeywordResult | null>(null);
  // A fresh crash boundary for every new result object, so a report that
  // crashed does not keep a later scan's report behind the notice (S8-117).
  const reportSeq = useRef(0);
  const reportBoundaryKey = useMemo(() => ++reportSeq.current, [freeKeywordResult]);
  useEffect(() => { resumeTextRef.current = resumeText; }, [resumeText]);
  const [isCachedResult, setIsCachedResult] = useState(false);

  // Tell the hero's live scan counter a scan just finished so it refetches
  // immediately instead of waiting for its next poll.
  useEffect(() => {
    if (freeKeywordResult) window.dispatchEvent(new Event("scan-completed"));
  }, [freeKeywordResult]);
  const [honeypot, setHoneypot] = useState<string>(""); // Honeypot field for bot detection
  const [preStoredSessionId, setPreStoredSessionId] = useState<string | null>(null);
  const [uploadedJobs, setUploadedJobs] = useState<JobEntry[]>([]);
  const [showRateLimitUpsell, setShowRateLimitUpsell] = useState(false);
  // The server's own reset time for the daily limit (S8-119): the upsell used
  // to print hours to LOCAL MIDNIGHT beside a toast quoting the server's
  // rolling 24-hour window, two different times on one screen.
  const [rateLimitResetHours, setRateLimitResetHours] = useState<number | null>(null);
  const openRateLimitUpsell = (hours?: unknown) => {
    const h = Number(hours);
    setRateLimitResetHours(Number.isFinite(h) && h > 0 ? Math.ceil(h) : null);
    setShowRateLimitUpsell(true);
  };
  const [showTailoredResumeModal, setShowTailoredResumeModal] = useState(false);
  const [showProductModal, setShowProductModal] = useState(false);
  
  const [tailoredResumeContent, setTailoredResumeContent] = useState<any>(null);
  const [isGeneratingTailored, setIsGeneratingTailored] = useState(false);
  const [currentJobForTailoring, setCurrentJobForTailoring] = useState<{ title: string; company?: string; description?: string } | null>(null);
  const { toast } = useToast();
  const { currency } = useCurrency();
  const [searchParams] = useSearchParams();
  useEffect(() => {
    const market = scanMarketFor(searchParams.get("market"));
    if (market) setTargetCountry(market);
  }, [searchParams]);

  // Session-only stash so /jobs can rank postings against the scanned
  // resume. Never persisted server-side — same lifetime as the tab, same
  // privacy stance as the scan itself.
  useEffect(() => {
    if (resumeText && resumeText.length >= 100 && freeKeywordResult) {
      try {
        sessionStorage.setItem("rb_resume_for_fit", resumeText);
        // Detected industry rides along so post-purchase LiveMatches (and any
        // later board handoff) can rank by the right field, not a generic list.
        const ind = (freeKeywordResult as { industry?: string })?.industry;
        if (ind) sessionStorage.setItem("rb_scan_industry", ind);
      } catch { /* ignore */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeText, freeKeywordResult]);

  // Job-board handoff: /jobs stores the selected posting's description in
  // sessionStorage and navigates here with #upload. Prefill the JD so the
  // next scan is a fit check against that exact posting.
  //
  // THE HAND-OFF OUTRANKS THE SESSION (sweep S11-008). The restore effect
  // below runs in the same commit with the first render's empty description,
  // so it used to set the PREVIOUS scan's posting on top of this one: the
  // toast named B and the scan scored A. The hand-off is written to the
  // session here, before that effect reads it, and the restore only fills an
  // empty description.
  // A résumé the board handed over: step 1 says so, and #upload lands on step 1 itself.
  const [handedResume, setHandedResume] = useState(false);
  const handedResumeRef = useRef(false);
  useEffect(() => {
    try {
      const h = takeJdHandoff();
      if (!h) return;
      setJobDescriptionText(h.jd);
      // THE BOARD'S RÉSUMÉ COMES WITH IT (fit panel "Full report", 2026-12-22):
      // the reader already gave it to the board, so it is not asked for again.
      // Saved to the session before the restore effect below reads it, so the
      // restore sets this résumé, not an older scan's.
      if (h.resumeText) { setResumeText(h.resumeText); setHandedResume(true); handedResumeRef.current = true; }
      saveResumeToSession(h.resumeText ?? "", undefined, h.jd);
      toast(h.resumeText
        ? {
          title: t("fitCheck.reportLoadedTitle", "Your résumé and this posting are loaded"),
          description: t("fitCheck.reportLoaded", "{{title}} at {{company}}: run the scan for the full report against this posting.", {
            title: h.title ?? "", company: h.company ?? "",
          }),
        }
        : {
          title: t("jobsPage.fitLoadedTitle", "Job description loaded"),
          description: t("jobsPage.fitLoadedDesc", "{{title}} at {{company}} — upload or paste your resume and the scan will check fit against this posting.", {
            title: h.title ?? "", company: h.company ?? "",
          }),
        });
    } catch { /* malformed handoff — ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Outcome links from the scan-report email land here (?outcome=&rid=). The
  // link only picks the answer: loading the page stores nothing, and the card
  // at the top stores it when the person confirms (EmailedOutcomeConfirm above).
  const [emailedOutcome, setEmailedOutcome] = useState<EmailedOutcome | null>(() =>
    typeof window === "undefined" ? null : emailedOutcomeFrom(window.location.search));
  const closeEmailedOutcome = useCallback(() => {
    forgetOutcomeLink();
    setEmailedOutcome(null);
  }, []);
  const { verifyPurchase } = useScanCredits();
  const { trackButtonClick } = useConversionTracking();
  const { trackRateLimitError, trackApiError } = useErrorTracking();
  const { 
    trackUploadStarted, 
    trackUploadCompleted, 
    trackScanStarted, 
    trackScanCompleted, 
    trackResultsViewed,
    trackProductClicked,
    trackCheckoutStarted 
  } = useFunnelTracking();
  
  // Track affiliate referrals
  useAffiliateTracking();
  
  // Track scroll depth for drop-off analysis
  useScrollDepth('home');
  
  // Track time on page for engagement analysis
  useTimeOnPage('home');
  
  
  // Streaming scan for real-time progress updates
  const { isStreaming, progress: streamingProgress, startStreamingScan, cancelScan } = useStreamingScan();
  
  // Background scan prefetch - starts analysis when user pastes/uploads
  const { 
    triggerBackgroundScan, 
    getBackgroundScanResult, 
    waitForBackgroundScan,
    isBackgroundScanning,
    clearBackgroundScanCache
  } = useScanPrefetch({ 
    resumeText, 
    jobDescriptionText, 
    honeypot 
  });
  
  // Track if we're pre-storing to avoid duplicate calls
  const isPreStoring = useRef(false);

  // Timeout wrapper for promises
  const withTimeout = <T,>(promise: Promise<T>, timeoutMs: number, errorMsg: string): Promise<T> => {
    return Promise.race([
      promise,
      new Promise<T>((_, reject) => 
        setTimeout(() => reject(new Error(errorMsg)), timeoutMs)
      )
    ]);
  };

  // Check network connectivity - uses cached connection health
  const checkConnection = async (): Promise<boolean> => {
    // First check browser's online status
    if (!navigator.onLine) {
      console.log("[Connection] Browser reports offline");
      return false;
    }
    
    // Use cached connection health check to avoid redundant calls
    const { checkConnectionHealth } = await import('@/hooks/use-shared-data');
    return checkConnectionHealth();
  };

  // Cleanup expired data on mount, setup unload handler, and restore from session
  useEffect(() => {
    cleanupExpiredResumeData();
    const cleanup = setupUnloadCleanup();
    
    // Restore resume data from session storage (survives page refresh)
    const sessionData = getResumeFromSession();
    if (sessionData.resumeText && !resumeText) {
      console.log('[Session] Restoring resume from session storage');
      setResumeText(sessionData.resumeText);
    }
    if (sessionData.linkedInText && !linkedInText) {
      setLinkedInText(sessionData.linkedInText);
    }
    if (sessionData.jobDescriptionText) {
      const restored = sessionData.jobDescriptionText;
      // Functional: this closure's jobDescriptionText is the first render's,
      // never a hand-off set earlier in the same commit.
      setJobDescriptionText((prev) => prev || restored);
    }
    
    // HASH NAVIGATION (/#upload from the board's "Check my fit — free scan").
    //
    // THIS USED TO FAIL EVERY TIME, and it is the board's single inbound
    // conversion action. It fired ONE 100ms timeout; at that instant
    // getElementById('upload') is still null, because the lazy route chunk and
    // this page's heavy tree have not painted the uploader yet. The
    // `if (uploadSection)` guard then silently no-opped — while the
    // replaceState BELOW it ran unconditionally, destroying the hash so nothing
    // could ever retry.
    //
    // Measured end state: scrollY 0, #upload at y=1349, viewport 812. The
    // visitor lands 1.66 viewports ABOVE the uploader, on a hero about
    // something else, with their job description invisibly pre-filled and the
    // toast already gone. They asked "how do I match THIS job" and got a
    // generic front page.
    //
    // Now it WAITS for the element and only clears the hash once it has
    // actually scrolled, so a slow chunk retries instead of losing the intent.
    let uploadRaf = 0;
    if (window.location.hash === '#upload') {
      const deadline = Date.now() + 4000;
      const tryScroll = () => {
        const uploadSection = (handedResumeRef.current && document.getElementById('upload-step')) || document.getElementById('upload');
        if (uploadSection) {
          uploadSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
          // Cleared ONLY on success — a miss must stay retryable.
          window.history.replaceState(null, '', window.location.pathname);
          return;
        }
        if (Date.now() < deadline) uploadRaf = requestAnimationFrame(tryScroll);
        // On timeout the hash is deliberately left in place: a visitor who
        // reloads still lands on the uploader rather than the top of the page.
      };
      uploadRaf = requestAnimationFrame(tryScroll);
    }

    return () => {
      if (uploadRaf) cancelAnimationFrame(uploadRaf);
      cleanup?.();
    };
  }, []);

  // The inputs the current pre-stored session was made from, so a scan can
  // tell whether what it analyses is what a purchase would be delivered from.
  const preStoredInputsRef = useRef<string>("");
  const inputsKey = (text: string, linkedIn?: string, jobDesc?: string) =>
    `${text}\u0000${linkedIn ?? ""}\u0000${jobDesc ?? ""}`;

  // A purchase must be made from the résumé on screen: the moment it changes,
  // the pre-stored session (state and the tab's copy) is forgotten.
  // Bumped on every forget, so a store still in flight for the old résumé
  // cannot re-install its id after the résumé changed.
  const preStoreGenRef = useRef(0);
  const forgetPreStored = useCallback(() => {
    preStoreGenRef.current += 1;
    preStoredInputsRef.current = "";
    setPreStoredSessionId(null);
    forgetPreStoredResume();
  }, []);

  // The newest inputs asked for while a store was in flight; stored next.
  const pendingPreStoreRef = useRef<{ text: string; linkedIn?: string; jobDesc?: string } | null>(null);

  // Pre-store resume server-side when text changes (reduces checkout friction)
  const preStoreResume = useCallback(async (text: string, linkedIn?: string, jobDesc?: string): Promise<void> => {
    if (!text || text.length < 50) return;
    const key = inputsKey(text, linkedIn, jobDesc);
    if (key === preStoredInputsRef.current) return;
    if (isPreStoring.current) {
      pendingPreStoreRef.current = { text, linkedIn, jobDesc };
      return;
    }

    isPreStoring.current = true;
    const gen = preStoreGenRef.current;
    try {
      console.log('[PreStore] Storing resume server-side');
      const { data: sessionId, error } = await supabase.rpc('store_temp_resume', {
        p_resume: text,
        p_linkedin: linkedIn || null,
        p_job_description: jobDesc || null
      });

      // A refused store (one of its writer budgets) answers null: there is
      // simply no pre-stored copy, and checkout stores one itself.
      if (!error && typeof sessionId === 'string' && sessionId && gen === preStoreGenRef.current) {
        setPreStoredSessionId(sessionId);
        preStoredInputsRef.current = key;
        // Every purchase button on every page uses this copy while it holds
        // what that button's screen shows (L3-03, bindPurchaseResume).
        rememberPreStoredResume(sessionId, { resumeText: text, linkedInText: linkedIn ?? null, jobDescription: jobDesc ?? null });
        console.log('[PreStore] Resume pre-stored');
      }
    } catch (err) {
      console.warn('[PreStore] Failed to pre-store (will retry at checkout):', err);
    } finally {
      isPreStoring.current = false;
      const next = pendingPreStoreRef.current;
      pendingPreStoreRef.current = null;
      if (next && inputsKey(next.text, next.linkedIn, next.jobDesc) !== preStoredInputsRef.current) {
        void preStoreResumeRef.current?.(next.text, next.linkedIn, next.jobDesc);
      }
    }
  }, []);
  const preStoreResumeRef = useRef<typeof preStoreResume | null>(null);
  preStoreResumeRef.current = preStoreResume;

  // What a scan analyses is what the success page and the server deliver from
  // (register L13-32, L13-31): the session keys are rewritten whole, so a JD
  // or LinkedIn text from an earlier résumé never rides along, and the copy
  // the server keeps is re-made when the inputs changed.
  const rewriteTabInputs = useCallback((text: string, linkedIn?: string, jobDesc?: string) => {
    const multiColumn = getMultiColumnDetectedFromSession();
    clearResumeSession();
    saveResumeToSession(text, linkedIn || undefined, jobDesc || undefined);
    setMultiColumnDetectedInSession(multiColumn);
  }, []);
  const persistScanInputs = useCallback((text: string, linkedIn?: string, jobDesc?: string) => {
    rewriteTabInputs(text, linkedIn, jobDesc);
    if (inputsKey(text, linkedIn, jobDesc) !== preStoredInputsRef.current) {
      forgetPreStored();
      preStoreResume(text, linkedIn, jobDesc);
    }
  }, [rewriteTabInputs, forgetPreStored, preStoreResume]);

  // Show floating scan button when resumeText is available (covers both file upload and text paste)
  useEffect(() => {
    const ready = !!resumeText && resumeText.length > 100;
    setShowFloatingScan(ready && !freeKeywordResult);
  }, [resumeText, freeKeywordResult]);

  useEffect(() => {
    if (searchParams.get("canceled") === "true") {
      toast({
        title: t('homepage.toast.paymentCanceled'),
        description: t('homepage.toast.paymentCanceledDescription'),
        variant: "destructive",
      });
    }
    
    // Handle scan pack purchase success
    if (searchParams.get("scan_pack_success") === "true") {
      const sessionId = stashedSessionIdFor("/", searchParams.get("session_id")).id;
      if (sessionId) {
        (async () => {
          try {
            await verifyPurchase(sessionId);
          } catch (err) {
            toast({
              title: t('homepage.toast.analysisFailed'),
              description: t('homepage.toast.tryAgain'),
              variant: "destructive",
            });
          }
        })();
        // Clean URL
        window.history.replaceState({}, '', window.location.pathname);
      }
    }
    
    if (searchParams.get("scan_pack_canceled") === "true") {
      toast({
        title: t('homepage.toast.purchaseCanceled'),
        description: t('homepage.toast.purchaseCanceledDescription'),
        variant: "destructive",
      });
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [searchParams, toast, verifyPurchase]);

  // A RÉSUMÉ LONGER THAN THE SCANNERS READ IS REFUSED HERE (register S13-008).
  // The scanner answers one over its cap with a 400, so the page used to show
  // a parsed file and then fail the scan. The person is told as soon as the
  // text is read, and the free scan is not sent; the résumé stays on the page
  // (a purchase is made from it as before).
  const tooLongToScan = (text: string): boolean => {
    const length = text.trim().length;
    if (length <= MAX_RESUME_LENGTH) return false;
    toast({
      title: t('homepage.toast.resumeTooLong'),
      description: t('homepage.toast.resumeTooLongDescription', {
        length: length.toLocaleString(i18n.language),
        max: MAX_RESUME_LENGTH.toLocaleString(i18n.language),
      }),
      variant: "destructive",
    });
    return true;
  };

  const handleFileSelect = async (file: File) => {
    // This read's number: a later pick or a Clear makes its answer stale.
    // Taken only once the file passes the size and kind checks below, so a
    // refused file never cancels a read in progress (round 5 review L2).
    let seq = parseSeqRef.current;
    const current = () => seq === parseSeqRef.current;
    // The file that did not become the page's résumé is dropped from the uploader too.
    const failUpload = () => {
      setSelectedFile(null);
      setUploadResetSignal((n) => n + 1);
    };
    // A FILE THAT CANNOT BE READ CHANGES NOTHING (round 5, audit L18/L19):
    // the size and the kind are checked before the page lets go of the
    // résumé and report it holds. The kind is read from the name, any case,
    // with the MIME type as the fallback ("CV.DOCX" with no MIME is a .docx).
    const kind = resumeFileKind(file);
    // Fail fast on size before uploading anything — without this, an oversized
    // file uploads in full over the network only to be rejected by the server's
    // identical 10MB limit, wasting the user's time on a slow connection.
    if (file.size > MAX_UPLOAD_SIZE_BYTES) {
      toast({
        title: t('homepage.toast.fileTooLarge'),
        description: t('homepage.toast.fileTooLargeDescription'),
        variant: "destructive",
      });
      failUpload();
      return;
    }
    // Unrecognized file type (e.g. legacy .doc, .rtf, .odt, .pages): said,
    // and the résumé on the page stays.
    if (!kind) {
      toast({
        title: t('homepage.toast.unsupportedFileType'),
        description: t('homepage.toast.unsupportedFileTypeDescription'),
        variant: "destructive",
      });
      failUpload();
      return;
    }
    seq = ++parseSeqRef.current;
    const resumeSeq = ++resumeSeqRef.current;
    setContactOnlyInHeader(false);
    // The résumé the page held before this file. A read that fails puts its
    // text back (the report goes: a rescan of the same text is free from the
    // scanner's cache), and the toast says so.
    const previousText = resumeTextRef.current;
    const previousMultiColumn = resumeMultiColumnDetected;
    const failRead = (copy: { title: string; description: string }) => {
      // Put back only if nothing replaced the résumé meanwhile (a paste, an
      // edit, Clear): never an older résumé over newer text (review M2).
      const kept = !!previousText.trim() && resumeSeq === resumeSeqRef.current;
      toast({
        title: copy.title,
        description: kept ? `${copy.description} ${t('freeScanPage.upload.keptPrevious')}` : copy.description,
        variant: "destructive",
      });
      failUpload();
      if (kept) {
        setResumeText(previousText);
        setResumeMultiColumnDetected(previousMultiColumn);
        saveResumeToSession(previousText);
      }
    };

    setSelectedFile(file);
    // The previous résumé is not the one on screen any more: nothing may be
    // scanned or bought from it while this file is read (S11-030).
    setResumeText("");
    setResumeMultiColumnDetected(undefined);
    setShowFloatingScan(true); // Show floating button on fresh upload
    setFloatingScanTrigger((v) => v + 1);
    setFreeKeywordResult(null); // Clear previous results
    forgetPreStored(); // A new résumé: no purchase may be made from the old one

    // Clear ALL caches when a new file is uploaded to ensure fresh analysis
    clearBackgroundScanCache();
    clearAllClientScanCaches();

    // Track upload started in funnel
    trackUploadStarted(file.type);

    if (kind === "txt") {
      // In the encoding it was saved in (S14X-283): Notepad's "Unicode" is
      // UTF-16, which a UTF-8 read turned into a NUL beside every letter, and
      // that was scanned. Text that is still not readable is refused.
      const { text, garbled } = await readTextFile(file);
      if (!current()) return;
      if (garbled) {
        failRead({ title: t('ingestParsers.refusal.txtUnreadable'), description: t('ingestParsers.refusal.txtUnreadableDescription') });
        return;
      }
      if (!text.trim()) {
        failRead(uploadFailureCopy(t, { noText: true })!);
        return;
      }
      setResumeText(text);
      setResumeMultiColumnDetected(undefined); // No layout data for plain text
      saveResumeToSession(text); // Persist to session storage
      preStoreResume(text); // Pre-store server-side for faster checkout
      triggerBackgroundScan(text, jobDescriptionText, honeypot); // Start background scan
      trackUploadCompleted(file.size);
      tooLongToScan(text);
      return;
    }

    if (kind === "pdf") {
      setIsLoading(true);
      try {
        const formData = new FormData();
        formData.append("file", file);

        const result = await resilientCallers.parsePdf(formData);
        if (!current()) return;

        if (result.error) {
          // A damaged file or an unreadable font says so in the visitor's
          // language (S11-033, S11-035); a timeout, a dropped connection, a
          // busy or broken parser and a file over the cap say what to try
          // (round 5); anything else keeps the caller's words.
          failRead(parseFailureCopy(t, result.errorBody)
            ?? uploadFailureCopy(t, { httpStatus: result.httpStatus, errorCode: result.error.errorCode })
            ?? { title: result.error.title, description: result.error.description });
          return;
        }

        const data = result.data as { success?: boolean; text?: string; pages?: number; error?: string; multiColumnDetected?: boolean; notice?: string; unreadCharacters?: number };
        if (data?.success && data?.text) {
          setResumeText(data.text);
          setResumeMultiColumnDetected(data.multiColumnDetected);
          saveResumeToSession(data.text); // Persist to session storage
          preStoreResume(data.text); // Pre-store server-side for faster checkout
          triggerBackgroundScan(data.text, jobDescriptionText, honeypot); // Start background scan
          trackUploadCompleted(file.size, Date.now());
          // Characters the PDF does not name were left out: say so, and how to
          // get them read (S11-035).
          const notice = parseNoticeCopy(t, data);
          if (!tooLongToScan(data.text)) toast(notice ?? {
            title: t('homepage.toast.pdfParsedSuccess'),
            description: t('homepage.toast.pdfParsedSuccessDescription', { pages: data.pages }),
          });
        } else {
          // An answer with no text (audit L20: this threw "Failed to parse
          // PDF", which reached the toast in English).
          failRead(parseFailureCopy(t, data as Record<string, unknown>) ?? uploadFailureCopy(t, { noText: true })!);
        }
      } catch (error) {
        if (!current()) return;
        console.error("PDF parsing error:", error);
        failRead({ title: t('homepage.toast.pdfParsingFailed'), description: t('homepage.toast.pdfParsingFailedDescription') });
      } finally {
        if (current()) setIsLoading(false);
      }
      return;
    }

    if (kind === "docx") {
      setIsLoading(true);
      try {
        const formData = new FormData();
        formData.append("file", file);

        const result = await resilientCallers.parseDocx(formData);
        if (!current()) return;

        if (result.error) {
          failRead(parseFailureCopy(t, result.errorBody)
            ?? uploadFailureCopy(t, { httpStatus: result.httpStatus, errorCode: result.error.errorCode })
            ?? { title: result.error.title, description: result.error.description });
          return;
        }

        const data = result.data as { success?: boolean; text?: string; error?: string; contactOnlyInHeader?: unknown };
        if (data?.success && data?.text) {
          setResumeText(data.text);
          setResumeMultiColumnDetected(undefined); // No layout data for DOCX
          // Said by parse-docx once it reports it; absent, no warning.
          setContactOnlyInHeader(data.contactOnlyInHeader === true);
          saveResumeToSession(data.text); // Persist to session storage
          preStoreResume(data.text); // Pre-store server-side for faster checkout
          triggerBackgroundScan(data.text, jobDescriptionText, honeypot); // Start background scan
          trackUploadCompleted(file.size, Date.now());
          if (!tooLongToScan(data.text)) toast({
            title: t('homepage.toast.docParsedSuccess'),
            description: t('homepage.toast.docParsedSuccessDescription'),
          });
        } else {
          failRead(parseFailureCopy(t, data as Record<string, unknown>) ?? uploadFailureCopy(t, { noText: true })!);
        }
      } catch (error) {
        if (!current()) return;
        console.error("DOCX parsing error:", error);
        failRead({ title: t('homepage.toast.docParsingFailed'), description: t('homepage.toast.docParsingFailedDescription') });
      } finally {
        if (current()) setIsLoading(false);
      }
      return;
    }

  };

  // THE NEWEST handleFreeScan, for a toast's "Try again": the toast outlives
  // the render that made it, and a retry must scan the résumé on the page
  // now, never the one the failed scan was handed (round 5).
  const freeScanAgainRef = useRef<(() => void) | null>(null);
  // A REFUSED SCAN SAYS WHAT STOPPED IT (round 5, the "free-scan 429"): a
  // busy model is "busy, try again in a minute", never the hourly upload
  // sentence; the daily limit names its reset and what stays free; each
  // says the résumé is kept and, where a retry can help, offers one.
  // Returns whether the upgrade dialog should open (the daily limit only).
  const toastScanRefusal = (input: ScanRefusalInput, resumeLength: number): boolean => {
    const copy = scanRefusalCopy(t, input, { signedIn: !!session?.user, resumeLength });
    toast({
      title: copy.title,
      description: copy.description,
      variant: "destructive",
      ...(copy.retry
        ? {
            action: (
              <ToastAction altText={t('freeScanPage.refusal.tryAgain')} onClick={() => freeScanAgainRef.current?.()}>
                {t('freeScanPage.refusal.tryAgain')}
              </ToastAction>
            ),
          }
        : {}),
    });
    if (copy.upsell) openRateLimitUpsell(copy.resetHours);
    return copy.upsell;
  };

  const handleFreeScan = async (skipCacheArg?: unknown, jdOverride?: string) => {
    // NOTE: onClick handlers pass a MouseEvent as the first arg; only treat explicit `true` as skipCache.
    const skipCache = skipCacheArg === true;
    const overrideText = typeof skipCacheArg === "string" ? skipCacheArg : undefined;
    // Grade→game-plan rescan: a posting pasted in the report arrives here
    // directly (state updates are async, so the param wins over state). The
    // uploader's own JD box also arrives as this argument (register L13-31).
    // Never a link: the primary and the streaming fallback both send this
    // (scannableJobDescription, sweep S11-032).
    const jdForScan = scannableJobDescription(typeof jdOverride === "string" ? jdOverride : jobDescriptionText) || undefined;
    if (typeof jdOverride === "string" && jdOverride !== jobDescriptionText) setJobDescriptionText(jdOverride);

    // Warm the lazy report chunk while the scan runs so results render instantly.
    import("@/components/FreeKeywordResults").catch(() => {});
    const contentToAnalyze = (overrideText ?? resumeText).trim();

    // If the scan was triggered from the paste box, keep the UI preview in sync.
    if (overrideText && overrideText.trim() && overrideText.trim() !== resumeText) {
      // Funnel: the paste-box scan button skips handleTextSubmit, so upload
      // events must fire here or the whole paste cohort is invisible.
      trackUploadStarted('pasted_text');
      trackUploadCompleted(overrideText.trim().length);
      setResumeText(overrideText.trim());
      // The draft handler sees this text as no edit (NB-15 counts edits).
      resumeTextRef.current = overrideText.trim();
    }
    // The résumé this scan is for: a later pick, Clear or edit makes it stale.
    const scanSeq = resumeSeqRef.current;
    const stale = () => scanSeq !== resumeSeqRef.current;
    setPendingIntent(null);

    // WHAT IS SCANNED IS WHAT A PURCHASE IS MADE FROM (register L13-32). This
    // used to run only when the paste box's text differed from state, which
    // the draft handler had already synced, so a paste-mode scan never saved
    // anything: the success page then generated paid products from an
    // earlier upload, or found no résumé at all. Now every scan writes the
    // session whole and re-stores the server copy when the inputs changed.
    // Over the scanners' cap: said, and nothing is stored or sent (S13-008).
    if (tooLongToScan(contentToAnalyze)) return;

    if (contentToAnalyze) {
      persistScanInputs(contentToAnalyze, linkedInText || undefined, jdForScan);
    }

    if (!contentToAnalyze) {
      toast({
        title: t('homepage.toast.noResumeProvided'),
        description: t('homepage.toast.noResumeProvidedDescription'),
        variant: "destructive",
      });
      return;
    }

    // Experience level and role are now extracted from the scan itself

    setIsFreeScanLoading(true);
    setIsCachedResult(false); // Reset cached state
    
    // Track scan started in funnel
    trackScanStarted();
    // The scan's window starts at the press: the backup scanner below may run
    // only inside it (src/lib/scan-fallback.ts, S11-150).
    const scanStartedAt = Date.now();

    try {
      // Check if we have a background scan result ready (from paste/upload prefetch)
      let result: any = null;
      
      if (!skipCache) {
        // First check if background scan already completed
        result = getBackgroundScanResult(contentToAnalyze);
        
        // If not ready but in progress, wait for it (up to 8s)
        if (!result && isBackgroundScanning()) {
          console.log('[FreeScan] Background scan in progress, waiting...');
          result = await waitForBackgroundScan(contentToAnalyze, 8000);
        }
        
        // Prefetched results come from the streaming fork, which returns the
        // OLD report shape (no verdict/roadmap/panel fields). Only use them if
        // they carry the enriched shape — otherwise run a real scan.
        if (result && !(result as { reportVerdict?: unknown }).reportVerdict) {
          console.log('[FreeScan] Discarding prefetched result — legacy shape without enriched report fields');
          result = null;
        }
        if (result) {
          console.log('[FreeScan] Using prefetched background scan result');
          setIsCachedResult(true);
        }
      }

      // PRIMARY: the enriched non-streaming endpoint. It returns the full
      // report (verdict, fix roadmap, recruiter panel, X-ray data, exec scope)
      // and — because supabase.functions.invoke attaches the session JWT —
      // signed-in users get their higher daily scan limit. The streaming fork
      // below is a fallback only until it reaches feature parity.
      if (!result) {
        console.log('[FreeScan] Running enriched non-streaming scan');
        // What the visitor told the scanner, sent to the primary and to the
        // backup alike (S14X-118).
        const userContext = {
          situation: scanContext.situation || undefined,
          targetRole: scanContext.targetRole || undefined,
          confirmedIndustry: scanContext.confirmedIndustry || undefined,
          confirmedExperience: scanContext.confirmedExperience || undefined,
        };
        const scanResult = await resilientCallers.freeKeywordScan({
          resumeText: contentToAnalyze,
          jobDescriptionText: jdForScan,
          honeypot,
          skipCache,
          targetCountry: targetCountry || undefined,
          userContext,
          // Purchased credits past the daily limit: the Stripe sessions this
          // browser bought them with are its proof (signed-in accounts prove
          // theirs with the session JWT). A typed email proves nothing and is
          // no longer sent (defect sweep 2.07).
          creditSessions: creditSessions(),
        });

        if (stale()) return;
        if (scanResult.error) {
          const failure = scanFailureKind(scanResult);
          const refusal: ScanRefusalInput = {
            httpStatus: scanResult.httpStatus,
            body: scanResult.errorBody ?? null,
            errorCode: scanResult.error.errorCode,
            title: scanResult.error.title,
            description: scanResult.error.description,
          };
          if (failure === 'daily_limit') {
            const body = scanResult.errorBody ?? {};
            trackRateLimitError('free-keyword-scan', Number(body.scansUsed) || 0, Number(body.scansLimit) || scansPerDayFor(!!session?.user));
            toastScanRefusal(refusal, contentToAnalyze.length);
            return;
          }
          if (failure === 'refused') {
            // A region, a too-short résumé, the hourly request budget or a
            // busy gateway: the primary's answer stands. The streaming fork is
            // never asked to do what the primary refused (defect sweep 2.05).
            // Said for what it is (round 5): the model's 429 is busy, not a limit.
            toastScanRefusal(refusal, contentToAnalyze.length);
            return;
          }

          // FALLBACK (outages only): the streaming fork. Older report shape
          // (fewer cards) but keeps scans working if the primary is down. It
          // runs only inside the scan's window, and its report is marked
          // partial with the reason, since it has no rule-based clamp and no
          // audit trail (S11-150).
          const fallbackDeadline = streamFallbackDeadline(scanStartedAt);
          console.warn(`[FreeScan] Primary endpoint failed, ${fallbackDeadline === null ? 'too late in the window for' : 'falling back to'} the streaming scan`);
          const streamResult = fallbackDeadline === null ? null : await startStreamingScan(contentToAnalyze, {
            jobDescriptionText: jdForScan,
            honeypot,
            skipCache,
            targetCountry: targetCountry || undefined,
            deadlineAt: fallbackDeadline,
            userContext,
            onProgress: (progress) => {
              console.log('[StreamingScan] Progress:', progress.stage, progress.progress + '%');
            },
            onError: (error) => {
              console.error('[StreamingScan] Error:', error);
            },
          });
          if (stale()) return;
          if (streamResult) {
            result = asFallbackReport(streamResult);
          } else {
            trackApiError('free-keyword-scan', 500, scanResult.error.description);
            toastScanRefusal(refusal, contentToAnalyze.length);
            return;
          }
        }

        const data = scanResult.data as any;
        // Convert primary response to the result shape (skip if the streaming
        // fallback above already produced a result)
        if (result) {
          // streaming fallback result already set
        } else if (data?.success) {
          result = {
            success: true,
            cached: data.cached,
            industry: data.industry,
            atsScoreEstimate: data.atsScoreEstimate,
            formatGrade: data.formatGrade,
            formatIssue: data.formatIssue,
            experienceLevel: data.experienceLevel,
            sectionCheck: data.sectionCheck,
            topStrength: data.topStrength,
            redFlags: data.redFlags,
            keywords: data.keywords,
            quickWins: data.quickWins,
            improvementPotential: data.improvementPotential,
            ...data, // Include all other fields
          };
        } else if (data?.rateLimited) {
          trackRateLimitError('free-keyword-scan', data.scansUsed, data.scansLimit);
          toastScanRefusal({ httpStatus: 429, body: data }, contentToAnalyze.length);
          return;
        } else {
          // An answer with no report: said as the scanner's problem, in the
          // reader's language (it used to throw the server's English).
          toastScanRefusal({ httpStatus: 500, body: data ?? null }, contentToAnalyze.length);
          return;
        }
      }

      // Answered for a résumé no longer on screen: nothing is shown (NB-15).
      if (stale()) return;

      // Handle rate limiting. THE HOURLY BUDGET IS NOT THE DAILY LIMIT
      // (S14X-182): the backup scanner answers the shared request budget
      // (code rate_limited_budget) and a busy analyser with rateLimited too.
      // Those say to try again soon, with no upgrade pitch; only a spent day
      // (daily_scan_limit, or no code from an older scanner) opens the upsell.
      if (result?.rateLimited && (result as any).code && (result as any).code !== 'daily_scan_limit') {
        // The fork's hourly budget or a busy analyser (its body has no status).
        toastScanRefusal({ body: result as Record<string, unknown> }, contentToAnalyze.length);
        return;
      }
      if (result?.rateLimited) {
        trackRateLimitError('free-keyword-scan', (result as any).scansUsed, (result as any).scansLimit);
        // A spent day, from either scanner: named in the reader's language,
        // with its reset and what stays free (round 5).
        toastScanRefusal({ body: { ...(result as Record<string, unknown>), code: 'daily_scan_limit' } }, contentToAnalyze.length);
        return;
      }

      if (result?.success) {
        // Purchased-credit receipt: only a fresh, full report carries one
        // (the server never caches it, and gives the credit back otherwise).
        if ((result as any).creditUsed && !(result as any).cachedReport) {
          const remaining = (result as any).creditsRemaining;
          // In the reader's language (S14X-253).
          toast({
            title: t('freeScanPage.toast.creditUsedTitle'),
            description: remaining != null
              ? t('freeScanPage.toast.creditUsedRemaining', { remaining })
              : t('freeScanPage.toast.creditUsed'),
          });
          window.dispatchEvent(new CustomEvent(CREDITS_UPDATED_EVENT));
        }

        // Track if this was a cached result
        setIsCachedResult(!!result.cached);

        // This scan, not an older résumé dropped on the board, is what the board ranks by.
        boardRanksTheNewestScan();
        setFreeKeywordResult({
          // Spread the raw scan result FIRST so every backend-emitted field
          // flows through; the curated keys below then override with their
          // defaults/transforms. This kills an entire bug class: the hand-
          // maintained list silently dropped ~19 fields the backend emits and
          // the report reads (dualScore, seniorityLevel, resumeType,
          // calibratedLanguage, usageRecommendations, credibilityIssues,
          // countryStandards, …) → their cards never rendered.
          ...(result as any),
          detectedLanguage: (result as any).detectedLanguage || null,
          candidateName: (result as any).candidateName || null,
          currentRole: (result as any).currentRole || undefined,
          industry: result.industry || 'General',
          atsScoreEstimate: result.atsScoreEstimate || 0,
          formatGrade: result.formatGrade || 'C',
          formatIssue: result.formatIssue || '',
          resumeLength: (result as any).resumeLength,
          wordCount: (result as any).wordCount,
          experienceLevel: result.experienceLevel,
          sectionCheck: result.sectionCheck,
          contactInfo: (result as any).contactInfo,
          topStrength: result.topStrength,
          quantificationScore: (result as any).quantificationScore,
          actionVerbGrade: (result as any).actionVerbGrade,
          readabilityScore: (result as any).readabilityScore,
          bulletImpactScore: (result as any).bulletImpactScore,
          keywordDensity: (result as any).keywordDensity,
          improvementPotential: result.improvementPotential,
          redFlags: result.redFlags || [],
          keywords: result.keywords || [],
          // Job matching fields
          jobMatchScore: (result as any).jobMatchScore,
          jobMatchGrade: (result as any).jobMatchGrade,
          matchingSkills: (result as any).matchingSkills,
          missingSkills: (result as any).missingSkills,
          missingSkillsDetailed: (result as any).missingSkillsDetailed,
          experienceFit: (result as any).experienceFit,
          titleAlignment: (result as any).titleAlignment,
          jobMatchSummary: (result as any).jobMatchSummary,
          applicationRecommendation: (result as any).applicationRecommendation,
          skillGapActions: (result as any).skillGapActions,
          competitiveAssessment: (result as any).competitiveAssessment,
          industryDetection: (result as any).industryDetection,
          careerSituation: (result as any).careerSituation,
          // Market intelligence
          marketIntelligence: (result as any).marketIntelligence,
          skillsRecency: (result as any).skillsRecency,
          careerTrajectory: (result as any).careerTrajectory,
          atsSystem: (result as any).atsSystem,
          competitiveGap: (result as any).competitiveGap,
          gatedKeywords: (result as any).gatedKeywords,
          detectionQualityScore: (result as any).detectionQualityScore,
          resumeTimeline: (result as any).resumeTimeline,
          // Bullet analysis
          weakBulletsDetected: (result as any).weakBulletsDetected,
          unquantifiedBulletsDetected: (result as any).unquantifiedBulletsDetected,
          bulletQuantRate: (result as any).bulletQuantRate,
          projectedScore: (result as any).projectedScore,
          // 10 reporting improvements (batch 1)
          scoreBreakdown: (result as any).scoreBreakdown,
          additionalRewrites: (result as any).additionalRewrites,
          nextBestAction: (result as any).nextBestAction,
          recruiterFirstPassSummary: (result as any).recruiterFirstPassSummary,
          formatGradeDrivers: (result as any).formatGradeDrivers,
          // 10 reporting improvements (batch 2)
          atsParsedPreview: (result as any).atsParsedPreview,
          peerPercentile: (result as any).peerPercentile,
          applicationPassRate: (result as any).applicationPassRate,
          titleLevelMismatch: (result as any).titleLevelMismatch,
          toneAudit: (result as any).toneAudit,
          sectionWordCounts: (result as any).sectionWordCounts,
          // Personalization & coverage batch
          subIndustry: (result as any).subIndustry,
          jdTargetIndustry: (result as any).jdTargetIndustry,
          industryBlend: (result as any).industryBlend,
          interviewLikelihood: (result as any).interviewLikelihood,
          competitorSilhouette: (result as any).competitorSilhouette,
          fixRoadmap: (result as any).fixRoadmap,
          // Enterprise reporting batch
          reportVerdict: (result as any).reportVerdict,
          dualIndustryComparison: (result as any).dualIndustryComparison,
          premiumTeaser: (result as any).premiumTeaser,
          reportCompleteness: (result as any).reportCompleteness,
          partialResults: (result as any).partialResults,
          partialReason: (result as any).partialReason,
          partialHidden: (result as any).partialHidden,
          parseQuality: (result as any).parseQuality,
          // Country standards + platform-profile detection — emitted by both scan
          // paths; must be mapped here or their cards never render.
          countryStandards: (result as any).countryStandards,
          platformProfileDetected: (result as any).platformProfileDetected,
          executiveScopeCheck: (result as any).executiveScopeCheck,
          resumeTriggeredQuestions: (result as any).resumeTriggeredQuestions,
          recruiterPanel: (result as any).recruiterPanel,
          weakestBullets: (result as any).weakestBullets,
          careerChangeBridge: (result as any).careerChangeBridge,
          scoreAudit: (result as any).scoreAudit,
          benchmarkIndustry: (result as any).benchmarkIndustry,
          industryNeedsConfirmation: (result as any).industryNeedsConfirmation,
          industryTransition: (result as any).industryTransition,
          freelanceGuidance: (result as any).freelanceGuidance,
          realBenchmark: (result as any).realBenchmark,
          industrySpecificChecks: (result as any).industrySpecificChecks,
          reportMeta: (result as any).reportMeta,
          scoreBand: (result as any).scoreBand,
          keywordSource: (result as any).keywordSource,
        });

        // Save to cloud scan history for signed-in users (fire and forget)
        if (session?.user) {
          supabaseClient.from('user_scans').insert({
            user_id: session.user.id,
            ats_score: result.atsScoreEstimate || 0,
            projected_score: (result as any).projectedScore ?? null,
            industry: result.industry || null,
            verdict: (result as any).reportVerdict ?? null,
            red_flag_count: (result.redFlags || []).length,
            fix_plan: (result as any).fixRoadmap?.steps
              ? (result as any).fixRoadmap.steps.map((st: { step: string }) => ({ step: st.step, done: false }))
              : null,
          }).then(({ error }) => {
            if (error) console.warn('[Account] Failed to save scan to history:', error.message);
          });
        }

        // Track scan completed in funnel
        trackScanCompleted(result.atsScoreEstimate || 0, result.industry || 'General');
        
        // Scroll to results and track results viewed
        scrollToFreeResults(() => trackResultsViewed(result.atsScoreEstimate || 0));
      } else if (result) {
        // A report-less answer from the fork (success: false, no limit).
        toastScanRefusal({ body: result as Record<string, unknown> }, contentToAnalyze.length);
        return;
      }
    } catch (error: any) {
      console.error("Free scan error:", error);
      if (stale()) return;
      // A failure whose message merely contains "rate" or "limit" is not the
      // daily limit (S14X-182): the limits arrive as answers above, never as
      // a thrown message, so nothing here opens the upgrade dialog. The
      // thrown message is code's English, not the reader's: the outage copy
      // is said instead (round 5).
      toast({
        title: t('freeScanPage.refusal.outageTitle'),
        description: `${t('freeScanPage.refusal.outageBody')} ${t('freeScanPage.refusal.kept')}`,
        variant: "destructive",
        action: (
          <ToastAction altText={t('freeScanPage.refusal.tryAgain')} onClick={() => freeScanAgainRef.current?.()}>
            {t('freeScanPage.refusal.tryAgain')}
          </ToastAction>
        ),
      });
    } finally {
      setIsFreeScanLoading(false);
    }
  };

  // Never a second scan while one runs (review L3).
  freeScanAgainRef.current = () => { if (!isFreeScanLoading) void handleFreeScan(); };

  // Handle job-specific analysis (free re-scan with job context)
  const handleJobAnalysis = async (jobTitle: string, jobCompany: string) => {
    const contentToAnalyze = resumeText;
    
    if (!contentToAnalyze) {
      toast({
        title: t('homepage.toast.noResumeFound'),
        description: t('homepage.toast.noResumeFoundDescription'),
        variant: "destructive",
      });
      return;
    }

    // Find the job description from uploadedJobs
    const targetJob = uploadedJobs.find(j => j.title === jobTitle && j.company === jobCompany);
    const jobDesc = targetJob?.description || `${jobTitle} at ${jobCompany}`;

    // The job becomes the scan's job description everywhere a purchase reads
    // it, before the scan, with the market and context the primary sends.
    const jobScan = prepareJobAnalysisScan(
      { resumeText: contentToAnalyze, linkedInText, jobDescription: jobDesc, targetCountry, userContext: scanContext },
      { setJobDescriptionText, persistScanInputs },
    );

    setIsFreeScanLoading(true);
    // The résumé this scan is for (NB-15): a later pick, Clear or edit drops its answer.
    const scanSeq = resumeSeqRef.current;

    try {
      const scanResult = await resilientCallers.freeKeywordScan({
        ...jobScan,
        honeypot,
        creditSessions: creditSessions(),
      });
      if (scanSeq !== resumeSeqRef.current) return;

      if (scanResult.error) {
        if (scanFailureKind(scanResult) === 'daily_limit') {
          trackRateLimitError('free-keyword-scan', 0, 7);
          toast({
            title: t('homepage.toast.dailyScanLimitReached'),
            description: scanResult.error.description,
            variant: "destructive",
          });
          openRateLimitUpsell((scanResult.errorBody as Record<string, unknown> | undefined)?.hoursUntilReset);
          return;
        }
        trackApiError('free-keyword-scan', 500, scanResult.error.description);
        toast({
          title: scanResult.error.title,
          description: scanResult.error.description,
          variant: "destructive",
        });
        return;
      }

      const data = scanResult.data as any;
      if (data?.rateLimited) {
        trackRateLimitError('free-keyword-scan', data.scansUsed, data.scansLimit);
        toast({
          title: t('homepage.toast.dailyScanLimitReached'),
          description: data.error || `You've used all ${data.scansLimit ?? scansPerDayFor(!!session?.user)} free scans. Resets in ~${data.hoursUntilReset || 24} hours.`,
          variant: "destructive",
        });
        openRateLimitUpsell(data.hoursUntilReset);
        return;
      }

      if (data?.success) {
        if (data.creditUsed && !data.cachedReport) {
          toast({
            title: t('freeScanPage.toast.creditUsedTitle'),
            description: data.creditsRemaining != null
              ? t('freeScanPage.toast.creditUsedRemaining', { remaining: data.creditsRemaining })
              : t('freeScanPage.toast.creditUsed'),
          });
          window.dispatchEvent(new CustomEvent(CREDITS_UPDATED_EVENT));
        }
        boardRanksTheNewestScan();
        setFreeKeywordResult({
          // Spread raw result first (same rationale as the primary path) so no
          // backend field is silently dropped.
          ...(data as any),
          detectedLanguage: data.detectedLanguage || null,
          candidateName: data.candidateName || null,
          currentRole: data.currentRole || undefined,
          industry: data.industry,
          atsScoreEstimate: data.atsScoreEstimate,
          formatGrade: data.formatGrade,
          formatIssue: data.formatIssue,
          resumeLength: data.resumeLength,
          wordCount: data.wordCount,
          experienceLevel: data.experienceLevel,
          sectionCheck: data.sectionCheck,
          contactInfo: data.contactInfo,
          topStrength: data.topStrength,
          quantificationScore: data.quantificationScore,
          actionVerbGrade: data.actionVerbGrade,
          readabilityScore: data.readabilityScore,
          bulletImpactScore: data.bulletImpactScore,
          keywordDensity: data.keywordDensity,
          improvementPotential: data.improvementPotential,
          redFlags: data.redFlags,
          keywords: data.keywords,
          jobMatchScore: data.jobMatchScore,
          jobMatchGrade: data.jobMatchGrade,
          matchingSkills: data.matchingSkills,
          missingSkills: data.missingSkills,
          experienceFit: data.experienceFit,
          titleAlignment: data.titleAlignment,
          jobMatchSummary: data.jobMatchSummary,
          industryDetection: data.industryDetection,
          countryStandards: data.countryStandards,
          platformProfileDetected: data.platformProfileDetected,
          parseQuality: data.parseQuality,
          careerSituation: data.careerSituation,
          // 10 reporting improvements (batch 1)
          scoreBreakdown: data.scoreBreakdown,
          additionalRewrites: data.additionalRewrites,
          nextBestAction: data.nextBestAction,
          recruiterFirstPassSummary: data.recruiterFirstPassSummary,
          formatGradeDrivers: data.formatGradeDrivers,
          // 10 reporting improvements (batch 2)
          atsParsedPreview: data.atsParsedPreview,
          peerPercentile: data.peerPercentile,
          applicationPassRate: data.applicationPassRate,
          titleLevelMismatch: data.titleLevelMismatch,
          toneAudit: data.toneAudit,
          sectionWordCounts: data.sectionWordCounts,
          // Personalization & coverage batch
          subIndustry: data.subIndustry,
          jdTargetIndustry: data.jdTargetIndustry,
          industryBlend: data.industryBlend,
          interviewLikelihood: data.interviewLikelihood,
          competitorSilhouette: data.competitorSilhouette,
          fixRoadmap: data.fixRoadmap,
          // Enterprise reporting batch
          reportVerdict: data.reportVerdict,
          dualIndustryComparison: data.dualIndustryComparison,
          premiumTeaser: data.premiumTeaser,
          reportCompleteness: data.reportCompleteness,
        });

        toast({
          title: t('homepage.toast.jobAnalysisComplete'),
          description: t('homepage.toast.jobAnalysisCompleteDescription', { jobTitle, jobCompany }),
        });
        
        scrollToFreeResults();
      } else {
        throw new Error(data?.error || "Failed to analyze");
      }
    } catch (error: unknown) {
      console.error("Job analysis error:", error);
      const parsedError = await parseEdgeFunctionError(error);
      toast({
        title: parsedError.title,
        description: parsedError.description,
        variant: "destructive",
      });
    } finally {
      setIsFreeScanLoading(false);
    }
  };

  // Generate tailored resume for any target role
  const handleGenerateTailoredResume = async () => {
    if (!resumeText) {
      toast({
        title: t('homepage.toast.noResumeFound'),
        description: t('homepage.toast.noResumeFoundDescription'),
        variant: "destructive",
      });
      return;
    }

    // A RÉSUMÉ IS TAILORED TO A REAL POSTING OR NOT AT ALL (S13-124). With no
    // job and no posting text this used to invent both: "<industry> Position"
    // as the title and a one-line stub as the description, then show the result
    // as "Tailored for" that job. The report's card only appears with a posting
    // (its prop below is left out without one); nothing here makes one up.
    const currentJob = uploadedJobs[0];
    if (!currentJob?.title && !jobDescriptionText) return;
    const targetTitle = currentJob?.title || "Target Role";

    setIsGeneratingTailored(true);
    setShowTailoredResumeModal(true);
    setTailoredResumeContent(null);

    // ONE PRESS IS ONE REQUEST, AND ITS REFUSAL IS SAID IN THE READER'S
    // LANGUAGE (S14X-058). The caller retried a 401, 402, 429 or 5xx up to
    // three times (each after the server had counted the day's use) and
    // toasted its English text ("Failed to generate tailored resume",
    // "non-2xx"). Now only a request that never got an answer is sent again
    // (shouldRetryScan), and every failure is worded by the writing tools'
    // own toast, as on /jobs.
    const say = (k: string, f: string, v?: Record<string, unknown>) => t(k, f, v);
    try {
      const result = await callEdgeFunctionWithRetry('generate-tailored-resume', {
        resumeText,
        jobTitle: targetTitle,
        jobCompany: currentJob?.company,
        jobDescription: currentJob?.description || jobDescriptionText || undefined,
        matchingSkills: freeKeywordResult?.matchingSkills,
        missingSkills: freeKeywordResult?.missingSkills,
        // The tips are written in the page's language, as the server reads it.
        language: i18n.language,
      }, {
        maxRetries: 2,
        shouldRetry: shouldRetryScan,
        // One press is one request: no breaker turns a refusal into "Service
        // experiencing issues".
        enableCircuitBreaker: false,
        // Past the platform's 150 s, so the server's own answer is always
        // read: its model chain may write the résumé up to 125 s after the
        // request arrives, and a reply that lands after the browser gave up
        // still spends the day's use (src/test/a-writers-caller-waits-past-the-servers-budget.test.ts).
        timeout: 155000,
        initialDelay: 2000,
      });

      const data = result.data as { success?: boolean; error?: string } | null;
      if (!result.error && data?.success) {
        setTailoredResumeContent(data);
        // Notes to copy into the person's own résumé, not a résumé to send (S10-063).
        toast({
          title: t('homeScan.tailoringNotes.readyTitle'),
          description: t('homeScan.tailoringNotes.readyBody'),
        });
      } else {
        setShowTailoredResumeModal(false);
        // The answer as the writing tools' toast reads it: its status and body.
        const answered = typeof result.httpStatus === "number"
          ? { context: new Response(JSON.stringify(result.errorBody ?? {}), { status: result.httpStatus, headers: { "content-type": "application/json" } }) }
          : null;
        toast({ ...(await writingToolToast('tailor', answered, say, i18n.language)), variant: "destructive" });
      }
    } catch (error: unknown) {
      console.error("Tailored resume error:", error);
      setShowTailoredResumeModal(false);
      toast({ ...(await writingToolToast('tailor', null, say, i18n.language)), variant: "destructive" });
    } finally {
      setIsGeneratingTailored(false);
    }
  };

  // A SIGN-IN FROM THE REPORT COMES BACK TO THE SAME REPORT (S14X-019). The
  // report's "Sign in to tailor" and "Sign in to practise" links left for
  // /auth and came back to an empty scanner: the report, the posting and the
  // reason for signing in were gone, and a rescan spent another scan. Before
  // either link leaves, the report is kept in this tab's session storage
  // (the same lifetime as rb_resume_for_fit), tied to the résumé by its
  // fingerprint; back with a session, within 30 minutes and on the same
  // résumé, the report is put back and the reader's action opens.
  const stashReportForSignIn = (intent: 'tailor' | 'interview') => {
    if (!freeKeywordResult || !resumeText) return;
    try {
      sessionStorage.setItem(PENDING_REPORT_KEY, JSON.stringify({
        v: 1,
        savedAt: Date.now(),
        intent,
        result: freeKeywordResult,
        scanContext,
        jobDescriptionText,
        targetCountry,
        fingerprint: textFingerprint(resumeText),
      }));
    } catch { /* storage full or blocked: the link still signs in */ }
  };

  useEffect(() => {
    if (!session?.user) return;
    let raw: string | null = null;
    try { raw = sessionStorage.getItem(PENDING_REPORT_KEY); } catch { return; }
    if (!raw) return;
    try { sessionStorage.removeItem(PENDING_REPORT_KEY); } catch { /* read once either way */ }
    let kept: { v?: unknown; savedAt?: unknown; intent?: unknown; result?: unknown; scanContext?: unknown; jobDescriptionText?: unknown; targetCountry?: unknown; fingerprint?: unknown } | null = null;
    try { kept = JSON.parse(raw); } catch { return; }
    if (!kept || kept.v !== 1 || typeof kept.savedAt !== "number" || Date.now() - kept.savedAt > PENDING_REPORT_MAX_MS) return;
    if (!kept.result || typeof kept.result !== "object") return;
    const text = (resumeTextRef.current || getResumeFromSession().resumeText || "").trim();
    if (!text || textFingerprint(text) !== kept.fingerprint) return;
    if (!resumeTextRef.current) setResumeText(text);
    if (typeof kept.jobDescriptionText === "string") setJobDescriptionText(kept.jobDescriptionText);
    if (typeof kept.targetCountry === "string") setTargetCountry(kept.targetCountry);
    if (kept.scanContext && typeof kept.scanContext === "object") {
      const c = kept.scanContext as Partial<typeof scanContext>;
      setScanContext((prev) => ({ ...prev, ...c }));
    }
    setFreeKeywordResult(kept.result as FreeKeywordResult);
    setPendingIntent(kept.intent === "interview" ? "interview" : "tailor");
    scrollToFreeResults();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id]);

  // The tailor action runs once the report and its résumé are back on screen.
  useEffect(() => {
    if (pendingIntent !== 'tailor' || !freeKeywordResult || !resumeText) return;
    setPendingIntent(null);
    void handleGenerateTailoredResume();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingIntent, freeKeywordResult, resumeText]);

  // Clear resume and start fresh
  const handleClearResume = useCallback(() => {
    setHandedResume(false);
    // A read still in flight answers for a résumé that was just cleared.
    parseSeqRef.current++;
    resumeSeqRef.current++;
    setContactOnlyInHeader(false);
    setIsLoading(false);
    setResumeText("");
    setSelectedFile(null);
    // The uploader drops its file and empties its paste box (S11-030).
    setUploadResetSignal((n) => n + 1);
    setPasteResetSignal((n) => n + 1);
    setFreeKeywordResult(null);
    setShowFloatingScan(false);
    clearResumeSession();
    forgetPreStored();
    toast({
      title: t('homepage.toast.resumeCleared'),
      description: t('homepage.toast.resumeClearedDescription'),
    });
  }, [toast, forgetPreStored]);

  const handleTextSubmit = (text: string, linkedIn?: string, jobDescription?: string) => {
    // Funnel: the paste path is an upload too — without these events the
    // activation rate undercounts the entire paste cohort.
    trackUploadStarted('pasted_text');
    trackUploadCompleted(text.length);
    setResumeText(text);
    setResumeMultiColumnDetected(undefined); // No layout data for pasted text
    setFreeKeywordResult(null);
    if (linkedIn) setLinkedInText(linkedIn);
    if (jobDescription !== undefined) setJobDescriptionText(jobDescription);
    
    // Save to session storage so it persists across refreshes
    saveResumeToSession(text, linkedIn, jobDescription);
    
    // Start background scan for faster results
    triggerBackgroundScan(text, jobDescription, honeypot);
    
    handleCheckout(text, linkedIn, jobDescription);
  };

  // For paste mode: keep the preview + floating CTAs in sync with the textarea (no checkout yet)
  const handleResumeDraftChange = useCallback((draft: string) => {
    const normalized = draft.trim();
    // The same draft again is no edit (S11-031): it must not throw away the
    // report built from it, nor the caches.
    if (normalized === resumeTextRef.current.trim()) return;
    resumeSeqRef.current++;
    setContactOnlyInHeader(false);
    setResumeText(normalized);
    setFreeKeywordResult(null);
    // The text changed: a purchase may not be made from the stored older copy.
    if (!preStoredInputsRef.current.startsWith(`${normalized}\u0000`)) forgetPreStored();

    // Clear caches when text changes significantly
    clearAllClientScanCaches();

    // Only "pop" the floating CTA when the user first becomes eligible to scan
    if (normalized.length > 100) {
      setFloatingScanTrigger((v) => v + 1);
      // Trigger background scan when user pastes/types enough text
      triggerBackgroundScan(normalized, jobDescriptionText, honeypot);
    }
  }, [triggerBackgroundScan, jobDescriptionText, honeypot, forgetPreStored]);

  const handleCheckout = async (text?: string, linkedIn?: string, jobDescription?: string) => {
    // The Terms this press carried, read now, while the press is the last
    // one: by the time the body is built, a tap on the overlay (or anywhere
    // else) during the awaits below would be (review of the integration).
    const terms = purchaseTerms();
    const contentToAnalyze = text || resumeText;
    const linkedInContent = linkedIn || linkedInText;
    // "" IS AN ANSWER (S13-039): the box was empty at the press, so no posting
    // is bought against. Only a press that names none (a retry) reads the page's.
    const jobDescriptionContent = jobDescription ?? jobDescriptionText;

    // Optional coupon code from URL (always normalize to UPPERCASE)
    const couponFromUrl = searchParams.get("coupon");
    const promoCode = couponFromUrl ? couponFromUrl.trim().toUpperCase() : undefined;

    const attempt = ++checkoutAttemptRef.current;
    const cancelled = () => checkoutAttemptRef.current !== attempt;

    // Reset checkout state
    setCheckoutStep('verifying');
    setCheckoutError(undefined);
    setCheckoutUrl(undefined); // Reset URL
    
    // More detailed validation with specific error messages
    if (!contentToAnalyze || contentToAnalyze.trim().length < 50) {
      console.error("[Checkout] No resume content available", { 
        textProvided: !!text, 
        resumeTextState: !!resumeText,
        contentLength: contentToAnalyze?.length 
      });
      toast({
        title: t('homepage.toast.resumeRequired'),
        description: t('homepage.toast.resumeRequiredDescription'),
        variant: "destructive",
      });
      return;
    }

    // A PRO MEMBER WHOSE SESSION ENDED IS ASKED BEFORE STRIPE CHARGES THEM
    // (S10-070). Pro includes the Full Analysis, and this press is its only
    // checkout, but the ask (S12-087) was wired only into the product hook,
    // whose products Pro does not include: a member signed out here was
    // charged $5. The same ask now comes first here: when a member signed in
    // on this browser and no session is held now, the first press says so and
    // starts nothing; the next press buys as a guest. Once per tab, and the
    // press gives back the Terms box it read.
    if (askToSignInFirst(!!session?.user || !!(await checkoutPrefillEmail()))) {
      purchaseTermsUnused();
      // The auth strings load lazily; they are in before the notice is worded.
      await loadAuthStrings();
      toast({
        title: t("auth.checkout.signInFirstTitle", "Have Pro? Sign in first"),
        description: t("auth.checkout.signInFirst", "Your session here ended. If you have a Pro plan, sign in and this tool is included at no charge. To buy it without signing in, press the button again."),
      });
      return;
    }

    // The tab's copy follows the press, or a posting the buyer removed comes
    // back into the box on the next load and rides on the next purchase.
    if (jobDescription !== undefined) rewriteTabInputs(contentToAnalyze, linkedInContent, jobDescription);

    // Track button click for conversion analytics
    trackButtonClick('fullAnalysis', 'main_checkout');
    // The funnel's product stage for the main product (S8-120): both were
    // destructured below and never called, so every Full Analysis purchase
    // appeared in the funnel with no checkout before it.
    trackProductClicked('fullAnalysis', PRODUCTS.fullAnalysis.name, PRODUCTS.fullAnalysis.priceUsd);

    // Show full-screen loading overlay
    setIsCheckoutLoading(true);
    setIsLoading(true);
    
    console.log("[Checkout] Starting checkout flow", { 
      hasContent: !!contentToAnalyze, 
      contentLength: contentToAnalyze?.length,
      hasLinkedIn: !!linkedInContent,
      hasPreStoredSession: !!preStoredSessionId,
      currency: currency.code
    });

    // Track locally for finally block (outside try scope)
    let hasReceivedUrl = false;

    try {
      // Step 1: Verify connection
      console.log("[Checkout] Step 1: Verifying connection");
      const isConnected = await checkConnection();
      if (cancelled()) return;
      if (!isConnected) {
        setCheckoutError(t('homepage.toast.noInternetConnection'));
        setIsCheckoutLoading(false);
        setIsLoading(false);
        return;
      }
      
      // Check for popup blockers on desktop in iframe
      const inIframe = window.self !== window.top;
      const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
      
      // Step 2: Connect to payment service
      setCheckoutStep('connecting');
      console.log("[Checkout] Step 2: Connecting to payment service");
      
      // Use the pre-stored session only when it holds exactly what is being
      // bought for (this résumé, this LinkedIn text, this JD); otherwise store now.
      let tempSessionData =
        preStoredSessionId && preStoredInputsRef.current === inputsKey(contentToAnalyze, linkedInContent || undefined, jobDescriptionContent || undefined)
          ? preStoredSessionId
          : null;

      if (!tempSessionData) {
        console.log("[Checkout] No pre-stored session, storing now");
        const { data, error: tempError } = await supabase.rpc('store_temp_resume', {
          p_resume: contentToAnalyze,
          p_linkedin: linkedInContent || null,
          p_job_description: jobDescriptionContent || null
        });

        // A refused store answers null (its hourly ceiling): a purchase with
        // no résumé behind it could never be delivered, so stop here.
        if (tempError || typeof data !== 'string' || !data) {
          console.error("[Checkout] Failed to store resume data:", tempError ?? 'no session returned');
          throw new Error("Failed to prepare resume data. Please try uploading your resume again.");
        }
        tempSessionData = data;
        if (cancelled()) return;
      } else {
        console.log("[Checkout] Using pre-stored session:", tempSessionData);
      }
      
      console.log("[Checkout] Resume stored, calling create-checkout");

      // The pointer is kept only under the purchase it belongs to, once
      // create-checkout names it (below): one that named no purchase was read
      // by the success page of any other purchase opened in this browser.

      // Use resilient checkout caller with built-in retry logic
      console.log("[Checkout] Calling create-checkout with resilient caller");
      // No résumé text in this body: the server never needed it, and its
      // first 500 characters used to end up in Stripe's copy of the session.
      // The temporary-store id above is all the success page needs.
      const checkoutResult = await resilientCallers.createCheckout({
        hasLinkedIn: !!linkedInContent,
        // Whether a posting was given: kept with the checkout, so the success
        // page can ask for it if the stored copy is gone (C-S14-010).
        hasJobDescription: !!jobDescriptionContent?.trim(),
        tempSessionId: tempSessionData,
        currency: currency.code,
        promoCode,
        // The visitor and the page, so the start the server records joins
        // back to this browser's landing (checkout_starts.visitor_id).
        ...checkoutContext(),
        // The affiliate's code, and the Terms line's version while one is shown.
        ...terms,
        // The page's language, so the purchase mail is written in it (S12-114).
        language: i18n.language,
      });
      // Closed while the server was answering: nothing more happens.
      if (cancelled()) return;

      // The EU/UK box above the button was not ticked (only with the switch
      // on): ask for it, and leave the stored résumé for the next press.
      // The refusal is also the server saying its switch is on: it shows the
      // box beside the button, whenever this page was loaded (review of S11-142).
      if (await consentWasRequired(null, checkoutResult.errorBody)) {
        toast({ title: t('purchaseTerms.consentNeeded'), variant: "destructive" });
        return;
      }
      // A REFUSAL WRITTEN FOR THE BUYER: a Pro member's fair-use 429, a plan
      // whose first payment is not through. Its sentence
      // is the overlay's message, and nothing is retried.
      const refusal = checkoutRefusalOfBody(checkoutResult.errorBody, checkoutResult.httpStatus ?? null);
      if (refusal) {
        toast({ title: t('homepage.toast.checkoutRefusedTitle', "Couldn't start checkout"), description: refusal.message, variant: "destructive" });
        setCheckoutError(refusal.message);
        return;
      }
      if (checkoutResult.error) {
        throw new Error(checkoutResult.error.description);
      }

      const checkoutData = checkoutResult.data as { url?: string; sessionId?: string };
      if (!checkoutData?.url) {
        throw new Error("No checkout URL received");
      }

      // Store the checkout URL immediately for fallback use
      hasReceivedUrl = true;
      setCheckoutUrl(checkoutData.url);
      trackCheckoutStarted('fullAnalysis', PRODUCTS.fullAnalysis.priceUsd);
      console.log("[Checkout] Checkout URL received and stored for fallback");

      // Tie the temp session ID to this specific checkout session
      if (checkoutData?.sessionId) {
        setResumeData(`tempSessionId:${checkoutData.sessionId}`, tempSessionData);
      }

      // Step 3: Redirect to checkout
      setCheckoutStep('redirecting');
      console.log("[Checkout] Step 3: Redirecting to checkout");
      
      // Small delay to show the redirecting step
      await new Promise(r => setTimeout(r, 300));
      // Closed during the hand-off: the buyer stays here, nothing navigates.
      if (cancelled()) return;

      // Handle navigation to Stripe checkout
      if (isMobile) {
        // Mobile: Direct redirect (more reliable than popup)
        console.log("[Checkout] Mobile detected, using direct redirect");
        setCheckoutRedirect(true);
        window.location.href = checkoutData.url;
        return;
      }
      
      // Desktop in iframe: direct redirect (avoid opening a new window)
      if (inIframe) {
        setCheckoutRedirect(true);
        window.location.assign(checkoutData.url);
        return;
      }
      // Desktop: navigate in same tab
      setCheckoutRedirect(true);
      window.location.assign(checkoutData.url);
    } catch (error: any) {
      console.error("Checkout error:", error);
      // A press the buyer closed says nothing more.
      if (cancelled()) return;
      removeResumeData('tempSessionId');
      forgetPreStored(); // Clear pre-stored session on error
      
      // Parse specific error messages from the backend
      let errorTitle = t('homepage.toast.checkoutFailed');
      let errorDescription = t('homepage.toast.checkoutFailedDescription');

      const errorMessage = error?.message?.toLowerCase() || '';
      const errorContext = error?.context?.body || '';

      if (errorMessage.includes('region') || errorContext.includes('region')) {
        errorTitle = t('homepage.toast.serviceUnavailable');
        errorDescription = t('homepage.toast.serviceUnavailableDescription');
      } else if (errorMessage.includes('rate') || errorMessage.includes('too many') || errorContext.includes('Too many')) {
        errorTitle = t('homepage.toast.tooManyAttempts');
        errorDescription = t('homepage.toast.tooManyAttemptsDescription');
      } else if (errorMessage.includes('unavailable') || errorContext.includes('unavailable')) {
        errorTitle = t('homepage.toast.serviceTemporarilyUnavailable');
        errorDescription = t('homepage.toast.serviceTemporarilyUnavailableDescription');
      }
      
      // Only show toast if we don't have a URL (true failure vs popup blocked)
      if (!hasReceivedUrl) {
        toast({
          title: errorTitle,
          description: errorDescription,
          variant: "destructive",
        });
      }
      
      setCheckoutError(errorDescription);
    } finally {
      // A press the buyer closed (and maybe pressed again since) leaves the
      // page to the press that replaced it.
      if (!cancelled()) {
        setIsLoading(false);
        // Don't hide overlay if we have a URL - user needs fallback options
        if (!hasReceivedUrl) {
          setIsCheckoutLoading(false);
        }
      }
    }
  };

  // BACK FROM STRIPE THROUGH THE BACK BUTTON (S8-014). handleCheckout leaves
  // the overlay up once a Stripe URL arrives, on purpose; the browser's
  // back/forward cache then restores the page with that state intact, a
  // full-screen "Redirecting to checkout" with no way out. A restored page
  // (pageshow, persisted) starts with the overlay closed.
  useBackForwardRestore(() => {
    setIsCheckoutLoading(false);
    setCheckoutError(undefined);
    setCheckoutUrl(undefined);
    setCheckoutStep('verifying');
    setCheckoutRedirect(false);
    setIsLoading(false);
  });

  const handleRetryCheckout = () => {
    setCheckoutError(undefined);
    setCheckoutUrl(undefined);
    setCheckoutStep('verifying');
    handleCheckout();
  };

  const handleCloseCheckout = () => {
    // The press in flight is no longer wanted: no step after it navigates.
    checkoutAttemptRef.current++;
    setIsLoading(false);
    setIsCheckoutLoading(false);
    setCheckoutError(undefined);
    setCheckoutUrl(undefined);
    setCheckoutRedirect(false);
  };


  return (
    <div className="min-h-screen bg-background">
      <CheckoutOverlay 
        isVisible={isCheckoutLoading} 
        currentStep={checkoutStep} 
        error={checkoutError}
        checkoutUrl={checkoutUrl}
        onRetry={checkoutError && !checkoutUrl ? handleRetryCheckout : undefined}
        onClose={handleCloseCheckout}
      />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "WebApplication",
        name: "Resume Booster",
        url: "https://resumebooster.work",
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web",
        description: `Free diagnostic resume scan: ATS score with a full audit trail, verified quotes, per-vendor parsing checks, and a fix plan — across ${DETECTED_INDUSTRY_COUNT} industries, with an interface in ${LANGUAGE_COUNT} languages.`,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD", description: "Free resume scan — no signup required" },
      }) }} />
      {/* The head is the landing's: typed copy with no board total. */}
      <SEO
        title={landing?.title}
        description={landing?.description}
        path={landing?.path ?? "/"}
      />
      {landing?.alternates && (
        <>
          <link rel="alternate" hrefLang="en" href={`https://resumebooster.work${landing.alternates.en}`} />
          <link rel="alternate" hrefLang="es" href={`https://resumebooster.work${landing.alternates.es}`} />
          <link rel="alternate" hrefLang="x-default" href={`https://resumebooster.work${landing.alternates.en}`} />
        </>
      )}
      {landing && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: landing.faqs.map((f) => ({
            "@type": "Question",
            name: f.q,
            acceptedAnswer: { "@type": "Answer", text: f.a },
          })),
        }) }} />
      )}
      <Header />

      <main id="main-content" className="pt-16" role="main">
        {emailedOutcome && <EmailedOutcomeConfirm asked={emailedOutcome} onDone={closeEmailedOutcome} />}
        {/* THE PROVENANCE STRIP SURVIVES EVERY PAGE STATE.
            The fifteen platforms and their live counts are not pitch: they
            are the answer to "where do these jobs come from", which is the first question a
            sceptical reader has and the single strongest thing this product
            can say. Gating them behind "hasn't scanned yet" meant the people
            most likely to act on them — the ones who just engaged — were the
            only ones who never saw them near the top.
            So on landing variants and on the post-scan screen, the strip
            renders on its own, compactly, above the fold. One row, same
            component, same live counts, no second data path to drift. */}
        {(landing || freeKeywordResult) && (
          <section className="container pt-4 pb-1" aria-label={t('atsCoverage.stripHeading', 'Every job here comes straight from these systems')}>
            <AtsCoverage variant="strip" />
          </section>
        )}
        {(landing || freeKeywordResult) && <Hero onFileSelect={handleFileSelect} heading={landing ? { text: landing.heading, lang: landing.lang ?? "en" } : undefined} />}

        {/* Landing-variant copy: the query-specific promise, right under the tool */}
        {landing && !freeKeywordResult && (
          <section className="container max-w-2xl -mt-2 mb-8">
            <div className="rounded-2xl border border-border bg-card/60 p-5">
              <p className="text-sm text-muted-foreground mb-3">{landing.intro}</p>
              <ul className="space-y-1.5">
                {landing.bullets.map((b) => (
                  <li key={b} className="text-sm text-muted-foreground flex items-start gap-2">
                    <span className="text-success mt-0.5">✓</span>
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {/* Hidden honeypot field for bot detection */}
        <input
          type="text"
          name="website"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
          tabIndex={-1}
          autoComplete="off"
          className="absolute -left-[9999px] opacity-0 h-0 w-0"
          aria-hidden="true"
        />
        
        <ResumeUploader
          onFileSelect={handleFileSelect}
          onTextSubmit={handleTextSubmit}
          onResumeDraftChange={handleResumeDraftChange}
          onCheckout={(linkedIn, jobDescription) => handleCheckout(undefined, linkedIn, jobDescription)}
          onFreeScan={handleFreeScan}
          onClearResume={handleClearResume}
          isLoading={isLoading}
          isFreeScanLoading={isFreeScanLoading || isStreaming}
          hasContent={!!resumeText || !!selectedFile}
          resumeText={resumeText}
          linkedInText={linkedInText}
          onLinkedInTextChange={setLinkedInText}
          jobDescriptionText={jobDescriptionText}
          onJobDescriptionTextChange={setJobDescriptionText}
          onJobsChange={setUploadedJobs}
          uploadResetSignal={uploadResetSignal}
          pasteResetSignal={pasteResetSignal}
          handedResume={handedResume}
          streamingProgress={streamingProgress}
        />
        
        {/* Pre-scan intent capture — stated context beats inference */}
        {(resumeText || selectedFile) && !freeKeywordResult && (
          <section className="container max-w-2xl -mt-2 mb-6">
            <div className="rounded-2xl border border-border bg-card/60 p-4">
              {/* In the reader's language (NB-17, NB-45, S14X-032). */}
              <p className="text-xs font-semibold text-foreground mb-2">{t('freeScanPage.intent.heading')} <span className="text-muted-foreground font-normal">{t('freeScanPage.intent.optional')}</span></p>
              <div className="flex flex-wrap gap-1.5 mb-2.5">
                {([
                  { id: "actively_applying", icon: "🎯" },
                  { id: "exploring", icon: "🧭" },
                  { id: "career_change", icon: "🔄" },
                  { id: "first_job", icon: "🌱" },
                  { id: "freelance", icon: "💼" },
                ]).map(opt => (
                  <button
                    key={opt.id}
                    onClick={() => persistScanContext({ situation: scanContext.situation === opt.id ? null : opt.id })}
                    aria-pressed={scanContext.situation === opt.id}
                    className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${scanContext.situation === opt.id ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"}`}
                  >
                    {opt.icon} {t(`freeScanPage.intent.situation.${opt.id}`)}
                  </button>
                ))}
              </div>
              <input
                value={scanContext.targetRole}
                onChange={(e) => setScanContext(prev => ({ ...prev, targetRole: e.target.value }))}
                onBlur={() => persistScanContext({})}
                aria-label={t('freeScanPage.intent.targetRoleLabel')}
                placeholder={t('freeScanPage.intent.targetRolePlaceholder')}
                maxLength={80}
                className="w-full px-3 py-2 rounded-lg bg-background border border-border text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              {/* Applying-in country. Overrides résumé/IP detection so someone
                  targeting a market abroad gets that market's résumé standards
                  (photo norms, personal-data expectations, references, etc.).
                  Every market the scanner has standards for, named in the
                  reader's language (S14X-032). */}
              <select
                value={targetCountry}
                onChange={(e) => setTargetCountry(e.target.value)}
                aria-label={t('freeScanPage.intent.countryLabel')}
                data-testid="scan-market-select"
                className="w-full mt-2 px-3 py-2 rounded-lg bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              >
                <option value="">🌍 {t('freeScanPage.intent.countryAuto')}</option>
                {scanMarketOptions(i18n.language || 'en').map(({ value, label }) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
          </section>
        )}

        {/* THE BOARD'S EVIDENCE NOW SITS WITH THE BOARD'S CLAIM.
            Measured 2026-08-13: this section rendered at 17,816px on a 45,741px
            page — nearly 40% down, behind two expectation-setting blocks. It is
            the answer to "where do these jobs come from", which is the first
            question a sceptical reader has about a board promising zero ghost
            jobs, and it was arriving four thousand pixels after everything that
            makes the promise.
            Still AFTER the uploader — the free scan stays the first thing
            anyone can act on, which is the one ordering rule this band has
            always kept. What moved is everything that used to sit BETWEEN the
            two: expectation-setting about the resume scan now follows the
            provenance instead of delaying it.
            See src/config/ats-vendors.ts for why these are names and live
            counts rather than a coverage percentage. */}
        <section className="container py-12 border-t border-border">
          <AtsCoverage />
        </section>

        {/* Trust Indicators + How It Works — below the uploader so the free
            scan is the first thing visitors can act on */}
        <TrustIndicators />

        {/* What the free scan delivers — expectation-setting before upload,
            hidden once a report is on screen */}
        {!freeKeywordResult && <WhatYouGetSection />}

        <HowItWorks />

        {/* Mini Pricing Cards - Featured packages */}

        {/* Free Keyword Results */}
        {freeKeywordResult && (
          <section id="free-results" className="py-12 scroll-mt-20" data-results-section="true">
            <Suspense
              fallback={
                <div className="container py-8 text-center text-sm text-muted-foreground animate-pulse">
                  {t('freeScanPage.report.preparing')}
                </div>
              }
            >
            <div className="container space-y-4">
              <ResumeLanguageSuggestion detectedLanguage={freeKeywordResult.detectedLanguage} />
              {/* Signing up lands on the account page, which imports this browser's scans (S12-025). */}
              {!session && <FreeReportSignupNudge />}
              {/* The parse note in the reader's language (NB-17), without the
                  English-headings section check for a résumé the scanner read
                  as another language (NB-6). */}
              {(() => {
                const note = parseNoteFor(freeKeywordResult.parseQuality, freeKeywordResult.detectedLanguage);
                if (!note) return null;
                const issues = note.issues.map((i) => ('text' in i ? i.text : 'n' in i ? t(`freeScanPage.parse.issue.${i.key}`, { n: i.n }) : t(`freeScanPage.parse.issue.${i.key}`))).join('; ');
                return (
                  <div data-parse-note={note.verdict} className={`rounded-xl border p-4 flex items-start gap-2 ${note.verdict === 'poor' ? 'border-destructive/30 bg-destructive/5' : 'border-warning/30 bg-warning/5'}`}>
                    <span className="text-sm shrink-0">{note.verdict === 'poor' ? '🚫' : '⚠️'}</span>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground">
                        {note.verdict === 'poor' ? t('freeScanPage.parse.poorTitle') : t('freeScanPage.parse.fairTitle')}
                      </span>
                      {' '}{t('freeScanPage.parse.found', { issues })}{' '}
                      {note.verdict === 'poor' ? t('freeScanPage.parse.poorAdvice') : t('freeScanPage.parse.fairAdvice')}
                    </p>
                  </div>
                );
              })()}
              {freeKeywordResult.partialResults && (
                <PartialResultsNotice reason={freeKeywordResult.partialReason} hidden={freeKeywordResult.partialHidden} />
              )}
              {/* THE 60-SECOND PAYOFF. The scan just proved the machine read
                  this CV; this panel acts on that read — live roles matching
                  the visitor's own extracted role, above the report. Absent
                  (never a shell) when the search yields nothing or errors. */}
              <CardErrorBoundary section="agent-matches" fallback={<></>}>
                <AgentMatchesPanel
                  currentRole={freeKeywordResult.currentRole}
                  keywords={(freeKeywordResult.keywords ?? []).map((k) => k.keyword)}
                />
              </CardErrorBoundary>
              {/* The report as a file the reader keeps (round 5): built on the
                  device from this report, no server call. */}
              <CardErrorBoundary section="report-download" fallback={<></>}>
                <DownloadReportButton report={freeKeywordResult} />
              </CardErrorBoundary>
              <ReportBoundary
                resultKey={reportBoundaryKey}
                onReanalyze={() => {
                  clearBackgroundScanCache();
                  setIsCachedResult(false);
                  handleFreeScan(true);
                }}
              >
              <FreeKeywordResults
                candidateName={freeKeywordResult.candidateName}
                currentRole={freeKeywordResult.currentRole}
                industry={freeKeywordResult.industry}
                atsScoreEstimate={freeKeywordResult.atsScoreEstimate}
                industryScoreInsight={freeKeywordResult.industryScoreInsight}
                formatGrade={freeKeywordResult.formatGrade}
                formatIssue={freeKeywordResult.formatIssue}
                resumeLength={freeKeywordResult.resumeLength}
                wordCount={freeKeywordResult.wordCount}
                experienceLevel={freeKeywordResult.experienceLevel}
                sectionCheck={freeKeywordResult.sectionCheck}
                contactInfo={freeKeywordResult.contactInfo}
                topStrength={freeKeywordResult.topStrength}
                quantificationScore={freeKeywordResult.quantificationScore}
                actionVerbGrade={freeKeywordResult.actionVerbGrade}
                readabilityScore={freeKeywordResult.readabilityScore}
                bulletImpactScore={freeKeywordResult.bulletImpactScore}
                keywordDensity={freeKeywordResult.keywordDensity}
                improvementPotential={freeKeywordResult.improvementPotential}
                redFlags={freeKeywordResult.redFlags}
                keywords={freeKeywordResult.keywords}
                topSkipReasons={freeKeywordResult.topSkipReasons}
                powerWords={freeKeywordResult.powerWords}
                weakPhrases={freeKeywordResult.weakPhrases}
                timelineAnalysis={freeKeywordResult.timelineAnalysis}
                industryBenchmark={freeKeywordResult.industryBenchmark}
                quickWins={freeKeywordResult.quickWins}
                sampleRewrite={freeKeywordResult.sampleRewrite}
                uploadedJobs={uploadedJobs}
                jobMatchScore={freeKeywordResult.jobMatchScore}
                jobMatchGrade={freeKeywordResult.jobMatchGrade}
                matchingSkills={freeKeywordResult.matchingSkills}
                missingSkills={freeKeywordResult.missingSkills}
                missingSkillsDetailed={freeKeywordResult.missingSkillsDetailed}
                experienceFit={freeKeywordResult.experienceFit}
                titleAlignment={freeKeywordResult.titleAlignment}
                jobMatchSummary={freeKeywordResult.jobMatchSummary}
                applicationRecommendation={freeKeywordResult.applicationRecommendation}
                skillGapActions={freeKeywordResult.skillGapActions}
                competitiveAssessment={freeKeywordResult.competitiveAssessment}
                careerSituation={freeKeywordResult.careerSituation}
                formatRecommendation={freeKeywordResult.formatRecommendation}
                personalizedCareerInsights={freeKeywordResult.personalizedCareerInsights}
                onGetFullAnalysis={() => handleCheckout(resumeText, linkedInText, jobDescriptionText)}
                onGetJobAnalysis={handleJobAnalysis}
                onGenerateTailoredResume={uploadedJobs[0]?.title || jobDescriptionText ? handleGenerateTailoredResume : undefined}
                isGeneratingTailored={isGeneratingTailored}
                isLoading={isLoading || isFreeScanLoading}
                isCached={isCachedResult}
                onForceReanalyze={() => {
                  clearBackgroundScanCache();
                  setIsCachedResult(false);
                  handleFreeScan(true);
                }}
                resumeText={resumeText}
                multiColumnDetected={resumeMultiColumnDetected}
                resumeTruncated={freeKeywordResult.resumeTruncated === true}
                languageNotice={freeKeywordResult.languageNotice ?? null}
                jobDescriptionText={jobDescriptionText}
                jobTitle={uploadedJobs[0]?.title}
                jobCompany={uploadedJobs[0]?.company}
                resumeType={freeKeywordResult.resumeType}
                seniorityLevel={freeKeywordResult.seniorityLevel}
                dualScore={freeKeywordResult.dualScore}
                calibratedLanguage={freeKeywordResult.calibratedLanguage}
                usageRecommendations={freeKeywordResult.usageRecommendations}
                credibilityIssues={freeKeywordResult.credibilityIssues}
                eliteSignals={freeKeywordResult.eliteSignals}
                contentLocations={freeKeywordResult.contentLocations}
                industryDetection={freeKeywordResult.industryDetection}
                weakBulletsDetected={freeKeywordResult.weakBulletsDetected}
                unquantifiedBulletsDetected={freeKeywordResult.unquantifiedBulletsDetected}
                bulletQuantRate={freeKeywordResult.bulletQuantRate}
                projectedScore={freeKeywordResult.projectedScore ?? undefined}
                scoreProjection={freeKeywordResult.scoreProjection ?? null}
                marketIntelligence={freeKeywordResult.marketIntelligence}
                skillsRecency={freeKeywordResult.skillsRecency}
                careerTrajectory={freeKeywordResult.careerTrajectory}
                atsSystemDetected={freeKeywordResult.atsSystem}
                competitiveGap={freeKeywordResult.competitiveGap}
                gatedKeywords={freeKeywordResult.gatedKeywords}
                detectionQualityScore={freeKeywordResult.detectionQualityScore}
                resumeTimeline={freeKeywordResult.resumeTimeline}
                scoreBreakdown={freeKeywordResult.scoreBreakdown}
                additionalRewrites={freeKeywordResult.additionalRewrites}
                nextBestAction={freeKeywordResult.nextBestAction ?? undefined}
                recruiterFirstPassSummary={freeKeywordResult.recruiterFirstPassSummary ?? undefined}
                formatGradeDrivers={freeKeywordResult.formatGradeDrivers}
                atsParsedPreview={freeKeywordResult.atsParsedPreview}
                peerPercentile={freeKeywordResult.peerPercentile}
                applicationPassRate={freeKeywordResult.applicationPassRate}
                titleLevelMismatch={freeKeywordResult.titleLevelMismatch ?? undefined}
                toneAudit={freeKeywordResult.toneAudit}
                sectionWordCounts={freeKeywordResult.sectionWordCounts}
                subIndustry={freeKeywordResult.subIndustry ?? undefined}
                jdTargetIndustry={freeKeywordResult.jdTargetIndustry ?? undefined}
                industryBlend={freeKeywordResult.industryBlend ?? undefined}
                interviewLikelihood={freeKeywordResult.interviewLikelihood}
                competitorSilhouette={freeKeywordResult.competitorSilhouette}
                fixRoadmap={freeKeywordResult.fixRoadmap}
                reportVerdict={freeKeywordResult.reportVerdict ?? undefined}
                dualIndustryComparison={freeKeywordResult.dualIndustryComparison ?? undefined}
                premiumTeaser={freeKeywordResult.premiumTeaser ?? undefined}
                executiveScopeCheck={freeKeywordResult.executiveScopeCheck ?? undefined}
                resumeTriggeredQuestions={freeKeywordResult.resumeTriggeredQuestions}
                recruiterPanel={freeKeywordResult.recruiterPanel ?? undefined}
                weakestBullets={freeKeywordResult.weakestBullets}
                careerChangeBridge={freeKeywordResult.careerChangeBridge ?? undefined}
                scoreAudit={freeKeywordResult.scoreAudit ?? undefined}
                benchmarkIndustry={freeKeywordResult.benchmarkIndustry ?? undefined}
                industryNeedsConfirmation={freeKeywordResult.industryNeedsConfirmation}
                onScanWithPosting={(jd) => handleFreeScan(true, jd)}
                isRescanning={isFreeScanLoading}
                industryTransition={freeKeywordResult.industryTransition ?? undefined}
                freelanceGuidance={freeKeywordResult.freelanceGuidance ?? undefined}
                realBenchmark={freeKeywordResult.realBenchmark ?? undefined}
                industrySpecificChecks={freeKeywordResult.industrySpecificChecks ?? undefined}
                countryStandards={freeKeywordResult.countryStandards ?? undefined}
                platformProfileDetected={freeKeywordResult.platformProfileDetected ?? undefined}
                atsSystemCompatibility={freeKeywordResult.atsCompatibility ?? undefined}
                reportMeta={freeKeywordResult.reportMeta ?? undefined}
                parseQuality={freeKeywordResult.parseQuality ?? undefined}
                scoreBand={freeKeywordResult.scoreBand ?? undefined}
                hadJobDescription={!!jobDescriptionText}
                sourceWasFile={!!selectedFile}
                keywordSource={freeKeywordResult.keywordSource ?? undefined}
                detectedLanguage={freeKeywordResult.detectedLanguage as never}
                contactOnlyInHeader={contactOnlyInHeader}
                onBeforeSignIn={stashReportForSignIn}
                openInterviewPrep={pendingIntent === 'interview'}
                scanSituation={scanContext.situation ?? undefined}
                onContextConfirm={(ctx) => persistScanContext(ctx)}
              />
              </ReportBoundary>
              {/* The report's own Next steps section is the only offer here:
                  the Full Analysis and Pro (owner decision 1, 2026-10-08). */}

              {/* The LinkedIn insights card that stood here is one of the free
                  report extras cut on 2026-10-12 (the product line). */}

              {/* Feedback */}
              <div className="flex justify-center">
                <ScanFeedback
                  industry={freeKeywordResult.industry || ""}
                  atsScore={freeKeywordResult.atsScoreEstimate || 0}
                  hadJobDescription={!!jobDescriptionText}
                  resumeWordCount={freeKeywordResult.wordCount?.current}
                />
              </div>
            </div>
            </Suspense>
          </section>
        )}

        {/* PROOF BEFORE PERSUASION.
            These two are measurements — what this system has actually observed,
            and how real resumes actually score — and they sat BELOW 9,157px of
            argument (analysis preview, comparison table, the ChatGPT rebuttal).
            A reader who stops scrolling mid-argument, which is most of them,
            never reached the evidence that the argument is true. Evidence is
            cheaper to believe than assertion, so it goes first now; the
            persuasion follows for readers who want the case made. */}
        <SocialProof />

        {/* Real corpus statistics — the transparency claim above, made concrete */}
        <LiveScanStats />

        <AnalysisPreview />

        <ComparisonTable />

        {/* The question skeptics actually ask — answered honestly */}
        <WhyNotChatGPT />

        <FAQ />

        {/* Landing-variant FAQs rendered visibly — the FAQPage JSON-LD above
            must match on-page content or Google ignores it */}
        {landing && (
          <section className="py-10 border-t border-border">
            <div className="container max-w-2xl">
              {/* In the landing's language (audit M14): the Spanish landing
                  showed this heading in English above Spanish answers. */}
              <h2 className="text-2xl font-bold text-center mb-6">{t('freeScanPage.landing.faqTitle')}</h2>
              <div className="space-y-4">
                {landing.faqs.map((f) => (
                  <div key={f.q} className="rounded-2xl border border-border bg-card p-5">
                    <h3 className="font-semibold text-foreground mb-1.5">{f.q}</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">{f.a}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* Value Comparison - before final CTA */}
        <section className="py-12 border-t border-border">
          <div className="container max-w-2xl">
            <h2 className="text-2xl font-bold text-center mb-6">
              {t('homepage.whyChoose')}
            </h2>
            <ValueComparison />
          </div>
        </section>
        
        <FinalCTA 
          onGetStarted={() => {
            document.getElementById('upload')?.scrollIntoView({ behavior: 'smooth' });
          }}
          isLoading={isLoading}
        />
      </main>
      
      {/* StickyBottomCTA only shown before results — once results are visible the
          report's Next steps section is the primary CTA */}
      {/* Hidden while a scan runs too: the $5 bar covered the progress card on a phone (2026-12-19). */}
      {!freeKeywordResult && !(isLoading || isFreeScanLoading) && (
        <StickyBottomCTA isLoading={isLoading} />
      )}

      <FloatingUploadButton
        // Not while a scan runs: "Step 1: Verify Resume" floated over the
        // progress card for the whole minute (seen live 2026-12-19).
        hasContent={showFloatingScan && !isLoading && !isFreeScanLoading}
        scanComplete={!!freeKeywordResult}
        trigger={floatingScanTrigger}
      />

      
      <Footer />
      
      {/* Rate Limit Upsell Modal */}
      {showRateLimitUpsell && (
        <Suspense fallback={null}>
          <RateLimitUpsell resetHours={rateLimitResetHours} signedIn={!!session} onClose={() => setShowRateLimitUpsell(false)} />
        </Suspense>
      )}

      {/* Tailored Resume Modal — mounted only once opened so its chunk stays
          out of the landing bundle */}
      {(showTailoredResumeModal || tailoredResumeContent) && (
        <Suspense fallback={null}>
          <TailoredResumeModal
            isOpen={showTailoredResumeModal}
            onClose={() => {
              setShowTailoredResumeModal(false);
              setTailoredResumeContent(null);
            }}
            content={tailoredResumeContent}
            isLoading={isGeneratingTailored}
            originalName={freeKeywordResult?.candidateName}
          />
        </Suspense>
      )}

      {/* Product Selection Modal */}
      {showProductModal && (
        <Suspense fallback={null}>
          <ProductSelectionModal
            open={showProductModal}
            onOpenChange={setShowProductModal}
            sessionId={preStoredSessionId || undefined}
          />
        </Suspense>
      )}
    </div>
  );
};

export default Index;
