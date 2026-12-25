import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, X } from "lucide-react";
import type { ApplyOpen } from "@/lib/apply-return";

/**
 * "Did you apply?" when the person comes back from an employer's page opened
 * here (acct round 7, U3 + T7). On a phone it sits at the foot of the screen,
 * in thumb reach; from sm up it is a card at the top of the view. It never
 * takes focus: it is said once, politely.
 */
export function DidYouApplyPrompt({ job, onYes, onClose }: { job: ApplyOpen; onYes: () => Promise<void> | void; onClose: () => void }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const title = job.title?.trim();
  return (
    <section
      className="fixed inset-x-3 bottom-3 z-40 rounded-2xl border border-primary/30 bg-card p-4 shadow-lg sm:static sm:inset-auto sm:z-auto sm:mb-4 sm:shadow-none"
      aria-live="polite"
      aria-label={t("accountView.applyAskLabel", "Did you apply?")}
      data-testid="did-you-apply"
    >
      <div className="flex items-start gap-2">
        <p className="flex-1 min-w-0 text-sm font-semibold text-foreground">
          {title
            ? t("accountView.applyAskQ", "Did you apply for {{title}} at {{company}}?", { title, company: job.company })
            : t("accountView.applyAskQCompany", "Did you apply to {{company}}?", { company: job.company })}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("accountView.applyAskClose", "Close")}
          className="-mr-2 -mt-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {t("accountView.applyAskWhy", "Yes marks it Applied with today's date, so Do next and your weekly count stay right.")}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={async () => { setBusy(true); try { await onYes(); } finally { setBusy(false); } }}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-60 sm:flex-none"
          data-testid="did-you-apply-yes"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {t("accountView.applyAskYes", "Yes, I applied")}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted sm:flex-none"
        >
          {t("accountView.applyAskNotYet", "Not yet")}
        </button>
      </div>
    </section>
  );
}
