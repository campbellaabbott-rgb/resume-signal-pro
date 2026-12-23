import { useTranslation } from "react-i18next";
import { useCallback, useRef, useState } from "react";
import { Upload, FileText, X, Loader2, AlertCircle, Sparkles, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { count as fmtCount } from "@/lib/format";
import { readTextFile } from "@/lib/resumeText";
import { parseFailureCopyFromError } from "@/lib/parse-failure-copy";

interface ResumeRecoveryProps {
  /** The résumé, and the posting when the buyer gave one in the box below. */
  onResumeTextReady: (text: string, posting?: string) => void;
  disabled?: boolean;
  /**
   * The purchase was bought against a job posting the page no longer holds
   * (C-S14-010): the box for it is shown, so the analysis is measured against
   * the posting the buyer paid for rather than the résumé alone.
   */
  askPosting?: boolean;
}

/** parse-pdf's and parse-docx's own limit. */
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** By the browser's type, else the file's name: some systems hand over a PDF with no type. */
function fileKind(file: File): "pdf" | "docx" | "txt" | null {
  const name = file.name.toLowerCase();
  if (file.type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || name.endsWith(".docx")) return "docx";
  if (file.type === "text/plain" || name.endsWith(".txt")) return "txt";
  return null;
}

export function ResumeRecovery({ onResumeTextReady, disabled, askPosting }: ResumeRecoveryProps) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const [mode, setMode] = useState<"upload" | "paste">("upload");
  const [dragOver, setDragOver] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [textInput, setTextInput] = useState("");
  const [extractedText, setExtractedText] = useState<string>("");
  const [isExtracting, setIsExtracting] = useState(false);
  const [postingInput, setPostingInput] = useState("");

  // The read whose answer counts: a file removed or replaced while it was
  // being read must not fill the box, or the analysis is made from it.
  const reading = useRef(0);

  const clearFile = () => {
    reading.current++;
    setIsExtracting(false);
    setSelectedFile(null);
    setExtractedText("");
  };

  const extractFromFile = useCallback(
    async (file: File, kind: "pdf" | "docx" | "txt") => {
      const mine = ++reading.current;
      const current = () => reading.current === mine;
      setIsExtracting(true);
      setExtractedText("");

      try {
        if (kind === "txt") {
          // In the encoding it was saved in (S14X-283): a UTF-16 file read as
          // UTF-8 came back with a NUL beside every letter. Text that is still
          // not readable is refused below like any file we could not read.
          const { text, garbled } = await readTextFile(file);
          if (!current()) return;
          if (garbled) throw new Error("unreadable text file");
          setExtractedText(text);
          toast({ title: t("resumeRecovery.toastTextLoaded"), description: t("resumeRecovery.toastTextLoadedDesc") });
          return;
        }

        const formData = new FormData();
        formData.append("file", file);

        if (kind === "pdf") {
          const { data, error } = await supabase.functions.invoke("parse-pdf", {
            body: formData,
          });
          if (!current()) return;
          if (error) throw error;

          if (data?.success && data?.text) {
            setExtractedText(data.text);
            toast({
              title: t("resumeRecovery.toastPdfParsed"),
              description: t("resumeRecovery.toastPdfParsedDesc", { pages: data.pages ?? "" }),
            });
            return;
          }
          throw new Error(data?.error || "Failed to parse PDF");
        }

        // DOCX
        const { data, error } = await supabase.functions.invoke("parse-docx", {
          body: formData,
        });
        if (!current()) return;
        if (error) throw error;

        if (data?.success && data?.text) {
          setExtractedText(data.text);
          toast({ title: t("resumeRecovery.toastDocxParsed"), description: t("resumeRecovery.toastTextLoadedDesc") });
          return;
        }

        throw new Error(data?.error || "Failed to parse DOCX");
      } catch (err) {
        console.error("Resume recovery parsing error:", err);
        const refused = await parseFailureCopyFromError(t, err);
        if (!current()) return;
        toast({
          title: refused?.title ?? t("resumeRecovery.toastCouldNotRead"),
          description: refused?.description ?? t("resumeRecovery.toastCouldNotReadDesc"),
          variant: "destructive",
        });
        clearFile();
      } finally {
        if (current()) setIsExtracting(false);
      }
    },
    [toast, t],
  );

  /** A dropped file passes no picker filter: one we cannot read is refused in words, never ignored. */
  const takeFile = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      const kind = fileKind(file);
      if (!kind) {
        toast({
          title: t("homepage.toast.unsupportedFileType"),
          description: t("homepage.toast.unsupportedFileTypeDescription"),
          variant: "destructive",
        });
        return;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        toast({ title: t("homepage.toast.fileTooLarge"), description: t("homepage.toast.fileTooLargeDescription"), variant: "destructive" });
        return;
      }
      setSelectedFile(file);
      void extractFromFile(file, kind);
    },
    [extractFromFile, toast, t],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);

      takeFile(e.dataTransfer.files[0]);
    },
    [takeFile],
  );

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      takeFile(e.target.files?.[0]);
      e.target.value = "";
    },
    [takeFile],
  );

  const canAnalyze = mode === "paste" ? !!textInput.trim() : !!extractedText.trim();

  return (
    <div className="rounded-2xl bg-card/50 backdrop-blur-sm border border-border/50 p-6 md:p-8 text-left max-w-xl mx-auto">
      {/* Header */}
      <div className="flex items-start gap-4 mb-6">
        <div className="p-3 rounded-xl bg-warning/10 border border-warning/20 shrink-0">
          <AlertCircle className="w-6 h-6 text-warning" />
        </div>
        <div>
          <h2 className="text-xl font-semibold mb-1">{t("resumeRecovery.title")}</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {t("resumeRecovery.subtitle")}
          </p>
        </div>
      </div>

      {/* Mode toggle */}
      <div className="flex justify-center mb-6">
        <div className="inline-flex rounded-xl bg-muted/30 border border-border p-1.5">
          <button
            onClick={() => setMode("upload")}
            className={cn(
              "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all",
              mode === "upload" 
                ? "bg-primary text-primary-foreground shadow-md" 
                : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
            )}
            type="button"
          >
            <Upload className="w-4 h-4" />
            {t("resumeRecovery.uploadFile")}
          </button>
          <button
            onClick={() => setMode("paste")}
            className={cn(
              "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all",
              mode === "paste" 
                ? "bg-primary text-primary-foreground shadow-md" 
                : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
            )}
            type="button"
          >
            <FileText className="w-4 h-4" />
            {t("resumeRecovery.pasteText")}
          </button>
        </div>
      </div>

      {mode === "upload" ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setDragOver(false);
          }}
          onDrop={handleDrop}
          className={cn(
            "rounded-xl bg-muted/20 border-2 border-dashed p-8 text-center transition-all duration-200",
            dragOver 
              ? "border-primary bg-primary/5 scale-[1.02]" 
              : "border-border/50 hover:border-primary/40",
            selectedFile && extractedText && "border-success/50 bg-success/5"
          )}
        >
          {selectedFile ? (
            <div className="space-y-4 animate-scale-in">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-xl bg-success/10 mb-2">
                {isExtracting ? (
                  <Loader2 className="w-7 h-7 text-primary animate-spin" />
                ) : (
                  <CheckCircle2 className="w-7 h-7 text-success" />
                )}
              </div>
              <div className="inline-flex items-center gap-3 px-4 py-2.5 rounded-xl bg-card border border-border">
                <FileText className="w-5 h-5 text-primary" />
                <span className="text-sm font-medium max-w-[180px] truncate">{selectedFile.name}</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    clearFile();
                  }}
                  className="p-1 hover:bg-muted rounded-lg transition-colors"
                  type="button"
                  aria-label={t("resumeRecovery.removeFile")}
                >
                  <X className="w-4 h-4 text-muted-foreground" />
                </button>
              </div>
              <p className="text-sm text-muted-foreground">
                {isExtracting ? t("resumeRecovery.extracting") : extractedText ? t("resumeRecovery.readyToAnalyze") : ""}
              </p>
            </div>
          ) : (
            <>
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-primary/20 to-primary/5 mb-4">
                <Upload className="w-8 h-8 text-primary" />
              </div>
              <p className="text-lg font-medium mb-1">{t("resumeRecovery.dropHere")}</p>
              <p className="text-sm text-muted-foreground mb-5">{t("resumeRecovery.supported")}</p>
              <label className="inline-block rounded-md focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 focus-within:ring-offset-background">
                {/* sr-only, not display:none: reachable by keyboard (sweep S8-116). */}
                <input
                  type="file"
                  accept=".pdf,.txt,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={handleFileChange}
                  className="sr-only"
                  aria-label={t("resumeRecovery.dropHere")}
                />
                <Button variant="outline" size="lg" className="gap-2" asChild>
                  <span>
                    <FileText className="w-4 h-4" />
                    {t("resumeRecovery.browseFiles")}
                  </span>
                </Button>
              </label>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative">
            <textarea
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={t("resumeRecovery.pastePlaceholder")}
              aria-label={t("resumeRecovery.pastePlaceholder")}
              className="w-full h-56 p-4 rounded-xl bg-background/50 border border-border/50 text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary/50 resize-none text-sm leading-relaxed transition-all"
            />
            <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-lg bg-card/80 border border-border text-xs text-muted-foreground">
              {fmtCount(textInput.length)} {t("resumeRecovery.chars")}
            </div>
          </div>
        </div>
      )}

      {askPosting && (
        <div className="mt-6 space-y-2" data-testid="recovery-posting">
          <label htmlFor="recovery-posting" className="block text-sm font-medium">
            {t("paidAnalysis.recovery.postingTitle")}
          </label>
          <p className="text-xs text-muted-foreground leading-relaxed">{t("paidAnalysis.recovery.postingNote")}</p>
          <textarea
            id="recovery-posting"
            value={postingInput}
            onChange={(e) => setPostingInput(e.target.value)}
            placeholder={t("paidAnalysis.recovery.postingPlaceholder")}
            className="w-full h-40 p-4 rounded-xl bg-background/50 border border-border/50 text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary/50 resize-none text-sm leading-relaxed transition-all"
          />
        </div>
      )}

      {/* Submit button */}
      <div className="mt-6 flex flex-col items-center gap-3">
        <Button
          variant="hero"
          size="xl"
          disabled={disabled || isExtracting || !canAnalyze}
          onClick={() => {
            const posting = askPosting ? postingInput.trim() : "";
            const resume = mode === "paste" ? textInput.trim() : extractedText.trim();
            if (posting) onResumeTextReady(resume, posting);
            else onResumeTextReady(resume);
          }}
          className="min-w-[200px] gap-2"
        >
          {isExtracting ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              {t("resumeRecovery.extractingBtn")}
            </>
          ) : (
            <>
              <Sparkles className="w-5 h-5" />
              {t("resumeRecovery.generateAnalysis")}
            </>
          )}
        </Button>
        <p className="text-xs text-muted-foreground">
          {t("resumeRecovery.readyInSeconds")}
        </p>
      </div>
    </div>
  );
}
