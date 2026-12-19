// One place to see and control every email the platform can send — the
// opt-ins were scattered across features (per-search digest switches, the
// agent's morning queue). Mirrors the same rows SavedSearchesCard manages,
// through the same table, so the two stay consistent.
//
// EVERY EMAIL, ITS STATE, AND WHERE IT IS CHANGED (account settings,
// 2026-12-19). The panel listed the saved-search digests and the agent's
// morning email and said nothing of the rest, so "everything we can email
// you, in one place" was not true. It now has two parts:
//   - the switches that live here: each saved search's email (on or off, its
//     rhythm, and its fit bar when one is set, which is the "fit alert") and
//     the Apply Agent's morning email, which says it is not sent while the
//     agent is switched off;
//   - every other mail, each with how it is stopped: the market pulse (its
//     state and Stop are on the Email preferences card, #mail), email-only job
//     alerts (no account row the page can read: each mail's own link), scan
//     reports (only when asked for), and account and order mail (always).
// A REFUSED WRITE IS SAID AND PUT BACK (as SavedSearchesCard does, S10-160): a
// checkbox never shows an email as on that the database did not switch on. A
// FAILED READ SAYS SO with Try again, never "0 of 0 search emails on". It
// reads up to the saved-search cap, so the count matches the saved-search
// card, and both cards re-read when the other changes a row (the
// rb:saved-searches-changed event).

import { useCallback, useEffect, useRef, useState } from "react";
import { BellRing, Loader2, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { writeWithDigestLocale } from "@/lib/saved-search-locale";
import { APPLY_AGENT_ON } from "../../../supabase/functions/_shared/apply-agent-switch";
import { CardBoundary } from "@/components/account-settings/CardBoundary";
import { failureOf, failureText, withTimeout, type CallFailure } from "@/lib/settings-call";

interface SearchRow { id: string; name: string; digest_opt_in: boolean; digest_cadence?: string | null; fit_threshold?: number | null }
interface MandateRow { user_id: string; active: boolean; email_opt_in: boolean }

/** The saved-search card's own cap (SavedSearchesCard.SAVED_SEARCH_CAP): the two cards count the same rows. */
export const NOTIF_SEARCH_CAP = 100;
/** Said on window when either card changes a saved search, so the other re-reads it. */
export const SAVED_SEARCHES_CHANGED = "rb:saved-searches-changed";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- untyped fresh tables, as SavedSearchesCard reads them
const table = () => (supabase as unknown as { from: (t: string) => any }).from("user_job_searches");
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above
const mandates = () => (supabase as unknown as { from: (t: string) => any }).from("agent_mandates");

type Refusable = { error?: unknown } | null | undefined;
const refused = (r: Refusable) => !!(r as { error?: unknown } | null | undefined)?.error;

/** The panel in its own error boundary: a throw shows this card's Try again, never a blank page. */
export function NotificationsPanel() {
  return <CardBoundary name="notifications"><NotificationsPanelBody /></CardBoundary>;
}

function NotificationsPanelBody() {
  const { t, i18n } = useTranslation();
  const [rows, setRows] = useState<SearchRow[]>([]);
  const [mandate, setMandate] = useState<MandateRow | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [failure, setFailure] = useState<CallFailure | null>(null);
  // A switch whose write is in flight is held: a second press waits for the answer.
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const seq = useRef(0);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; seq.current++; }; }, []);
  const hold = (id: string, on: boolean) => {
    if (!mounted.current) return;
    setPending((prev) => { const n = new Set(prev); if (on) n.add(id); else n.delete(id); return n; });
  };

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setState((s) => (s === "ready" ? s : "loading"));
    try {
      const res = await withTimeout(table()
        .select("id,name,digest_opt_in,digest_cadence,fit_threshold")
        .order("created_at", { ascending: false })
        .limit(NOTIF_SEARCH_CAP) as PromiseLike<{ data?: unknown; error?: unknown }>);
      if (mine !== seq.current) return;
      if (refused(res) || !Array.isArray(res?.data)) { setFailure(failureOf(res?.error)); setState("failed"); return; }
      setRows(res.data as SearchRow[]);
      // The agent's morning email belongs in the same panel (2026-07-25
      // audit) — RLS scopes this to the signed-in user's own mandate. A failed
      // read of it hides only its row: the search emails are still true.
      try {
        const { data: m } = await withTimeout(mandates().select("user_id,active,email_opt_in").maybeSingle() as PromiseLike<{ data?: unknown }>);
        if (mine === seq.current) setMandate((m as MandateRow | null) ?? null);
      } catch { /* no mandate row shown */ }
      if (mine === seq.current) setState("ready");
    } catch (e) {
      if (mine === seq.current) { setFailure(failureOf(e)); setState("failed"); }
    }
  }, []);

  useEffect(() => {
    void load();
    // Its own writes are already on screen: only the other card's changes are re-read.
    const again = (e: Event) => { if ((e as CustomEvent<{ from?: string }>).detail?.from !== "notifications") void load(); };
    window.addEventListener(SAVED_SEARCHES_CHANGED, again);
    return () => window.removeEventListener(SAVED_SEARCHES_CHANGED, again);
  }, [load]);

  const saidChanged = () => {
    try { window.dispatchEvent(new CustomEvent(SAVED_SEARCHES_CHANGED, { detail: { from: "notifications" } })); } catch { /* old browser: the other card re-reads on its next visit */ }
  };

  /** One write to a saved search, in the page's language; a refusal puts the row back and says so. */
  const write = async (id: string, patch: Partial<SearchRow>) => {
    const was = rows.find((r) => r.id === id);
    if (!was || pending.has(id)) return;
    hold(id, true);
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    const back = (e: unknown) => {
      if (!mounted.current) return;
      setRows((prev) => prev.map((r) => (r.id === id ? was : r)));
      const kind = failureOf(e);
      toast.error(kind === "refused"
        ? t("accountView.digestSaveFailed", "Couldn't save that change to your email alert, so it is back as it was. Try again.")
        : `${t("settingsCards.notif.notSaved", "That change was not saved.")} ${failureText(t, kind, "")}`.trim());
    };
    try {
      // The digest is written in the language the page is read in (S13-102).
      const res = await withTimeout(writeWithDigestLocale(i18n.language, (lang) => table().update({ ...patch, ...lang }).eq("id", id)));
      if (refused(res as Refusable)) back((res as { error?: unknown }).error); else saidChanged();
    } catch (e) { back(e); } finally { hold(id, false); }
  };

  // THE RHYTHM CAN BE CHANGED WHERE IT IS SHOWN (RC-S13-083): the label
  // that said "daily digest" or "weekly digest" is the switch between them,
  // written as SavedSearchesCard writes it. A refused write puts it back.
  const setCadence = (id: string, value: "daily" | "weekly") => write(id, { digest_cadence: value });
  const toggle = (id: string, next: boolean) => write(id, { digest_opt_in: next });

  const toggleMandate = async (next: boolean) => {
    const was = mandate;
    if (!was || pending.has("agent")) return;
    hold("agent", true);
    setMandate({ ...was, email_opt_in: next });
    const back = () => {
      if (!mounted.current) return;
      setMandate(was);
      toast.error(t("settingsCards.notif.agentSaveFailed", "Couldn't save that change to your morning email, so it is back as it was. Try again."));
    };
    try {
      const res = await withTimeout(mandates().update({ email_opt_in: next }).eq("user_id", was.user_id) as PromiseLike<Refusable>);
      if (refused(res)) back();
    } catch { back(); } finally { hold("agent", false); }
  };

  const on = rows.filter((r) => r.digest_opt_in).length;
  const fitLabel = (n: number | null | undefined) =>
    (n ?? 0) >= 20 ? t("accountPage.ssFitStrong", "Strong fit only")
      : (n ?? 0) >= 10 ? t("accountPage.ssFitPossible", "Possible fit+")
        : null;

  return (
    <div className="rounded-2xl border border-border bg-card p-5 mb-6 scroll-mt-28" id="emails" data-notifications-panel>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mb-1">
        <BellRing className="w-4 h-4 text-primary" aria-hidden="true" />
        <h2 className="font-semibold text-foreground text-sm">{t("accountPage.notifTitle", "Emails & alerts")}</h2>
        {state === "ready" && rows.length > 0 && (
          <span className="ml-auto text-xs text-muted-foreground" data-notif-summary>
            {t("accountPage.notifSummaryEmails", "{{on}} of {{total}} search emails on", { on, total: rows.length })}
          </span>
        )}
      </div>
      <p className="text-xs text-muted-foreground mb-3">
        {/* THE RHYTHM EACH ROW MAILS ON (S13-083): "Alert me" and watch-company
            saves are daily, the rest weekly; the row says which. */}
        {t("accountPage.notifBlurbCadence", "Everything we can email you, in one place. A search email goes out only when the search has new matches, daily or weekly as shown beside it; every email has a one-click unsubscribe.")}
      </p>

      <h3 className="text-xs font-semibold text-foreground mb-1.5">{t("settingsCards.notif.hereTitle", "Switched on and off here")}</h3>
      {state === "loading" ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground mb-3" role="status" data-notif-loading>
          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          {t("settingsCards.notif.loading", "Reading your email switches…")}
        </p>
      ) : state === "failed" ? (
        <div className="text-xs text-muted-foreground mb-3" role="alert" data-notif-failed>
          <p className="mb-2">{t("settingsCards.notif.readFailed", "We couldn't read your email switches just now, so none is shown as on or off. Nothing was changed.")}</p>
          {failure && failure !== "refused" && <p className="mb-2" data-notif-failure={failure}>{failureText(t, failure, "")}</p>}
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-secondary/40">
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> {t("accountPage.tryAgain", "Try again")}
          </button>
        </div>
      ) : (
        <div className="space-y-1 mb-3">
          {mandate && (
            <label className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-h-[36px] text-sm cursor-pointer" data-notif-agent>
              <input
                type="checkbox"
                checked={mandate.email_opt_in}
                disabled={pending.has("agent")}
                onChange={(e) => void toggleMandate(e.target.checked)}
                className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
              />
              <span className="text-foreground">{t("accountPage.notifAgentEmail", "Apply Agent morning shortlist email")}</span>
              {!APPLY_AGENT_ON ? (
                <span className="text-xs text-muted-foreground" data-notif-agent-off>
                  {t("settingsCards.notif.agentSwitchedOff", "(not sent while the Apply Agent is switched off)")}
                </span>
              ) : !mandate.active ? (
                <span className="text-xs text-muted-foreground">{t("accountPage.notifAgentPaused", "(mandate paused — no sends)")}</span>
              ) : null}
            </label>
          )}
          {rows.length === 0 && (
            <p className="text-xs text-muted-foreground" data-notif-empty>
              {t("settingsCards.notif.noSearches", "No saved searches yet. Save a search on the job board and its new openings can come to you by email.")}{" "}
              <a href="/jobs" className="text-primary hover:underline">{t("settingsCards.notif.findJobs", "Find jobs")}</a>
            </p>
          )}
          {rows.map((r) => {
            const bar = r.digest_opt_in ? fitLabel(r.fit_threshold) : null;
            return (
              <div key={r.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-h-[36px] text-sm" data-notif-search={r.id}>
                <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={r.digest_opt_in}
                    disabled={pending.has(r.id)}
                    onChange={(e) => void toggle(r.id, e.target.checked)}
                    className="h-4 w-4 shrink-0 accent-[hsl(var(--primary))]"
                    aria-label={r.digest_cadence === "daily"
                      ? t("accountPage.notifToggleDaily", "Daily email for {{name}}", { name: r.name })
                      : t("accountPage.notifToggle", "Weekly email for {{name}}", { name: r.name })}
                  />
                  <span className="text-foreground truncate">{r.name}</span>
                </label>
                {bar && (
                  <a href="#searches" className="shrink-0 text-xs text-muted-foreground hover:text-foreground hover:underline" data-notif-fit title={t("settingsCards.notif.fitChange", "Change the fit bar on the saved search above")}>
                    {bar}
                  </a>
                )}
                <select
                  value={r.digest_cadence === "daily" ? "daily" : "weekly"}
                  disabled={pending.has(r.id)}
                  onChange={(e) => void setCadence(r.id, e.target.value === "daily" ? "daily" : "weekly")}
                  aria-label={t("mailPrefs.cadenceAria", "How often to email about {{name}}", { name: r.name })}
                  data-cadence-select
                  className="ml-auto shrink-0 text-xs rounded-md border border-border bg-background px-1.5 py-1 text-muted-foreground"
                >
                  <option value="daily">{t("accountPage.notifDaily", "daily digest")}</option>
                  <option value="weekly">{t("accountPage.notifWeekly", "weekly digest")}</option>
                </select>
              </div>
            );
          })}
        </div>
      )}

      <h3 className="text-xs font-semibold text-foreground mb-1.5">{t("settingsCards.notif.otherTitle", "Every other email we may send")}</h3>
      <ul className="text-xs text-muted-foreground space-y-1.5 list-disc pl-4" data-notif-other>
        <li data-notif-other-row="pulse">
          <span className="text-foreground font-medium">{t("accountMail.pulse", "Market pulse")}:</span>{" "}
          {t("settingsCards.notif.pulse", "its state and its Stop button are on the Email preferences card below.")}{" "}
          <a href="#mail" className="text-primary hover:underline">{t("settingsCards.notif.pulseOpen", "Go to Email preferences")}</a>
        </li>
        <li data-notif-other-row="job-alerts">
          <span className="text-foreground font-medium">{t("settingsCards.notif.jobAlertsLabel", "Job alerts made with only your email address")}:</span>{" "}
          {t("settingsCards.notif.jobAlerts", "they are not tied to this account, so they are not listed here. Each one's email has a one-click unsubscribe link.")}
        </li>
        <li data-notif-other-row="scan-reports">
          <span className="text-foreground font-medium">{t("settingsCards.notif.scanReportsLabel", "Scan reports")}:</span>{" "}
          {t("settingsCards.notif.scanReports", "sent only when you ask for one after a scan, with at most one follow-up; each has an unsubscribe link.")}
        </li>
        <li data-notif-other-row="account">
          <span className="text-foreground font-medium">{t("settingsCards.notif.accountMailLabel", "Sign-in, receipts and what you bought")}:</span>{" "}
          {t("settingsCards.notif.accountMail", "always sent, because each is about your account or an order. We send no newsletters.")}
        </li>
      </ul>
    </div>
  );
}
