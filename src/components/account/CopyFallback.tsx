/**
 * WHEN COPY CAN'T COPY (acct round 4, r3 leftovers #8/#9).
 *
 * With no Clipboard API (a page not served over https, some in-app browsers)
 * "Copy follow-up draft" threw before its failure toast and score history's
 * "copy" did nothing at all. Both now go through copyText (the legacy
 * execCommand path too) and, when neither works, show the text right where
 * the button was, already selected, so a long-press or Ctrl+C copies it.
 */
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { copyText } from "@/lib/agent-handoff";

/** Copies, toasting either way; answers false when the text must be shown to copy by hand. */
export async function copyOrFallback(text: string, okMessage: string, failMessage: string): Promise<boolean> {
  const ok = await copyText(text);
  if (ok) toast.success(okMessage);
  else toast.error(failMessage);
  return ok;
}

export function CopyFallback({ text, onClose }: { text: string; onClose: () => void }) {
  const { t } = useTranslation();
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    box.current?.focus();
    box.current?.select();
  }, [text]);
  return (
    <div className="mt-2 w-full rounded-lg border border-border bg-background p-2.5" data-testid="copy-fallback">
      <textarea
        ref={box}
        readOnly
        value={text}
        rows={6}
        onFocus={(e) => e.currentTarget.select()}
        aria-label={t("accountView.copyFallbackLabel", "The text to copy, selected: copy it with your device's copy command")}
        className="w-full rounded-md border border-border bg-card p-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 coarse:text-base"
      />
      <button type="button" onClick={onClose} className="mt-1 text-xs text-muted-foreground underline hover:text-foreground">
        {t("accountPage.matchingClose", "Close")}
      </button>
    </div>
  );
}
