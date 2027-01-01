/**
 * A RÉSUMÉ FILE, READ INTO THE MATCHING RÉSUMÉ (account, 2026-12-19).
 *
 * The Matching résumé box took pasted text only. This reads a PDF or Word file
 * exactly as the scanner does (src/pages/Index.tsx handleFileSelect): the same
 * 10 MB limit before anything uploads, the same parse-pdf / parse-docx callers
 * with their retries, the same refusal copy for a damaged, locked, scanned or
 * old file (lib/parse-failure-copy), and a .txt read in the encoding it was
 * saved in. The text that comes back is shown for the person to check, and
 * nothing is saved until they press Use: then it goes through the page's own
 * saveMatching, the path a paste takes.
 *
 * `immediate` (the welcome card, acct round 4 X2): a new member who picks a
 * file wants their jobs, not a proofreading step. Text long enough to match on
 * is used at once; only a refused save or text too short to match on opens
 * the check box, so nothing read is ever lost. `primary` makes the button the
 * card's filled main action.
 */
import { useRef, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { FileUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { resilientCallers } from "@/lib/resilient-edge-function";
import { parseFailureCopy, parseNoticeCopy } from "@/lib/parse-failure-copy";
import { readTextFile } from "@/lib/resumeText";

/** The scanner's limit, which is parse-pdf's and parse-docx's own (Index.tsx MAX_UPLOAD_SIZE_BYTES). */
export const MAX_RESUME_FILE_BYTES = 10 * 1024 * 1024;
/** The one minimum every résumé box shares: Jobs for you reads nothing shorter. */
export const MIN_RESUME_CHARS = 100;
const MIN_CHARS = MIN_RESUME_CHARS;

type Kind = "pdf" | "docx" | "txt" | null;
export function fileKind(file: { name: string; type: string }): Kind {
  const name = file.name.toLowerCase();
  if (file.type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || name.endsWith(".docx")) return "docx";
  if (file.type === "text/plain" || name.endsWith(".txt")) return "txt";
  return null;
}

/**
 * The upload button and the confirm panel as two pieces, so the page can put
 * the button beside "Paste a résumé" and the panel under the card's header.
 */
/** `onUse` answers false when the save was refused: the text stays on screen to try again. */
type OnUse = (text: string) => void | boolean | Promise<void | boolean>;

type Options = { onUse: OnUse; immediate?: boolean; primary?: boolean };

export function useResumeFileImport({ onUse, immediate = false, primary = false }: Options): { button: ReactElement; panel: ReactElement | null } {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<{ name: string; text: string } | null>(null);

  /** What a read file goes to: the check box, or (immediate) straight to use. */
  const got = async (name: string, raw: string) => {
    const text = raw.trim();
    if (immediate && text.length >= MIN_CHARS) {
      if ((await onUse(text)) !== false) {
        if (input.current) input.current.value = "";
        return;
      }
    }
    if (immediate && text.length < MIN_CHARS) toast.error(t("accountPage.matchingTooShort", "That's too short to match against. Paste the full résumé."));
    setDraft({ name, text: raw });
  };

  const fail = (title: string, description: string) => {
    toast.error(title, { description });
    if (input.current) input.current.value = "";
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_RESUME_FILE_BYTES) {
      fail(t("homepage.toast.fileTooLarge"), t("homepage.toast.fileTooLargeDescription"));
      return;
    }
    const kind = fileKind(file);
    if (!kind) {
      fail(t("homepage.toast.unsupportedFileType"), t("homepage.toast.unsupportedFileTypeDescription"));
      return;
    }
    setBusy(true);
    try {
      if (kind === "txt") {
        const { text, garbled } = await readTextFile(file);
        if (garbled) { fail(t("ingestParsers.refusal.txtUnreadable"), t("ingestParsers.refusal.txtUnreadableDescription")); return; }
        await got(file.name, text);
        return;
      }
      const form = new FormData();
      form.append("file", file);
      const result = kind === "pdf" ? await resilientCallers.parsePdf(form) : await resilientCallers.parseDocx(form);
      const generic = kind === "pdf"
        ? { title: t("homepage.toast.pdfParsingFailed"), description: t("homepage.toast.pdfParsingFailedDescription") }
        : { title: t("homepage.toast.docParsingFailed"), description: t("homepage.toast.docParsingFailedDescription") };
      if (result.error) {
        const copy = parseFailureCopy(t, result.errorBody);
        fail(copy?.title ?? result.error.title ?? generic.title, copy?.description ?? result.error.description ?? generic.description);
        return;
      }
      const data = result.data as { success?: boolean; text?: string; code?: string; notice?: string; unreadCharacters?: number; skippedPages?: number } | null;
      if (!data?.success || !data.text) {
        const copy = parseFailureCopy(t, data as Record<string, unknown> | null);
        fail(copy?.title ?? generic.title, copy?.description ?? generic.description);
        return;
      }
      const notice = parseNoticeCopy(t, data);
      if (notice) toast(notice.title, { description: notice.description });
      await got(file.name, data.text);
    } catch {
      fail(t("homepage.toast.pdfParsingFailed"), t("homepage.toast.pdfParsingFailedDescription"));
    } finally {
      setBusy(false);
    }
  };

  const use = async () => {
    if (!draft) return;
    const text = draft.text.trim();
    if (text.length < MIN_CHARS) { toast.error(t("accountPage.matchingTooShort", "That's too short to match against. Paste the full résumé.")); return; }
    // A refused save keeps the text the person may have corrected by hand.
    if ((await onUse(text)) === false) return;
    setDraft(null);
    if (input.current) input.current.value = "";
  };

  const button = (
    <>
      <input
        ref={input}
        type="file"
        accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="resume-file-input"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        aria-busy={busy || undefined}
        data-testid="resume-file-button"
        className={primary
          ? "inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors disabled:cursor-wait disabled:opacity-80"
          // A touch-size button, not a 24px text link (acct round 5).
          : "inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-primary/40 bg-card px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10 disabled:cursor-wait"}
      >
        {busy ? <Loader2 className={primary ? "w-4 h-4 animate-spin" : "w-3.5 h-3.5 animate-spin"} /> : <FileUp className={primary ? "w-4 h-4" : "w-3.5 h-3.5"} />}
        {busy ? t("accountView.fileReading", "Reading your file…") : primary ? t("accountView.welcomeUpload", "Upload my résumé (PDF or Word)") : t("accountView.fileUpload", "Upload PDF or Word")}
      </button>
    </>
  );
  const panel = draft && (
        <div className="mt-3 rounded-xl border border-primary/30 bg-primary/5 p-3" data-testid="resume-file-confirm">
          <p className="text-xs font-semibold text-foreground">{t("accountView.fileCheckTitle", "Check the text we read from {{name}}", { name: draft.name })}</p>
          <p className="text-xs text-muted-foreground mt-0.5 mb-2">{t("accountView.fileCheckNote", "Matching reads this text, not the file's layout. Fix anything that came out wrong, then use it.")}</p>
          <textarea
            value={draft.text}
            onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            rows={8}
            aria-label={t("accountView.fileCheckLabel", "Text read from your résumé file")}
            className="w-full rounded-lg border border-border bg-background p-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40 coarse:text-base"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={() => void use()} className="text-xs font-semibold text-primary-foreground bg-primary rounded-lg px-3 py-1.5 hover:bg-primary/90">
              {t("accountPage.matchingUse", "Use this résumé for matching")}
            </button>
            <button type="button" onClick={() => { setDraft(null); if (input.current) input.current.value = ""; }} className="text-xs text-muted-foreground hover:text-foreground underline">
              {t("accountView.fileDiscard", "Discard")}
            </button>
          </div>
        </div>
  );
  return { button, panel: panel || null };
}

export function ResumeFileImport(props: Options) {
  const { button, panel } = useResumeFileImport(props);
  return <>{button}{panel}</>;
}
