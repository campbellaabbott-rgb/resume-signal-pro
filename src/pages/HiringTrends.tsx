// Weekly Hiring Trends — how many new roles companies posted this week, which
// fields they're in, and how many postings came down, computed live from the
// board's own postings and closure log. Honesty guards: weekly counts use the
// company's own posting date and only include postings we observed near their
// posting time (so catalog growth never fakes a hiring spike), and closure
// history starts from when we began logging it — we say so.
//
// A WEEK'S TAKEDOWN COUNT IS PRINTED ONLY WHEN closureVerdict SAYS IT MAY BE.
// This page printed 806,570 "roles filled or closed last week" beside a 90-day
// closure record of 1,852,789 on 2026-10-01 — a week larger than its own
// quarter and larger than the whole board — because the weekly series counted
// batches our collector had itself flagged as possible read failures. The
// SQL now excludes them and reports how many it excluded (closed_flagged);
// src/lib/hiring-trends-trust.ts decides, per week, whether what is left may
// be printed, and the prerender runs a mirror of the same rules.

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { TrendingUp, ShieldCheck, CalendarDays, ArrowUpRight, ArrowDownRight, Minus } from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import ShareLink from "@/components/share/ShareLink";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { supabase } from "@/integrations/supabase/client";
import { isBoardCategory } from "@/lib/job-board-categories";
import { WeeklyBars } from "@/components/DataViz";
import { HowWeMeasure } from "@/components/HowWeMeasure";
import { closureVerdict, heldClosureSentence, remoteShareOf, weekInsideFence, WEEK_ADMIT_DAYS, type ClosureRecord } from "@/lib/hiring-trends-trust";
// The two weeks the field table compares (DS-1.29), one rule shared with the bake.
import { fieldWeeks } from "@/lib/field-weeks";
// What each week is (settled / filling in / so far) and which changes may be
// printed: one rule for the headline, the chart and the table (indexes round 3).
import { readWeeks, settlesAtMs, weekSpanLabel, FIELD_CHANGE_MIN_PRIOR, type WeekRead } from "@/lib/trends-weeks";
// The bake's stamp format: every week on this page is a UTC week, so its
// "as of" is UTC too (indexes round 3; audit #12).
import { utcMinute } from "@/lib/ghost-answer";

interface WeekRow {
  week_start: string;
  new_postings: number;
  entry_new: number;
  remote_new: number;
  closed: number;
  /** Takedown records the collector flagged and the SQL excluded from `closed`.
   *  Absent on a row written before 20261002113617. */
  closed_flagged?: number;
  /** The week's live rows alone -- the population entry_new and remote_new are
   *  counted over. Absent on a row written before 20261008111000. */
  live_new?: number;
}
interface CatTrend {
  category: string;
  last7: number;
  prior7: number;
  /** Where both windows end (20261121150000): the start of the UTC day three
   *  days back, the same on every row. Absent on a row written before it.
   *  fieldWeeks (src/lib/field-weeks.ts) reads it. */
  window_end?: string | null;
}

const rpc = (fn: string, args?: Record<string, unknown>) =>
  (supabase as unknown as { rpc: (f: string, a?: Record<string, unknown>) => Promise<{ data: unknown; error?: unknown }> }).rpc(fn, args);

// en-US, as the bake prints it (S14X-255): a bare toLocale call followed the
// browser's locale and hydrated differently from the baked HTML.
const fmt = (n: number | null | undefined) => (typeof n === "number" ? n.toLocaleString("en-US") : "—");

/** THIS PAGE'S PARTS OF THE HOURLY CACHE, in the words the page uses (S14X-160). */
const TRENDS_PART_WORDS: Record<string, string> = {
  hiring_trends: "the weekly counts",
  trending_categories: "the field comparison",
  ghost_stats: "the 90-day closure record the weeks are judged against",
};
/** When the cache row was written, and which of this page's parts it carried
 *  forward from an earlier run. Null for a live read, which has no stamp. */
export const trendsStamp = (cache: Record<string, unknown> | null): { at: string; carried: string[] } | null => {
  const at = typeof cache?.computed_at === "string" && !Number.isNaN(new Date(cache.computed_at).getTime()) ? cache.computed_at : null;
  if (!at) return null;
  const stale = Array.isArray(cache?.stale_parts) ? (cache!.stale_parts as unknown[]) : [];
  return { at, carried: Object.keys(TRENDS_PART_WORDS).filter((k) => stale.includes(k)) };
};

const CAT_LABELS: Record<string, string> = {
  engineering: "Engineering & IT", data_ai: "Data & AI", design: "Design", product: "Product",
  marketing: "Marketing & Comms", sales: "Sales & Partnerships", customer: "Customer Service & Support",
  finance: "Finance & Accounting", legal: "Legal & Compliance", people_hr: "HR & Recruiting",
  operations: "Operations & Logistics", healthcare: "Healthcare & Clinical", science: "Science & Research",
  education: "Education", hospitality_retail: "Hospitality & Retail", security: "Security & Cybersecurity",
  admin: "Administrative", other: "Other",
};

export default function HiringTrends() {
  const { t } = useTranslation();
  const [weeks, setWeeks] = useState<WeekRow[]>([]);
  const [cats, setCats] = useState<CatTrend[]>([]);
  // The 90-day closure record the week is judged against, read from the SAME
  // cache row as the weeks so the two can never come from different hours.
  const [ghost, setGhost] = useState<ClosureRecord | null>(null);
  /** The cache row's stamp and the parts it carried; null for a live read. */
  const [stamp, setStamp] = useState<{ at: string; carried: string[] } | null>(null);
  /** LOADING, READ, OR FAILED (indexes round 3). The page used to print one
   *  paragraph for all three -- "the data is still loading -- or still
   *  accruing" -- so a read that had failed said it was loading, for ever. */
  const [load, setLoad] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    (async () => {
      /** A read's data, and whether it failed (an error answer or a throw). */
      const read = async (fn: string): Promise<{ data: unknown; failed: boolean }> => {
        try {
          const r = await rpc(fn);
          return { data: r?.data ?? null, failed: !!r?.error };
        } catch {
          return { data: null, failed: true };
        }
      };
      try {
        // Fast path: the hourly stats cache (the live aggregates are ~11s and
        // ~4s). Falls through to the live RPCs if the cache row isn't there.
        const cacheRaw = (await read("get_stats_cache")).data;
        const cache = (cacheRaw && typeof cacheRaw === "object" && !Array.isArray(cacheRaw)) ? (cacheRaw as Record<string, unknown>) : null;
        const g = cache?.ghost_stats;
        if (g && typeof g === "object" && !Array.isArray(g)) setGhost(g as ClosureRecord);
        if (cache && Array.isArray(cache.hiring_trends) && (cache.hiring_trends as unknown[]).length > 0) {
          // A week whose Monday was past the 30-day fence when the cache was
          // computed has lost its aged-out postings; it is not drawn.
          setWeeks((cache.hiring_trends as WeekRow[]).filter((w) => weekInsideFence(w.week_start, cache.computed_at)));
          if (Array.isArray(cache.trending_categories)) setCats(cache.trending_categories as CatTrend[]);
          setStamp(trendsStamp(cache));
          setLoad("ready");
          return;
        }
        // The cache's own failure is not the page's: the live reads decide.
        const [w, c] = await Promise.all([read("get_hiring_trends"), read("get_trending_categories")]);
        let wrows = Array.isArray(w.data) ? (w.data as WeekRow[]) : [];
        // The weeks' LAST attempt decides: a retry that answers clears the
        // first attempt's failure (review, round 3).
        let weeksFailed = w.failed;
        if (wrows.length === 0) {
          // Cold-cache RPCs can time out once and succeed warm — one spaced retry.
          await new Promise((r) => setTimeout(r, 1500));
          const w2 = await read("get_hiring_trends");
          wrows = Array.isArray(w2.data) ? (w2.data as WeekRow[]) : [];
          weeksFailed = w2.failed;
        }
        const crows = Array.isArray(c.data) ? (c.data as CatTrend[]) : [];
        setWeeks(wrows);
        setCats(crows);
        // Nothing to show AND a read that failed is a failure; nothing to show
        // from reads that answered is a series still accruing.
        setLoad(wrows.length === 0 && crows.length === 0 && (weeksFailed || c.failed) ? "failed" : "ready");
      } catch {
        setLoad("failed");
      }
    })();
  }, []);

  // WHAT EACH WEEK IS, by one rule (src/lib/trends-weeks.ts): the newest row is
  // the current week, counted so far; an ended week is still filling in until
  // WEEK_ADMIT_DAYS after its Sunday (judged at the rows' own stamp, or now for
  // a live read); a carried series never settles its newest ended week. A
  // change prints only between two settled weeks, the earlier fully observed.
  const carriedTrends = !!stamp?.carried.includes("hiring_trends");
  const recordDays = Number((ghost as { observed_days?: unknown } | null)?.observed_days);
  const reads: WeekRead<WeekRow>[] = readWeeks(weeks, {
    at: stamp?.at ?? null,
    carried: carriedTrends,
    recordDays: Number.isFinite(recordDays) ? recordDays : null,
  });
  const complete = reads.filter((r) => r.state === "settled");
  /** Weeks that have ended but are still admitting postings (newest last). */
  const fillingIn = reads.filter((r) => r.state === "filling_in").map((r) => r.week);
  const lastRead = complete.length > 0 ? complete[complete.length - 1] : null;
  const lastFull = lastRead?.week ?? null;
  const prevFull = complete.length > 1 ? complete[complete.length - 2].week : null;
  const wow = lastRead?.change ?? null;
  // Same idea for the field deltas: meaningful only once the earlier window
  // falls inside fully-tracked territory, and only between two settled weeks
  // the rows name (fieldWeeks); rows that name none are the old comparison of
  // a week still filling in with a finished one, and print no change.
  const settledWeeks = fieldWeeks(cats);
  const deltasMature = !!settledWeeks && !!prevFull && prevFull.new_postings > 0;
  // Last week's takedown figure, or the reason it is withheld. Never printed
  // unconditionally: the number that was is the incident in the header.
  const lastClosure = lastFull ? closureVerdict(lastFull, ghost) : null;
  // Remote share over the live rows it was counted from (live_new), never over
  // new_postings, which also counts the week's closed postings.
  const lastRemoteShare = remoteShareOf(lastFull);

  // week_start is a date-only UTC string: format it in UTC, or every week is
  // labelled a day early west of Greenwich.
  const weekLabel = (iso: unknown) =>
    new Date(`${String(iso).slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  /** "Dec 21 – Dec 27": a week's Monday to its Sunday, UTC, with the year on both ends across New Year. */
  const weekSpan = weekSpanLabel;
    /** The last day a week still admits postings, inclusive: the day before it settles. */
  const lastAdmitDay = (iso: string) => weekLabel(new Date(settlesAtMs(iso, WEEK_ADMIT_DAYS) - 86_400_000).toISOString());
  const asOf = utcMinute(stamp?.at);
  /** A week's state in the table's words. */
  const stateWords = (r: WeekRead<WeekRow>): string => {
    if (r.state === "settled") return t("hiringTrends.stateSettled");
    if (r.state === "so_far") return asOf && !carriedTrends ? t("hiringTrends.stateSoFarAt", { when: asOf }) : t("hiringTrends.stateSoFar");
    if (r.state === "filling_in") {
      return carriedTrends || settlesAtMs(r.week.week_start, WEEK_ADMIT_DAYS) <= Date.now()
        ? t("hiringTrends.stateFillingInWhenCounted")
        : t("hiringTrends.stateFillingInThrough", { date: lastAdmitDay(r.week.week_start) });
    }
    return "";
  };
  return (
    <div className="min-h-screen bg-background">
      <SEO
        title="Weekly Hiring Trends: Jobs Really Posted This Week"
        description="Live weekly hiring data from companies' official job boards: new postings per week, which fields are hiring, entry-level and remote counts, and how many postings came down — no estimates, no surveys."
        path="/hiring-trends"
        preferBakedHead
      />
      <Header />
      {/* pt-24, NOT py-10: the header is a fixed bar (h-14, lg:h-16) that emits
          no spacer, so py-10 put the H1 under it. id + tabIndex: the skip link
          in index.html targets #main-content (indexes round 1). */}
      <main id="main-content" tabIndex={-1} className="max-w-4xl mx-auto px-4 pt-24 pb-10 focus:outline-none">
        <div className="flex items-center gap-2 mb-2">
          <TrendingUp className="w-6 h-6 text-primary" />
          <h1 className="text-3xl md:text-4xl font-bold">Weekly Hiring Trends</h1>
        </div>
        {/* The site's share control (get found round 30): this page's canonical, clean. */}
        <ShareLink className="mb-3" />
        {/* THE FIRST-SCREEN ANSWER (indexes round 1): the dated week, its count
            and its direction against the week before, in one sentence, before
            any explanation. A fact with a direction; never a verdict on the
            market. The change prints only where the tile beside it would. */}
        {lastFull && (
          <p data-trends-answer className="text-lg md:text-xl font-semibold text-foreground mb-3 flex items-start gap-2">
            {wow !== null && (wow > 0
              ? <ArrowUpRight aria-hidden="true" className="w-5 h-5 mt-1 text-success shrink-0" />
              : wow < 0
                ? <ArrowDownRight aria-hidden="true" className="w-5 h-5 mt-1 text-destructive shrink-0" />
                : <Minus aria-hidden="true" className="w-5 h-5 mt-1 text-muted-foreground shrink-0" />)}
            <span>
              In the week of {weekSpan(lastFull.week_start)}, employers dated {fmt(lastFull.new_postings)} new roles on their own boards
              {wow !== null && prevFull
                ? wow === 0
                  ? `, about the same as the week before (${weekSpan(prevFull.week_start)}).`
                  : ` — ${Math.abs(wow)}% ${wow > 0 ? "more" : "fewer"} than the week before (${weekSpan(prevFull.week_start)}).`
                : "."}
            </span>
          </p>
        )}
        {/* The answer above says whether hiring is up or down; the intro no
            longer asks the question again (indexes round 3, audit #18). */}
        <p className="text-muted-foreground mb-1">{t("hiringTrends.intro")}</p>
        <p className="text-xs text-muted-foreground mb-8">
          Counted from companies' <b>official</b> job boards only, using each posting's own stated date. Postings from
          companies newly added to our catalog are excluded from weekly counts, so growth in our coverage never shows up
          as a fake hiring spike.
        </p>
        {stamp && (
          <p data-trends-as-of className="text-[11px] text-muted-foreground -mt-6 mb-8">
            Figures as of {asOf ?? stamp.at}
            {stamp.carried.length > 0
              ? ` — carried forward: the latest hourly recomputation could not finish ${stamp.carried.map((k) => TRENDS_PART_WORDS[k]).join(", ")}, so those are from an earlier run, no newer than this.`
              : "."}
          </p>
        )}

        {fillingIn.length > 0 && lastFull && (
          <p data-trends-filling-in className="text-xs text-muted-foreground -mt-5 mb-8">
            {(() => {
              const w = fillingIn[fillingIn.length - 1].week_start;
              const settleMs = Date.parse(`${w.slice(0, 10)}T00:00:00Z`) + (7 + WEEK_ADMIT_DAYS) * 86_400_000;
              const lead = carriedTrends || settleMs <= Date.now()
                ? `The week of ${weekLabel(w)} had not stopped changing when these weekly figures were counted`
                : `The week of ${weekLabel(w)} is still filling in`;
              return `${lead}: a week counts the postings we first saw within ${WEEK_ADMIT_DAYS} days of their own date, so it can still grow ${carriedTrends || settleMs <= Date.now() ? "after it ends" : `through ${lastAdmitDay(w)} (UTC)`}. It is drawn dimmed, and the figures below are for the last week that had stopped changing.`;
            })()}
          </p>
        )}

        {load === "loading" && (
          <div data-trends-loading="" aria-busy="true" className="mb-8">
            <span className="sr-only">{t("hiringTrends.loading")}</span>
            <div aria-hidden="true" className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-[88px] rounded-xl border border-border bg-muted/40 animate-pulse" />)}
            </div>
            <div aria-hidden="true" className="h-56 rounded-2xl border border-border bg-muted/40 animate-pulse" />
          </div>
        )}
        {load === "failed" && (
          <p data-trends-unavailable="" role="status" className="rounded-2xl border border-border bg-card p-5 mb-8 text-sm text-muted-foreground">
            {t("hiringTrends.unavailable")}{" "}
            <Link to="/jobs" className="font-semibold text-primary hover:underline">{t("hiringTrends.unavailableLink")}</Link>
          </p>
        )}

        {/* Week-over-week headline */}
        {lastFull && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-2xl font-bold text-foreground">{fmt(lastFull.new_postings)}</div>
              {/* The week by its Monday and Sunday, not "w/o Dec 21" (audit #18). */}
              <div className="text-[11px] text-muted-foreground mt-0.5">
                {t(fillingIn.length > 0 ? "hiringTrends.tileNewSettled" : "hiringTrends.tileNewLast", { span: weekSpan(lastFull.week_start) })}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <div className={`text-2xl font-bold inline-flex items-center gap-1 ${wow == null ? "text-foreground" : wow > 0 ? "text-success" : wow < 0 ? "text-destructive" : "text-foreground"}`}>
                {wow == null ? "—" : (
                  <>
                    {wow > 0 ? <ArrowUpRight aria-hidden="true" className="w-5 h-5" /> : wow < 0 ? <ArrowDownRight aria-hidden="true" className="w-5 h-5" /> : <Minus aria-hidden="true" className="w-5 h-5" />}
                    {/* The direction in words too: the arrow and the colour alone say nothing to a screen reader. */}
                    <span className="sr-only">{wow > 0 ? "up " : wow < 0 ? "down " : "unchanged "}</span>
                    {Math.abs(wow)}%
                  </>
                )}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">vs the week before</div>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-2xl font-bold text-foreground">
                {lastRemoteShare !== null ? `${Math.round(100 * lastRemoteShare)}%` : "—"}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">of {fillingIn.length > 0 ? "that week's" : "last week's"} new roles still on the board state remote</div>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-2xl font-bold text-foreground">
                {lastClosure?.state === "published" ? fmt(lastClosure.closed) : "—"}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">{fillingIn.length > 0 ? "takedowns logged that week" : "takedowns logged last week"}</div>
              {lastClosure?.state === "published" && (lastClosure.flagged ?? 0) > 0 && (
                <div className="text-[10px] leading-snug text-muted-foreground mt-1">
                  excludes {fmt(lastClosure.flagged)} records our collector flagged as possible read failures of its own
                </div>
              )}
              {lastClosure?.state === "held" && (
                <div className="text-[10px] leading-snug text-muted-foreground mt-1">{heldClosureSentence(lastClosure)}</div>
              )}
            </div>
          </div>
        )}

        {/* Weekly bars */}
        {weeks.length > 0 && (
          <div className="rounded-2xl border border-border bg-card p-5 mb-8">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-4">
              <CalendarDays className="w-4 h-4 text-primary" /> New postings by week
            </h2>
            {/* decorative: the same figures are in the table below, which a
                screen reader and a keyboard can reach; the drawing alone
                offered them a picture named "New postings" (audit #11). */}
            <WeeklyBars
              seriesA="New postings"
              seriesB="Taken down"
              decorative
              data={reads.map(({ week: w, state }) => {
                // A held week passes no bar at all, rather than a bar of the
                // number that was refused.
                const v = closureVerdict(w, ghost);
                const settled = state === "settled";
                return {
                  label: weekLabel(w.week_start),
                  // The state on its own line, so the date stays legible.
                  sublabel: state === "so_far" ? t("hiringTrends.chartSoFar") : state === "filling_in" ? t("hiringTrends.chartFillingIn") : undefined,
                  a: w.new_postings,
                  b: v.state === "published" ? v.closed : undefined,
                  aDetail: `${fmt(w.new_postings)} new${w.entry_new > 0 ? ` (${fmt(w.entry_new)} entry-level)` : ""}`,
                  bDetail: v.state === "published" ? `${fmt(v.closed)} taken down` : "takedowns withheld",
                  muted: !settled,
                };
              })}
            />
            <p className="text-[11px] text-muted-foreground mt-3">
              {reads.some((r) => r.state === "so_far") ? "The newest week is partial — it fills in as companies post." : ""}
              {fillingIn.length > 0 ? ` A week marked "filling in" has ended but can still admit postings for ${WEEK_ADMIT_DAYS} days.` : ""} Counts include only postings
              whose companies date them themselves; boards we added mid-window are excluded from that window. A week with no
              takedown bar is withheld: its flagged records outnumbered the ones we could vouch for, or it read at more than
              twice the average week of our own 90-day closure record.
            </p>
            <WeekTable reads={reads} ghost={ghost} stateWords={stateWords} weekSpan={weekSpan} />
          </div>
        )}

        {/* Trending fields */}
        {cats.length > 0 && (
          <div className="mb-8">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-3">
              <TrendingUp className="w-4 h-4 text-primary" /> Which fields are hiring
            </h2>
            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              {cats.map((c, i) => {
                const delta = deltasMature && c.prior7 >= FIELD_CHANGE_MIN_PRIOR ? Math.round((100 * (c.last7 - c.prior7)) / c.prior7) : null;
                return (
                  <Link
                    key={c.category}
                    to={isBoardCategory(c.category) ? `/jobs?category=${c.category}` : "/jobs"}
                    className={`flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40 transition-colors ${i > 0 ? "border-t border-border/60" : ""}`}
                  >
                    <span className="text-xs text-muted-foreground w-5 shrink-0">{i + 1}</span>
                    <span className="flex-1 text-sm font-medium text-foreground truncate">{CAT_LABELS[c.category] ?? c.category}</span>
                    {/* "new", not "new / 7d": a settled row counts a dated week
                        that ended three days back, not the last seven days. */}
                    <span className="text-[11px] text-foreground font-semibold shrink-0">{t("hiringTrends.fieldCell", { n: fmt(c.last7) })}</span>
                    <span className={`text-[11px] font-semibold shrink-0 w-20 text-right ${delta == null ? "text-muted-foreground" : delta > 0 ? "text-success" : delta < 0 ? "text-destructive" : "text-muted-foreground"}`}>
                      {delta == null ? "—" : `${delta > 0 ? "+" : ""}${delta}%`}
                    </span>
                  </Link>
                );
              })}
            </div>
            {settledWeeks ? (
              <p data-field-weeks={settledWeeks.edge} className="text-[11px] text-muted-foreground mt-2">
                {t("hiringTrends.fieldCaptionSettled", { last: settledWeeks.last, prior: settledWeeks.prior, min: FIELD_CHANGE_MIN_PRIOR })}
              </p>
            ) : (
              <p data-field-weeks="" className="text-[11px] text-muted-foreground mt-2">
                {t("hiringTrends.fieldCaptionRolling")}
              </p>
            )}
          </div>
        )}

        {load === "ready" && weeks.length === 0 && cats.length === 0 && (
          <div data-trends-empty="" className="rounded-2xl border border-border bg-card p-5 mb-8">
            <p className="text-sm text-muted-foreground">{t("hiringTrends.emptyAccruing")}</p>
          </div>
        )}

        {/* Methodology */}
        <div className="rounded-2xl border border-border bg-muted/30 p-5">
          <h2 className="text-sm font-semibold mb-2 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-success" /> How we count it
          </h2>
          <ul className="text-[13px] text-muted-foreground space-y-1.5">
            <li>· "New postings" are counted by the date the company itself put on the role, straight from its official applicant-tracking feed — never estimated.</li>
            <li>· When we add new companies to our catalog, their existing postings are excluded from weekly counts — coverage growth is not a hiring trend.</li>
            <li>· "Taken down" counts a posting whose feed stopped serving it, confirmed on a later pass, dated by the day we confirmed it gone. Same-title re-listings, batches our collector flagged as possible read failures of its own, and a large board's first-pass backlog are excluded — each is excluded from the Ghost Job Index's 90-day total too, so a week is a part of that total. A posting coming down is never called a hire.</li>
            <li>· Some feeds don't publish posting dates; those roles appear on the board but not in these weekly counts.</li>
          </ul>
          <div className="mt-4 flex flex-wrap gap-4">
            <Link to="/jobs" className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
              Browse the live board →
            </Link>
            <Link to="/entry-level-index" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
              The Entry-Level Index
            </Link>
            <Link to="/ghost-job-index" className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline">
              The Ghost Job Index
            </Link>
          </div>
        </div>
        <HowWeMeasure
          items={[
            { term: "New postings per week", method: `Counted by each posting's own stated post date — never by when we first saw it. A posting only counts if we observed it within ${WEEK_ADMIT_DAYS} days of its stated date, so adding new companies to our catalog can never show up as a fake hiring spike. A posting counts once, however many times it came down and came back.` },
            { term: "Taken down", method: "A posting whose feed stopped serving it, confirmed on a later pass, dated by the day we confirmed it gone — not by the company's post date. Same-title re-listings, batches our collector flagged as possible read failures of its own, and a large board's first-pass backlog are excluded. A week is withheld when its flagged records outnumber the ones we can vouch for, or when it reads at more than twice the average week of our 90-day closure record — that record's takedowns divided by the weeks it covers (90 days, or fewer while the record is younger). A posting coming down is never called a hire." },
            { term: "The current week", method: "Shown dimmed and marked 'so far' — it fills in as companies post. We'd rather show a partial week honestly than extrapolate one." },
          ]}
        />
      </main>
      <Footer />
    </div>
  );
}

/**
 * THE WEEKS AS A TABLE (indexes round 3; audit #11). The chart was the only
 * place the weekly series was printed, and it gave its numbers on mouse hover
 * alone: a keyboard or screen-reader visit heard "New postings" and nothing
 * else, and a phone had no hover at all. Every drawn week is a row here,
 * newest first, with its Monday-to-Sunday span, what state it is in, its
 * count, its change (only where readWeeks allows one) and its takedowns (only
 * where closureVerdict publishes them).
 */
function WeekTable({ reads, ghost, stateWords, weekSpan }: {
  reads: WeekRead<WeekRow>[];
  ghost: ClosureRecord | null;
  stateWords: (r: WeekRead<WeekRow>) => string;
  weekSpan: (iso: string) => string;
}) {
  const { t } = useTranslation();
  if (reads.length === 0) return null;
  const rows = [...reads].reverse();
  const held = rows.flatMap((r) => {
    const v = closureVerdict(r.week, ghost);
    // A short reason per week, not heldClosureSentence again: the ceiling rule
    // is stated once under the chart, and the headline tile states its own.
    return v.state === "held" ? [{ week: r.week.week_start, sentence: t(`hiringTrends.held_${v.reason}`) }] : [];
  });
  const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "\u2212" : ""}${Math.abs(n)}%`;
  return (
    <div className="mt-5">
      <h3 className="text-sm font-semibold mb-1">{t("hiringTrends.tableTitle")}</h3>
      <div className="overflow-x-auto">
        <table data-trends-weeks="" className="w-full text-[12px] tabular-nums">
          <caption className="text-left text-[11px] text-muted-foreground mb-2">
            {t("hiringTrends.tableCaption", { days: WEEK_ADMIT_DAYS })}
          </caption>
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th scope="col" className="text-left font-medium py-1.5 pr-2">{t("hiringTrends.colWeek")}</th>
              <th scope="col" className="text-right font-medium py-1.5 px-1.5 sm:px-2">{t("hiringTrends.colNew")}</th>
              <th scope="col" className="text-right font-medium py-1.5 px-1.5 sm:px-2">{t("hiringTrends.colChange")}</th>
              <th scope="col" className="text-right font-medium py-1.5 pl-1.5 sm:pl-2">{t("hiringTrends.colClosed")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const v = closureVerdict(r.week, ghost);
              const muted = r.state !== "settled";
              return (
                <tr key={r.week.week_start} data-week={String(r.week.week_start).slice(0, 10)} data-week-state={r.state} className="border-b border-border/60 last:border-0">
                  <th scope="row" className="text-left font-medium py-2 pr-2 align-top">
                    <span className="block text-foreground">{weekSpan(r.week.week_start)}</span>
                    <span className={`block text-[11px] font-normal ${muted ? "italic text-muted-foreground" : "text-muted-foreground"}`}>{stateWords(r)}</span>
                  </th>
                  <td className={`text-right py-2 px-1.5 sm:px-2 align-top font-semibold ${muted ? "text-muted-foreground" : "text-foreground"}`}>{fmt(r.week.new_postings)}</td>
                  <td className={`text-right py-2 px-1.5 sm:px-2 align-top ${r.change == null ? "text-muted-foreground" : r.change > 0 ? "text-success" : r.change < 0 ? "text-destructive" : "text-foreground"}`}>
                    {r.change == null ? "—" : signed(r.change)}
                  </td>
                  <td className="text-right py-2 pl-1.5 sm:pl-2 align-top text-muted-foreground">
                    {v.state === "published"
                      ? fmt(v.closed)
                      : t("hiringTrends.withheld")}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {/* Why each withheld week was withheld, in text every reader reaches: a
          title attribute alone reaches no keyboard or touch user (review). */}
      {held.length > 0 && (
        <ul data-trends-withheld="" className="mt-2 space-y-1 text-[11px] text-muted-foreground">
          {held.map(({ week, sentence }) => (
            <li key={week}>{t("hiringTrends.heldWeek", { span: weekSpan(week), reason: sentence })}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
