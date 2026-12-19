// Saved job searches with "new since your last visit" counts. Counts come
// from the job-board list action (countOnly + newSince watermark) — one
// cheap SQL count per search, no AI. Opening a search advances the
// watermark and lands on /jobs with the filters applied.

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { BellRing, ExternalLink, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { writeWithDigestLocale } from "@/lib/saved-search-locale";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { searchToQuery, searchToBoardBody, type JobSearchParams } from "@/lib/job-search-params";
import { count as fmtCount } from "@/lib/format";
import { SAVED_SEARCHES_CHANGED } from "@/components/account/NotificationsPanel";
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
      const { data } = await readSavedSearches().catch(() => ({ data: undefined }));
      if (seq !== readSeq.current) return;
      // A failed re-read keeps what is on screen; a failed first read shows nothing.
      if (!Array.isArray(data)) { setLoaded(true); return; }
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
  }, []);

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
  const settle = (write: PromiseLike<{ error?: unknown } | null | undefined>, undo: () => void) => {
    const back = () => {
      undo();
      toast.error(t("accountView.digestSaveFailed", "Couldn't save that change to your email alert, so it is back as it was. Try again."));
    };
    return write.then((r) => { if (r?.error) back(); else saidChanged(); }, back);
  };

  // Feature 4: opt a saved search into its email digest. Off by
  // default — we never email without an explicit toggle.
  const toggleDigest = async (s: SavedSearch) => {
    const was = s.digest_opt_in;
    const next = !was;
    setSearches((prev) => prev.map((x) => (x.id === s.id ? { ...x, digest_opt_in: next } : x)));
    // The digest is written in the language the page is read in (S13-102).
    await settle(
      writeWithDigestLocale(i18n.language, (lang) => table().update({ digest_opt_in: next, ...lang }).eq("id", s.id)),
      () => setSearches((prev) => prev.map((x) => (x.id === s.id ? { ...x, digest_opt_in: was } : x))),
    );
  };

  // Fit-threshold alert: only email about roles that clear this résumé-fit bar.
  const setThreshold = async (s: SavedSearch, value: number) => {
    const was = s.fit_threshold;
    setSearches((prev) => prev.map((x) => (x.id === s.id ? { ...x, fit_threshold: value } : x)));
    await settle(
      writeWithDigestLocale(i18n.language, (lang) => table().update({ fit_threshold: value, ...lang }).eq("id", s.id)),
      () => setSearches((prev) => prev.map((x) => (x.id === s.id ? { ...x, fit_threshold: was } : x))),
    );
  };

  // THE RHYTHM CAN BE CHANGED WHERE IT IS SHOWN (RC-S13-083): daily or
  // weekly, the two values user_job_searches.digest_cadence admits. A refused
  // write puts the row back as it was.
  const setCadence = async (s: SavedSearch, value: "daily" | "weekly") => {
    const was = s.digest_cadence ?? null;
    setSearches((prev) => prev.map((x) => (x.id === s.id ? { ...x, digest_cadence: value } : x)));
    await settle(
      writeWithDigestLocale(i18n.language, (lang) => table().update({ digest_cadence: value, ...lang }).eq("id", s.id)),
      () => setSearches((prev) => prev.map((x) => (x.id === s.id ? { ...x, digest_cadence: was } : x))),
    );
  };

  if (!loaded || searches.length === 0) return null;

  // Aggregate the per-search "new since last visit" counts into one headline —
  // the strongest reason to come back is knowing there's something new waiting.
  const totalNew = Object.values(newCounts).reduce((sum, c) => sum + c.n, 0);
  // A capped count is "at least" (NB-21): the headline says so, as the badge does.
  const anyCapped = Object.values(newCounts).some((c) => c.capped);

  return (
    <div className="rounded-2xl border border-border bg-card p-5 mb-6">
      <div className="flex items-center gap-2 mb-3">
        <BellRing className="w-4 h-4 text-primary" />
        <h2 className="font-semibold text-foreground text-sm">{t("accountPage.ssTitle", "Saved job searches")}</h2>
        <span className="ml-auto text-xs text-muted-foreground">{t("accountPage.ssSavedCount", "{{count}} saved", { count: searches.length })}</span>
      </div>
      <p className="text-xs text-muted-foreground -mt-2 mb-3">{t("accountView.ssPurpose", "Searches you saved: what is new since your last visit, and which of them email you.")}</p>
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
          <div key={s.id} className="flex items-center gap-2 border border-border/50 rounded-lg px-3 py-2">
            <Search className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <button onClick={() => open(s)} className="flex-1 min-w-0 text-left group">
              <span className="text-sm font-medium text-foreground group-hover:text-primary truncate block">
                {s.name}
              </span>
            </button>
            {(newCounts[s.id]?.n ?? 0) > 0 && (
              <span className="shrink-0 text-[11px] px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                {t("accountPage.ssNewBadge", "{{n}} new", { n: `${fmtCount(newCounts[s.id].n)}${newCounts[s.id].capped ? "+" : ""}` })}
              </span>
            )}
            {s.digest_opt_in && (
              <select
                value={isDaily(s) ? "daily" : "weekly"}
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
              onClick={() => toggleDigest(s)}
              aria-label={isDaily(s)
                ? (s.digest_opt_in ? t("accountPage.ssBellOffAriaDaily", "Turn off daily email for {{name}}", { name: s.name }) : t("accountPage.ssBellOnAriaDaily", "Email me daily about {{name}}", { name: s.name }))
                : (s.digest_opt_in ? t("accountPage.ssBellOffAria", "Turn off weekly email for {{name}}", { name: s.name }) : t("accountPage.ssBellOnAria", "Email me weekly about {{name}}", { name: s.name }))}
              title={isDaily(s)
                ? (s.digest_opt_in ? t("accountPage.ssBellOnTitleDaily", "Daily email on — click to turn off") : t("accountPage.ssBellOffTitleDaily", "Email me daily when new jobs match"))
                : (s.digest_opt_in ? t("accountPage.ssBellOnTitle", "Weekly email on — click to turn off") : t("accountPage.ssBellOffTitle", "Email me weekly when new jobs match"))}
              className={`shrink-0 transition-colors ${s.digest_opt_in ? "text-primary" : "text-muted-foreground/40 hover:text-muted-foreground"}`}
            >
              <BellRing className="w-3.5 h-3.5" />
            </button>
            <button onClick={() => open(s)} aria-label={t("accountPage.ssOpenAria", "Open search {{name}}", { name: s.name })} className="text-muted-foreground hover:text-foreground shrink-0">
              <ExternalLink className="w-3.5 h-3.5" />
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
      <p className="text-[11px] text-muted-foreground mt-2">
        {t("accountPage.ssFootnoteACadence", "“New” counts postings published since you last opened each search. Tap the")}
        <BellRing className="w-3 h-3 inline mx-0.5 align-text-bottom" /> {t("accountPage.ssFootnoteBCadence", "to get an email when fresh jobs match: daily for alerts and company watches, weekly for other searches.")}
      </p>
    </div>
  );
}
