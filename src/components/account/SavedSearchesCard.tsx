// Saved job searches with "new since your last visit" counts. Counts come
// from the job-board list action (countOnly + newSince watermark) — one
// cheap SQL count per search, no AI. Opening a search advances the
// watermark and lands on /jobs with the filters applied.
//
// THE ROWS OF THE ONE EMAIL CARD (2026-12-21). Each search was listed twice on
// the page, here with a bell and under Emails & alerts with a checkbox. It is
// one row now, inside NotificationsPanel, with every control it had: open,
// email on or off, rhythm, fit bar, delete. The read's loading, failed and
// empty states moved here with it: a failed read is said, never an empty list.

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { BellRing, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { writeWithDigestLocale } from "@/lib/saved-search-locale";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { searchToQuery, searchToBoardBody, type JobSearchParams } from "@/lib/job-search-params";
import { count as fmtCount } from "@/lib/format";
import { SEARCHES_CHANGED_EVENT as SAVED_SEARCHES_CHANGED } from "@/lib/account-job-actions";
import { failureOf, failureText, withTimeout, type CallFailure } from "@/lib/settings-call";
import { readSavedSearches } from "@/lib/saved-searches-read";

/**
 * EVERY SAVED SEARCH IS LISTED (debug 2026-12-19). The read stopped at 20 while
 * an account may hold 100 (owner_row_cap), so the 21st search on mailed with
 * no bell on this page to turn it off, and the header said "20 saved". The
 * list reads up to the cap; the "new since" badges, one board count each,
 * stay on the newest BADGE_COUNTS.
 */
export const SAVED_SEARCH_CAP = 100;
export const BADGE_COUNTS = 20;

interface SavedSearch {
  id: string;
  name: string;
  params: JobSearchParams;
  last_seen_at: string;
  digest_opt_in?: boolean;
  fit_threshold?: number; // 0 = any new; 10 = possible+; 20 = strong-only
  /** 'daily' for the alert-flavoured saves (/jobs "Alert me", watch company), 'weekly' otherwise. */
  digest_cadence?: string | null;
}

/**
 * WHAT THE BOARD SHOWS WHEN THE SEARCH IS OPENED (S13-118). Searches saved
 * while the board offered its "agent-ready" filter carry sendableOnly, which
 * the board no longer reads from a link (it drops agentOnly), so opening one
 * shows the whole board. The badge counted the narrowed board all the same,
 * a number the page it opens never shows. The count and the link now read
 * the same params: without the narrowing.
 */
export function openedParams(p: JobSearchParams): JobSearchParams {
  const { sendableOnly: _narrowing, ...rest } = p ?? ({} as JobSearchParams);
  return rest;
}

/**
 * THE RHYTHM THE ROW REALLY MAILS ON (S13-083). Every bell said "weekly", but
 * the "Alert me" and watch-company saves on /jobs are stored daily, and the
 * digest mails each row on its own cadence (a 20-hour floor for daily).
 */
export const isDaily = (s: { digest_cadence?: string | null }) => s.digest_cadence === "daily";

// user_job_searches postdates the generated DB types — untyped access, same
// pattern as other fresh tables until Lovable regenerates types.ts.
const table = () => (supabase as unknown as { from: (t: string) => any }).from("user_job_searches");

export function SavedSearchesCard() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [searches, setSearches] = useState<SavedSearch[]>([]);
  const [newCounts, setNewCounts] = useState<Record<string, { n: number; capped: boolean }>>({});
  const [loaded, setLoaded] = useState(false);
  const [failure, setFailure] = useState<CallFailure | null>(null);
  const [attempt, setAttempt] = useState(0);
  // A row whose write is in flight is held: a second press waits for the answer.
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  // A later read wins; an earlier one still in flight lands nowhere.
  const readSeq = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    /**
     * The rows, and on the first read the "new since" badges. A re-read after
     * a change elsewhere on the page (Emails & alerts, a follow, Jobs for
     * you's "Email me") takes the rows only: a switch or a bell changes no
     * count, and a search just saved starts at "now", so it has none yet. It
     * used to ask the board again for all twenty badges on every switch.
     */
    const load = async (withCounts: boolean) => {
      const seq = ++readSeq.current;
      // The page's one read of the saved searches, shared with the other cards (lib/saved-searches-read).
      const { data, error } = await withTimeout(readSavedSearches()).catch((e: unknown) => ({ data: undefined, error: e }));
      if (seq !== readSeq.current) return;
      // A failed re-read keeps what is on screen; a failed first read says so.
      if (error || !Array.isArray(data)) { setFailure(failureOf(error)); return; }
      setFailure(null);
      const rows: SavedSearch[] = data;
      setSearches(rows);
      setLoaded(true);
      if (!withCounts) return;
      // New-since counts, best effort, in parallel.
      const counts = await Promise.all(
        rows.slice(0, BADGE_COUNTS).map(async (row) => {
          // The badge counts the board the search's link opens (S13-118).
          const s = { ...row, params: openedParams(row.params as JobSearchParams) };
          try {
            const { data: res } = await invokeJobBoard({
              // MAPPED, not spread. `...s.params` sent `company` — a key the
              // board does not read — so the employer scope vanished and this
              // badge counted the whole corpus. Watching one employer showed
              // thousands of "new since your last visit".
              // NEW BY THE DIGEST'S RULE (NB-21): newSince counts a posting the
              // employer dated after the watermark OR one the board first saw
              // after it, as the alert mail does. postedAfter read the
              // employer's date alone, so the badge missed postings the mail
              // counted (an older-dated posting the board only just found).
              body: { action: "list", ...searchToBoardBody(s.params as JobSearchParams), countOnly: true, newSince: s.last_seen_at },
            });
            // countCapped means "at least this many" — the badge shows 10,000+
            // rather than passing the board's cap off as an exact figure.
            const r = res as { total?: number; countCapped?: boolean } | null;
            return [s.id, { n: r?.total ?? 0, capped: r?.countCapped === true }] as const;
          } catch {
            return [s.id, { n: 0, capped: false }] as const;
          }
        }),
      );
      if (!mounted.current) return;
      // Merged: a re-read of the rows that landed meanwhile keeps these badges.
      setNewCounts((prev) => ({ ...prev, ...Object.fromEntries(counts) }));
    };
    void load(true);
    // A search changed elsewhere on this page is shown at once: Jobs for
    // you's "Email me" (its toast sends the person here to change it, and for
    // a first search this card was not on the page at all), a follow, and
    // Emails & alerts' switches. Its own changes are already on screen.
    const reload = (e: Event) => {
      if ((e as CustomEvent<{ from?: string }>).detail?.from === "saved-searches") return;
      void load(false);
    };
    window.addEventListener(SAVED_SEARCHES_CHANGED, reload);
    return () => { mounted.current = false; readSeq.current++; window.removeEventListener(SAVED_SEARCHES_CHANGED, reload); };
  }, [attempt]);

  /** Said to the page after a change here lands, so Emails & alerts and Companies you follow re-read it. */
  const saidChanged = () => {
    try { window.dispatchEvent(new CustomEvent(SAVED_SEARCHES_CHANGED, { detail: { from: "saved-searches" } })); } catch { /* no window */ }
  };

  const open = async (s: SavedSearch) => {
    void writeWithDigestLocale(i18n.language, (lang) => table().update({ last_seen_at: new Date().toISOString(), ...lang }).eq("id", s.id)).then(() => {}, () => {});
    navigate(searchToQuery(openedParams(s.params)));
  };

  // A refused delete puts the row back where it was: a search that is still
  // saved, and may still mail, is never shown as gone.
  const remove = async (id: string) => {
    const at = searches.findIndex((s) => s.id === id);
    const was = searches[at];
    setSearches((prev) => prev.filter((s) => s.id !== id));
    const putBack = () => {
      if (!was) return;
      setSearches((prev) => (prev.some((s) => s.id === id) ? prev : [...prev.slice(0, at), was, ...prev.slice(at)]));
    };
    try {
      const r = await table().delete().eq("id", id);
      if ((r as { error?: unknown } | null)?.error) putBack(); else saidChanged();
    } catch { putBack(); }
  };

  // A REFUSED WRITE IS SAID, AND THE CONTROL GOES BACK (S10-160). The write
  // resolves with {error} when the database refuses it; it rejects only when
  // the network fails. Both put the row back as it was and say so, so a bell
  // never shows an email alert that is not on, or a bar that was not saved.
  const settle = async (id: string, change: Partial<SavedSearch>, undo: Partial<SavedSearch>) => {
    if (pending.has(id)) return;
    const patch = (v: Partial<SavedSearch>) => setSearches((prev) => prev.map((x) => (x.id === id ? { ...x, ...v } : x)));
    const hold = (on: boolean) => setPending((prev) => { const n = new Set(prev); if (on) n.add(id); else n.delete(id); return n; });
    const back = (e: unknown) => {
      if (!mounted.current) return;
      patch(undo);
      const kind = failureOf(e);
      toast.error(kind === "refused"
        ? t("accountView.digestSaveFailed", "Couldn't save that change to your email alert, so it is back as it was. Try again.")
        : `${t("settingsCards.notif.notSaved", "That change was not saved.")} ${failureText(t, kind, "")}`.trim());
    };
    hold(true);
    patch(change);
    try {
      // The digest is written in the language the page is read in (S13-102).
      const res = await withTimeout(writeWithDigestLocale(i18n.language, (lang) => table().update({ ...change, ...lang }).eq("id", id)));
      const error = (res as { error?: unknown } | null | undefined)?.error;
      if (error) back(error); else saidChanged();
    } catch (e) { back(e); } finally { if (mounted.current) hold(false); }
  };

  // Feature 4: opt a saved search into its email digest. Off by
  // default — we never email without an explicit toggle.
  const toggleDigest = (s: SavedSearch) => settle(s.id, { digest_opt_in: !s.digest_opt_in }, { digest_opt_in: s.digest_opt_in });

  // Fit-threshold alert: only email about roles that clear this résumé-fit bar.
  const setThreshold = (s: SavedSearch, value: number) => settle(s.id, { fit_threshold: value }, { fit_threshold: s.fit_threshold });

  // THE RHYTHM CAN BE CHANGED WHERE IT IS SHOWN (RC-S13-083): daily or
  // weekly, the two values user_job_searches.digest_cadence admits.
  const setCadence = (s: SavedSearch, value: "daily" | "weekly") => settle(s.id, { digest_cadence: value }, { digest_cadence: s.digest_cadence ?? null });

  if (!loaded && failure) {
    return (
      <div className="text-xs text-muted-foreground mb-3" role="alert" data-notif-failed>
        <p className="mb-2">{t("settingsCards.notif.readFailed", "We couldn't read your email switches just now, so none is shown as on or off. Nothing was changed.")}</p>
        {failure !== "refused" && <p className="mb-2" data-notif-failure={failure}>{failureText(t, failure, "")}</p>}
        <button type="button" onClick={() => { setFailure(null); setAttempt((n) => n + 1); }} className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-secondary/40">
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> {t("accountPage.tryAgain", "Try again")}
        </button>
      </div>
    );
  }
  if (!loaded) {
    return (
      <p className="flex items-center gap-2 text-xs text-muted-foreground mb-3" role="status" data-notif-loading>
        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
        {t("settingsCards.notif.loading", "Reading your email switches…")}
      </p>
    );
  }
  if (searches.length === 0) {
    return (
      <p className="text-xs text-muted-foreground mb-3" data-notif-empty>
        {t("settingsCards.notif.noSearches", "No saved searches yet. Save a search on the job board and its new openings can come to you by email.")}{" "}
        <a href="/jobs" className="text-primary hover:underline">{t("settingsCards.notif.findJobs", "Find jobs")}</a>
      </p>
    );
  }

  // Aggregate the per-search "new since last visit" counts into one headline —
  // the strongest reason to come back is knowing there's something new waiting.
  const totalNew = Object.values(newCounts).reduce((sum, c) => sum + c.n, 0);
  // A capped count is "at least" (NB-21): the headline says so, as the badge does.
  const anyCapped = Object.values(newCounts).some((c) => c.capped);

  return (
    <div className="mb-3" data-saved-searches>
      {totalNew > 0 && (
        <button
          onClick={() => {
            // Open the search with the most new matches (most worth the click).
            const top = [...searches].sort((a, b) => (newCounts[b.id]?.n ?? 0) - (newCounts[a.id]?.n ?? 0))[0];
            if (top) open(top);
          }}
          className="w-full flex items-center gap-2 mb-3 rounded-xl border border-primary/25 bg-primary/5 px-3 py-2.5 text-left hover:bg-primary/10 transition-colors"
        >
          <BellRing className="w-4 h-4 text-primary shrink-0" />
          <span className="text-sm text-foreground font-medium" data-new-headline={anyCapped ? "capped" : "exact"}>
            {anyCapped
              ? t("mailPrefs.newHeadlineCapped", "{{n}} new jobs match your saved searches since your last visit", { n: `${new Intl.NumberFormat(i18n.language).format(totalNew)}+` })
              : t("accountPage.ssNewHeadline", "{{count}} new jobs match your saved searches since your last visit", { count: totalNew })}
          </span>
          <span className="ml-auto text-[11px] text-primary font-semibold shrink-0 whitespace-nowrap">{t("accountPage.ssView", "View →")}</span>
        </button>
      )}
      <div className="space-y-1.5">
        {searches.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center gap-2 border border-border/50 rounded-lg px-3 py-2" data-notif-search={s.id}>
            <button onClick={() => open(s)} aria-label={t("accountPage.ssOpenAria", "Open search {{name}}", { name: s.name })} className="flex-1 min-w-[10rem] text-left text-sm font-medium text-foreground hover:text-primary truncate">
              {s.name}
            </button>
            {(newCounts[s.id]?.n ?? 0) > 0 && (
              <span className="shrink-0 text-[11px] px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                {t("accountPage.ssNewBadge", "{{n}} new", { n: `${fmtCount(newCounts[s.id].n)}${newCounts[s.id].capped ? "+" : ""}` })}
              </span>
            )}
            {s.digest_opt_in && (
              <select
                value={isDaily(s) ? "daily" : "weekly"}
                disabled={pending.has(s.id)}
                onChange={(e) => setCadence(s, e.target.value === "daily" ? "daily" : "weekly")}
                aria-label={t("mailPrefs.cadenceAria", "How often to email about {{name}}", { name: s.name })}
                data-cadence-select
                className="shrink-0 text-[11px] rounded-md border border-border bg-background px-1.5 py-1 text-muted-foreground"
              >
                <option value="daily">{t("accountPage.notifDaily", "daily digest")}</option>
                <option value="weekly">{t("accountPage.notifWeekly", "weekly digest")}</option>
              </select>
            )}
            {s.digest_opt_in && (
              <select
                value={s.fit_threshold ?? 0}
                disabled={pending.has(s.id)}
                onChange={(e) => setThreshold(s, Number(e.target.value))}
                aria-label={t("accountPage.ssFitAria", "Minimum fit for {{name}} email alerts", { name: s.name })}
                title={t("accountPage.ssFitTitle", "Only email me about roles that clear this résumé-fit bar (scored against your latest scan)")}
                className="shrink-0 text-[11px] rounded-md border border-border bg-background px-1.5 py-1 text-muted-foreground"
              >
                <option value={0}>{t("accountPage.ssFitAny", "Any new")}</option>
                <option value={10}>{t("accountPage.ssFitPossible", "Possible fit+")}</option>
                <option value={20}>{t("accountPage.ssFitStrong", "Strong fit only")}</option>
              </select>
            )}
            <button
              onClick={() => void toggleDigest(s)}
              disabled={pending.has(s.id)}
              aria-pressed={!!s.digest_opt_in}
              aria-label={isDaily(s)
                ? (s.digest_opt_in ? t("accountPage.ssBellOffAriaDaily", "Turn off daily email for {{name}}", { name: s.name }) : t("accountPage.ssBellOnAriaDaily", "Email me daily about {{name}}", { name: s.name }))
                : (s.digest_opt_in ? t("accountPage.ssBellOffAria", "Turn off weekly email for {{name}}", { name: s.name }) : t("accountPage.ssBellOnAria", "Email me weekly about {{name}}", { name: s.name }))}
              title={isDaily(s)
                ? (s.digest_opt_in ? t("accountPage.ssBellOnTitleDaily", "Daily email on — click to turn off") : t("accountPage.ssBellOffTitleDaily", "Email me daily when new jobs match"))
                : (s.digest_opt_in ? t("accountPage.ssBellOnTitle", "Weekly email on — click to turn off") : t("accountPage.ssBellOffTitle", "Email me weekly when new jobs match"))}
              className={`shrink-0 inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-xs font-semibold transition-colors ${s.digest_opt_in ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}
            >
              <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
              {s.digest_opt_in ? t("accountMail.pulseOn", "On") : t("accountMail.pulseOff", "Off")}
            </button>
            <button onClick={() => remove(s.id)} aria-label={t("accountPage.ssDeleteAria", "Delete search {{name}}", { name: s.name })} className="text-muted-foreground/50 hover:text-destructive shrink-0">
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
      {searches.length >= SAVED_SEARCH_CAP && (
        <p className="text-xs text-warning mt-2" role="status" data-ss-cap>
          {t("accountView.ssCapReached", "You have {{n}} saved searches, the most an account holds (a followed company counts as one). Delete one here to save another.", { n: fmtCount(SAVED_SEARCH_CAP) })}
        </p>
      )}
    </div>
  );
}
