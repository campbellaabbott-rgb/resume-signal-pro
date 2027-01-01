/**
 * YOUR DATA: EXPORT IT, OR DELETE THE ACCOUNT AND KNOW WHAT STAYS (S12-137,
 * S12-153; owner decision D9; plan CP-048, CP-H).
 *
 * The delete card said "Purchase records are retained for accounting" and
 * nothing more, its buttons were English in every locale, and a deleted
 * account's API keys kept working. delete-account now revokes the keys and
 * removes the mailing-list entries too, and this card lists exactly what goes,
 * what is cancelled and what is kept (payment records only, for the period tax
 * law sets, plus a do-not-mail note so queued mail stops). Every string goes
 * through t(key, English default).
 *
 * S14X-230. A refusal for a plan that is billed to the address but not linked
 * to the account says to cancel it from Stripe's billing page: the page is a
 * link now when delete-account answered Stripe's address, and without one the
 * line says where to write instead.
 */
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertTriangle, Download, Loader2 } from "lucide-react";
import { AUTH_SUPPORT_EMAIL } from "@/config/auth-providers";
import type { DeleteRefusalView } from "@/lib/account-delete";
import { CardBoundary } from "@/components/account-settings/CardBoundary";
import { CALL_TIMEOUT_MS, failureOf, failureText, withTimeout } from "@/lib/settings-call";

type ExportOutcome = { gaps?: number; activityCapped?: number | null };

type Props = {
  /**
   * Builds the file and starts its download; `gaps` = parts it could not read,
   * each marked in the file; `activityCapped` = how many activity events the
   * file holds when the record is longer than it can hold (else null).
   */
  onExport: () => void | ExportOutcome | Promise<void | ExportOutcome>;
  /** Runs the delete; answers the refusal (its message keys, or keys and billing page), or null when the account is gone. */
  onDelete: () => Promise<string[] | DeleteRefusalView | null>;
};

/** The card in its own error boundary: a throw shows this card's Try again, never a blank page. */
export function DataPrivacyCard(props: Props) {
  return <CardBoundary name="privacy"><DataPrivacyCardBody {...props} /></CardBoundary>;
}

function DataPrivacyCardBody({ onExport, onDelete }: Props) {
  const { t, i18n } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [refusal, setRefusal] = useState<DeleteRefusalView | null>(null);
  // A delete that did not answer in time may still have run: said as unknown, never as refused.
  const [deleteUnknown, setDeleteUnknown] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState<{ ok: boolean; text: string; partial?: boolean } | null>(null);
  // A long activity record: the file holds its newest events, and says so (accounts-tools round 2, H2).
  const [cappedAt, setCappedAt] = useState<number | null>(null);
  // One press at a time, even between a click and the re-render that disables the button.
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const run = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setDeleting(true);
    setRefusal(null);
    setDeleteUnknown(null);
    try {
      const answer = await withTimeout(Promise.resolve(onDelete()));
      if (!mounted.current) return;
      if (answer) { setRefusal(Array.isArray(answer) ? { keys: answer, billingUrl: null } : answer); setConfirming(false); }
    } catch (e) {
      if (!mounted.current) return;
      const kind = failureOf(e);
      setDeleteUnknown(kind === "timeout"
        ? t("settingsCards.privacy.deleteTimeout", "The delete didn't answer in time, so we can't tell whether it finished. Reload this page: if you are signed out, the account was deleted; if not, it is still here and you can try again.")
        : failureText(t, kind, t("settingsCards.privacy.deleteFailed", "Your account was not deleted. Try again in a minute.")));
      setConfirming(false);
    } finally {
      inFlight.current = false;
      if (mounted.current) setDeleting(false);
    }
  };

  const doExport = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setExporting(true);
    setExportMsg(null);
    setCappedAt(null);
    // A SLOW EXPORT IS SLOW, NOT FAILED (debug2). The export is gathered in
    // this tab and cannot be called back: a large account's took past the
    // 15-second clock, the card said "too long, try again", the file still
    // downloaded, and a second press downloaded it twice. Past the clock the
    // card now says it is still working and holds the button until it ends.
    const slow = setTimeout(() => {
      if (mounted.current) setExportMsg({ ok: true, text: t("settingsCards.privacy.exportSlow", "Still putting your file together. It downloads by itself when it is ready: keep this page open.") });
    }, CALL_TIMEOUT_MS);
    try {
      const out = await Promise.resolve(onExport());
      // WHAT HAPPENED, NOT A HOPE (acct round 3). The page can start the
      // download but cannot see whether the browser saved it, so the card
      // says the file was made and what to do if nothing arrived; a file
      // missing a part says how many, and that they are marked in it.
      const gaps = (out && typeof out === "object" && typeof out.gaps === "number") ? out.gaps : 0;
      const capped = (out && typeof out === "object" && typeof out.activityCapped === "number") ? out.activityCapped : null;
      if (mounted.current) setCappedAt(capped);
      if (mounted.current) setExportMsg(gaps > 0
        ? { ok: true, partial: true, text: t("settingsCards.privacy.exportPartial", "Your file resume-booster-data.json is made, but some parts couldn't be read just now (missing: {{n}}). Each is marked in the file. Download again in a minute for a full copy.", { n: gaps }) }
        : { ok: true, text: t("settingsCards.privacy.exportReady", "Your file resume-booster-data.json is made and your browser is saving it. If it isn't in your downloads, press the button again.") });
    } catch (e) {
      if (mounted.current) setExportMsg({ ok: false, text: failureText(t, failureOf(e), t("settingsCards.privacy.exportFailed", "We couldn't put your file together just now. Nothing was changed; try again.")) });
    } finally {
      clearTimeout(slow);
      inFlight.current = false;
      if (mounted.current) setExporting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-destructive/20 bg-destructive/[0.03] p-5 scroll-mt-28" id="privacy" data-privacy-card>
      <h2 className="font-semibold text-foreground text-sm mb-2">{t("accountPrivacy.title", "Your data")}</h2>
      <button type="button" onClick={() => void doExport()} disabled={exporting || deleting} aria-busy={exporting || undefined}
        className="inline-flex items-center gap-1.5 min-h-[36px] text-xs text-primary hover:underline disabled:opacity-60 mb-1">
        {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Download className="w-3.5 h-3.5" aria-hidden="true" />}
        {exporting ? t("settingsCards.privacy.exporting", "Putting your file together…") : t("accountPrivacy.export", "Download all my data (JSON)")}
      </button>
      {exportMsg && (
        <p className={`text-xs mb-1 ${exportMsg.partial ? "text-warning" : exportMsg.ok ? "text-success" : "text-destructive"}`} role={exportMsg.ok ? "status" : "alert"} data-export-msg={exportMsg.ok ? "ok" : "failed"} data-export-partial={exportMsg.partial ? "" : undefined}>
          {exportMsg.text}
        </p>
      )}
      {exportMsg?.ok && cappedAt !== null && (
        <p className="text-xs text-muted-foreground mb-1" data-export-capped>
          {t("accountActivity.exportCapped", "Your activity record is long, so the file holds its newest {{n}} events. Older events are still kept and are not in this file.", { n: cappedAt.toLocaleString(i18n?.language) })}
        </p>
      )}
      <div className="mb-3" />

      <div className="flex items-center gap-2 mb-2">
        <AlertTriangle className="w-4 h-4 text-destructive" />
        <h3 className="font-semibold text-foreground text-sm">{t("accountPage.deleteAccount", "Delete account")}</h3>
      </div>
      <ul className="text-xs text-muted-foreground space-y-1 mb-3 list-disc pl-4" data-delete-terms>
        <li>
          <span className="text-foreground font-medium">{t("accountPrivacy.deletedLabel", "Deleted:")}</span>{" "}
          {t("accountPrivacy.deletedListDocs", "your account and sign-in; your scan history, checklist, goal, saved résumé versions and tracked applications; saved searches and alerts; any CV file you uploaded; the documents we made for your purchases and Pro inclusions; your API and connected-AI keys, which stop working; and, once your address is proven, its mailing-list entries and the documents made under it.")}{" "}
          {/* H1 (accounts-tools round 2): the eraser takes the activity record too (20261229100000). */}
          <span data-delete-activity>{t("accountActivity.deletedActivity", "Your activity record goes too: the pages, clicks and searches we recorded for this account, and those of the browsers you signed in on.")}</span>
        </li>
        <li>
          <span className="text-foreground font-medium">{t("accountPrivacy.cancelledLabel", "Cancelled:")}</span>{" "}
          {t("accountPrivacy.cancelledList", "any subscription this account pays for, at once, so nothing more is charged.")}
        </li>
        <li>
          <span className="text-foreground font-medium">{t("accountPrivacy.keptLabel", "Kept:")}</span>{" "}
          {/* EXACT ABOUT WHAT STAYS (2026-12-19, read from account_erase_personal_data):
              the do-not-mail note is written only for a proven address, and
              the email-only job alerts (job_alerts, keyed by address, no
              account) postdate the eraser, so it does not delete them. */}
          {t("settingsCards.privacy.keptList", "payment records (the Stripe reference, amount, date and the address on the receipt) for as long as tax law requires. Once your address is proven, a do-not-mail note for it, so no mail already queued reaches it. Scan credits bought under your address without an account stay with that address. Job alerts made with only your email address are not part of the account and are not deleted here: each one's email has its own unsubscribe link.")}
        </li>
      </ul>
      <p className="text-xs text-muted-foreground mb-3">{t("accountPrivacy.cannotUndo", "This cannot be undone.")}</p>

      {refusal && (
        <div className="text-xs text-destructive mb-3" role="alert" data-delete-refusal>
          <p>{refusal.keys.map((k) => t(k)).join(" ")}</p>
          {refusal.keys[0] === "accountPage.deleteUnlinkedPlan" && (refusal.billingUrl ? (
            <a href={refusal.billingUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline" data-billing-page>
              {t("accountView.deleteBillingPage", "Open Stripe's billing page")}
            </a>
          ) : (
            <p className="text-muted-foreground" data-billing-support>
              {t("accountView.deleteBillingSupport", "Can't find it? Write to {{support}} from the address the plan is billed to.", { support: AUTH_SUPPORT_EMAIL })}
            </p>
          ))}
        </div>
      )}

      {deleteUnknown && (
        <p className="text-xs text-destructive mb-3" role="alert" data-delete-unknown>{deleteUnknown}</p>
      )}

      {!confirming ? (
        <button type="button" onClick={() => setConfirming(true)}
          className="px-3.5 py-2 rounded-lg border border-destructive/30 text-destructive text-xs font-semibold hover:bg-destructive/10 transition-colors">
          {t("accountPrivacy.deleteStart", "Delete my account")}
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void run()} disabled={deleting}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-destructive text-destructive-foreground text-xs font-semibold hover:bg-destructive/90 disabled:opacity-60 transition-colors">
            {deleting && <Loader2 className="w-3 h-3 animate-spin" />}
            {t("accountPrivacy.deleteConfirm", "Yes, delete my account")}
          </button>
          <button type="button" onClick={() => setConfirming(false)} disabled={deleting}
            className="px-3.5 py-2 rounded-lg border border-border text-xs text-muted-foreground hover:text-foreground transition-colors">
            {t("accountPrivacy.cancel", "Cancel")}
          </button>
        </div>
      )}
    </div>
  );
}
