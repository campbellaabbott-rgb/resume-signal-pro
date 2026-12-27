// Saved job searches with "new since your last visit" counts. Counts come
// from the job-board list action (countOnly + newSince watermark, asked once
// a visit by lib/saved-search-news, which Today reads too). Opening a search advances the
// watermark and lands on /jobs with the filters applied.
//
// THE ROWS OF THE ONE EMAIL CARD (2026-12-21). Each search was listed twice on
// the page, here with a bell and under Emails & alerts with a checkbox. It is
// one row now, inside NotificationsPanel, with every control it had: open,
// email on or off, rhythm, fit bar, delete. The read's loading, failed and
// empty states moved here with it: a failed read is said, never an empty list.

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { BellRing, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { writeWithDigestLocale } from "@/lib/saved-search-locale";
import { holdNewCounts, newSinceCounts, openSavedSearch } from "@/lib/saved-search-news";
import type { JobSearchParams } from "@/lib/job-search-params";
import { count as fmtCount } from "@/lib/format";
import { SEARCHES_CHANGED_EVENT as SAVED_SEARCHES_CHANGED } from "@/lib/account-job-actions";
import { hideSavedSearch, unhideSavedSearch } from "@/lib/saved-search-hidden";
import { failureOf, failureText, withTimeout, type CallFailure } from "@/lib/settings-call";
import { readSavedSearches } from "@/lib/saved-searches-read";

/**
 * EVERY SAVED SEARCH IS LISTED (debug 2026-12-19). The read stopped at 20 while
 * an account may hold 100 (owner_row_cap), so the 21st search on mailed with
 * no bell on this page to turn it off, and the header said "20 saved". The
 * list reads up to the cap; the "new since" badges, one board count each,
 * stay on the newest twenty (lib/saved-search-news).
 */
export const SAVED_SEARCH_CAP = 100;

/** How long a saved-search delete waits for its Undo before it is written (as the tracker's delete does). */
export const SS_UNDO_MS = 6000;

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
  const [newCounts, setNewCounts] = useState<Record<string, { n: number; capped: boolean; unchecked?: boolean }>>({});
  const [loaded, setLoaded] = useState(false);
  const [failure, setFailure] = useState<CallFailure | null>(null);
  const [attempt, setAttempt] = useState(0);
  // A row whose write is in flight is held: a second press waits for the answer.
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  // A later read wins; an earlier one still in flight lands nowhere.
  const readSeq = useRef(0);
  const mounted = useRef(true);
  // Deletes waiting out their Undo (T9), each with the send that writes it now.
  const pendingDeletes = useRef(new Map<string, () => void>());
  useEffect(() => () => { for (const send of [...pendingDeletes.current.values()]) send(); }, []);
  useEffect(() => {
    mounted.current = true;
    const letGo = holdNewCounts();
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
      // A search waiting out its Undo is still in the table: it stays off the list.
      const rows: SavedSearch[] = (data as SavedSearch[]).filter((r) => !pendingDeletes.current.has(r.id));
      setSearches(rows);
      setLoaded(true);
      if (!withCounts) return;
      // New-since counts, best effort, in parallel.
      const counts = await newSinceCounts(rows);
      if (!mounted.current) return;
      // Merged: a re-read of the rows that landed meanwhile keeps these badges.
      setNewCounts((prev) => ({ ...prev, ...counts }));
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
    return () => { mounted.current = false; readSeq.current++; window.removeEventListener(SAVED_SEARCHES_CHANGED, reload); letGo(); };
  }, [attempt]);

  /** Said to the page after a change here lands, so Emails & alerts and Companies you follow re-read it. */
  const saidChanged = () => {
    try { window.dispatchEvent(new CustomEvent(SAVED_SEARCHES_CHANGED, { detail: { from: "saved-searches" } })); } catch { /* no window */ }
  };

  const open = (s: SavedSearch) => openSavedSearch(s, i18n.language, navigate);

  /**
   * DELETE WITH UNDO (acct round 2, T9). A search may mail daily, and a
   * followed company is a row here too, so one tap no longer deletes it: the
   * row leaves the list at once and the toast offers Undo for SS_UNDO_MS; only
   * then is the delete sent. The delete asks for the deleted id back, so a
   * delete that removed nothing is a failure: the row comes back and it is
   * said, never shown as gone while it still mails. Leaving the page sends
   * what is waiting.
   */
  const remove = (id: string) => {
    const at = searches.findIndex((s) => s.id === id);
    const was = searches[at];
    if (!was || pendingDeletes.current.has(id)) return;
    setSearches((prev) => prev.filter((s) => s.id !== id));
    // Today's news line and Companies you follow leave it out too (acct round 3).
    // A delete that lands keeps it hidden: that id never comes back.
    hideSavedSearch(id);
    const putBack = () => {
      unhideSavedSearch(id);
      if (!mounted.current) return;
      setSearches((prev) => (prev.some((s) => s.id === id) ? prev : [...prev.slice(0, at), was, ...prev.slice(at)]));
    };
    let settled = false;
    const settle = () => { settled = true; clearTimeout(timer); pendingDeletes.current.delete(id); };
    const send = async () => {
      if (settled) return;
      settle();
      let ok = false;
      try {
        const r = await table().delete().eq("id", id).select("id");
        const res = r as { error?: unknown; data?: unknown } | null;
        ok = !res?.error && Array.isArray(res?.data) && res.data.length > 0;
      } catch { ok = false; }
      if (ok) { saidChanged(); return; }
      putBack();
      toast.error(t("accountView.ssDeleteFailed", "Couldn't delete that saved search. It is still saved."));
    };
    const timer = setTimeout(() => { void send(); }, SS_UNDO_MS);
    pendingDeletes.current.set(id, () => { void send(); });
    toast(t("accountView.ssDeleted", "Deleted the saved search {{name}}.", { name: was.name }), {
      duration: SS_UNDO_MS,
      action: { label: t("accountView.undo", "Undo"), onClick: () => { if (settled) return; settle(); putBack(); } },
    });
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
        <Link to="/jobs" className="text-primary hover:underline">{t("settingsCards.notif.findJobs", "Find jobs")}</Link>
      </p>
    );
  }

  return (
    <div className="mb-3" data-saved-searches>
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
            {/* The board did not answer (round 12, r8 #13): said, never shown as nothing new. */}
            {newCounts[s.id]?.unchecked && (
              <span className="shrink-0 text-[11px] text-muted-foreground" data-new-unchecked>
                {t("accountView.ssUnchecked", "couldn't check for new jobs")}
              </span>
            )}
            {s.digest_opt_in && (
              <select
                value={isDaily(s) ? "daily" : "weekly"}
                disabled={pending.has(s.id)}
                onChange={(e) => setCadence(s, e.target.value === "daily" ? "daily" : "weekly")}
                aria-label={t("mailPrefs.cadenceAria", "How often to email about {{name}}", { name: s.name })}
                data-cadence-select
                className="shrink-0 text-[11px] rounded-md border border-border bg-background px-1.5 py-1 text-muted-foreground coarse:text-base"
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
                title={t("accountView.ssFitTitleMatching", "Only email me about roles that clear this résumé-fit bar (scored against your matching résumé)")}
                className="shrink-0 text-[11px] rounded-md border border-border bg-background px-1.5 py-1 text-muted-foreground coarse:text-base"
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
              /* ONE NAME, THE STATE IN aria-pressed (round 11): a name that flipped
                 to "Turn off…" while pressed was read as "Turn off… pressed". */
              aria-label={isDaily(s)
                ? t("accountView.ssDigestDaily", "Daily email for {{name}}", { name: s.name })
                : t("accountView.ssDigestWeekly", "Weekly email for {{name}}", { name: s.name })}
              title={isDaily(s)
                ? (s.digest_opt_in ? t("accountPage.ssBellOnTitleDaily", "Daily email on — click to turn off") : t("accountPage.ssBellOffTitleDaily", "Email me daily when new jobs match"))
                : (s.digest_opt_in ? t("accountPage.ssBellOnTitle", "Weekly email on — click to turn off") : t("accountPage.ssBellOffTitle", "Email me weekly when new jobs match"))}
              className={`shrink-0 inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-xs font-semibold transition-colors ${s.digest_opt_in ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}
            >
              <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
              <span aria-hidden="true">{s.digest_opt_in ? t("accountMail.pulseOn", "On") : t("accountMail.pulseOff", "Off")}</span>
            </button>
            <button type="button" onClick={() => remove(s.id)} aria-label={t("accountPage.ssDeleteAria", "Delete search {{name}}", { name: s.name })} className="text-muted-foreground/50 hover:text-destructive shrink-0">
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
