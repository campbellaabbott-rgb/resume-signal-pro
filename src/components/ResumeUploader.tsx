import { useState, useCallback, useEffect, useRef } from "react";
import { Upload, FileText, X, Loader2, CheckCircle2, Sparkles, CreditCard, Linkedin, Target, Zap, Link, Table2, Download, ChevronDown, ChevronUp, ArrowDown } from "lucide-react";
import { WalletPaymentBadge } from "./WalletPaymentBadge";
import { SCAN_RESULTS_WITHIN_SECONDS } from "@/config/scan-timing";
import { scansPerDayFor } from "@/config/scan-allowance";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useCurrency } from "@/hooks/use-currency";
import { useIsMobile } from "@/hooks/use-mobile";
import { JobSelector, type JobEntry } from "@/components/JobSelector";
import { JobComparisonCTA } from "@/components/JobComparisonCTA";
import { PRODUCTS } from "@/config/products";
import { resilientCallers } from "@/lib/resilient-edge-function";
import { resumeFileKind } from "@/lib/upload-file-kind";
import { parseFailureCopy } from "@/lib/parse-failure-copy";
import { SCAN_MIN_CHARS } from "@/lib/scan-refusal";
import { useToast } from "@/hooks/use-toast";
import { ScanGuideArrow } from "@/components/ScanGuideArrow";
import { useScanPrefetch } from "@/hooks/use-scan-prefetch";
import { ScanProgressStages } from "@/components/ScanProgressStages";
import { PurchaseTerms } from "@/components/PurchaseTerms";
import { fullAnalysisOnSale } from "@/lib/purchases-open";
import { looksLikeLink, scannableJobDescription } from "@/lib/job-description-input";
import { MAX_RESUME_LENGTH } from "@/lib/resume-validation";
import { useProSubscription } from "@/hooks/use-pro-subscription";
import { PAID_JOB_DESCRIPTION_CHARS, PAID_LINKEDIN_CHARS } from "@/config/paid-input-caps";
// THE FULL ANALYSIS IS ON SALE HERE WHILE ITS SWITCH IS ON (homepage and
// pricing spec of 2026-10-17, G2; on, as on main): fullAnalysisOnSale() is the
// owner's switch, read at render, so a switch the owner flips takes effect on
// the next paint (src/lib/purchases-open.ts). It never reads the seller.

// Step indicator component for better UX guidance
interface StepIndicatorProps {
  number: number;
  label: string;
  isComplete: boolean;
  isOptional?: boolean;
  isFree?: boolean;
}

function StepIndicator({ number, label, isComplete, isOptional, isFree }: StepIndicatorProps) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-3 mb-4">
      <div className={cn(
        "w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all",
        isComplete 
          ? "bg-success text-success-foreground" 
          : "bg-muted text-muted-foreground border-2 border-border"
      )}>
        {isComplete ? <CheckCircle2 className="w-4 h-4" /> : number}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-foreground">{label}</span>
        {isFree && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-success/10 text-success font-medium">{t('uploader.badges.free')}</span>
        )}
        {isOptional && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">{t('uploader.badges.optional')}</span>
        )}
      </div>
    </div>
  );
}
const ANALYSIS_STEP_KEYS = [
  "uploader.analysisSteps.step1",
  "uploader.analysisSteps.step2",
  "uploader.analysisSteps.step3",
  "uploader.analysisSteps.step4",
  "uploader.analysisSteps.step5",
  "uploader.analysisSteps.step6",
  "uploader.analysisSteps.step7",
  "uploader.analysisSteps.step8"
];

const ESTIMATED_TIME_SECONDS = 30;

interface FreeScanProgressProps {
  streamingProgress?: {
    stage: string;
    message: string;
    progress: number;
  } | null;
}

function FreeScanProgress({ streamingProgress }: FreeScanProgressProps) {
  const { t } = useTranslation();
  const [fallbackProgress, setFallbackProgress] = useState(0);
  const [stepIndex, setStepIndex] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Use streaming progress if available, otherwise use fallback timer-based progress
  const progress = streamingProgress?.progress ?? fallbackProgress;
  const currentMessage = streamingProgress?.message ?? t(ANALYSIS_STEP_KEYS[stepIndex]);

  useEffect(() => {
    // Only run fallback timer if no streaming progress
    if (streamingProgress) return;
    
    const startTime = Date.now();
    
    const interval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      setElapsedSeconds(elapsed);
      
      // Progress increases faster at first, then slows down (asymptotic approach to 95%)
      const newProgress = Math.min(95, (1 - Math.exp(-elapsed / 40)) * 100);
      setFallbackProgress(newProgress);
      
      // Cycle through steps based on progress
      const newStepIndex = Math.min(
        ANALYSIS_STEP_KEYS.length - 1,
        Math.floor((newProgress / 100) * ANALYSIS_STEP_KEYS.length)
      );
      setStepIndex(newStepIndex);
    }, 500);

    return () => clearInterval(interval);
  }, [streamingProgress]);

  const remainingSeconds = Math.max(0, ESTIMATED_TIME_SECONDS - elapsedSeconds);
  const remainingMinutes = Math.floor(remainingSeconds / 60);
  const remainingSecondsDisplay = remainingSeconds % 60;

  return (
    <div className="min-w-[320px] p-6 rounded-2xl border border-success/30 bg-success/5 space-y-4">
      <div className="flex items-center justify-center gap-3">
        <Loader2 className="w-5 h-5 text-success animate-spin" />
        <span className="text-sm font-medium text-foreground">{t('uploader.scanProgress.analyzing')}</span>
      </div>
      
      {/* Progress bar */}
      <div className="space-y-2">
        <div className="h-2 bg-muted rounded-full overflow-hidden">
          <div 
            className="h-full bg-gradient-to-r from-success to-success/70 rounded-full transition-all duration-500 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>{t('uploader.scanProgress.percentComplete', { percent: Math.round(progress) })}</span>
          {!streamingProgress && (
            <span>
              {t('uploader.scanProgress.remaining', { time: `${remainingMinutes > 0 ? `${remainingMinutes}m ` : ''}${remainingSecondsDisplay}s` })}
            </span>
          )}
          {streamingProgress && (
            <span className="text-success">{t('uploader.scanProgress.liveUpdates')}</span>
          )}
        </div>
      </div>

      {/* Current step */}
      <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <CheckCircle2 className="w-3.5 h-3.5 text-success" />
        <span>{currentMessage}</span>
      </div>
    </div>
  );
}

interface ResumeUploaderProps {
  onFileSelect: (file: File) => void;
  onTextSubmit: (text: string, linkedInText?: string, jobDescriptionText?: string) => void;
  /** For paste mode: lets parent reflect the textarea (for preview + floating CTAs) */
  onResumeDraftChange?: (text: string) => void;
  onCheckout: (linkedInText?: string, jobDescriptionText?: string) => void;
  /** The box's own job description rides along (register L13-31). */
  onFreeScan?: (resumeOverrideText?: string, jobDescriptionText?: string) => void;
  onClearResume?: () => void;
  isLoading?: boolean;
  isFreeScanLoading?: boolean;
  /** Kept for callers; the page's own résumé text now decides (S11-030). */
  hasContent?: boolean;
  resumeText?: string;
  linkedInText?: string;
  onLinkedInTextChange?: (text: string) => void;
  jobDescriptionText?: string;
  onJobDescriptionTextChange?: (text: string) => void;
  onJobsChange?: (jobs: JobEntry[]) => void;
  /**
   * The page's word that the picked file is gone (register S11-030): bumped on
   * a failed parse and on Clear, so this box never shows "uploaded" over a
   * résumé the page does not hold.
   */
  uploadResetSignal?: number;
  /** Bumped on Clear: the paste box empties with the page's résumé. */
  pasteResetSignal?: number;
  /**
   * The page's résumé came from the job board's fit panel ("Full report",
   * round 2): step 1 says it is using that résumé instead of asking for a
   * file, with one press to choose another.
   */
  handedResume?: boolean;
  streamingProgress?: {
    stage: string;
    message: string;
    progress: number;
  } | null;
}

/**
 * A signed-in visitor's allowance line (S13-094). The scanner lets a Pro
 * account past the daily limit (accountProStanding, a trial included), so a
 * Pro account is told it has no daily cap; any other account gets the
 * signed-in allowance. Mounted only for a signed-in visitor, so nobody else
 * pays for the plan check.
 */
/**
 * What the Full Analysis reads of a long posting or LinkedIn text (S14X-048):
 * the paid run clips them at the server's caps (mirrored in
 * src/config/paid-input-caps.ts), so the buyer is told before checkout.
 */
function PaidInputCapNotes({ jobDescription, linkedIn }: { jobDescription: string; linkedIn: string }) {
  const { t, i18n } = useTranslation();
  const posting = jobDescription.length > PAID_JOB_DESCRIPTION_CHARS;
  const profile = linkedIn.trim().length > PAID_LINKEDIN_CHARS;
  if (!posting && !profile) return null;
  return (
    <div className="space-y-1 text-xs text-muted-foreground" data-testid="paid-input-cap-notes">
      {posting && <p>{t('freeScanPage.checkout.postingOverCap', { max: PAID_JOB_DESCRIPTION_CHARS.toLocaleString(i18n.language) })}</p>}
      {profile && <p>{t('freeScanPage.checkout.linkedInOverCap', { max: PAID_LINKEDIN_CHARS.toLocaleString(i18n.language) })}</p>}
    </div>
  );
}

function SignedInScanAllowance({ seconds }: { seconds: number }) {
  const { t } = useTranslation();
  const { pro } = useProSubscription();
  return <>{pro.active && !pro.linkPending
    ? t('uploader.scanFooterPro', { seconds })
    : t('uploader.scanFooter', { seconds, scans: scansPerDayFor(true) })}</>;
}

export function ResumeUploader({ 
  onFileSelect, 
  onTextSubmit,
  onResumeDraftChange,
  onCheckout,
  onFreeScan,
  onClearResume,
  isLoading,
  isFreeScanLoading,
  resumeText = "",
  linkedInText = "",
  onLinkedInTextChange,
  jobDescriptionText = "",
  onJobDescriptionTextChange,
  onJobsChange,
  uploadResetSignal = 0,
  pasteResetSignal = 0,
  handedResume = false,
  streamingProgress
}: ResumeUploaderProps) {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();
  const { toast } = useToast();
  const { formatPrice, isLocalCurrency } = useCurrency();
  const isMobile = useIsMobile();
  const [dragOver, setDragOver] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [textInput, setTextInput] = useState("");
  const [resumeMode, setResumeMode] = useState<"upload" | "paste">("upload");
  const [handedDismissed, setHandedDismissed] = useState(false);
  const [linkedInMode, setLinkedInMode] = useState<"upload" | "paste">("upload");

  // Keep parent in sync with paste textarea so the UI matches the upload flow.
  //
  // ONLY A CHANGED DRAFT IS SENT (register S11-031). The effect re-ran whenever
  // the parent's handler changed identity, and that handler depends on the
  // job description, so "Check against a posting" (which sets the JD) re-sent
  // the unchanged draft and the handler nulled the report mid-rescan. And
  // switching to an empty Paste tab sent "", erasing an uploaded résumé. The
  // last value sent is remembered; an unchanged one, or an empty box nothing
  // was ever typed into, is not sent.
  const lastSentDraft = useRef<string | null>(null);
  useEffect(() => {
    if (!onResumeDraftChange) return;
    if (resumeMode !== "paste") return;

    const trimmed = textInput.trim();
    if (trimmed === (lastSentDraft.current ?? "")) return;
    const timer = window.setTimeout(() => {
      lastSentDraft.current = trimmed;
      onResumeDraftChange(trimmed);
    }, 250);

    return () => window.clearTimeout(timer);
  }, [resumeMode, textInput, onResumeDraftChange]);

  // The page's resets (S11-030): a failed parse or Clear drops the picked
  // file, and Clear empties the paste box too. The first render is no reset.
  useEffect(() => {
    if (uploadResetSignal > 0) setSelectedFile(null);
  }, [uploadResetSignal]);
  useEffect(() => {
    if (pasteResetSignal > 0) {
      lastSentDraft.current = "";
      setTextInput("");
    }
  }, [pasteResetSignal]);
  const [linkedInFile, setLinkedInFile] = useState<File | null>(null);
  const [localLinkedInText, setLocalLinkedInText] = useState("");
  // Collapse optional sections by default on mobile
  const [showLinkedIn, setShowLinkedIn] = useState(!isMobile);
  const [showJobDescription, setShowJobDescription] = useState(!isMobile);
  const [localJobDescriptionText, setLocalJobDescriptionText] = useState("");
  const [jobDescriptionMode, setJobDescriptionMode] = useState<"paste" | "url" | "spreadsheet" | "gsheets">("paste");
  // A JD arriving via prop (job-board handoff, restored session) must be
  // VISIBLE in the paste box, not just silently used by the scan — hydrate
  // local state when the box is empty, and uncollapse the section so the
  // user can see what loaded.
  useEffect(() => {
    if (jobDescriptionText && !localJobDescriptionText) {
      setLocalJobDescriptionText(jobDescriptionText);
      setShowJobDescription(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobDescriptionText]);
  const [jobDescriptionUrl, setJobDescriptionUrl] = useState("");
  const [googleSheetsUrl, setGoogleSheetsUrl] = useState("");
  const [isLoadingGoogleSheet, setIsLoadingGoogleSheet] = useState(false);
  const [jobDescriptionFile, setJobDescriptionFile] = useState<File | null>(null);
  const [isParsingJobDescription, setIsParsingJobDescription] = useState(false);
  const [isParsingLinkedIn, setIsParsingLinkedIn] = useState(false);
  const [parsedJobs, setParsedJobs] = useState<JobEntry[]>([]);
  const [selectedJob, setSelectedJob] = useState<JobEntry | null>(null);

  // Prefetch scan resources on hover for faster perceived performance
  const effectiveResumeText = resumeMode === "paste" ? textInput.trim() : resumeText;
  const { prefetch: prefetchScan, isWarmedUp } = useScanPrefetch({
    resumeText: effectiveResumeText,
  });

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
  }, []);

  // One rule for the drop, the picker and the page (round 5, audit L18):
  // the name in any case, the MIME type when there is no extension.
  const isValidFileType = (file: File) => resumeFileKind(file) !== null;
  const refuseFileType = () => {
    // In the reader's language (S14X-253): the keys every locale has.
    toast({
      title: t('homepage.toast.unsupportedFileType'),
      description: t('homepage.toast.unsupportedFileTypeDescription'),
      variant: "destructive",
    });
  };

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);

    const file = e.dataTransfer.files[0];
    if (!file) return;

    if (isValidFileType(file)) {
      setSelectedFile(file);
      onFileSelect(file);
    } else {
      refuseFileType();
    }
  }, [onFileSelect, toast, t]);

  // The picker checks the kind too (audit L19): a refused file is never
  // shown as picked, and the résumé on the page stays.
  const handleFileChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isValidFileType(file)) {
      refuseFileType();
      e.target.value = "";
      return;
    }
    setSelectedFile(file);
    onFileSelect(file);
  }, [onFileSelect, toast, t]);

  // Removing the file removes the résumé it gave the page (S11-030): the scan
  // and the $5 button follow the page's text, which would otherwise stay.
  const clearFile = () => {
    setSelectedFile(null);
    onClearResume?.();
  };

  // EVERY LINKEDIN FAILURE IS SAID (round 5, audit M17): a file that is
  // not a PDF, a refused read and an answer with no text each toast, in the
  // reader's language; the profile box is left as it was.
  const handleLinkedInFileUpload = async (file: File) => {
    if (!file.type.includes("pdf") && !file.name.toLowerCase().endsWith(".pdf")) {
      toast({ title: t('freeScanPage.upload.linkedinNotPdfTitle'), description: t('freeScanPage.upload.linkedinNotPdfBody'), variant: "destructive" });
      return;
    }
    
    setLinkedInFile(file);
    setIsParsingLinkedIn(true);
    
    try {
      const formData = new FormData();
      formData.append("file", file);

      const result = await resilientCallers.parsePdf(formData);

      if (result.error) {
        // The parser's coded copy (its limits included), else the LinkedIn
        // copy: the résumé-upload sentences do not fit a profile (review M1).
        const copy = parseFailureCopy(t, result.errorBody)
          ?? { title: t('freeScanPage.upload.linkedinFailedTitle'), description: t('freeScanPage.upload.linkedinFailedBody') };
        toast({ title: copy.title, description: copy.description, variant: "destructive" });
        setLinkedInFile(null);
        return;
      }

      const data = result.data as { success?: boolean; text?: string; error?: string };
      if (data?.success && data?.text) {
        onLinkedInTextChange?.(data.text);
      } else {
        toast({ title: t('freeScanPage.upload.linkedinFailedTitle'), description: t('freeScanPage.upload.linkedinFailedBody'), variant: "destructive" });
        setLinkedInFile(null);
      }
    } catch (error) {
      console.error("LinkedIn PDF parsing error:", error);
      toast({ title: t('freeScanPage.upload.linkedinFailedTitle'), description: t('freeScanPage.upload.linkedinFailedBody'), variant: "destructive" });
      setLinkedInFile(null);
    } finally {
      setIsParsingLinkedIn(false);
    }
  };

  // A REFUSED SPREADSHEET IMPORT, said for a job-posting import (round 5
  // review M1): its 429 is parse-spreadsheet's hourly limit, never "busy",
  // and nothing here offers pasting a résumé.
  const sheetFailureCopy = (httpStatus: number | undefined, body: Record<string, unknown> | null | undefined, otherwise?: string) => {
    const code = typeof body?.code === "string" ? body.code : "";
    if (httpStatus === 429 || code.startsWith("rate_limited")) {
      return { title: t('freeScanPage.upload.sheetLimitTitle'), description: t('freeScanPage.upload.sheetLimitBody') };
    }
    return { title: t('freeScanPage.upload.sheetFailedTitle'), description: otherwise ?? t('freeScanPage.upload.sheetFailedBody') };
  };

  const handleJobDescriptionSpreadsheetUpload = async (file: File) => {
    const validTypes = [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-excel",
      "text/csv"
    ];
    const isValid = validTypes.includes(file.type) || 
                   file.name.endsWith(".xlsx") || 
                   file.name.endsWith(".xls") || 
                   file.name.endsWith(".csv");
    
    if (!isValid) {
      toast({ title: t('freeScanPage.upload.sheetWrongTypeTitle'), description: t('freeScanPage.upload.sheetWrongTypeBody'), variant: "destructive" });
      return;
    }
    
    setJobDescriptionFile(file);
    setIsParsingJobDescription(true);
    setParsedJobs([]);
    setSelectedJob(null);
    
    try {
      // Send all spreadsheet types (CSV, XLSX, XLS) to the edge function
      const formData = new FormData();
      formData.append("file", file);
      
      const result = await resilientCallers.parseSpreadsheet(formData);
      
      if (result.error) {
        const copy = sheetFailureCopy(result.httpStatus, result.errorBody);
        toast({ title: copy.title, description: copy.description, variant: "destructive" });
        setJobDescriptionFile(null);
        return;
      }
      
      const data = result.data as { success?: boolean; jobs?: JobEntry[]; error?: string; suggestion?: string };
      if (data?.success && data?.jobs?.length > 0) {
        setParsedJobs(data.jobs);
        onJobsChange?.(data.jobs);
        // If only one job, auto-select it
        if (data.jobs.length === 1) {
          handleJobSelect(data.jobs[0]);
        }
      } else {
        // NOTHING IS PASTED INTO THE POSTING BOX (round 5, audit M16): the
        // server's error used to be written there, and the next scan sent it
        // as the job description. Said in a toast; the box keeps what it had.
        if (data?.error) console.error("Spreadsheet parsing error:", data.error);
        toast(data?.error
          ? { title: t('freeScanPage.upload.sheetFailedTitle'), description: t('freeScanPage.upload.sheetFailedBody'), variant: "destructive" }
          : { title: t('freeScanPage.upload.sheetNoJobsTitle'), description: t('freeScanPage.upload.sheetNoJobsBody'), variant: "destructive" });
        setJobDescriptionFile(null);
      }
    } catch (error) {
      console.error("Spreadsheet parsing error:", error);
      toast({ title: t('freeScanPage.upload.sheetFailedTitle'), description: t('freeScanPage.upload.sheetFailedBody'), variant: "destructive" });
      setJobDescriptionFile(null);
    } finally {
      setIsParsingJobDescription(false);
    }
  };

  const handleJobSelect = (job: JobEntry) => {
    setSelectedJob(job);
    // Update parent with the selected job for CTAs
    onJobsChange?.([job]);
    // Format the job description for analysis
    const formattedJob = `Job Title: ${job.title}\nCompany: ${job.company}${job.location ? `\nLocation: ${job.location}` : ''}\n\nJob Description:\n${job.description}`;
    setLocalJobDescriptionText(formattedJob);
  };

  const handleCancelJobSelection = () => {
    setParsedJobs([]);
    onJobsChange?.([]);
    setSelectedJob(null);
    setJobDescriptionFile(null);
    setLocalJobDescriptionText("");
    setGoogleSheetsUrl("");
  };

  const handleGoogleSheetsImport = async () => {
    if (!googleSheetsUrl.trim()) return;
    
    setIsLoadingGoogleSheet(true);
    setParsedJobs([]);
    setSelectedJob(null);
    
    try {
      const result = await resilientCallers.parseSpreadsheet({ googleSheetsUrl: googleSheetsUrl.trim() });
      
      if (result.error) {
        // Said in a toast; the posting box is not written to (audit M16).
        const copy = sheetFailureCopy(result.httpStatus, result.errorBody, t('uploader.gsheetsImportFailedShared'));
        toast({ title: copy.title, description: copy.description, variant: "destructive" });
        return;
      }
      
      const data = result.data as { success?: boolean; jobs?: JobEntry[]; error?: string; suggestion?: string };
      if (data?.success && data?.jobs?.length > 0) {
        setParsedJobs(data.jobs);
        onJobsChange?.(data.jobs);
        if (data.jobs.length === 1) {
          handleJobSelect(data.jobs[0]);
        }
      } else {
        if (data?.error) console.error("Google Sheets parsing error:", data.error);
        toast(data?.error
          ? { title: t('freeScanPage.upload.sheetFailedTitle'), description: t('uploader.gsheetsImportFailedShared'), variant: "destructive" }
          : { title: t('freeScanPage.upload.sheetNoJobsTitle'), description: t('freeScanPage.upload.sheetNoJobsBody'), variant: "destructive" });
      }
    } catch (error) {
      console.error("Google Sheets import error:", error);
      toast({ title: t('freeScanPage.upload.sheetFailedTitle'), description: t('uploader.gsheetsImportFailedShared'), variant: "destructive" });
    } finally {
      setIsLoadingGoogleSheet(false);
    }
  };

  // THE JOB URL TAB READS THE POSTING (sweep S11-032). It used to send
  // "[Job URL: <link>]" as the job description, so the scan and the $5
  // analysis were scored against a link. A link now goes to fetch-job-posting,
  // which reads the posting from the employer's job board; the text it returns
  // lands in the paste box, where the person can see and edit it. A site it
  // cannot read asks for the text instead. A link is never sent as the
  // description (scannableJobDescription), and the servers ignore one anyway.
  type UrlFetchState = "idle" | "loading" | "unsupported" | "failed" | "limited";
  const [urlFetch, setUrlFetch] = useState<UrlFetchState>("idle");
  /** The posting text a link read clipped (fetch-job-posting's truncated flag), or null. */
  const [clippedPosting, setClippedPosting] = useState<string | null>(null);
  /** The link waiting to be read: the Job URL box, or a bare link pasted into the text box. */
  const pendingJobLink = (): string => {
    if (jobDescriptionMode === "url") return jobDescriptionUrl.trim();
    if (jobDescriptionMode === "paste" && looksLikeLink(localJobDescriptionText)) return localJobDescriptionText.trim();
    return "";
  };
  /** Read a posting link; the posting's text, or null (the box then says why and asks for the text). */
  const reading = useRef(false);
  const readJobLink = async (link: string): Promise<string | null> => {
    // One read at a time: a second press while the first is out spends no lookup.
    if (reading.current) return null;
    reading.current = true;
    setUrlFetch("loading");
    const result = await resilientCallers.fetchJobPosting({ url: link }).finally(() => { reading.current = false; });
    const data = (result.data ?? null) as { ok?: boolean; text?: string; title?: string | null; company?: string | null; url?: string; reason?: string; truncated?: boolean } | null;
    if (data?.ok && typeof data.text === "string" && data.text.trim()) {
      const head = [
        data.title ? `Job Title: ${data.title}` : "",
        data.company ? `Company: ${data.company}` : "",
        `Source: ${data.url ?? link}`,
      ].filter(Boolean).join("\n");
      const text = `${head}\n\nJob Description:\n${data.text.trim()}`;
      setLocalJobDescriptionText(text);
      // A posting the reader clipped says so beside it (S14X-270), while the
      // box still holds the text it loaded.
      setClippedPosting(data.truncated === true ? text : null);
      setJobDescriptionUrl("");
      setJobDescriptionMode("paste");
      setShowJobDescription(true);
      setUrlFetch("idle");
      toast({
        title: t('uploader.jobUrlLoadedTitle'),
        description: data.title ? t('uploader.jobUrlLoadedDesc', { title: data.title }) : undefined,
      });
      return text;
    }
    const reason = data?.reason ?? String(result.errorBody?.reason ?? "");
    setUrlFetch(
      reason === "unsupported_host" || reason === "not_https" || reason === "bad_url" ? "unsupported"
        : reason === "rate_limited" || reason === "board_budget" || result.httpStatus === 429 ? "limited"
        : "failed",
    );
    // THE REASON IS SEEN (S12-141). On a phone the job-description section
    // starts collapsed, so a link that could not be read put its message
    // inside a closed section and the scan button seemed to do nothing. The
    // section opens and the message takes focus.
    setShowJobDescription(true);
    focusUrlMessage.current = true;
    return null;
  };
  /** Set when a failed read should move focus to its message on the next render. */
  const focusUrlMessage = useRef(false);
  const urlMessageRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (focusUrlMessage.current && urlMessageRef.current) {
      focusUrlMessage.current = false;
      urlMessageRef.current.focus();
      urlMessageRef.current.scrollIntoView?.({ behavior: "smooth", block: "center" });
    }
  });
  // THE JOB DESCRIPTION A PRESS USES IS THE ONE IN THIS BOX (register L13-31,
  // S13-039), the free scan's and the $5 Full Analysis's alike. The box kept
  // its text in local state and the scan button sent only the résumé, so the
  // advertised match score never appeared for a JD typed or pasted here, and a
  // handed-off JD the visitor edited or cleared was still sent unchanged; the
  // paid buttons went on falling back to the parent's JD after the scan
  // stopped, so a cleared box bought against the posting the buyer removed. The
  // box is hydrated from the parent's JD, so its own content is the truth:
  // empty means no JD. An import failure message shown in the box is not a job
  // description.
  const jobDescriptionForPress = (): string => {
    const own = localJobDescriptionText;
    const failure = own.startsWith("Error:") ||
      own === t('uploader.gsheetsImportFailed') || own === t('uploader.gsheetsImportFailedShared');
    return failure ? "" : scannableJobDescription(own.trim()).trim();
  };

  const handleFreeScanClick = () => {
    if (!onFreeScan) return;
    const resumeOverride = resumeMode === "paste" ? textInput.trim() : undefined;
    const scan = (jd: string) => {
      onJobDescriptionTextChange?.(jd);
      onFreeScan(resumeOverride, jd);
    };
    // A link still waiting to be read is read first, and the scan runs on
    // the posting's text; a link that cannot be read stops here, and the box
    // asks for the text rather than scanning against nothing the person meant.
    const link = pendingJobLink();
    if (!link) { scan(jobDescriptionForPress()); return; }
    void readJobLink(link).then((read) => { if (read !== null) scan(scannableJobDescription(read).trim()); });
  };

  // A PAID PATH NEVER BUYS AGAINST A LINK. A link still waiting to be read is
  // read first and the press stops there: the posting lands in the box, and
  // the next press buys with the text the buyer can see. Synchronous
  // otherwise, so the press that started a checkout is the one it records.
  // The posting always goes as a string, "" for an empty box: left out, the
  // page takes its own earlier one. The page is told too, as the free scan
  // tells it, so a retry from the overlay buys against the same posting.
  const handleTextPaste = () => {
    const link = pendingJobLink();
    if (link) { void readJobLink(link); return; }
    if (textInput.trim()) {
      const finalLinkedInText = linkedInMode === "paste" ? localLinkedInText : linkedInText;
      const jd = jobDescriptionForPress();
      onJobDescriptionTextChange?.(jd);
      onTextSubmit(textInput.trim(), finalLinkedInText || undefined, jd);
    }
  };

  const handleCheckoutClick = () => {
    const link = pendingJobLink();
    if (link) { void readJobLink(link); return; }
    const finalLinkedInText = linkedInMode === "paste" ? localLinkedInText : linkedInText;
    const jd = jobDescriptionForPress();
    onJobDescriptionTextChange?.(jd);
    onCheckout(finalLinkedInText || undefined, jd);
  };

  // THE PAGE'S TEXT IS THE TRUTH (register S11-030). This used to be
  // `!!selectedFile`, the box's own pick: a click mid-parse, a failed parse,
  // Clear, or parses landing out of order scanned nothing ("No resume
  // provided" under "uploaded") or the PREVIOUS résumé, and sent it to the $5
  // checkout. Now the upload side may proceed only once the page holds a
  // résumé (a parsed file, or one it restored on reload or from the board)
  // and is not still reading one.
  const pageHasResume = resumeText.trim().length >= 100;
  // A PASTE SHORTER THAN THE SCANNERS' FLOOR IS NOT "READY" (round 5, audit
  // M23): the box said "ready" past 100 characters and the scanner refused
  // anything under 120 with an English 400. The floor is the scanners' own
  // (SCAN_MIN_CHARS), and the box says how far off it is.
  const pastedLength = textInput.trim().length;
  const pasteTooShort = pastedLength > 0 && pastedLength < SCAN_MIN_CHARS;
  const canProceed = resumeMode === "upload" ? pageHasResume && !isLoading : pastedLength >= SCAN_MIN_CHARS;
  // "Uploaded" only over a file the page has finished reading into a résumé.
  const uploadReady = !!selectedFile && pageHasResume && !isLoading;
  const uploadReading = !!selectedFile && !!isLoading;
  const hasLinkedInContent = linkedInMode === "upload" ? !!linkedInText : !!localLinkedInText.trim();
  // Longer than the scanners read (register S13-008): said under the box as
  // soon as it is pasted or read; the page refuses the free scan with the same
  // numbers.
  const scanTextLength = (resumeMode === "paste" ? textInput : resumeText).trim().length;
  const tooLongToScan = scanTextLength > MAX_RESUME_LENGTH;
  const hasJobDescriptionContent = !!localJobDescriptionText.trim() || !!jobDescriptionUrl.trim() || !!jobDescriptionFile;

  return (
    <section 
      id="upload" 
      className="py-20 relative scroll-mt-20" 
      aria-labelledby="upload-heading"
    >
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-primary/[0.02] to-transparent pointer-events-none" aria-hidden="true" />
      
      <div className="container relative">
        <div className="max-w-3xl mx-auto">
          {/* Mobile: Simplified header with clear instruction */}
          <div className="text-center mb-8 sm:mb-10">
            <div className="sm:hidden mb-4">
              <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-success/10 text-success text-sm font-medium">
                <Sparkles className="w-4 h-4" />
                {t('uploader.startHereFree')}
              </span>
            </div>
            <h2 id="upload-heading" className="text-2xl md:text-3xl font-bold mb-3">
              {t('uploader.title')}
            </h2>
            <p className="text-muted-foreground hidden sm:block">
              {t('uploader.subtitle')} <span className="text-primary font-medium">{t('uploader.linkedinBonus')}</span>
            </p>
            {/* Quick instruction - more prominent on mobile */}
            <p className="mt-3 text-sm text-muted-foreground/80 bg-muted/50 rounded-lg px-4 py-2 inline-block">
              <span className="font-medium text-foreground">{t('uploader.onlyResumeNeeded')}</span> {t('uploader.jobLinkedinOptional')}
            </p>
          </div>

          {/* STEP 1: Resume Section - FIRST (Required) */}
          <div id="upload-step" className="scroll-mt-24 mb-6 p-4 -mx-4 sm:mx-0 sm:p-0 bg-primary/5 sm:bg-transparent rounded-xl border border-primary/20 sm:border-0">
            <StepIndicator 
              number={1} 
              label={t('uploader.resume.title')} 
              isComplete={canProceed}
              isFree
            />
            <p className="text-xs text-muted-foreground ml-11 -mt-2 mb-3">{t('uploader.requiredLabel')}</p>

            <div className="flex justify-start mb-4" role="tablist" aria-label={t('uploader.resumeInputAriaLabel')}>
              <div className="inline-flex rounded-xl bg-card border border-border p-1 shadow-sm">
                <button
                  id="resume-upload-tab"
                  onClick={() => setResumeMode("upload")}
                  role="tab"
                  aria-selected={resumeMode === "upload"}
                  aria-controls="resume-upload-panel"
                  className={cn(
                    "flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 min-h-[44px] touch-manipulation",
                    resumeMode === "upload"
                      ? "bg-primary text-primary-foreground shadow-md"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                  )}
                >
                  <Upload className="w-4 h-4" aria-hidden="true" />
                  {t('uploader.resume.upload')}
                </button>
                <button
                  id="resume-paste-tab"
                  onClick={() => setResumeMode("paste")}
                  role="tab"
                  aria-selected={resumeMode === "paste"}
                  aria-controls="resume-paste-panel"
                  className={cn(
                    "flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 min-h-[44px] touch-manipulation",
                    resumeMode === "paste"
                      ? "bg-primary text-primary-foreground shadow-md"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                  )}
                >
                  <FileText className="w-4 h-4" aria-hidden="true" />
                  {t('uploader.resume.paste')}
                </button>
              </div>
            </div>

            {resumeMode === "upload" && handedResume && !handedDismissed && !selectedFile && resumeText.trim().length >= 100 ? (
              <div id="resume-upload-panel" role="tabpanel" aria-labelledby="resume-upload-tab" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-success/40 bg-success/5 p-4" data-handed-resume="">
                <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  {t('uploader.handedResume', 'Using the résumé you gave the job board.')}
                </p>
                <button type="button" onClick={() => setHandedDismissed(true)} className="text-sm text-primary underline underline-offset-2">
                  {t('uploader.handedResumeOther', 'Use a different file')}
                </button>
              </div>
            ) : resumeMode === "upload" ? (
              <div
                id="resume-upload-panel"
                role="tabpanel"
                aria-labelledby="resume-upload-tab"
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={cn(
                  "relative rounded-2xl bg-card/50 backdrop-blur-sm p-6 sm:p-8 text-center cursor-pointer border-2 border-dashed transition-all duration-300",
                  // Dragged over, the zone lights: primary border, tint and the glow.
                  dragOver 
                    ? "border-primary bg-primary-tint shadow-glow scale-[1.01]" 
                    : "border-border-strong shadow-highlight hover:border-primary/50 hover:bg-card/80 active:bg-card/90",
                  uploadReady && "border-success/50 bg-success/5"
                )}
              >
                {uploadReading ? (
                  <div className="space-y-3 animate-scale-in" aria-live="polite">
                    <Loader2 className="w-7 h-7 text-primary animate-spin mx-auto" />
                    <p className="text-sm font-medium text-foreground">{t('uploader.actions.processing')}</p>
                    <p className="text-xs text-muted-foreground truncate">{selectedFile?.name}</p>
                  </div>
                ) : uploadReady && selectedFile ? (
                  <div className="space-y-4 animate-scale-in">
                    <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-success/10">
                      <CheckCircle2 className="w-7 h-7 text-success" />
                    </div>
                    <p className="text-base font-medium text-success">{t('uploader.resumeUploadedToast')}</p>
                    <div className="inline-flex items-center gap-3 px-4 py-3 rounded-xl bg-card border border-border max-w-full">
                      <FileText className="w-5 h-5 text-primary shrink-0" />
                      <span className="text-sm font-medium truncate">{selectedFile.name}</span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          clearFile();
                        }}
                        className="p-2 hover:bg-muted rounded-lg transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center touch-manipulation"
                        aria-label={t('uploader.removeFileAriaLabel')}
                      >
                        <X className="w-5 h-5 text-muted-foreground" />
                      </button>
                    </div>
                    
                    {/* Clear next step indicator with animated arrow */}
                    <div className="mt-4 p-4 rounded-xl bg-success/10 border border-success/30 animate-fade-in">
                      <p className="text-sm font-semibold text-success flex items-center justify-center gap-2 mb-3">
                        <Zap className="w-4 h-4" />
                        {t('uploader.readyScanBelow')}
                      </p>
                      <div className="flex items-center justify-center gap-2 text-success">
                        <ArrowDown className="w-5 h-5 animate-bounce" />
                        <span className="text-xs font-medium uppercase tracking-wide">{t('uploader.scrollToScanButton')}</span>
                        <ArrowDown className="w-5 h-5 animate-bounce" />
                      </div>
                    </div>
                  </div>
                ) : (
                  <label className="block cursor-pointer rounded-2xl focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 focus-within:ring-offset-background">
                    {/* sr-only, not display:none: keyboard and screen-reader users reach the chooser (sweep S8-116). */}
                    <input
                      type="file"
                      accept=".pdf,.txt,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      onChange={handleFileChange}
                      className="sr-only"
                      aria-label={t('uploader.tapToUpload')}
                    />
                    <div className="inline-flex items-center justify-center w-16 h-16 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-primary/20 to-primary/5 mb-4">
                      <Upload className="w-8 h-8 sm:w-7 sm:h-7 text-primary" />
                    </div>
                    <p className="text-lg sm:text-xl font-semibold mb-2">
                      {t('uploader.tapToUpload')}
                    </p>
                    <p className="text-sm text-muted-foreground mb-4">
                      {t('uploader.resume.fileTypes')}
                    </p>
                    <div className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-primary/10 border border-primary/30 text-primary font-medium min-h-[48px] touch-manipulation active:bg-primary/20 transition-colors">
                      <FileText className="w-5 h-5" />
                      <span>{t('uploader.chooseFile')}</span>
                    </div>
                  </label>
                )}
              </div>
            ) : (
              <div id="resume-paste-panel" role="tabpanel" aria-labelledby="resume-paste-tab" className="space-y-4">
                <div className="relative">
                  <textarea
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    aria-label={t('freeScanPage.a11y.resumeText')}
                    aria-describedby={pasteTooShort ? "resume-paste-too-short" : undefined}
                    placeholder={t('uploader.resume.pasteHere')}
                    className={cn(
                      "w-full h-48 p-4 rounded-2xl bg-card/50 backdrop-blur-sm border text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 resize-none text-sm leading-relaxed transition-all",
                      pastedLength >= SCAN_MIN_CHARS
                        ? "border-success/50 focus:ring-success/50 focus:border-success/50" 
                        : "border-border/50 focus:ring-primary/50 focus:border-primary/50"
                    )}
                  />
                  <div className="absolute bottom-3 right-3 px-2 py-1 rounded-lg bg-card/80 border border-border text-xs text-muted-foreground">
                    {textInput.length.toLocaleString(i18n.language)} {t('uploader.resume.chars')}
                  </div>
                </div>
                
                {/* Arrow guide when text is pasted - same as upload flow */}
                {pasteTooShort && (
                  <p id="resume-paste-too-short" data-paste-too-short className="text-sm text-muted-foreground">
                    {t('freeScanPage.refusal.pasteShort', { min: SCAN_MIN_CHARS, count: pastedLength })}
                  </p>
                )}
                {pastedLength >= SCAN_MIN_CHARS && !tooLongToScan && (
                  <div className="p-4 rounded-xl bg-success/10 border border-success/30 animate-fade-in">
                    <p className="text-sm font-semibold text-success flex items-center justify-center gap-2 mb-3">
                      <Zap className="w-4 h-4" />
                      {t('uploader.readyVerifyBelow')}
                    </p>
                    <div className="flex items-center justify-center gap-2 text-success">
                      <ArrowDown className="w-5 h-5 animate-bounce" />
                      <span className="text-xs font-medium uppercase tracking-wide">{t('uploader.scrollToVerify')}</span>
                      <ArrowDown className="w-5 h-5 animate-bounce" />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
          
          {tooLongToScan && (
            <p role="alert" data-resume-too-long className="mt-3 text-sm text-destructive">
              {t('uploader.resume.tooLong', { length: scanTextLength.toLocaleString(i18n.language), max: MAX_RESUME_LENGTH.toLocaleString(i18n.language) })}
            </p>
          )}

          {/* Resume Preview Panel - Shows what will be scanned */}
          {resumeText && resumeText.length > 50 && (
            <div className="mt-4 space-y-3" data-resume-loaded="true">
              <div className="p-4 rounded-xl bg-success/5 border border-success/30">
                <div className="flex items-start justify-between gap-3 mb-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                    <span className="text-sm font-medium text-success">{t('uploader.resumeLoaded', { chars: resumeText.length.toLocaleString(i18n.language) })}</span>
                  </div>
                  {onClearResume && (
                    <button
                      onClick={onClearResume}
                      className="text-xs text-muted-foreground hover:text-destructive transition-colors flex items-center gap-1"
                    >
                      <X className="w-3 h-3" />
                      {t('uploader.clear')}
                    </button>
                  )}
                </div>
                <div className="text-xs text-muted-foreground bg-card/50 rounded-lg p-3 max-h-24 overflow-hidden relative">
                  <p className="line-clamp-3 whitespace-pre-wrap">{resumeText.slice(0, 400)}...</p>
                  <div className="absolute bottom-0 left-0 right-0 h-8 bg-gradient-to-t from-card/50 to-transparent pointer-events-none" />
                </div>
                <p className="text-xs text-muted-foreground/70 mt-2">
                  {t('uploader.scannedHint')}
                </p>
              </div>
              
              {/* Animated arrow guide pointing to scan button */}
              <div className="flex flex-col items-center py-2 animate-fade-in">
                <div className="flex items-center gap-3 px-4 py-2 rounded-full bg-success/10 border border-success/30">
                  <ArrowDown className="w-4 h-4 text-success animate-bounce" />
                  <span className="text-sm font-semibold text-success">{t('uploader.tapGreenButton')}</span>
                  <ArrowDown className="w-4 h-4 text-success animate-bounce" />
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Job Description Section (Optional, collapsible) */}
          <div className="mb-6 opacity-70 hover:opacity-100 transition-opacity">
            <button
              type="button"
              aria-expanded={showJobDescription}
              onClick={() => setShowJobDescription(!showJobDescription)}
              className="w-full flex items-center justify-between group"
            >
              <div className="flex items-center gap-3">
                <div className={cn(
                  "w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all",
                  hasJobDescriptionContent 
                    ? "bg-success text-success-foreground" 
                    : "bg-muted text-muted-foreground border-2 border-border"
                )}>
                  {hasJobDescriptionContent ? <CheckCircle2 className="w-4 h-4" /> : 2}
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-foreground">{t('uploader.jobDescription.title')}</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-success/10 text-success font-medium">{t('uploader.badges.free')}</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">{t('uploader.badges.optional')}</span>
                </div>
              </div>
              {showJobDescription ? (
                <ChevronUp className="w-5 h-5 text-muted-foreground group-hover:text-foreground transition-colors" />
              ) : (
                <ChevronDown className="w-5 h-5 text-muted-foreground group-hover:text-foreground transition-colors" />
              )}
            </button>

            {showJobDescription && (
              <div className="mt-4 rounded-2xl bg-card/30 border border-border/30 p-5 space-y-4">
                <p className="text-sm text-muted-foreground">
                  {t('uploader.jdAddHintPrefix')} <span className="text-foreground font-medium">{t('uploader.jdAddHintHighlight')}</span>
                </p>

                {/* Mode Tabs: a tab list a screen reader can read, with the
                    selected one announced (S12-140); it exposed no state. */}
                <div className="flex justify-start">
                  <div role="tablist" aria-label={t('uploader.jobDescription.title')} className="inline-flex rounded-xl bg-muted/50 border border-border p-1 flex-wrap">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={jobDescriptionMode === "paste"}
                      onClick={() => setJobDescriptionMode("paste")}
                      className={cn(
                        "flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200",
                        jobDescriptionMode === "paste"
                          ? "bg-success text-success-foreground shadow-md"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted"
                      )}
                    >
                      <FileText className="w-4 h-4" />
                      {t('uploader.modeTabs.pasteText')}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={jobDescriptionMode === "url"}
                      onClick={() => setJobDescriptionMode("url")}
                      className={cn(
                        "flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200",
                        jobDescriptionMode === "url"
                          ? "bg-success text-success-foreground shadow-md"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted"
                      )}
                    >
                      <Link className="w-4 h-4" />
                      {t('uploader.modeTabs.jobUrl')}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={jobDescriptionMode === "spreadsheet"}
                      onClick={() => setJobDescriptionMode("spreadsheet")}
                      className={cn(
                        "flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200",
                        jobDescriptionMode === "spreadsheet"
                          ? "bg-success text-success-foreground shadow-md"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted"
                      )}
                    >
                      <Table2 className="w-4 h-4" />
                      {t('uploader.modeTabs.excelCsv')}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={jobDescriptionMode === "gsheets"}
                      onClick={() => setJobDescriptionMode("gsheets")}
                      className={cn(
                        "flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200",
                        jobDescriptionMode === "gsheets"
                          ? "bg-success text-success-foreground shadow-md"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted"
                      )}
                    >
                      <Table2 className="w-4 h-4" />
                      {t('uploader.modeTabs.googleSheets')}
                    </button>
                  </div>
                </div>

                {/* Paste Text Mode */}
                {jobDescriptionMode === "paste" && (
                  <div className="relative">
                    <textarea
                      value={localJobDescriptionText}
                      onChange={(e) => setLocalJobDescriptionText(e.target.value)}
                      aria-label={t('uploader.jobDescription.title')}
                      placeholder={`${t('uploader.jobDescription.pasteHere')}\n\n${t('uploader.jobDescription.tip')}`}
                      className="w-full h-40 p-4 rounded-xl bg-card border border-border text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-success/50 focus:border-success/50 resize-none text-sm leading-relaxed transition-all"
                    />
                    <div className="absolute bottom-3 right-3 px-2 py-1 rounded-lg bg-card border border-border text-xs text-muted-foreground">
                      {localJobDescriptionText.length.toLocaleString(i18n.language)} {t('uploader.resume.chars')}
                    </div>
                  </div>
                )}
                {jobDescriptionMode === "paste" && clippedPosting !== null && clippedPosting === localJobDescriptionText && (
                  <p className="text-xs text-muted-foreground" data-testid="job-url-truncated" role="status">
                    {t('freeScanPage.jobUrl.truncated')}
                  </p>
                )}
                {/* A bare link pasted as the description is read, not sent. */}
                {jobDescriptionMode === "paste" && looksLikeLink(localJobDescriptionText) && urlFetch !== "unsupported" && urlFetch !== "failed" && urlFetch !== "limited" && (
                  <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-muted/50 border border-border">
                    <span className="text-sm text-foreground">{t('uploader.jobUrlInPasteBox')}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={urlFetch === "loading"}
                      onClick={() => void readJobLink(localJobDescriptionText.trim())}
                    >
                      {urlFetch === "loading" ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                      {urlFetch === "loading" ? t('uploader.jobUrlFetching') : t('uploader.jobUrlFetch')}
                    </Button>
                  </div>
                )}

                {/* URL Mode: the link is read by fetch-job-posting, and the
                    posting's text lands in the paste box (S11-032). */}
                {jobDescriptionMode === "url" && (
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1">
                        <div className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground">
                          <Link className="w-4 h-4" />
                        </div>
                        <input
                          type="url"
                          value={jobDescriptionUrl}
                          onChange={(e) => { setJobDescriptionUrl(e.target.value); setUrlFetch("idle"); }}
                          onKeyDown={(e) => { if (e.key === "Enter" && jobDescriptionUrl.trim()) { e.preventDefault(); void readJobLink(jobDescriptionUrl.trim()); } }}
                          placeholder={t('uploader.jobUrlPlaceholder')}
                          aria-label={t('uploader.modeTabs.jobUrl')}
                          className="w-full h-12 pl-11 pr-4 rounded-xl bg-card border border-border text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-success/50 focus:border-success/50 text-sm transition-all"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-12 shrink-0"
                        disabled={!jobDescriptionUrl.trim() || urlFetch === "loading"}
                        onClick={() => void readJobLink(jobDescriptionUrl.trim())}
                      >
                        {urlFetch === "loading" ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                        {urlFetch === "loading" ? t('uploader.jobUrlFetching') : t('uploader.jobUrlFetch')}
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {t('uploader.jobUrlTip')}
                    </p>
                  </div>
                )}
                {/* Why a link could not be read, and the way on: paste the text. */}
                {(urlFetch === "unsupported" || urlFetch === "failed" || urlFetch === "limited") && (
                  <div role="status" ref={urlMessageRef} tabIndex={-1} data-testid="job-url-message" className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-muted/50 border border-border focus:outline-none focus:ring-2 focus:ring-primary/50">
                    <span className="text-sm text-foreground">
                      {urlFetch === "unsupported" ? t('uploader.jobUrlUnsupported')
                        : urlFetch === "limited" ? t('uploader.jobUrlLimited')
                        : t('uploader.jobUrlFailed')}
                    </span>
                    <button
                      type="button"
                      onClick={() => { setJobDescriptionMode("paste"); setUrlFetch("idle"); if (looksLikeLink(localJobDescriptionText)) setLocalJobDescriptionText(""); }}
                      className="text-sm font-medium text-primary hover:underline"
                    >
                      {t('uploader.jobUrlPasteInstead')}
                    </button>
                  </div>
                )}

                {/* Spreadsheet Mode */}
                {jobDescriptionMode === "spreadsheet" && (
                  <div className="space-y-3">
                    {/* Show job selector when multiple jobs are parsed */}
                    {parsedJobs.length > 1 && !selectedJob && (
                      <JobSelector
                        jobs={parsedJobs}
                        selectedJobId={selectedJob?.id || null}
                        onSelect={handleJobSelect}
                        onCancel={handleCancelJobSelection}
                      />
                    )}

                    {/* Show selected job or file upload */}
                    {selectedJob ? (
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 p-3 rounded-xl bg-success/5 border border-success/20">
                          <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                          <div className="flex-1 min-w-0">
                            <span className="text-sm text-success font-medium truncate block">{selectedJob.title}</span>
                            <span className="text-xs text-success/70">{selectedJob.company}</span>
                          </div>
                          <button
                            type="button"
                            aria-label={t('freeScanPage.a11y.removeJob')}
                            onClick={() => {
                              if (parsedJobs.length > 1) {
                                setSelectedJob(null);
                                setLocalJobDescriptionText("");
                              } else {
                                handleCancelJobSelection();
                              }
                            }}
                            className="p-1 hover:bg-success/10 rounded-lg transition-colors"
                          >
                            <X className="w-3 h-3 text-success" aria-hidden="true" />
                          </button>
                        </div>
                        {parsedJobs.length > 1 && (
                          <p className="text-xs text-muted-foreground">
                            {t('uploader.otherJobsAvailable', { count: parsedJobs.length - 1 })} • <button onClick={() => setSelectedJob(null)} className="text-primary hover:underline">{t('uploader.changeSelection')}</button>
                          </p>
                        )}
                      </div>
                    ) : jobDescriptionFile && parsedJobs.length === 0 ? (
                      <div className="flex items-center gap-2 p-3 rounded-xl bg-success/5 border border-success/20">
                        <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                        <Table2 className="w-4 h-4 text-success shrink-0" />
                        <span className="text-sm text-success truncate">{jobDescriptionFile.name}</span>
                        <button
                          type="button"
                          onClick={handleCancelJobSelection}
                          aria-label={t('freeScanPage.a11y.removeSpreadsheet')}
                          className="ml-auto p-1 hover:bg-success/10 rounded-lg transition-colors"
                        >
                          <X className="w-3 h-3 text-success" aria-hidden="true" />
                        </button>
                      </div>
                    ) : parsedJobs.length === 0 && !jobDescriptionFile ? (
                      <label className={cn(
                        "flex flex-col items-center justify-center p-6 rounded-xl border-2 border-dashed cursor-pointer transition-all focus-within:ring-2 focus-within:ring-success",
                        isParsingJobDescription 
                          ? "border-success/50 bg-success/5" 
                          : "border-border/50 hover:border-success/40 hover:bg-success/5"
                      )}>
                        <input
                          type="file"
                          accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleJobDescriptionSpreadsheetUpload(file);
                          }}
                          className="sr-only"
                          aria-label={t('uploader.uploadSpreadsheet')}
                          disabled={isParsingJobDescription}
                        />
                        {isParsingJobDescription ? (
                          <>
                            <Loader2 className="w-6 h-6 text-success animate-spin mb-2" />
                            <span className="text-sm text-muted-foreground">{t('uploader.processingSpreadsheet')}</span>
                          </>
                        ) : (
                          <>
                            <Table2 className="w-6 h-6 text-success mb-2" />
                            <span className="text-sm font-medium text-foreground">{t('uploader.uploadSpreadsheet')}</span>
                            <span className="text-xs text-muted-foreground mt-1">{t('uploader.spreadsheetTypes')}</span>
                            <span className="text-xs text-muted-foreground mt-2 text-center max-w-[280px]">
                              {t('uploader.includeColumns')}
                            </span>
                            <a
                              href="/sample-jobs.csv"
                              download="sample-jobs.csv"
                              onClick={(e) => e.stopPropagation()}
                              className="mt-3 inline-flex items-center gap-1.5 text-xs text-primary hover:text-primary/80 hover:underline transition-colors"
                            >
                              <Download className="w-3 h-3" />
                              {t('uploader.downloadSampleCsv')}
                            </a>
                          </>
                        )}
                      </label>
                    ) : null}
                  </div>
                )}

                {/* Google Sheets Mode */}
                {jobDescriptionMode === "gsheets" && (
                  <div className="space-y-3">
                    {/* Show job selector when multiple jobs are parsed */}
                    {parsedJobs.length > 1 && !selectedJob && (
                      <JobSelector
                        jobs={parsedJobs}
                        selectedJobId={selectedJob?.id || null}
                        onSelect={handleJobSelect}
                        onCancel={handleCancelJobSelection}
                      />
                    )}

                    {/* Show selected job or URL input */}
                    {selectedJob ? (
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 p-3 rounded-xl bg-success/5 border border-success/20">
                          <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                          <div className="flex-1 min-w-0">
                            <span className="text-sm text-success font-medium truncate block">{selectedJob.title}</span>
                            <span className="text-xs text-success/70">{selectedJob.company}</span>
                          </div>
                          <button
                            type="button"
                            aria-label={t('freeScanPage.a11y.removeJob')}
                            onClick={() => {
                              if (parsedJobs.length > 1) {
                                setSelectedJob(null);
                                setLocalJobDescriptionText("");
                              } else {
                                handleCancelJobSelection();
                              }
                            }}
                            className="p-1 hover:bg-success/10 rounded-lg transition-colors"
                          >
                            <X className="w-3 h-3 text-success" aria-hidden="true" />
                          </button>
                        </div>
                        {parsedJobs.length > 1 && (
                          <p className="text-xs text-muted-foreground">
                            {t('uploader.otherJobsAvailable', { count: parsedJobs.length - 1 })} • <button onClick={() => setSelectedJob(null)} className="text-primary hover:underline">{t('uploader.changeSelection')}</button>
                          </p>
                        )}
                      </div>
                    ) : parsedJobs.length === 0 ? (
                      <div className="space-y-3">
                        <div className="relative">
                          <div className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground">
                            <Table2 className="w-4 h-4" />
                          </div>
                          <input
                            type="url"
                            value={googleSheetsUrl}
                            onChange={(e) => setGoogleSheetsUrl(e.target.value)}
                            placeholder={t('uploader.gsheetsUrlPlaceholder')}
                            aria-label={t('uploader.modeTabs.googleSheets')}
                            className="w-full h-12 pl-11 pr-4 rounded-xl bg-card border border-border text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-success/50 focus:border-success/50 text-sm transition-all"
                            disabled={isLoadingGoogleSheet}
                          />
                        </div>
                        <Button
                          onClick={handleGoogleSheetsImport}
                          disabled={!googleSheetsUrl.trim() || isLoadingGoogleSheet}
                          className="w-full"
                          variant="outline"
                        >
                          {isLoadingGoogleSheet ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin mr-2" />
                              {t('uploader.importing')}
                            </>
                          ) : (
                            <>
                              <Table2 className="w-4 h-4 mr-2" />
                              {t('uploader.importFromGoogleSheets')}
                            </>
                          )}
                        </Button>
                        <div className="p-3 rounded-xl bg-muted/50 border border-border/50">
                          <p className="text-xs text-muted-foreground mb-2">
                            <span className="font-medium text-foreground">{t('uploader.howToUse')}</span>
                          </p>
                          <ol className="text-xs text-muted-foreground space-y-1 list-decimal list-inside">
                            <li>{t('uploader.gsheetsStep1')}</li>
                            <li>{t('uploader.gsheetsStep2Prefix')} <span className="font-medium">{t('uploader.gsheetsStep2Share')}</span> → <span className="font-medium">{t('uploader.gsheetsStep2Anyone')}</span></li>
                            <li>{t('uploader.gsheetsStep3')}</li>
                          </ol>
                          <p className="text-xs text-muted-foreground mt-2">
                            {t('uploader.includeColumns')}
                          </p>
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}

                {/* Success indicator */}
                {hasJobDescriptionContent && jobDescriptionMode === "paste" && localJobDescriptionText.trim() && !looksLikeLink(localJobDescriptionText) && (
                  <div className="flex items-center gap-2 p-3 rounded-xl bg-success/5 border border-success/20">
                    <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                    <span className="text-sm text-success">{t('uploader.jdAdded')}</span>
                    <button
                      type="button"
                      onClick={() => setLocalJobDescriptionText("")}
                      aria-label={t('freeScanPage.a11y.clearPosting')}
                      className="ml-auto p-1 hover:bg-success/10 rounded-lg transition-colors"
                    >
                      <X className="w-3 h-3 text-success" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* STEP 3: LinkedIn Section (Optional, collapsible) */}
          <div className="mb-6 opacity-70 hover:opacity-100 transition-opacity">
            <button
              onClick={() => setShowLinkedIn(!showLinkedIn)}
              className="w-full flex items-center justify-between group"
            >
              <div className="flex items-center gap-3">
                <div className={cn(
                  "w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all",
                  hasLinkedInContent 
                    ? "bg-success text-success-foreground" 
                    : "bg-muted text-muted-foreground border-2 border-border"
                )}>
                  {hasLinkedInContent ? <CheckCircle2 className="w-4 h-4" /> : 3}
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-foreground">{t('uploader.linkedin.title')}</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-[#0A66C2]/10 text-[#0A66C2] font-medium">{t('uploader.badges.paid')}</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">{t('uploader.badges.optional')}</span>
                </div>
              </div>
              {showLinkedIn ? (
                <ChevronUp className="w-5 h-5 text-muted-foreground group-hover:text-foreground transition-colors" />
              ) : (
                <ChevronDown className="w-5 h-5 text-muted-foreground group-hover:text-foreground transition-colors" />
              )}
            </button>

            {showLinkedIn && (
              <div className="mt-4 rounded-2xl bg-card/30 border border-border/30 p-5 space-y-4">
                <p className="text-sm text-muted-foreground">
                  {t('uploader.linkedinAddHintPrefix')} <span className="text-foreground font-medium">{t('uploader.linkedinAddHintHighlight')}</span>
                </p>

                <div className="flex justify-start">
                  <div className="inline-flex rounded-xl bg-muted/50 border border-border p-1">
                    <button
                      onClick={() => setLinkedInMode("upload")}
                      className={cn(
                        "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200",
                        linkedInMode === "upload"
                          ? "bg-[#0A66C2] text-white shadow-md"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted"
                      )}
                    >
                      <Upload className="w-4 h-4" />
                      {t('uploader.linkedin.uploadPdf')}
                    </button>
                    <button
                      onClick={() => setLinkedInMode("paste")}
                      className={cn(
                        "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200",
                        linkedInMode === "paste"
                          ? "bg-[#0A66C2] text-white shadow-md"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted"
                      )}
                    >
                      <FileText className="w-4 h-4" />
                      {t('uploader.resume.paste')}
                    </button>
                  </div>
                </div>

                {linkedInMode === "upload" ? (
                  <div className="space-y-3">
                    {linkedInFile && linkedInText ? (
                      <div className="flex items-center gap-2 p-3 rounded-xl bg-success/5 border border-success/20">
                        <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                        <span className="text-sm text-success truncate max-w-[200px]">{linkedInFile.name}</span>
                        <span className="text-sm text-success">({linkedInText.length.toLocaleString(i18n.language)} {t('uploader.resume.chars')})</span>
                        <button
                          type="button"
                          onClick={() => {
                            setLinkedInFile(null);
                            onLinkedInTextChange?.("");
                          }}
                          aria-label={t('freeScanPage.a11y.removeProfilePdf')}
                          className="ml-auto p-1 hover:bg-success/10 rounded-lg transition-colors"
                        >
                          <X className="w-3 h-3 text-success" aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <label className={cn(
                        "flex flex-col items-center justify-center p-6 rounded-xl border-2 border-dashed cursor-pointer transition-all focus-within:ring-2 focus-within:ring-[#0A66C2]",
                        isParsingLinkedIn 
                          ? "border-[#0A66C2]/50 bg-[#0A66C2]/5" 
                          : "border-border/50 hover:border-[#0A66C2]/40 hover:bg-[#0A66C2]/5"
                      )}>
                        <input
                          type="file"
                          accept=".pdf,application/pdf"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleLinkedInFileUpload(file);
                          }}
                          className="sr-only"
                          aria-label={t('uploader.linkedin.uploadPdf')}
                          disabled={isParsingLinkedIn}
                        />
                        {isParsingLinkedIn ? (
                          <>
                            <Loader2 className="w-6 h-6 text-[#0A66C2] animate-spin mb-2" />
                            <span className="text-sm text-muted-foreground">{t('uploader.linkedin.parsing')}</span>
                          </>
                        ) : (
                          <>
                            <Upload className="w-6 h-6 text-[#0A66C2] mb-2" />
                            <span className="text-sm font-medium text-foreground">{t('uploader.linkedin.uploadLinkedIn')}</span>
                            <span className="text-xs text-muted-foreground mt-1">{t('uploader.linkedin.exportTip')}</span>
                          </>
                        )}
                      </label>
                    )}
                  </div>
                ) : (
                  <div className="relative">
                    <textarea
                      value={localLinkedInText}
                      onChange={(e) => setLocalLinkedInText(e.target.value)}
                      aria-label={t('uploader.linkedin.title')}
                      placeholder={t('uploader.linkedin.pasteHere')}
                      className="w-full h-32 p-4 rounded-xl bg-card border border-border text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-[#0A66C2]/50 focus:border-[#0A66C2]/50 resize-none text-sm leading-relaxed transition-all"
                    />
                    <div className="absolute bottom-3 right-3 px-2 py-1 rounded-lg bg-card border border-border text-xs text-muted-foreground">
                      {localLinkedInText.length.toLocaleString(i18n.language)} {t('uploader.resume.chars')}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>


          {/* Role chips, shown once a sheet of jobs is imported. A chip picks
              the role the scan compares against and buys nothing: it named no
              price and sat under no Terms line, yet it started the paid Full
              Analysis checkout (review of the integration, 2026-10-10). The
              free scan and the priced Full Analysis link below, under their
              Terms line, use the role picked here. */}
          {parsedJobs.length > 0 && canProceed && (
            <div className="p-4 rounded-xl border border-primary/20 bg-primary/5">
              <JobComparisonCTA
                jobTitles={parsedJobs.map(j => j.title)}
                onGetStarted={(jobTitle) => {
                  const job = jobTitle ? parsedJobs.find(j => j.title === jobTitle) : undefined;
                  if (job) handleJobSelect(job);
                }}
                isLoading={isLoading}
              />
            </div>
          )}

          {/* CTAs - Free Scan as primary */}
          <div className="text-center space-y-4 mt-8">
            {isFreeScanLoading ? (
              <ScanProgressStages streamingProgress={streamingProgress} />
            ) : (
              <>
                {/* Primary CTA: Free Scan */}
                {onFreeScan && (
                  <div className="space-y-3" data-scan-button="true">
                    {/* The label wraps inside the button on a phone in every
                        language (S14X-020): German, Spanish, French,
                        Portuguese and Tagalog ran past a 360px screen. */}
                    <Button
                      size="xl"
                      wrap
                      disabled={!canProceed || urlFetch === "loading"}
                      aria-busy={urlFetch === "loading"}
                      onClick={handleFreeScanClick}
                      onMouseEnter={prefetchScan}
                      onFocus={prefetchScan}
                      className="w-full sm:w-auto sm:min-w-[340px] h-auto min-h-16 py-3 px-4 sm:px-8 text-base sm:text-lg text-center justify-center gap-3 border-2 border-success bg-success hover:bg-success/90 text-success-foreground font-bold shadow-[0_0_25px_rgba(34,197,94,0.4)] hover:shadow-[0_0_35px_rgba(34,197,94,0.5)] transition-all touch-manipulation active:scale-[0.98]"
                    >
                      {/* While the posting link is read first, the button says so (S12-141). */}
                      {urlFetch === "loading" ? <Loader2 className="w-5 h-5 animate-spin" /> : <Zap className="w-5 h-5 fill-current" />}
                      <span>{urlFetch === "loading" ? t('uploader.jobUrlFetching') : t('uploader.getFreeAnalysis')}</span>
                      <span className="hidden sm:inline-flex px-2.5 py-1 rounded-full bg-white/20 text-xs font-bold uppercase tracking-wide">{t('hero.freeBadge')}</span>
                    </Button>

                    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1"><CheckCircle2 className="w-3 h-3 text-success" /> {t('uploader.scanChips.atsScore')}</span>
                      <span className="flex items-center gap-1"><CheckCircle2 className="w-3 h-3 text-success" /> {t('uploader.scanChips.keywords')}</span>
                      <span className="flex items-center gap-1"><CheckCircle2 className="w-3 h-3 text-success" /> {t('uploader.scanChips.redFlags')}</span>
                      <span className="flex items-center gap-1"><CheckCircle2 className="w-3 h-3 text-success" /> {t('uploader.scanChips.plusMore')}</span>
                    </div>

                    <p className="text-xs text-muted-foreground/70">
                      {/* This visitor's allowance, as the scanner enforces it (S13-094). */}
                      {session?.user
                        ? <SignedInScanAllowance seconds={SCAN_RESULTS_WITHIN_SECONDS} />
                        : t('uploader.scanFooter', { seconds: SCAN_RESULTS_WITHIN_SECONDS, scans: scansPerDayFor(false) })}
                    </p>
                  </div>
                )}

                {/* Secondary: Full Analysis link, under the Terms line. It
                    shows while the analysis's sale switch is on (G2: on, as
                    on main), seller named or not (the owner, 2026-10-27). */}
                {onFreeScan && fullAnalysisOnSale() && <PurchaseTerms kind="payment" className="text-center" />}
                {onFreeScan && fullAnalysisOnSale() && (
                  <button
                    onClick={resumeMode === "paste" ? handleTextPaste : handleCheckoutClick}
                    disabled={isLoading || !canProceed}
                    className="text-sm text-muted-foreground hover:text-primary transition-colors underline-offset-4 hover:underline disabled:opacity-50"
                  >
                    {isLoading ? (
                      <span className="flex items-center gap-2 justify-center">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {t('uploader.actions.processing')}
                      </span>
                    ) : (
                      <>{t('uploader.orGetCompleteAnalysis')} ${PRODUCTS.fullAnalysis.priceUsd}{isLocalCurrency && ` (≈${formatPrice(PRODUCTS.fullAnalysis.priceUsd)})`}</>
                    )}
                  </button>
                )}
                {/* What the analysis reads of a long posting or profile, said
                    before checkout (S14X-048). It never stops the press. */}
                {onFreeScan && fullAnalysisOnSale() && <PaidInputCapNotes jobDescription={jobDescriptionForPress()} linkedIn={linkedInMode === "paste" ? localLinkedInText : linkedInText} />}

                {/* Fallback if no free scan available: the priced button
                    under the same switch, as above. */}
                {!onFreeScan && fullAnalysisOnSale() && (
                  <div className="space-y-3">
                    <PurchaseTerms kind="payment" className="text-center" />
                    <Button
                      variant="hero"
                      size="xl"
                      disabled={isLoading || !canProceed}
                      onClick={resumeMode === "paste" ? handleTextPaste : handleCheckoutClick}
                      className="w-full sm:w-auto sm:min-w-[340px] h-16 text-lg gap-3 shadow-xl shadow-primary/30 hover:shadow-primary/40 transition-all touch-manipulation active:scale-[0.98]"
                      aria-busy={isLoading}
                    >
                      {isLoading ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" />
                          <span>{t('uploader.actions.processing')}</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-5 h-5" />
                          <span>{t('uploader.actions.getFullAnalysis')} — ${PRODUCTS.fullAnalysis.priceUsd}{isLocalCurrency && ` ≈ ${formatPrice(PRODUCTS.fullAnalysis.priceUsd)}`}</span>
                        </>
                      )}
                    </Button>
                    <PaidInputCapNotes jobDescription={jobDescriptionForPress()} linkedIn={linkedInMode === "paste" ? localLinkedInText : linkedInText} />
                    
                    <div className="flex flex-col items-center gap-2">
                      <div className="flex items-center justify-center gap-4 text-xs text-muted-foreground">
                        <div className="flex items-center gap-1.5">
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>{t('uploader.securePaymentStripe')}</span>
                        </div>
                      </div>
                      <WalletPaymentBadge />
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
