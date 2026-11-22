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
import { TrendingUp, ShieldCheck, CalendarDays, ArrowUpRight, ArrowDownRight, Minus } from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { supabase } from "@/integrations/supabase/client";
import { isBoardCategory } from "@/lib/job-board-categories";
import { WeeklyBars } from "@/components/DataViz";
import { HowWeMeasure } from "@/components/HowWeMeasure";
import { closureVerdict, heldClosureSentence, remoteShareOf, weekInsideFence, type ClosureRecord } from "@/lib/hiring-trends-trust";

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
   *  days back, the same on every row. Absent on a row written before it. */
  window_end?: string | null;
}

const DAY_MS = 86_400_000;
const utcDay = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * THE TWO WEEKS THE FIELD TABLE COMPARES, OR NULL (DS-1.29).
 *
 * The field rows used to end both windows at the moment they were computed,
 * so the later week was still being admitted while the earlier one was
 * finished, and the change read lower at 02:05Z than at 15:30Z of the same
 * day. The rows now end both at a settled edge and say where (window_end).
 * The table prints its change only when every row names the same edge; a row
 * from before (no window_end) or a set that disagrees is the old, unsettled
 * comparison, and its change is withheld. The labels are UTC calendar days:
 * the later week runs from seven days before the edge to the day before it.
 */
export function fieldWeeks(cats: readonly CatTrend[]): { last: string; prior: string; edge: string } | null {
  if (cats.length === 0) return null;
  const edges = new Set(cats.map((c) => (typeof c.window_end === "string" ? Date.parse(c.window_end) : NaN)));
  if (edges.size !== 1) return null;
  const e = [...edges][0];
  if (!Number.isFinite(e)) return null;
  return {
    last: `${utcDay(e - 7 * DAY_MS)} – ${utcDay(e - DAY_MS)}`,
    prior: `${utcDay(e - 14 * DAY_MS)} – ${utcDay(e - 8 * DAY_MS)}`,
    edge: new Date(e).toISOString(),
  };
}

const rpc = (fn: string, args?: Record<string, unknown>) =>
  (supabase as unknown as { rpc: (f: string, a?: Record<string, unknown>) => Promise<{ data: unknown }> }).rpc(fn, args);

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
  marketing: "Marketing & Comms", sales: "Sales & Partnerships", customer: "Customer Success & Support",
  finance: "Finance & Accounting", legal: "Legal & Compliance", people_hr: "People & Recruiting",
  operations: "Operations & Logistics", healthcare: "Healthcare & Clinical", science: "Science & Research",
  education: "Education", hospitality_retail: "Hospitality & Retail", security: "Security & Trust",
  admin: "Administrative", other: "Other",
};

export default function HiringTrends() {
  const [weeks, setWeeks] = useState<WeekRow[]>([]);
  const [cats, setCats] = useState<CatTrend[]>([]);
  // The 90-day closure record the week is judged against, read from the SAME
  // cache row as the weeks so the two can never come from different hours.
  const [ghost, setGhost] = useState<ClosureRecord | null>(null);
  /** The cache row's stamp and the parts it carried; null for a live read. */
  const [stamp, setStamp] = useState<{ at: string; carried: string[] } | null>(null);

  useEffect(() => {
    (async () => {
      try {
        // Fast path: the hourly stats cache (the live aggregates are ~11s and
        // ~4s). Falls through to the live RPCs if the cache row isn't there.
        const { data: cacheRaw } = await Promise.resolve(rpc("get_stats_cache")).catch(() => ({ data: null }));
        const cache = (cacheRaw && typeof cacheRaw === "object" && !Array.isArray(cacheRaw)) ? (cacheRaw as Record<string, unknown>) : null;
        const g = cache?.ghost_stats;
        if (g && typeof g === "object" && !Array.isArray(g)) setGhost(g as ClosureRecord);
        if (cache && Array.isArray(cache.hiring_trends) && (cache.hiring_trends as unknown[]).length > 0) {
          // A week whose Monday was past the 30-day fence when the cache was
          // computed has lost its aged-out postings; it is not drawn.
          setWeeks((cache.hiring_trends as WeekRow[]).filter((w) => weekInsideFence(w.week_start, cache.computed_at)));
          if (Array.isArray(cache.trending_categories)) setCats(cache.trending_categories as CatTrend[]);
          setStamp(trendsStamp(cache));
          return;
        }
        const [w, c] = await Promise.all([rpc("get_hiring_trends"), rpc("get_trending_categories")]);
        let wrows = Array.isArray(w.data) ? (w.data as WeekRow[]) : [];
        if (wrows.length === 0) {
          // Cold-cache RPCs can time out once and succeed warm — one spaced retry.
          await new Promise((r) => setTimeout(r, 1500));
          const w2 = await rpc("get_hiring_trends");
          wrows = Array.isArray(w2.data) ? (w2.data as WeekRow[]) : [];
        }
        setWeeks(wrows);
        if (Array.isArray(c.data)) setCats(c.data as CatTrend[]);
      } catch {
        /* RPCs not deployed yet — page still renders its explainer */
      }
    })();
  }, []);

  // The last row is the current, partial week — label it honestly.
  const complete = weeks.slice(0, -1);
  const current = weeks.length > 0 ? weeks[weeks.length - 1] : null;
  const lastFull = complete.length > 0 ? complete[complete.length - 1] : null;
  const prevFull = complete.length > 1 ? complete[complete.length - 2] : null;
  // Week-over-week ratios need BOTH weeks fully observed. Postings that
  // predate our tracking are excluded from counts (that's the honesty guard),
  // so a week we only partially observed has a structurally low count and any
  // ratio against it ("+19,000%") would be a lie of framing. Proxy for "prevFull
  // was fully observed": the week before it already had counted postings.
  const beforePrev = complete.length > 2 ? complete[complete.length - 3] : null;
  const wowMature = !!beforePrev && beforePrev.new_postings > 0;
  const wow = wowMature && lastFull && prevFull && prevFull.new_postings > 0
    ? Math.round((100 * (lastFull.new_postings - prevFull.new_postings)) / prevFull.new_postings)
    : null;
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
  const weekLabel = (iso: string) =>
    new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

  return (
    <div className="min-h-screen bg-background">
      <SEO
        title="Weekly Hiring Trends — how many jobs were really posted this week?"
        description="Live weekly hiring data from companies' official job boards: new postings per week, which fields are hiring, entry-level and remote counts, and how many postings came down — no estimates, no surveys."
        path="/hiring-trends"
        preferBakedHead
      />
      <Header />
      <main className="max-w-4xl mx-auto px-4 py-10">
        <div className="flex items-center gap-2 mb-2">
          <TrendingUp className="w-6 h-6 text-primary" />
          <h1 className="text-3xl md:text-4xl font-bold">Weekly Hiring Trends</h1>
        </div>
        <p className="text-muted-foreground mb-1">
          Is hiring up or down this week? This page answers with counted postings, not vibes: every new role companies
          dated this week on their own boards, which fields they're in, and how many postings came down. A posting coming
          down is never called a hire: a hire, a withdrawal, a cancelled requisition and a retitle look the same from a feed.
        </p>
        <p className="text-xs text-muted-foreground mb-8">
          Counted from companies' <b>official</b> job boards only, using each posting's own stated date. Postings from
          companies newly added to our catalog are excluded from weekly counts, so growth in our coverage never shows up
          as a fake hiring spike.
        </p>
        {stamp && (
          <p data-trends-as-of className="text-[11px] text-muted-foreground -mt-6 mb-8">
            Figures as of {new Date(stamp.at).toLocaleString("en-US")}
            {stamp.carried.length > 0
              ? ` — carried forward: the latest hourly recomputation could not finish ${stamp.carried.map((k) => TRENDS_PART_WORDS[k]).join(", ")}, so those are from an earlier run, no newer than this.`
              : "."}
          </p>
        )}

        {/* Week-over-week headline */}
        {lastFull && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-2xl font-bold text-foreground">{fmt(lastFull.new_postings)}</div>
              <div className="text-[11px] text-muted-foreground mt-0.5">new roles posted last week (w/o {weekLabel(lastFull.week_start)})</div>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <div className={`text-2xl font-bold inline-flex items-center gap-1 ${wow == null ? "text-foreground" : wow > 0 ? "text-success" : wow < 0 ? "text-destructive" : "text-foreground"}`}>
                {wow == null ? "—" : (
                  <>
                    {wow > 0 ? <ArrowUpRight className="w-5 h-5" /> : wow < 0 ? <ArrowDownRight className="w-5 h-5" /> : <Minus className="w-5 h-5" />}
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
              <div className="text-[11px] text-muted-foreground mt-0.5">of last week's new roles still on the board state remote</div>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-2xl font-bold text-foreground">
                {lastClosure?.state === "published" ? fmt(lastClosure.closed) : "—"}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">takedowns logged last week</div>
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
            <WeeklyBars
              seriesA="New postings"
              seriesB="Taken down"
              data={weeks.map((w, i) => {
                // A held week passes no bar at all, rather than a bar of the
                // number that was refused.
                const v = closureVerdict(w, ghost);
                return {
                  label: `${weekLabel(w.week_start)}${i === weeks.length - 1 ? " (so far)" : ""}`,
                  a: w.new_postings,
                  b: v.state === "published" ? v.closed : undefined,
                  aDetail: `${fmt(w.new_postings)} new${w.entry_new > 0 ? ` (${fmt(w.entry_new)} entry-level)` : ""}`,
                  bDetail: v.state === "published" ? `${fmt(v.closed)} taken down` : "takedowns withheld",
                  muted: i === weeks.length - 1,
                };
              })}
            />
            <p className="text-[11px] text-muted-foreground mt-3">
              {current ? "The newest week is partial — it fills in as companies post." : ""} Counts include only postings
              whose companies date them themselves; boards we added mid-window are excluded from that window. A week with no
              takedown bar is withheld: its flagged records outnumbered the ones we could vouch for, or it read at more than
              twice the average week of our own 90-day closure record.
            </p>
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
                const delta = deltasMature && c.prior7 >= 20 ? Math.round((100 * (c.last7 - c.prior7)) / c.prior7) : null;
                return (
                  <Link
                    key={c.category}
                    to={isBoardCategory(c.category) ? `/jobs?category=${c.category}` : "/jobs"}
                    className={`flex items-center gap-3 px-4 py-2.5 hover:bg-muted/40 transition-colors ${i > 0 ? "border-t border-border/60" : ""}`}
                  >
                    <span className="text-xs text-muted-foreground w-5 shrink-0">{i + 1}</span>
                    <span className="flex-1 text-sm font-medium text-foreground truncate">{CAT_LABELS[c.category] ?? c.category}</span>
                    <span className="text-[11px] text-foreground font-semibold shrink-0">{fmt(c.last7)} new / 7d</span>
                    <span className={`text-[11px] font-semibold shrink-0 w-20 text-right ${delta == null ? "text-muted-foreground" : delta > 0 ? "text-success" : delta < 0 ? "text-destructive" : "text-muted-foreground"}`}>
                      {delta == null ? "—" : `${delta > 0 ? "+" : ""}${delta}%`}
                    </span>
                  </Link>
                );
              })}
            </div>
            {settledWeeks ? (
              <p data-field-weeks={settledWeeks.edge} className="text-[11px] text-muted-foreground mt-2">
                New postings dated {settledWeeks.last} vs {settledWeeks.prior} (UTC), per field (minimum 20 in the later
                week). Both weeks end three days back: a posting can take up to three days to reach us, so a more recent
                week would still be filling in.
              </p>
            ) : (
              <p data-field-weeks="" className="text-[11px] text-muted-foreground mt-2">
                New postings in the last 7 days, per field (minimum 20). The change against the week before is withheld
                until the figures are recomputed over two finished weeks.
              </p>
            )}
          </div>
        )}

        {weeks.length === 0 && cats.length === 0 && (
          <div className="rounded-2xl border border-border bg-card p-5 mb-8">
            <p className="text-sm text-muted-foreground">
              Trend data is computed live from the board and accrues from when we started tracking each company. If this
              page looks empty, the data is still loading — or still accruing. We'd rather show nothing than a made-up chart.
            </p>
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
            { term: "New postings per week", method: "Counted by each posting's own stated post date — never by when we first saw it. A posting only counts if we observed it within 3 days of its stated date, so adding new companies to our catalog can never show up as a fake hiring spike. A posting counts once, however many times it came down and came back." },
            { term: "Taken down", method: "A posting whose feed stopped serving it, confirmed on a later pass, dated by the day we confirmed it gone — not by the company's post date. Same-title re-listings, batches our collector flagged as possible read failures of its own, and a large board's first-pass backlog are excluded. A week is withheld when its flagged records outnumber the ones we can vouch for, or when it reads at more than twice the average week of our 90-day closure record — that record's takedowns divided by the weeks it covers (90 days, or fewer while the record is younger). A posting coming down is never called a hire." },
            { term: "The current week", method: "Shown dimmed and marked '(so far)' — it fills in as companies post. We'd rather show a partial week honestly than extrapolate one." },
          ]}
        />
      </main>
      <Footer />
    </div>
  );
}
