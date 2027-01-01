// THE ONE EMAIL CARD (2026-12-21). Three cards held it: Saved job searches (a
// bell each), Emails & alerts (the same searches again, as checkboxes) and
// Email preferences (the market pulse, the do-not-mail state). They are one:
//   - every saved search once, with its email switch, rhythm, fit bar and
//     delete (SavedSearchesCard);
//   - the Apply Agent's morning email, for an account that has one, and only
//     while the agent is switched on (B10, 2026-12-24: off, the box wrote
//     agent_mandates.email_opt_in, which nothing reads, so it is neither read
//     nor shown);
//   - `mail`: the market pulse and why mail may not reach this address, read
//     by AccountSettingsCards with the connected AIs and handed in;
//   - every other mail and how it is stopped, folded.
// #emails, #searches and #mail, the three old anchors, all land here.
// A REFUSED WRITE IS SAID AND PUT BACK, here and in each part.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { BellRing } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { APPLY_AGENT_ON } from "../../../supabase/functions/_shared/apply-agent-switch";
import { CardBoundary } from "@/components/account-settings/CardBoundary";
import { SavedSearchesCard } from "@/components/account/SavedSearchesCard";
import { withTimeout } from "@/lib/settings-call";

interface MandateRow { user_id: string; active: boolean; email_opt_in: boolean }

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- an untyped fresh table
const mandates = () => (supabase as unknown as { from: (t: string) => any }).from("agent_mandates");

/** The card in its own error boundary: a throw shows this card's Try again, never a blank page. */
export function NotificationsPanel({ mail }: { mail?: ReactNode } = {}) {
  return <CardBoundary name="notifications"><NotificationsPanelBody mail={mail} /></CardBoundary>;
}

function NotificationsPanelBody({ mail }: { mail?: ReactNode }) {
  const { t } = useTranslation();
  const [mandate, setMandate] = useState<MandateRow | null>(null);
  // A switch whose write is in flight is held: a second press waits for the answer.
  const [saving, setSaving] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    // Switched off, no mail is sent whatever the box says: no read, no box.
    if (!APPLY_AGENT_ON) return () => { mounted.current = false; };
    void (async () => {
      // RLS scopes this to the signed-in user's own mandate. A failed read
      // hides only its row.
      try {
        const { data } = await withTimeout(mandates().select("user_id,active,email_opt_in").maybeSingle() as PromiseLike<{ data?: unknown }>);
        if (mounted.current) setMandate((data as MandateRow | null) ?? null);
      } catch { /* no mandate row shown */ }
    })();
    return () => { mounted.current = false; };
  }, []);

  const toggleMandate = async (next: boolean) => {
    const was = mandate;
    if (!APPLY_AGENT_ON || !was || saving) return;
    setSaving(true);
    setMandate({ ...was, email_opt_in: next });
    const back = () => {
      if (!mounted.current) return;
      setMandate(was);
      toast.error(t("settingsCards.notif.agentSaveFailed", "Couldn't save that change to your morning email, so it is back as it was. Try again."));
    };
    try {
      const res = await withTimeout(mandates().update({ email_opt_in: next }).eq("user_id", was.user_id) as PromiseLike<{ error?: unknown } | null | undefined>);
      if (res?.error) back();
    } catch { back(); } finally { if (mounted.current) setSaving(false); }
  };

  return (
    <section className="rounded-2xl border border-border bg-card p-5 mb-6 scroll-mt-28" id="emails" aria-labelledby="emails-title" data-notifications-panel>
      <span id="searches" className="block scroll-mt-28" />
      <div className="flex items-center gap-2 mb-1">
        <BellRing className="w-4 h-4 text-primary" aria-hidden="true" />
        <h2 id="emails-title" className="font-semibold text-foreground text-sm">{t("accountView.emailSectionTitle", "Saved searches and emails")}</h2>
      </div>
      <p className="text-xs text-muted-foreground mb-3">{t("accountView.emailSectionLine", "A saved search emails you only when it has new matches: daily for alerts and company watches, weekly for the rest. Every email has a one-click unsubscribe.")}</p>

      <SavedSearchesCard />

      {APPLY_AGENT_ON && mandate && (
        <label className="mb-3 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-h-[36px] text-sm cursor-pointer" data-notif-agent>
          <input
            type="checkbox"
            checked={mandate.email_opt_in}
            disabled={saving}
            onChange={(e) => void toggleMandate(e.target.checked)}
            className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
          />
          <span className="text-foreground">{t("accountPage.notifAgentEmail", "Apply Agent morning shortlist email")}</span>
          {!mandate.active ? (
            <span className="text-xs text-muted-foreground">{t("accountPage.notifAgentPaused", "(mandate paused — no sends)")}</span>
          ) : null}
        </label>
      )}

      <div id="mail" className="scroll-mt-28 border-t border-border/60 pt-3">{mail}</div>

      <details className="mt-3 text-xs text-muted-foreground" data-notif-other>
        <summary className="cursor-pointer font-medium text-foreground">{t("settingsCards.notif.otherTitle", "Every other email we may send")}</summary>
        <ul className="mt-2 space-y-1.5 list-disc pl-4">
          <li data-notif-other-row="job-alerts">
            <span className="text-foreground font-medium">{t("settingsCards.notif.jobAlertsLabel", "Job alerts made with only your email address")}:</span>{" "}
            {/* Round 4: listed in the card above under a proven address (EmailAlertsList). */}
            {t("accountView.alertsOtherLine", "listed above under Email alerts once this page can check that the address is yours. Each one's email also has a one-click unsubscribe link.")}
          </li>
          <li data-notif-other-row="scan-reports">
            <span className="text-foreground font-medium">{t("settingsCards.notif.scanReportsLabel", "Scan reports")}:</span>{" "}
            {t("settingsCards.notif.scanReports", "sent only when you ask for one after a scan, with at most one follow-up; each has an unsubscribe link.")}
          </li>
          <li data-notif-other-row="account">
            <span className="text-foreground font-medium">{t("settingsCards.notif.accountMailLabel", "Sign-in, receipts and what you bought")}:</span>{" "}
            {t("settingsCards.notif.accountMail", "always sent, because each is about your account or an order. Every other email, such as the monthly market pulse or a job alert, is one you turned on.")}
          </li>
        </ul>
      </details>
    </section>
  );
}
