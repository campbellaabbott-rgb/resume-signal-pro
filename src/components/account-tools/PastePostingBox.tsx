/**
 * PASTE THE POSTING, RIGHT WHERE IT IS ASKED FOR (acct round 1, 2026-12-24, T3).
 *
 * The prep sheet, the pay panel and the row kit said "save the job posting on
 * this application", but the only box that wrote one sat inside the row's
 * collapsed Details. A row typed in by hand, or a link we could not read,
 * could never get its prep or pay. This box saves the posting on the row
 * (the page's onSave writes job_posting and checks the fit), and the tool
 * that asked for it carries on with it.
 */
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";

/** application-fit's own floor, and what the fit box asks for. */
export const MIN_PASTED_POSTING = 100;

export function PastePostingBox({ onSave }: { onSave: (text: string) => Promise<boolean> }) {
  const { t } = useTranslation();
  const id = useId();
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const short = text.trim().length < MIN_PASTED_POSTING;

  const save = async () => {
    if (short || saving) return;
    setSaving(true);
    setFailed(false);
    let ok = false;
    try { ok = await onSave(text.trim().slice(0, 20000)); } catch { ok = false; }
    setSaving(false);
    if (!ok) setFailed(true);
  };

  return (
    <div className="mt-2 space-y-1.5" data-paste-posting>
      <label htmlFor={id} className="block text-xs font-medium text-foreground">
        {t("accountTools.pastePostingLabel", "Paste the job posting")}
      </label>
      <textarea
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        placeholder={t("accountPage.fitPlaceholder", "Paste the job posting here…")}
        className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground coarse:text-base"
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void save()}
          disabled={short || saving}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold disabled:opacity-50"
        >
          {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
          {t("accountTools.pastePostingSave", "Save the posting")}
        </button>
        {short && (
          <span className="text-xs text-muted-foreground">
            {t("accountTools.pastePostingMin", "At least {{n}} characters: paste the whole posting.", { n: MIN_PASTED_POSTING })}
          </span>
        )}
      </div>
      {failed && (
        <p role="alert" className="text-xs text-destructive">
          {t("accountTools.pastePostingFailed", "The posting wasn't saved. Try again in a minute.")}
        </p>
      )}
    </div>
  );
}
