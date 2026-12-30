/**
 * CONNECTED AIS AND THE MAIL THIS ACCOUNT GETS (plan CP-H, Account UX spec
 * section 6; decision D12).
 *
 * A key minted for a person's AI could only be replaced by minting another,
 * and the account page never said one existed; the market pulse could only be
 * left from a link in one of its mails. Both are read from account-settings in
 * one call; the mail half sits inside the one email card (2026-12-21):
 *   - Connected AIs (#connected): each live key this account minted, by its
 *     prefix, with when it was made and last used, and Revoke, which stops it
 *     at once. Never the key itself: it is shown once, when minted.
 *   - EmailPreferencesCard (#mail, in NotificationsPanel): the market pulse rows under the account's
 *     proven address, each with Stop, and a plain sentence when that address
 *     is on the do-not-mail list (S14X-107). While the address is unproven the card says so instead of listing
 *     a list that may be a stranger's.
 * A failed read says so with Try again; it never shows an empty list as fact.
 * Every string goes through t(key, English default).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { industryName } from "@/lib/version-name";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Bot } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { MAILBOX_PROOF_LIVE } from "@/components/account/CreditsAndPurchases";
import { date as fmtDate } from "@/lib/format";
import { CardBoundary } from "@/components/account-settings/CardBoundary";
import { NotificationsPanel } from "@/components/account/NotificationsPanel";
import { EmailAlertsList, type JobAlertRow } from "@/components/account/EmailAlertsList";
import { failureOf, failureText, withTimeout, type CallFailure } from "@/lib/settings-call";

export type Connector = { id: string; prefix: string; name: string; createdAt: string; lastUsedAt: string | null };
export type PulseRow = { industry: string | null; state: "subscribed" | "awaiting_confirmation" | "off" };
/** The proven address is on the do-not-mail list (S14X-107); absent from a server that predates it. */
export type MailStopped = { reason: string; accountDeleted: boolean };
export type AccountSettings = {
  connectors: Connector[];
  mail: { marketPulse: PulseRow[] } | null;
  mailboxProven: boolean;
  mailStopped?: MailStopped | null;
  /**
   * The email-only job alerts under the proven address (round 4); null while
   * unproven or when the read failed (jobAlertsFailed); absent from a server
   * that predates account-settings 2026-12-30.1, which then shows none.
   */
  jobAlerts?: JobAlertRow[] | null;
  jobAlertsFailed?: boolean;
  /** Pause and daily/weekly work (20261230120000 applied). */
  jobAlertControls?: boolean;
};

async function errorText(error: unknown): Promise<string | undefined> {
  try {
    return ((await (error as { context?: Response } | null)?.context?.clone().json()) as { error?: string } | undefined)?.error;
  } catch {
    return undefined;
  }
}

// In the page's language (S14X-255), not the browser's.
const day = (iso: string | null) => (iso ? fmtDate(iso) : null);

export function ConnectedAIsCard({ connectors, busy, onRevoke }: { connectors: Connector[]; busy: boolean; onRevoke: (id: string) => void }) {
  const { t } = useTranslation();
  // REVOKE ASKS FIRST (2026-12-19): one stray tap cut an AI off at once, and
  // the only way back is connecting again with a new key.
  const [asking, setAsking] = useState<string | null>(null);
  return (
    <div className="rounded-2xl border border-border bg-card p-5 mb-6 scroll-mt-28" id="connected" data-connected-card>
      <div className="flex items-center gap-2 mb-2">
        <Bot className="w-4 h-4 text-primary" />
        <h2 className="font-semibold text-foreground text-sm">{t("accountConnected.title", "Connected AIs")}</h2>
      </div>
      {connectors.length === 0 ? (
        <p className="text-xs text-muted-foreground" data-connected-empty>
          {t("accountConnected.none", "No AI is connected to this account.")}{" "}
          <Link to="/agents" className="text-primary hover:underline">{t("accountConnected.connect", "Connect Claude or ChatGPT")}</Link>
        </p>
      ) : (
        <ul className="space-y-1.5">
          {connectors.map((c) => (
            <li key={c.id} className="text-xs border border-border/50 rounded-lg px-2.5 py-1.5 flex flex-wrap items-center gap-x-3 gap-y-1" data-connector={c.id}>
              {c.name && <span className="text-foreground font-medium" data-connector-name>{c.name}</span>}
              <span className="font-mono text-foreground">{c.prefix}…</span>
              <span className="text-muted-foreground">{t("accountConnected.created", "Connected {{date}}", { date: day(c.createdAt) ?? "" })}</span>
              <span className="text-muted-foreground">
                {c.lastUsedAt
                  ? t("accountConnected.lastUsed", "Last used {{date}}", { date: day(c.lastUsedAt) })
                  : t("accountConnected.neverUsed", "Not used yet")}
              </span>
              {asking === c.id ? (
                <span className="ml-auto flex flex-wrap items-center gap-2" data-revoke-ask>
                  <span className="text-foreground">{t("settingsCards.connected.revokeAsk", "Stop this AI reaching your account?")}</span>
                  <button type="button" disabled={busy} onClick={() => { setAsking(null); onRevoke(c.id); }} className="min-h-[32px] px-2 rounded-md border border-destructive/40 text-destructive hover:bg-destructive/10 disabled:opacity-50">
                    {t("settingsCards.connected.revokeYes", "Yes, revoke")}
                  </button>
                  <button type="button" onClick={() => setAsking(null)} className="min-h-[32px] px-2 rounded-md border border-border text-muted-foreground hover:text-foreground">
                    {t("accountPrivacy.cancel", "Cancel")}
                  </button>
                </span>
              ) : (
                <button type="button" disabled={busy} onClick={() => setAsking(c.id)} className="ml-auto min-h-[32px] px-1 text-destructive hover:underline disabled:opacity-50">
                  {t("accountConnected.revoke", "Revoke")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground mt-2">
        {t("accountConnected.note", "Revoking stops that AI from reaching your account at once. Connecting again makes a new key.")}
      </p>
    </div>
  );
}

export function EmailPreferencesCard({ mail, mailboxProven, mailStopped, busy, onPulseOff, alerts, onRetry }: {
  mail: AccountSettings["mail"]; mailboxProven: boolean; mailStopped?: MailStopped | null; busy: boolean; onPulseOff: () => void;
  /** Round 4: the email alerts part of the read; absent from an older server. */
  alerts?: Pick<AccountSettings, "jobAlerts" | "jobAlertsFailed" | "jobAlertControls">;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  // WHY NO MAIL REACHES THIS ADDRESS (S14X-107). An address on the
  // do-not-mail list gets no saved-search alert, scan report or pulse, and
  // the card used to show its switches as if they worked. A bounce and a spam
  // report each say so; anything else is the address's own request (or a
  // deleted account's).
  const stoppedSentence = !mailStopped ? null
    : mailStopped.reason === "bounce"
      ? t("mailPrefs.stoppedBounce", "Mail to this address bounced, so we stopped sending to it: saved-search alerts, scan reports and the market pulse do not reach it.")
      : mailStopped.reason === "complaint"
        ? t("mailPrefs.stoppedComplaint", "This address marked one of our emails as spam, so we stopped sending to it: saved-search alerts, scan reports and the market pulse do not reach it.")
        : mailStopped.accountDeleted
          ? t("mailPrefs.stoppedAccountDeleted", "When an account at this address was deleted, it asked us to stop all our emails, so saved-search alerts, scan reports and the market pulse are not sent to it.")
          : t("mailPrefs.stoppedUnsubscribe", "This address asked us to stop all our emails, so saved-search alerts, scan reports and the market pulse are not sent to it.");
  const pulse = mail?.marketPulse ?? [];
  const live = pulse.filter((p) => p.state !== "off");
  const stateLabel: Record<PulseRow["state"], string> = {
    subscribed: t("accountMail.pulseOn", "On"),
    awaiting_confirmation: t("accountMail.pulsePending", "Waiting for you to confirm"),
    off: t("accountMail.pulseOff", "Off"),
  };
  return (
    <div data-mail-card>
      {!mailboxProven ? (
        <p className="text-xs text-muted-foreground" data-mail-unproven>
          {/* Names only a sign-in that is live (S12-002's lesson): while no
              proving option shows on /auth, it says so instead. */}
          {MAILBOX_PROOF_LIVE
            ? t("accountMail.unprovenLive", "Sign out, then sign back in with an option on the sign-in page that emails you or that your provider verifies, to see the mailing lists under your address here. Every mail we send also carries its own unsubscribe link.")
            : t("accountMail.unprovenNotYet", "The mailing lists under your address show here once this page can check that the address is yours. Until then, every mail we send carries its own unsubscribe link.")}
        </p>
      ) : (
        <>
          {mailStopped && (
            <p className="text-xs text-foreground mb-2" data-mail-stopped={mailStopped.reason}>
              {stoppedSentence}
            </p>
          )}
          {alerts && (alerts.jobAlerts !== undefined || alerts.jobAlertsFailed) && (
            <EmailAlertsList
              alerts={alerts.jobAlerts}
              controls={alerts.jobAlertControls === true}
              failed={alerts.jobAlertsFailed === true}
              onRetry={onRetry}
            />
          )}
          <div className="text-xs flex flex-wrap items-center gap-2" data-pulse>
            <span className="text-foreground font-medium">{t("accountMail.pulse", "Market pulse")}</span>
            {pulse.length === 0
              ? <span className="text-muted-foreground">{t("accountMail.pulseNone", "Not subscribed")}</span>
              : pulse.map((p, i) => (
                <span key={`${p.industry ?? "all"}-${i}`} className="text-muted-foreground" data-pulse-state={p.state}>
                  {p.industry ? `${industryName(p.industry, t)}: ` : ""}{stateLabel[p.state]}
                </span>
              ))}
            {live.length > 0 && (
              <button type="button" disabled={busy} onClick={onPulseOff} className="ml-auto text-primary hover:underline disabled:opacity-50">
                {t("accountMail.pulseStop", "Stop the market pulse")}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Reads account-settings once for the one email card and the connected AIs;
 * revoke and stop act through it. In its own error boundary.
 */
export function AccountSettingsCards() {
  return <CardBoundary name="connected-and-mail"><AccountSettingsCardsBody /></CardBoundary>;
}

function AccountSettingsCardsBody() {
  const { t, i18n } = useTranslation();
  const [settings, setSettings] = useState<AccountSettings | null>(null);
  const [failed, setFailed] = useState<CallFailure | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const seq = useRef(0);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; seq.current++; }; }, []);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setFailed(null);
    try {
      const { data, error } = await withTimeout(supabase.functions.invoke("account-settings", { body: { action: "read" } }));
      if (mine !== seq.current) return;
      const body = data as AccountSettings | null;
      if (error || !body || !Array.isArray(body.connectors)) { setFailed(error ? failureOf(error) : "refused"); return; }
      setSettings(body);
    } catch (e) {
      if (mine === seq.current) setFailed(failureOf(e));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const act = async (body: Record<string, unknown>, done: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const { data, error } = await withTimeout(supabase.functions.invoke("account-settings", { body }));
      if (!mounted.current) return;
      if (error || !data) {
        const kind = error ? failureOf(error) : "refused";
        // The server's reason is in English: it is shown only to an English
        // page, every other language gets its own sentence (debug2).
        const said = kind === "refused" && /^en\b/.test(i18n.language ?? "") ? await errorText(error) : undefined;
        toast.error(kind === "refused"
          ? (said ?? t("accountConnected.actionFailed", "That didn't work. Try again in a minute."))
          : failureText(t, kind, ""));
        return;
      }
      toast.success(done);
      await load();
    } catch (e) {
      if (mounted.current) toast.error(failureText(t, failureOf(e), t("accountConnected.actionFailed", "That didn't work. Try again in a minute.")));
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const unread = failed ? (
    <p className="text-xs text-muted-foreground" data-settings-failed={failed}>
      {t("accountConnected.readFailed", "We couldn't load your connected AIs and mail settings just now.")}{" "}
      {failed !== "refused" && <span data-settings-failure>{failureText(t, failed, "")}{" "}</span>}
      <button type="button" onClick={() => void load()} className="text-primary hover:underline">{t("accountConnected.retry", "Try again")}</button>
    </p>
  ) : !settings ? (
    <p className="text-xs text-muted-foreground" role="status" data-settings-loading>
      {t("settingsCards.connected.loading", "Reading your connected AIs and mail settings…")}
    </p>
  ) : null;
  return (
    <>
      <NotificationsPanel mail={unread ?? (settings && (
        <EmailPreferencesCard
          mail={settings.mail}
          mailboxProven={settings.mailboxProven}
          mailStopped={settings.mailStopped ?? null}
          busy={busy}
          onPulseOff={() => void act({ action: "pulse_off" }, t("accountMail.pulseStopped", "The market pulse is stopped."))}
          alerts={{ jobAlerts: settings.jobAlerts, jobAlertsFailed: settings.jobAlertsFailed, jobAlertControls: settings.jobAlertControls }}
          onRetry={() => void load()}
        />
      ))} />
      {!failed && settings ? (
        <CardBoundary name="connected"><ConnectedAIsCard
          connectors={settings.connectors}
          busy={busy}
          onRevoke={(id) => void act({ action: "revoke_connector", keyId: id }, t("accountConnected.revoked", "Revoked. That AI can no longer reach your account."))}
        /></CardBoundary>
      ) : (
        <div className="rounded-2xl border border-border bg-card p-5 mb-6 scroll-mt-28" id="connected">
          <h2 className="font-semibold text-foreground text-sm mb-1">{t("accountConnected.title", "Connected AIs")}</h2>
          {/* The email card above says what failed; this one only that it did. */}
          {failed ? (
            <p className="text-xs text-muted-foreground" data-connected-failed>
              {t("settingsCards.boundary.failed", "This part of your account couldn't load. Nothing in it was changed.")}{" "}
              <button type="button" onClick={() => void load()} className="text-primary hover:underline">{t("accountConnected.retry", "Try again")}</button>
            </p>
          ) : unread}
        </div>
      )}
    </>
  );
}
