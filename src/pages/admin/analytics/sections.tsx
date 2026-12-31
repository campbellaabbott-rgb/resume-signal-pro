/**
 * THE DASHBOARD'S VIEWS. Each reads the one "all" answer it is handed (or
 * asks the edge function for its own: Live, Funnels, Members, Raw events,
 * the rollup check), and each card shows loading, empty ("nothing recorded"),
 * no data (the server sent nothing) and failed (the server's message for that
 * part) in looks that never resemble each other. Every number names its
 * definition (insights.ts DEFINITIONS, docs/user-analytics-definitions.md) and
 * every card whose basis differs from the page's (UTC days, every caller, no
 * filters, all time, robots included) says so on the card. Daily, hourly and
 * per-minute series are laid on every bucket of the range (series.ts), so a
 * quiet day is an explicit 0.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis,
} from "recharts";
import { ago, fmt, isUnknownView, num, obj, partOf, pct, per, rows, span, timeIn, type Invoke, type Query, type Row } from "./api";
import { calloutsOf, delta, kpisOf, type Kpi, type Previous } from "./insights";
import { fillBuckets, fillDays, sum } from "./series";
import { CaptureHealth } from "./capture";
import { OutcomesCheck } from "./outcomes";
import { GetFound, GetFoundWeek, getFoundQuery, getFoundWeekQuery, type GetFoundWindow } from "./getfound";
import { classLabel, jobsNowHref, missSplit, searchSplit } from "./searches";
import {
  BarList, BasisChips, CHART, ChartOrTable, DataTable, DeltaBadge, Empty, Failed, Loading, Panel, Spark, StatValue, States, Unavailable, cellText, useDrill, type Column, type Patch,
} from "./ui";

export interface SectionProps {
  all: Row | null;
  loading: boolean;
  error: string | null;
  at: Date | null;
  q: Query;
  invoke: Invoke;
  reload: () => void;
  compare: boolean;
  /** The owner's zone, the range's calendar days in it, and the UTC days it touches. */
  tz: string;
  days: string[];
  utc: string[];
  now: () => number;
  /** The like-for-like comparison period's overview and existing parts. */
  prev?: Previous;
  /** "u:<uuid>" or "v:<uuid>": the person whose timeline is open (from the address). */
  who?: string | null;
}

/** Basis chips: what a card counts on when it is not the page's own basis. */
export const BASIS = {
  utc: "UTC days",
  unfiltered: "filters don't apply",
  allCallers: "every caller: site, API, MCP, our own checks",
  people: "people only: site, MCP, API",
  allTime: "all time",
  robots: "robots included",
  noRobots: "robots excluded",
  last30: "last 30 min",
} as const;

const partError = (all: Row | null, key: string): string | null => {
  const e = obj(all?.errors)[key];
  return e ? String(e) : null;
};

const shortDay = (d: unknown) => String(d ?? "").slice(5, 10);
const tip = { background: "hsl(var(--popover))", border: `1px solid ${CHART.grid}`, fontSize: 12, color: "hsl(var(--popover-foreground))" };

/** Drill patches: a route or a term opens the drill panel; a source, country or device becomes a filter. */
export const drillTo = {
  route: (v: unknown): Patch | null => (v && v !== "(none)" ? { drill: `route:${String(v)}` } : null),
  term: (v: unknown): Patch | null => (v && String(v).trim() ? { drill: `term:${String(v)}` } : null),
  filter: (k: "source" | "country" | "device", v: unknown): Patch | null =>
    v && v !== "(none)" && /^[A-Za-z_-]{1,16}$/.test(String(v)) ? { [k]: String(v) } : null,
  who: (r: Row): Patch | null => (r.user_id ? { who: `u:${String(r.user_id)}`, s: "members" } : r.visitor_id ? { who: `v:${String(r.visitor_id)}`, s: "members" } : null),
};

function Series({ data, keys, height = 220, xKey = "day" }: { data: Row[]; keys: Array<[string, string, string]>; height?: number; xKey?: string }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
        <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey={xKey} tickFormatter={shortDay} tick={{ fontSize: 11, fill: CHART.muted }} minTickGap={16} />
        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: CHART.muted }} />
        <RTooltip contentStyle={tip} />
        {keys.map(([k, label, color]) => (
          <Area key={k} type="linear" dataKey={k} name={label} stroke={color} fill={color} fillOpacity={0.12} strokeWidth={1.5} isAnimationActive={false} />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** A small tile: label, a value in its true state, an optional line below. */
function Tile({ label, value, state, error, loading, sub, def, data, digits }: {
  label: string; value: number | null | undefined; state: "ok" | "failed" | "absent"; error?: string; loading?: boolean; sub?: React.ReactNode; def?: string; data?: Record<string, string>; digits?: number;
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-3 min-w-0" title={def} {...data}>
      <span className="text-xs text-muted-foreground block truncate">{label}</span>
      <div className="mt-0.5"><StatValue value={value} state={state} error={error} loading={loading} digits={digits} className="text-xl" /></div>
      {sub && state === "ok" && !loading ? <span className="text-xs text-muted-foreground block">{sub}</span> : null}
    </div>
  );
}

/** A request of the page's own that may not exist on the server yet. */
export function useView(invoke: Invoke, view: string, q: Query, args: Record<string, unknown>, enabled = true) {
  const [s, setS] = useState<{ state: "loading" | "ok" | "failed" | "unavailable" | "idle"; data: unknown; error: string | null }>({ state: enabled ? "loading" : "idle", data: null, error: null });
  const key = JSON.stringify(args);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    setS((x) => ({ ...x, state: "loading", error: null }));
    invoke(view, q, args).then(
      (d) => { if (live) setS({ state: "ok", data: d, error: null }); },
      (e) => { if (live) setS({ state: isUnknownView(e) ? "unavailable" : "failed", data: null, error: e instanceof Error ? e.message : String(e) }); },
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoke, view, q, key, enabled, tick]);
  return { ...s, reload: () => setTick((t) => t + 1) };
}

/**
 * A card for a view another builder is adding. Until the server offers it,
 * the card says "not available yet"; once it does, its rows show as a table
 * (an array) or as one table per array inside an object.
 */
export function FutureView({ view, title, definition, q, invoke, args = {} }: { view: string; title: string; definition: string; q: Query; invoke: Invoke; args?: Record<string, unknown> }) {
  const v = useView(invoke, view, q, args);
  const data = v.data;
  const tables: Array<[string, Row[]]> = Array.isArray(data) ? [[view, rows(data)]] : Object.entries(obj(data)).filter(([, x]) => Array.isArray(x)).map(([k, x]) => [`${view}_${k}`, rows(x)]);
  const scalars = Array.isArray(data) ? [] : Object.entries(obj(data)).filter(([, x]) => typeof x === "number");
  return (
    <Panel title={title} definition={definition} id={`future-${view}`}>
      {v.state === "loading" ? <Loading rows={2} /> : v.state === "unavailable" ? <Unavailable view={view} /> : v.state === "failed" ? <Failed error={v.error ?? ""} onRetry={v.reload} /> : (
        <div className="space-y-3">
          {scalars.length ? (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {scalars.map(([k, x]) => <Tile key={k} label={k.replace(/_/g, " ")} value={num(x)} state="ok" />)}
            </div>
          ) : null}
          {tables.map(([name, t]) => t.length ? (
            <DataTable key={name} name={name} data={t} columns={Object.keys(t[0]).map((k) => ({ key: k, label: k.replace(/_/g, " "), numeric: typeof t[0][k] === "number" }))} />
          ) : <Empty key={name} />)}
          {!scalars.length && !tables.length ? <Empty /> : null}
        </div>
      )}
    </Panel>
  );
}

// ── Overview ────────────────────────────────────────────────────────────────
function KpiTile({ k, loading, compare, tz }: { k: Kpi | null; loading: boolean; compare: boolean; tz: string }) {
  if (!k || loading) {
    return <div className="rounded-xl border border-border bg-card p-3"><Loading rows={3} /></div>;
  }
  const d = delta(k.value, k.previous);
  // R6-02: a series counted in another zone than the page's says whose days they are.
  const otherZone = k.seriesBasis === "zone" && k.seriesZone && k.seriesZone !== tz ? k.seriesZone : null;
  const chips = [!k.filtered ? BASIS.unfiltered : null, k.scope === "all time" ? BASIS.allTime : null, k.seriesBasis === "utc" && k.series.length ? BASIS.utc : null,
    otherZone && k.series.length ? `${otherZone} days` : null].filter(Boolean) as string[];
  return (
    <div className="rounded-xl border border-border bg-card p-3 min-w-0 flex flex-col" data-kpi={k.key} data-kpi-state={k.state}>
      <div className="flex items-center justify-between gap-1">
        <span className="text-xs text-muted-foreground truncate">{k.label}</span>
        <span className="sr-only">{k.definition}</span>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-2 mt-1 min-h-8">
        <StatValue value={k.value} state={k.state} error={k.error} />
        {compare && k.state === "ok" ? (
          k.compare === "ok" ? (
            <span className="inline-flex items-baseline gap-1">
              <DeltaBadge value={d} good={k.good} />
              {k.previous !== null ? <span className="text-xs text-muted-foreground tabular-nums" data-kpi-previous>vs {fmt(k.previous)}</span> : null}
            </span>
          ) : k.compare === "failed" ? (
            <span className="text-xs text-destructive" title={k.compareError} data-compare="failed">compare failed</span>
          ) : k.compare === "n/a" ? null : k.compare === "absent" ? <span className="text-xs text-muted-foreground">no earlier data</span> : null
        ) : null}
      </div>
      {k.state === "ok" ? <Spark values={k.series} label={`${k.label} per day${k.seriesBasis === "utc" ? " (UTC)" : ` (${otherZone ?? tz})`}`} /> : <div className="h-8" aria-hidden />}
      <div className="mt-auto pt-1 flex flex-wrap items-center gap-1">
        <BasisChips basis={chips} />
        <details className="w-full">
          <summary className="text-xs text-muted-foreground cursor-pointer">Definition</summary>
          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{k.definition}</p>
        </details>
      </div>
    </div>
  );
}

/** Keys of a day row whose days add up to the range's total (distinct counts do not). */
export const ADDITIVE: Array<[string, string]> = [["events", "events"], ["page_views", "page_views"], ["searches", "searches"], ["fits", "fits"], ["saves", "saves"], ["applies", "applies"], ["errors", "errors"]];

/** Each additive key: the days' sum against the range total the server sent. */
export function dayTotalsCheck(overview: Row, filled: Row[]): Array<{ key: string; days: number; total: number; equal: boolean }> {
  return ADDITIVE.filter(([, t]) => overview[t] !== undefined).map(([k, t]) => {
    const days = sum(filled, k), total = num(overview[t]);
    return { key: k, days, total, equal: days === total };
  });
}

export function Overview({ all, loading, error, at, reload, compare, prev, days, utc, tz, q, invoke }: SectionProps) {
  const kpis = useMemo(() => (all ? kpisOf(all, prev, { zone: days, utc, tz, range: { from: q.from, to: q.to } }) : []), [all, prev, days, utc, tz, q.from, q.to]);
  const callouts = useMemo(() => (all ? calloutsOf(all, prev) : []), [all, prev]);
  const ov = partOf(all, "overview");
  const o = obj(all?.overview);
  const filled = useMemo(() => fillDays(rows(o.daily), days, ["actors", "members", "page_views", "searches", "fits", "saves", "applies", "errors", "events"]), [o.daily, days]);
  const check = ov.state === "ok" ? dayTotalsCheck(o, filled.rows) : [];
  const mismatch = check.filter((c) => !c.equal);
  if (error) return <Failed error={error} onRetry={reload} />;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-7 gap-3" data-kpis>
        {(loading ? Array.from({ length: 13 }, () => null) : kpis).map((k, i) => <KpiTile key={k?.key ?? i} k={k} loading={loading} compare={compare} tz={tz} />)}
      </div>
      <Panel title="What changed" definition="Written from the numbers above and below, no AI: a KPI moving 20% or more (and by at least 5) against the comparison period, searches that found nothing, the biggest funnel drop, top source and country, the most frequent error, rage clicks and silent sources." at={at}>
        <States loading={loading} empty={callouts.length === 0} emptyText="Nothing stands out against the previous period.">
          <ul className="space-y-1.5" data-callouts>
            {callouts.map((c, i) => (
              <li key={i} className="flex gap-2 text-sm text-foreground">
                <span className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${c.tone === "good" ? "bg-success" : c.tone === "bad" ? "bg-destructive" : "bg-primary"}`} aria-hidden />
                <span><span className="sr-only">{c.tone}: </span>{c.text}</span>
              </li>
            ))}
          </ul>
        </States>
      </Panel>
      <Panel title="Every day" definition={`Per calendar day in ${tz} (midnight to midnight): distinct people, searches, Check fits, saves and apply clicks, from analytics_events. A day with nothing recorded shows 0. Distinct people per day do not add up to the range's Visitors: one person on three days is three day-visits and one visitor.`} at={at}>
        <States loading={loading} error={ov.state === "failed" ? ov.error : null} empty={ov.state !== "ok"} emptyText="The server sent no daily rows.">
          <ChartOrTable
            label="Every day"
            chart={<Series data={filled.rows} keys={[["actors", "Visitors", CHART.primary], ["searches", "Searches", CHART.success], ["applies", "Apply clicks", CHART.warning]]} />}
            table={<DataTable name="daily" data={filled.rows} columns={[{ key: "day", label: "Day" }, ...["actors", "members", "page_views", "searches", "fits", "saves", "applies", "errors", "events"].map((k) => ({ key: k, label: k.replace("_", " "), numeric: true }))]} />}
          />
          <p className="mt-2 text-xs text-muted-foreground" data-day-check={mismatch.length ? "differ" : "equal"}>
            {mismatch.length
              ? <span className="text-destructive">Days do not add up to the range total: {mismatch.map((m) => `${m.key} ${fmt(m.days)} by day against ${fmt(m.total)}`).join("; ")}.</span>
              : <>The {fmt(days.length)} days add up to the range totals ({check.map((c) => `${c.key.replace("_", " ")} ${fmt(c.total)}`).join(", ")}).</>}
            {filled.outside ? <span className="text-destructive"> {fmt(filled.outside)} day row(s) from the server fall outside the range’s days.</span> : null}
          </p>
        </States>
      </Panel>
      <Sessions all={all} loading={loading} at={at} tz={tz} />
      <ExistingSummary all={all} loading={loading} at={at} utc={utc} days={days} tz={tz} />
    </div>
  );
}

const BUCKET_ORDER = ["under 1s", "1-10s", "10-30s", "30-60s", "1-3m", "3-10m", "10-30m", "30m+"];

/**
 * Visits (the v2 sessions reader): one row per visit with an in-scope event.
 * Bounce rate is over visits with a page view; a visit's source, device and
 * country are its first event's.
 */
export function Sessions({ all, loading, at, tz }: { all: Row | null; loading: boolean; at: Date | null; tz: string }) {
  const p = partOf(all, "sessions");
  const s = p.state === "ok" ? obj(p.data) : {};
  const dist = obj(s.distribution);
  const buckets = BUCKET_ORDER.map((b) => ({ bucket: b, sessions: num(rows(dist.buckets).find((r) => r.bucket === b)?.sessions) }));
  const st = p.state;
  const error = p.state === "failed" ? p.error : undefined;
  return (
    <Panel id="sessions" title="Visits: length, pages per visit, bounce" at={at}
      definition={`One row per visit (session id) with an event in the range and filters. Length: first to last event of the visit. Bounce: one page view and nothing done but passive events (timers, the tab, measurements); the rate is over visits that opened a page. A visit's source, device and country are its first event's. Times in ${tz}.`}>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3" data-sessions-tiles>
        <Tile label="Visits" value={st === "ok" ? num(s.sessions) : null} state={st} error={error} loading={loading} data={{ "data-sessions": "sessions" }}
          sub={st === "ok" ? `${fmt(s.with_page_view)} opened a page` : undefined} />
        <Tile label="Bounce rate" value={st === "ok" && s.bounce_rate !== null && s.bounce_rate !== undefined ? num(s.bounce_rate) * 100 : null} digits={1}
          state={st === "ok" && (s.bounce_rate === null || s.bounce_rate === undefined) ? "absent" : st} error={error} loading={loading} data={{ "data-sessions": "bounce_rate" }}
          sub={st === "ok" ? `% · ${fmt(s.bounces)} of ${fmt(s.with_page_view)} visits with a page` : undefined} />
        <Tile label="Median length" value={st === "ok" && dist.median_s !== null && dist.median_s !== undefined ? num(dist.median_s) : null} digits={1}
          state={st === "ok" && (dist.median_s === null || dist.median_s === undefined) ? "absent" : st} error={error} loading={loading} data={{ "data-sessions": "median_s" }}
          sub={st === "ok" ? `seconds · 90th pct ${dist.p90_s === null || dist.p90_s === undefined ? "—" : fmt(dist.p90_s, 1)} s` : undefined} />
        <Tile label="Events per visit (median)" value={st === "ok" && dist.events_per_session_median !== null && dist.events_per_session_median !== undefined ? num(dist.events_per_session_median) : null} digits={1}
          state={st === "ok" && (dist.events_per_session_median === null || dist.events_per_session_median === undefined) ? "absent" : st} error={error} loading={loading} data={{ "data-sessions": "events_median" }} />
      </div>
      <States loading={loading} error={error ?? null} empty={st !== "ok" || num(s.sessions) === 0} emptyText={st === "ok" ? "No visit in this range." : "The server sent no visits (its sessions view may not be applied yet)."}>
        <div className="grid lg:grid-cols-3 gap-4">
          <div className="min-w-0">
            <h4 className="text-xs font-semibold text-foreground mb-1">How long visits lasted</h4>
            <BarList name="session_buckets" data={buckets} labelKey="bucket" valueKey="sessions" max={8} total={num(s.sessions)} />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-semibold text-foreground mb-1">By source (first event)</h4>
            <DataTable name="sessions_by_source" data={rows(s.by_source)} filterable={false} limit={10} columns={[
              { key: "key", label: "Source", drill: (r) => drillTo.filter("source", r.key) }, { key: "sessions", label: "Visits", numeric: true },
              { key: "bounces", label: "Bounced", numeric: true }, { key: "median_s", label: "Median s", numeric: true, render: (r) => (r.median_s === null || r.median_s === undefined ? "—" : fmt(r.median_s, 1)) },
            ]} />
          </div>
          <div className="min-w-0">
            <h4 className="text-xs font-semibold text-foreground mb-1">By device (first event)</h4>
            <DataTable name="sessions_by_device" data={rows(s.by_device)} filterable={false} limit={10} columns={[
              { key: "key", label: "Device", drill: (r) => drillTo.filter("device", r.key) }, { key: "sessions", label: "Visits", numeric: true },
              { key: "bounces", label: "Bounced", numeric: true }, { key: "median_s", label: "Median s", numeric: true, render: (r) => (r.median_s === null || r.median_s === undefined ? "—" : fmt(r.median_s, 1)) },
            ]} />
          </div>
        </div>
        <div className="mt-4">
          <h4 className="text-xs font-semibold text-foreground mb-1">Latest visits</h4>
          <DataTable name="sessions_list" dense data={rows(s.list)} limit={25} columns={[
            { key: "started_at", label: "Started", render: (r) => timeIn(r.started_at, tz, false) },
            { key: "duration_s", label: "Length s", numeric: true, render: (r) => fmt(r.duration_s, 1) },
            { key: "pages", label: "Pages", numeric: true }, { key: "events", label: "Events", numeric: true },
            { key: "entry", label: "Entry", drill: (r) => drillTo.route(r.entry) }, { key: "exit", label: "Exit", drill: (r) => drillTo.route(r.exit) },
            { key: "bounced", label: "Bounced", render: (r) => (r.bounced ? "yes" : "") },
            { key: "source_class", label: "Source" }, { key: "device", label: "Device" }, { key: "country", label: "Country" },
            { key: "actor", label: "Who", render: (r) => String(r.user_id ? `member ${String(r.user_id).slice(0, 8)}` : r.visitor_id ? `visitor ${String(r.visitor_id).slice(0, 8)}` : "—"), drill: (r) => drillTo.who(r) },
          ]} />
        </div>
      </States>
    </Panel>
  );
}

/**
 * Sign-ups per day: v2's existing.sign_ups carries `tz` and counts the owner's
 * days (A-12); a v1 answer without `tz` counts UTC days. The chip and the
 * days laid under the sparkline follow what the server said.
 */
export function signUpDaysOf(signUps: Row, days: string[], utc: string[]): { days: Row[]; zone: string | null } {
  const zone = typeof signUps.tz === "string" ? signUps.tz : null;
  return { days: fillDays(rows(signUps.daily), zone ? days : utc, ["n"]).rows, zone };
}

function ExistingSummary({ all, loading, at, utc, days, tz }: { all: Row | null; loading: boolean; at: Date | null; utc: string[]; days: string[]; tz: string }) {
  const ex = obj(all?.existing);
  const err = partError(all, "existing");
  const signUps = signUpDaysOf(obj(ex.sign_ups), days, utc);
  // The server's owner days are New York's; another chosen zone is not what it counted.
  const signUpZoneMatches = signUps.zone === null || signUps.zone === tz;
  const signUpDays = signUps.days;
  return (
    <div className="grid md:grid-cols-2 gap-4">
      <Panel title="Funnel events (the /analytics view)" basis={[BASIS.unfiltered]} definition="ab_test_events: the funnel and A/B events the site has sent since before this dashboard, per test, variant and step. The classic view keeps every chart of /analytics." at={at}>
        <States loading={loading} error={err} empty={rows(ex.ab_events).length === 0}>
          <DataTable name="ab_events" data={rows(ex.ab_events)} columns={[{ key: "test_name", label: "Test" }, { key: "variant", label: "Variant" }, { key: "event_type", label: "Step" }, { key: "events", label: "Events", numeric: true }, { key: "visitors", label: "Visitors", numeric: true }]} limit={12} />
        </States>
      </Panel>
      <Panel title="Checkouts started" basis={[BASIS.unfiltered]} definition="checkout_starts: a Stripe checkout session opened, per product and the page it was opened from. Amount is the sum of the sessions' prices, not money received." at={at}>
        <States loading={loading} error={err} empty={rows(ex.checkout_starts).length === 0}>
          <DataTable name="checkout_starts" data={rows(ex.checkout_starts)} columns={[{ key: "product_type", label: "Product" }, { key: "origin_path", label: "From", drill: (r) => drillTo.route(r.origin_path) }, { key: "starts", label: "Starts", numeric: true }, { key: "visitors", label: "Visitors", numeric: true }, { key: "amount_cents", label: "Amount", numeric: true, render: (r) => `$${fmt(num(r.amount_cents) / 100, 2)}` }]} limit={8} />
        </States>
      </Panel>
      <Panel title="Tracker stages" basis={[BASIS.allTime, BASIS.unfiltered]} definition="user_applications: rows per status and members holding them, all time; 'Added in range' counts rows created in the range." at={at}>
        <States loading={loading} error={err} empty={rows(ex.tracker).length === 0}>
          <DataTable name="tracker" data={rows(ex.tracker)} columns={[{ key: "status", label: "Stage" }, { key: "rows", label: "Rows", numeric: true }, { key: "members", label: "Members", numeric: true }, { key: "added_in_range", label: "Added in range", numeric: true }]} filterable={false} />
        </States>
      </Panel>
      <Panel title="Saved searches and job alerts" basis={[BASIS.allTime, BASIS.unfiltered]} definition="user_job_searches (saved searches) and job_alerts (email alerts by status), all time and created in the range." at={at}>
        <States loading={loading} error={err} empty={!ex.saved_searches && rows(ex.email_alerts).length === 0}>
          {ex.saved_searches ? (
            <p className="text-xs text-muted-foreground mb-2" data-saved-searches>Saved searches: <span className="text-foreground tabular-nums">{fmt(obj(ex.saved_searches).total)}</span> by {fmt(obj(ex.saved_searches).members)} members, {fmt(obj(ex.saved_searches).created)} created in the range.</p>
          ) : <p className="text-xs text-muted-foreground mb-2">Saved searches: no data.</p>}
          <DataTable name="email_alerts" data={rows(ex.email_alerts)} columns={[{ key: "status", label: "Alert status" }, { key: "alerts", label: "Alerts", numeric: true }, { key: "created_in_range", label: "Created in range", numeric: true }]} filterable={false} />
        </States>
      </Panel>
      <Panel title="Scans" basis={[BASIS.unfiltered]} definition="scan_metrics: résumé scans per type and status (heartbeats left out), with average time and score." at={at}>
        <States loading={loading} error={err} empty={rows(ex.scans).length === 0}>
          <DataTable name="scans" data={rows(ex.scans)} columns={[{ key: "scan_type", label: "Type" }, { key: "status", label: "Status" }, { key: "scans", label: "Scans", numeric: true }, { key: "visitors", label: "Visitors", numeric: true }, { key: "avg_ms", label: "Avg ms", numeric: true }, { key: "avg_score", label: "Avg score", numeric: true }]} limit={10} />
        </States>
      </Panel>
      <Panel title="Sign-ups" basis={[BASIS.unfiltered, signUps.zone ? `${signUps.zone} days` : BASIS.utc]} definition={`auth.users: accounts created in the range, and all accounts. The sparkline is per calendar day in ${signUps.zone ?? "UTC"}${signUps.zone && !signUpZoneMatches ? ` (the server's zone, not the ${tz} chosen above)` : ""}.`} at={at}>
        <States loading={loading} error={err} empty={!ex.sign_ups}>
          <p className="text-sm text-foreground" data-sign-ups><span className="text-2xl font-semibold tabular-nums">{fmt(obj(ex.sign_ups).in_range)}</span> in range · {fmt(obj(ex.sign_ups).total)} accounts in all</p>
          <Spark values={signUpDays.map((d) => num(d.n))} label={`Sign-ups per day (${signUps.zone ?? "UTC"})`} />
          {!signUpZoneMatches ? <p className="text-xs text-muted-foreground mt-1" data-sign-up-zone>Days are {signUps.zone}'s, the server's zone for sign-ups.</p> : null}
        </States>
      </Panel>
    </div>
  );
}

// ── Live ────────────────────────────────────────────────────────────────────
export const LIVE_REFRESH_MS = 15_000;
export const LIVE_MINUTES = 30;

export function Live({ q, invoke, tz, now }: SectionProps) {
  const [data, setData] = useState<Row | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [at, setAt] = useState<Date | null>(null);
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(() => typeof document !== "undefined" && document.visibilityState === "hidden");
  const busy = useRef(false);
  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      setData(obj(await invoke("live", q, { minutes: LIVE_MINUTES })));
      setError(null);
      setAt(new Date(now()));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      busy.current = false;
    }
  }, [invoke, q, now]);
  useEffect(() => {
    const onVis = () => {
      const h = document.visibilityState === "hidden";
      setHidden(h);
      if (!h && !paused) void load();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [load, paused]);
  useEffect(() => {
    void load();
    if (paused || hidden) return;
    const id = setInterval(() => { if (document.visibilityState === "visible") void load(); }, LIVE_REFRESH_MS);
    return () => clearInterval(id);
  }, [load, paused, hidden]);
  const end = at ? at.getTime() : now();
  const perMinute = useMemo(() => fillBuckets(rows(data?.per_minute), "minute", end - LIVE_MINUTES * 60_000, end + 1, 60_000, ["n"]).rows, [data, end]);
  const status = paused ? "Paused" : hidden ? "Paused while this tab is hidden" : `Refreshing every ${LIVE_REFRESH_MS / 1000} s`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" data-live-status={paused ? "paused" : hidden ? "hidden" : "running"}>
        <span className={`h-2 w-2 rounded-full ${paused || hidden ? "bg-muted-foreground" : "bg-success animate-pulse"}`} aria-hidden />
        <span>{status}</span>
        {at ? <span>· updated {timeIn(at.getTime(), tz)}</span> : null}
        <button type="button" className="text-primary hover:underline" onClick={() => setPaused((p) => !p)} aria-pressed={paused}>{paused ? "Resume" : "Pause"}</button>
        <BasisChips basis={[BASIS.last30, BASIS.noRobots, BASIS.unfiltered]} />
      </div>
      <div className="grid grid-cols-3 gap-3">
        {[["People now", "actors"], ["Events", "events"], ["Robot events", "bots"]].map(([label, key]) => (
          <div key={key} className="rounded-xl border border-border bg-card p-3" data-live={key}>
            <span className="text-xs text-muted-foreground">{label} · last {LIVE_MINUTES} min</span>
            <div>{error && !data ? <StatValue value={null} state="failed" error={error} /> : <StatValue value={data ? (data[key] === undefined ? null : num(data[key])) : null} state={data ? (data[key] === undefined ? "absent" : "ok") : "ok"} loading={!data && !error} />}</div>
          </div>
        ))}
      </div>
      <Panel title="Every minute" definition={`Events per minute in the last ${LIVE_MINUTES} minutes, robots excluded; a minute with nothing is 0. The global filters do not apply to Live.`} at={at}>
        <States loading={!data && !error} error={error} empty={!data} onRetry={load} emptyText="Nobody in the last 30 minutes.">
          <ResponsiveContainer width="100%" height={140}>
            <BarChart data={perMinute} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
              <XAxis dataKey="minute" tickFormatter={(m) => timeIn(m, tz, false).replace(/^.*?, /, "").replace(/ [A-Z+\d:-]+$/, "")} tick={{ fontSize: 10, fill: CHART.muted }} minTickGap={20} />
              <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: CHART.muted }} />
              <RTooltip contentStyle={tip} labelFormatter={(m) => timeIn(m, tz, false)} />
              <Bar dataKey="n" name="Events" fill={CHART.primary} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
          <p className="text-xs text-muted-foreground mt-1" data-live-sum>{fmt(sum(perMinute, "n"))} events across the {LIVE_MINUTES} minutes shown.</p>
        </States>
      </Panel>
      <div className="grid lg:grid-cols-3 gap-4">
        <Panel title="Pages open now" at={at} definition="page_view events in the last 30 minutes, per route.">
          <States loading={!data && !error} error={error} empty={rows(data?.pages).length === 0}>
            <BarList data={rows(data?.pages)} labelKey="route" valueKey="n" name="Pages open now" drill={(r) => drillTo.route(r.route)} />
          </States>
        </Panel>
        <Panel title="As it happens" className="lg:col-span-2" at={at} definition="The newest events, robots excluded; choose a person for their timeline.">
          <States loading={!data && !error} error={error} empty={rows(data?.recent).length === 0}>
            <DataTable name="live" dense data={rows(data?.recent)} columns={[
              { key: "at", label: "When", render: (r) => timeIn(r.at, tz) },
              { key: "actor", label: "Who", render: (r) => String(r.actor ?? "").slice(0, 10), drill: (r) => actorPatch(r.actor) },
              { key: "name", label: "Event" }, { key: "route", label: "Page", drill: (r) => drillTo.route(r.route) }, { key: "element", label: "Element" },
              { key: "country", label: "Country", drill: (r) => drillTo.filter("country", r.country) }, { key: "device", label: "Device" },
            ]} limit={60} />
          </States>
        </Panel>
      </div>
    </div>
  );
}

/** analytics_actor ids are "u:<uuid>" or "v:<uuid>" — the same shape as the who= address key. */
export function actorPatch(actor: unknown): Patch | null {
  const a = String(actor ?? "");
  return /^[uv]:[0-9a-f-]{36}$/i.test(a) ? { who: a, s: "members" } : null;
}

// ── Searches ────────────────────────────────────────────────────────────────
/** "Jobs we have now": the board for these words, in a new tab (opening it is one more site search, the owner's). */
const jobsNowCol: Column = {
  key: "jobs_now", label: "Jobs we have now",
  render: (r) => {
    const h = jobsNowHref(r.q, r.location);
    return h ? <a href={h} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline" data-jobs-now={h}>open /jobs</a> : "—";
  },
};

export function Searches({ all, loading, at, reload, days }: SectionProps) {
  const part = partOf(all, "searches");
  const s = obj(all?.searches), site = obj(s.site), board = obj(s.board);
  const err = partError(all, "searches");
  const st = part.state === "ok" ? "ok" : part.state;
  const split = searchSplit(board);
  const terms = rows(site.terms).map((t) => ({ ...t, opens_per: num(t.searches) ? num(t.clicks) / num(t.searches) : 0, applies_per: num(t.searches) ? num(t.applies) / num(t.searches) : 0 }));
  const trend = fillDays(rows(board.trend), days, ["n", "zero"]).rows;
  const tileState = (v: unknown) => (st !== "ok" ? st : v === undefined || v === null ? "absent" : "ok") as "ok" | "failed" | "absent";
  const peopleBasis = split.scope === "all" ? [BASIS.allCallers, BASIS.unfiltered] : [BASIS.people, BASIS.unfiltered];
  const who = split.scope === "all" ? "every caller, our own checks included" : "people (the site, the MCP connector, the API)";
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Tile label="Searches on the site" def="Distinct searches (search ids) people ran on the site in the range; Load more on the same search is the same search. The Overview's Searches tile counts every board_search event, first page and Load more alike, so it can be higher." value={num(site.searches)} state={tileState(site.searches)} error={part.state === "failed" ? part.error : undefined} loading={loading} data={{ "data-search-tile": "searches" }} />
        <Tile label="…with a result opened" def="Searches (of the tile before) whose search id was followed by a result_click." value={num(site.with_click)} state={tileState(site.with_click)} error={err ?? undefined} loading={loading} sub={`${pct(site.with_click, site.searches)} of searches`} data={{ "data-search-tile": "with_click" }} />
        <Tile label="…with an apply click" def="Searches whose search id was followed by an apply_click." value={num(site.with_apply)} state={tileState(site.with_apply)} error={err ?? undefined} loading={loading} sub={`${pct(site.with_apply, site.searches)} of searches`} data={{ "data-search-tile": "with_apply" }} />
        <Tile label={split.scope === null ? "All board calls (every caller)" : split.scope === "all" ? "Board searches, every caller" : "Board searches by people"}
          def={`job_board_search_events: first-page searches the board answered for ${who}. Load more is not another search. Filters do not apply.`}
          value={num(board.total)} state={tileState(board.total)} error={err ?? undefined} loading={loading}
          sub={split.scope === null ? undefined : `site ${fmt(split.site)} · MCP ${fmt(split.mcp)} · API ${fmt(split.api)}`} data={{ "data-search-tile": "board_total" }} />
      </div>
      {!loading && st === "ok" ? (
        split.scope === null ? (
          <p className="text-xs text-warning" data-search-scope="every-caller">
            This server still counts every caller in the board's search numbers, our own checks included (migration 20261228100000 is not applied yet).
          </p>
        ) : (
          <div className="text-xs text-muted-foreground space-y-0.5" data-search-scope={split.scope}>
            {split.scope === "people" ? <p data-own-checks={split.ownChecks}>{fmt(split.ownChecks)} searches by our own checks, not counted.</p> : <p data-own-checks={split.ownChecks}>Every caller is counted here, our own checks ({fmt(split.ownChecks)} calls) included.</p>}
            {split.otherNotCounted > 0 ? <p data-other-not-counted={split.otherNotCounted}>{fmt(split.otherNotCounted)} more from saved-search digests and calls that named no caller, not counted.</p> : null}
            {!split.addsUp ? <p className="text-destructive" data-split-adds="no">The per-caller split does not add up to the totals the server sent: read the numbers here with care.</p> : null}
          </div>
        )
      ) : null}
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="What people search for" basis={peopleBasis} definition={`job_board_search_events by term, first pages only, ${who}; the site, MCP and API columns split the searches; median jobs is the median number of jobs those searches found. "Jobs we have now" opens the board for the term (that visit is itself one site search).`} at={at}>
          <States loading={loading} error={err} empty={rows(board.top_terms).length === 0} onRetry={reload}>
            <DataTable name="board_terms" data={rows(board.top_terms)} columns={[
              { key: "q", label: "Term", drill: (r) => drillTo.term(r.q) }, { key: "n", label: "Searches", numeric: true }, { key: "zero", label: "No results", numeric: true },
              { key: "site", label: "Site", numeric: true }, { key: "mcp", label: "MCP", numeric: true }, { key: "api", label: "API", numeric: true },
              { key: "supply", label: "Median jobs", numeric: true }, jobsNowCol,
            ]} limit={20} />
          </States>
        </Panel>
        <Panel title="Searches that found nothing" basis={peopleBasis} definition={`job_board_search_events whose first page had no result, ${who}: the demand we cannot answer yet. "Did you mean" is the board's suggestion for the words as the site recorded it (from round 3 on; MCP and API searches carry none).`} at={at}>
          <States loading={loading} error={err} empty={rows(board.zero_terms).length === 0} onRetry={reload}>
            <DataTable name="zero_result_terms" data={rows(board.zero_terms)} columns={[
              { key: "q", label: "Term", drill: (r) => drillTo.term(r.q) }, { key: "location", label: "Place" }, { key: "n", label: "Searches", numeric: true },
              { key: "did_you_mean", label: "Did you mean", render: (r) => (r.did_you_mean ? String(r.did_you_mean) : "—") }, jobsNowCol,
            ]} limit={20} />
          </States>
        </Panel>
        <Panel title="Who searched" basis={[BASIS.allCallers, BASIS.unfiltered]} definition="Every board call in the range by who made it. Counted: in the term lists above. Searches are first pages; calls include Load more. Our own checks are scan-heartbeat's hourly probe, the board's self-check and our verify probes (caller maintenance)." at={at}>
          <States loading={loading} error={err} empty={split.byClass.length === 0} onRetry={reload}>
            <DataTable name="search_callers" filterable={false} data={split.byClass} columns={[
              { key: "class", label: "Caller", render: (r) => classLabel(r.class) }, { key: "counted", label: "Counted", render: (r) => (r.counted === true ? "yes" : "no") },
              { key: "searches", label: "Searches", numeric: true }, { key: "zero", label: "No results", numeric: true }, { key: "calls", label: "Calls", numeric: true },
            ]} />
            <p className="text-xs text-muted-foreground mt-1" data-calls-total>{fmt(split.allCalls)} calls in all.</p>
          </States>
        </Panel>
        <Panel title="What our own checks searched (not counted)" basis={[BASIS.unfiltered]} definition="job_board_search_events with caller maintenance, by term: the probes, shown so a term like a deliberate typo is not read as demand." at={at}>
          <States loading={loading} error={err} empty={rows(board.own_check_terms).length === 0} emptyText="No search by our own checks in the range.">
            <DataTable name="own_check_terms" filterable={false} data={rows(board.own_check_terms)} columns={[{ key: "q", label: "Term" }, { key: "n", label: "Calls", numeric: true }, { key: "zero", label: "No results", numeric: true }]} limit={10} />
          </States>
        </Panel>
      </div>
      <Panel title="Search terms → opens, fits, saves, applies" definition="Per search term typed on the site: distinct searches, and the result opens, Check fits, saves and apply clicks that followed them (linked by search id). Opens and applies are counts of events, so one search can open several results: 'per search' is a ratio, not a share, and can pass 1. Choose a term for everything about it." at={at}>
        <States loading={loading} error={err} empty={terms.length === 0} onRetry={reload}>
          <DataTable name="search_terms" data={terms} columns={[
            { key: "q", label: "Term", render: (r) => (String(r.q ?? "") ? String(r.q) : "(no words: a place or a filter)"), drill: (r) => drillTo.term(r.q) },
            { key: "searches", label: "Searches", numeric: true }, { key: "zero", label: "No results", numeric: true },
            { key: "clicks", label: "Opens", numeric: true }, { key: "fits", label: "Check fits", numeric: true }, { key: "saves", label: "Saves", numeric: true },
            { key: "applies", label: "Applies", numeric: true }, { key: "opens_per", label: "Opens per search", numeric: true, render: (r) => per(r.clicks, r.searches) },
            { key: "applies_per", label: "Applies per search", numeric: true, render: (r) => per(r.applies, r.searches) },
          ]} />
        </States>
      </Panel>
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="Where a result was opened" definition="result_click events by their position in the list (1 = first result), positions 1 to 50." at={at}>
          <States loading={loading} error={err} empty={rows(site.positions).length === 0}>
            <ChartOrTable label="Result position" chart={
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={rows(site.positions).slice(0, 30)} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                  <XAxis dataKey="position" tick={{ fontSize: 10, fill: CHART.muted }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: CHART.muted }} />
                  <RTooltip contentStyle={tip} />
                  <Bar dataKey="clicks" name="Clicks" fill={CHART.primary} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            } table={<DataTable name="positions" data={rows(site.positions)} filterable={false} columns={[{ key: "position", label: "Position", numeric: true }, { key: "clicks", label: "Clicks", numeric: true }]} />} />
          </States>
        </Panel>
        <Panel title="Places and callers" basis={peopleBasis} definition={`job_board_search_events first pages by place searched, and by caller, ${who}.`} at={at}>
          <States loading={loading} error={err} empty={rows(board.places).length === 0 && rows(board.callers).length === 0}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <BarList data={rows(board.places)} labelKey="location" valueKey="n" name="Places" />
              <BarList data={rows(board.callers).map((r) => ({ ...r, caller: classLabel(r.caller) }))} labelKey="caller" valueKey="n" name="Callers" total={num(board.total)} />
            </div>
          </States>
        </Panel>
        <Panel title="Filters and suggestions used" definition="filter_set, filter_removed and search_suggestion events, by element." at={at}>
          <States loading={loading} error={err} empty={rows(site.suggestions).length === 0}>
            <DataTable name="filters_used" data={rows(site.suggestions)} columns={[{ key: "suggestion", label: "Element" }, { key: "n", label: "Events", numeric: true }]} limit={15} />
          </States>
        </Panel>
        <Panel title="Board searches per day" basis={peopleBasis} definition={`job_board_search_events first pages per day in the dashboard's zone, ${who}; a day with none is 0.`} at={at}>
          <States loading={loading} error={err} empty={part.state !== "ok" || !Array.isArray(board.trend)}>
            <ChartOrTable label="Board searches per day" chart={<Series data={trend} height={160} keys={[["n", "Searches", CHART.primary], ["zero", "No results", CHART.destructive]]} />}
              table={<DataTable name="board_trend" data={trend} filterable={false} columns={[{ key: "day", label: "Day" }, { key: "n", label: "Searches", numeric: true }, { key: "zero", label: "No results", numeric: true }]} />} />
          </States>
        </Panel>
      </div>
    </div>
  );
}

// ── Funnels ─────────────────────────────────────────────────────────────────
export const FUNNEL_PRESETS: Record<string, string[]> = {
  "Visit → apply": ["page_view", "board_search", "result_click", "check_fit_scored", "apply_click"],
  "Search → save → interview": ["board_search", "job_saved", "tracker:interviewing", "tracker:offer"],
  "Visit → sign-up": ["session_start", "page_view", "sign_up"],
  "Scan → checkout → purchase": ["funnel:conversion_funnel.upload_started", "funnel:conversion_funnel.results_viewed", "funnel:conversion_funnel.checkout_started", "funnel:conversion_funnel.purchase_completed"],
};

export function Funnels({ all, loading, at, q, invoke }: SectionProps) {
  const known = useMemo(() => Array.from(new Set([...rows(all?.events).map((r) => String(r.key)), ...Object.values(FUNNEL_PRESETS).flat()])).sort(), [all]);
  const [steps, setSteps] = useState<string[]>(FUNNEL_PRESETS["Visit → apply"]);
  const [result, setResult] = useState<Row[] | null>(null);
  const [state, setState] = useState<{ loading: boolean; error: string | null }>({ loading: false, error: null });
  const run = useCallback(async (s: string[]) => {
    setState({ loading: true, error: null });
    try {
      setResult(rows(await invoke("funnel", q, { steps: s })));
      setState({ loading: false, error: null });
    } catch (e) {
      setState({ loading: false, error: e instanceof Error ? e.message : String(e) });
    }
  }, [invoke, q]);
  useEffect(() => { void run(steps); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const data = result ?? rows(all?.funnel);
  const first = num(data[0]?.actors);
  return (
    <div className="space-y-4">
      <Panel title="Build a funnel" definition="Two to five steps. A person reaches a step when they did it after the step before, in the range (a signed-in member is one person across devices). tracker:interviewing and tracker:offer are a tracker row moved to that stage. Every percentage here is of this funnel's own rows." at={at}>
        <div className="flex flex-wrap items-end gap-2">
          {steps.map((s, i) => (
            <label key={i} className="text-xs text-muted-foreground">
              Step {i + 1}
              <input list="funnel-steps" value={s} onChange={(e) => setSteps((x) => x.map((v, j) => (j === i ? e.target.value.trim() : v)))} data-track-value
                className="block h-8 w-40 sm:w-44 rounded-md border border-border bg-background px-2 text-xs text-foreground" aria-label={`Funnel step ${i + 1}`} />
            </label>
          ))}
          <datalist id="funnel-steps">{known.map((k) => <option key={k} value={k} />)}</datalist>
          {steps.length < 5 ? <button type="button" className="h-8 px-2 text-xs text-primary hover:underline" onClick={() => setSteps((x) => [...x, "apply_click"])}>+ step</button> : null}
          {steps.length > 2 ? <button type="button" className="h-8 px-2 text-xs text-muted-foreground hover:underline" onClick={() => setSteps((x) => x.slice(0, -1))}>− step</button> : null}
          <button type="button" className="h-8 px-3 rounded-md bg-primary text-primary-foreground text-xs font-semibold" onClick={() => void run(steps)}>Run</button>
        </div>
        <div className="flex flex-wrap gap-2 mt-2">
          {Object.entries(FUNNEL_PRESETS).map(([name, s]) => (
            <button key={name} type="button" className="rounded-full border border-border px-2.5 py-0.5 text-xs text-foreground hover:bg-muted" onClick={() => { setSteps(s); void run(s); }}>{name}</button>
          ))}
        </div>
      </Panel>
      <Panel title="Funnel" at={at}>
        <States loading={loading || state.loading} error={state.error} empty={data.length === 0 || first === 0} emptyText="Nobody reached the first step in this range.">
          <ol className="space-y-2" data-funnel>
            {data.map((r, i) => {
              const n = num(r.actors), prev = i ? num(data[i - 1].actors) : n;
              return (
                <li key={i} data-funnel-step={i + 1}>
                  <div className="flex flex-wrap justify-between gap-x-2 text-xs mb-0.5">
                    <span className="text-foreground">{i + 1}. {String(r.step)}</span>
                    <span className="tabular-nums text-muted-foreground" data-funnel-numbers>{fmt(n)} · {pct(n, first)} of start{i ? ` · ${pct(n, prev)} of step ${i}` : ""}</span>
                  </div>
                  <div className="h-6 rounded-md bg-muted overflow-hidden">
                    <div className="h-full bg-primary" style={{ width: `${first ? (n / first) * 100 : 0}%` }} />
                  </div>
                  {i ? <p className="text-xs text-muted-foreground mt-0.5">Drop-off: {fmt(prev - n)} people ({pct(prev - n, prev)})</p> : null}
                </li>
              );
            })}
          </ol>
        </States>
      </Panel>
    </div>
  );
}

// ── Retention ───────────────────────────────────────────────────────────────
export function retentionGrid(data: Row[]): { cohorts: Array<{ cohort: string; size: number; weeks: number[] }>; maxWeek: number } {
  const by = new Map<string, { size: number; weeks: Map<number, number> }>();
  let maxWeek = 0;
  for (const r of data) {
    const c = String(r.cohort);
    const e = by.get(c) ?? { size: num(r.size), weeks: new Map() };
    e.weeks.set(num(r.week), num(r.active));
    maxWeek = Math.max(maxWeek, num(r.week));
    by.set(c, e);
  }
  return {
    maxWeek,
    cohorts: [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([cohort, e]) => ({ cohort, size: e.size, weeks: Array.from({ length: maxWeek + 1 }, (_, w) => e.weeks.get(w) ?? 0) })),
  };
}

export function Retention({ all, loading, at, reload, tz }: SectionProps) {
  const err = partError(all, "retention");
  const ins = partOf(all, "insights");
  const insErr = ins.state === "failed" ? ins.error : null;
  const grid = retentionGrid(rows(all?.retention));
  const life = obj(obj(all?.insights).lifecycle);
  const ttv = obj(obj(all?.insights).time_to_value);
  const lifeState = (k: string) => (ins.state === "failed" ? "failed" : life[k] === undefined ? "absent" : "ok") as "ok" | "failed" | "absent";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>Member lifecycle, by each member's own last event before the range's end:</span>
        <BasisChips basis={[BASIS.unfiltered, BASIS.allTime]} />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[["New", "new", "Members whose first event falls in the range (they may also be Active)."], ["Active", "active", "Members with an event in the 7 days before the range's end."], ["Quiet", "quiet", "Members whose last event was 7 to 14 days before the range's end."], ["At risk", "at_risk", "Members whose last event was 14 to 30 days before the range's end."], ["Churned", "churned", "Members with no event in the 30 days before the range's end."]].map(([label, key, def]) => (
          <Tile key={key} label={label} def={def} value={num(life[key])} state={lifeState(key)} error={insErr ?? undefined} loading={loading} sub={`${pct(life[key], life.members)} of ${fmt(life.members)} members`} data={{ "data-lifecycle": key }} />
        ))}
      </div>
      <Panel title="Weekly retention" definition={`People grouped by the week of their first event in the range (the cohort); each cell is the share of that cohort with any event in that week (week 0 is the first week). Weeks start Monday in ${tz}. Every share is of its own row's cohort size.`} at={at}>
        <States loading={loading} error={err} empty={grid.cohorts.length === 0} onRetry={reload}>
          <div className="overflow-x-auto">
            <table className="text-xs" data-retention>
              <caption className="sr-only">Weekly retention by cohort</caption>
              <thead>
                <tr>
                  <th scope="col" className="px-2 py-1 text-left text-muted-foreground font-medium">Cohort</th>
                  <th scope="col" className="px-2 py-1 text-right text-muted-foreground font-medium">People</th>
                  {Array.from({ length: grid.maxWeek + 1 }, (_, w) => <th key={w} scope="col" className="px-2 py-1 text-muted-foreground font-medium">W{w}</th>)}
                </tr>
              </thead>
              <tbody>
                {grid.cohorts.map((c) => (
                  <tr key={c.cohort}>
                    <th scope="row" className="px-2 py-1 text-left font-normal text-foreground">{c.cohort}</th>
                    <td className="px-2 py-1 text-right tabular-nums text-foreground">{fmt(c.size)}</td>
                    {c.weeks.map((n, w) => {
                      const share = c.size ? n / c.size : 0;
                      return (
                        <td key={w} className="px-2 py-1 text-center tabular-nums text-foreground rounded" style={{ background: `hsl(var(--primary) / ${(0.08 + share * 0.6).toFixed(2)})` }} title={`${fmt(n)} of ${fmt(c.size)}`} data-cell={`${c.cohort}:${w}`}>
                          {c.size ? `${Math.round(share * 100)}%` : "—"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </States>
      </Panel>
      <Panel title="Time to first value" definition="From a person's first event in the range to their first Check fit, save or apply click: the median and the 90th percentile, among the people who got there." at={at}>
        <States loading={loading} error={insErr} empty={ttv.actors === undefined || !num(ttv.actors)}>
          <p className="text-sm text-foreground" data-ttv>
            <span className="tabular-nums font-semibold">{fmt(ttv.reached)}</span> of {fmt(ttv.actors)} people ({pct(ttv.reached, ttv.actors)}) reached a first Check fit, save or apply.
            {num(ttv.reached) ? <> Median <span className="tabular-nums font-semibold">{fmt(ttv.median_minutes, 1)} min</span>, 90th percentile <span className="tabular-nums font-semibold">{fmt(ttv.p90_minutes, 1)} min</span>.</> : null}
          </p>
        </States>
      </Panel>
    </div>
  );
}

// ── Members (lookup, timelines) ─────────────────────────────────────────────
export interface Visit { session: string; start: string; end: string; minutes: number; landing: string; events: Row[] }

/** A timeline's events (newest first from the server) grouped into visits, newest visit first. */
export function visitsOf(events: Row[]): Visit[] {
  const by = new Map<string, Row[]>();
  for (const e of events) {
    const k = String(e.session_id ?? "(no visit id)");
    const list = by.get(k) ?? [];
    list.push(e);
    by.set(k, list);
  }
  const out: Visit[] = [];
  for (const [session, list] of by) {
    const sorted = [...list].sort((a, b) => Date.parse(String(a.at)) - Date.parse(String(b.at)));
    const start = String(sorted[0].at), end = String(sorted[sorted.length - 1].at);
    out.push({ session, start, end, minutes: Math.max(0, (Date.parse(end) - Date.parse(start)) / 60_000), landing: String(sorted.find((e) => e.route)?.route ?? "—"), events: sorted.reverse() });
  }
  return out.sort((a, b) => Date.parse(b.end) - Date.parse(a.end));
}

export const TIMELINE_CAP = 1000;

export function Timeline({ data, tz }: { data: Row; tz: string }) {
  const visitors = rows(data.visitors), events = rows(data.events), tracker = rows(data.tracker);
  const [only, setOnly] = useState<string | null>(null);
  const names = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of events) m.set(String(e.name), (m.get(String(e.name)) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [events]);
  const shown = only ? events.filter((e) => String(e.name) === only) : events;
  const visits = useMemo(() => visitsOf(shown), [shown]);
  const count = (n: string) => events.filter((e) => e.name === n).length;
  return (
    <div className="space-y-3" data-timeline>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
        <Tile label="Events" value={events.length} state="ok" sub={events.length >= TIMELINE_CAP ? `newest ${fmt(TIMELINE_CAP)} (server cap)` : "all of them"} data={{ "data-tl": "events" }} />
        <Tile label="Visits" value={visitsOf(events).length} state="ok" data={{ "data-tl": "visits" }} />
        <Tile label="Searches" value={count("board_search")} state="ok" data={{ "data-tl": "searches" }} />
        <Tile label="Saves" value={count("job_saved")} state="ok" data={{ "data-tl": "saves" }} />
        <Tile label="Apply clicks" value={count("apply_click")} state="ok" data={{ "data-tl": "applies" }} />
      </div>
      {visitors.length ? (
        <DataTable name="timeline_visitors" data={visitors} filterable={false} columns={[
          { key: "visitor_id", label: "Browser id", render: (r) => `${String(r.visitor_id ?? "").slice(0, 8)}…` }, { key: "first_seen", label: "First seen", render: (r) => timeIn(r.first_seen, tz) }, { key: "last_seen", label: "Last seen", render: (r) => timeIn(r.last_seen, tz) },
          { key: "first_touch", label: "First came from", render: (r) => cellText(obj(r.first_touch).referrer ?? obj(r.first_touch).utm_source ?? obj(r.first_touch).landing) },
          { key: "country", label: "Country" }, { key: "device", label: "Device" }, { key: "browser", label: "Browser" }, { key: "events", label: "Events", numeric: true },
        ]} />
      ) : null}
      {tracker.length ? <p className="text-xs text-muted-foreground" data-tl-tracker>Tracker (all time): {tracker.map((t) => `${String(t.status)} ${fmt(t.n ?? t.rows)}`).join(" · ")}</p> : null}
      {names.length > 1 ? (
        <div className="flex flex-wrap gap-1" role="group" aria-label="Show only one event type">
          <button type="button" onClick={() => setOnly(null)} aria-pressed={only === null} className={`rounded-full border border-border px-2 py-0.5 text-xs ${only === null ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted"}`}>All {fmt(events.length)}</button>
          {names.slice(0, 16).map(([n, c]) => (
            <button key={n} type="button" onClick={() => setOnly(only === n ? null : n)} aria-pressed={only === n} className={`rounded-full border border-border px-2 py-0.5 text-xs ${only === n ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted"}`}>{n} {fmt(c)}</button>
          ))}
        </div>
      ) : null}
      {shown.length ? (
        <div className="space-y-3 max-h-[36rem] overflow-y-auto pr-1">
          {visits.map((v) => (
            <section key={v.session} className="rounded-lg border border-border" aria-label={`Visit starting ${timeIn(v.start, tz)}`} data-visit>
              <header className="flex flex-wrap items-center gap-x-3 gap-y-0.5 bg-muted px-2 py-1 text-xs">
                <span className="font-medium text-foreground">{timeIn(v.start, tz, false)}</span>
                <span className="text-muted-foreground">{fmt(v.minutes, 1)} min · {fmt(v.events.length)} events · landed on {v.landing}</span>
              </header>
              <ol className="relative border-l border-border ml-3 my-1.5 space-y-1 pr-2">
                {v.events.map((e, i) => (
                  <li key={String(e.event_id ?? i)} className="ml-3">
                    <span className="absolute -left-1 mt-1.5 h-2 w-2 rounded-full bg-primary" aria-hidden />
                    <span className="text-xs text-muted-foreground tabular-nums">{timeIn(e.at, tz).replace(/^[A-Z][a-z]{2} \d{1,2}, /, "")}</span>{" "}
                    <span className="text-xs font-medium text-foreground">{String(e.name)}</span>{" "}
                    <span className="text-xs text-muted-foreground">{[e.route, e.element, e.target_id].filter(Boolean).map(String).join(" · ")}</span>
                    {e.props && Object.keys(obj(e.props)).length ? <code className="block text-xs text-muted-foreground truncate">{JSON.stringify(e.props)}</code> : null}
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      ) : <Empty text="No events for this person." />}
    </div>
  );
}

/** "u:<uuid>" → {user}, "v:<uuid>" → {visitor}. */
export function whoArgs(who: string | null | undefined): { user?: string; visitor?: string } | null {
  const m = /^([uv]):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(who ?? "");
  if (!m) return null;
  return m[1] === "u" ? { user: m[2] } : { visitor: m[2] };
}

export function Members({ all, loading, at, q, invoke, tz, who }: SectionProps) {
  const drill = useDrill();
  const [needle, setNeedle] = useState("");
  const [found, setFound] = useState<Row | null>(null);
  const [timeline, setTimeline] = useState<Row | null>(null);
  const [state, setState] = useState<{ loading: boolean; error: string | null }>({ loading: false, error: null });
  const target = whoArgs(who);
  const targetKey = JSON.stringify(target);
  useEffect(() => {
    if (!target) { setTimeline(null); return; }
    let live = true;
    setState({ loading: true, error: null });
    invoke("timeline", q, target).then(
      (d) => { if (live) { setTimeline(obj(d)); setState({ loading: false, error: null }); } },
      (e) => { if (live) setState({ loading: false, error: e instanceof Error ? e.message : String(e) }); },
    );
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoke, targetKey]);
  const open = (args: { visitor?: string; user?: string }) => drill({ who: args.user ? `u:${args.user}` : `v:${args.visitor}` });
  const search = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!needle.trim()) return;
    setState({ loading: true, error: null });
    try {
      const r = obj(await invoke("lookup", q, { q: needle.trim() }));
      setFound(r);
      setState({ loading: false, error: null });
      const users = rows(r.users), visitors = rows(r.visitors);
      if (users.length === 1) open({ user: String(users[0].user_id ?? users[0].id) });
      else if (!users.length && visitors.length === 1) open(visitors[0].user_id ? { user: String(visitors[0].user_id) } : { visitor: String(visitors[0].visitor_id) });
    } catch (err) {
      setState({ loading: false, error: err instanceof Error ? err.message : String(err) });
    }
  };
  const actors = rows(all?.actors);
  return (
    <div className="space-y-4">
      <Panel title="Find a person or a job" definition="An email (a member's account), a member id, a visitor id, or a job id: every event that names it. A person's timeline is every event of theirs (newest 1,000), whatever the range or filters." at={at}>
        <form onSubmit={search} className="flex gap-2" role="search" data-track-ignore>
          <input id="analytics-lookup" type="search" value={needle} onChange={(e) => setNeedle(e.target.value)} placeholder="email, member id, visitor id or job id   (press /)"
            autoComplete="off" className="h-9 flex-1 min-w-0 rounded-md border border-border bg-background px-3 text-sm text-foreground" aria-label="Find a person or a job" />
          <button type="submit" className="h-9 px-4 rounded-md bg-primary text-primary-foreground text-sm font-semibold">Find</button>
        </form>
        {found ? (
          <div className="mt-3 space-y-2" data-lookup-results>
            {rows(found.users).map((u, i) => (
              <button key={i} type="button" onClick={() => open({ user: String(u.user_id ?? u.id) })} className="block text-left text-xs text-primary hover:underline">
                Member {String(u.email ?? u.user_id ?? u.id)} · joined {timeIn(u.created_at, tz, false)}
              </button>
            ))}
            {rows(found.visitors).slice(0, 20).map((v, i) => (
              <button key={i} type="button" onClick={() => open(v.user_id ? { user: String(v.user_id) } : { visitor: String(v.visitor_id) })} className="block text-left text-xs text-primary hover:underline">
                Browser {String(v.visitor_id).slice(0, 8)}… · {cellText(v.country)} · {cellText(v.device)} · {fmt(v.events)} events · last {timeIn(v.last_seen, tz, false)}
              </button>
            ))}
            {rows(found.job_events).length ? (
              <DataTable name="job_events" data={rows(found.job_events)} columns={[
                { key: "at", label: "When", render: (r) => timeIn(r.at, tz) }, { key: "name", label: "Event" }, { key: "route", label: "Page", drill: (r) => drillTo.route(r.route) },
                { key: "actor", label: "Who", render: (r) => String(r.actor ?? "").slice(0, 10), drill: (r) => actorPatch(r.actor) }, { key: "position", label: "Position", numeric: true },
              ]} />
            ) : null}
            {!rows(found.users).length && !rows(found.visitors).length && !rows(found.job_events).length ? <Empty text="Nothing matches." /> : null}
          </div>
        ) : null}
      </Panel>
      {state.error ? <Failed error={state.error} /> : null}
      {target ? (
        <Panel title={target.user ? `Member ${target.user.slice(0, 8)}…` : `Browser ${String(target.visitor).slice(0, 8)}…`} definition="Every event of this person, grouped by visit, newest first, times in the owner's zone."
          actions={<button type="button" className="text-xs text-primary hover:underline" onClick={() => drill({ who: null })}>Close</button>}>
          {state.loading ? <Loading /> : timeline ? <Timeline data={timeline} tz={tz} /> : null}
        </Panel>
      ) : null}
      <Panel title="Most recently active people" definition="People with an event in the range, most recent first (a signed-in member is one row across devices); events and searches are counted in the range. Choose one for the timeline." at={at}>
        <States loading={loading} error={partError(all, "actors")} empty={actors.length === 0}>
          <DataTable name="actors" data={actors} columns={[
            { key: "actor", label: "Who", render: (r) => (r.user_id ? `member ${String(r.user_id).slice(0, 8)}…` : `browser ${String(r.visitor_id ?? "").slice(0, 8)}…`), drill: (r) => drillTo.who(r) },
            { key: "events", label: "Events", numeric: true }, { key: "searches", label: "Searches", numeric: true }, { key: "first_at", label: "First", render: (r) => timeIn(r.first_at, tz, false) },
            { key: "last_at", label: "Last", render: (r) => timeIn(r.last_at, tz, false) }, { key: "source_class", label: "Source", drill: (r) => drillTo.filter("source", r.source_class) },
            { key: "country", label: "Country", drill: (r) => drillTo.filter("country", r.country) }, { key: "device", label: "Device", drill: (r) => drillTo.filter("device", r.device) },
          ]} />
        </States>
      </Panel>
    </div>
  );
}

// ── Sources ─────────────────────────────────────────────────────────────────
const topCols = (drill?: (r: Row) => Patch | null): Column[] => [{ key: "key", label: "Value", drill }, { key: "actors", label: "People", numeric: true }, { key: "events", label: "Events", numeric: true }];

export function Sources({ all, loading, at, q, invoke, tz, now }: SectionProps) {
  // Get found round 41: its own window (the last 7 or 28 days to the moment it was asked), asked for on its own.
  // The window ends when it is asked: a new window, new filters or Try again ask up to now.
  const [gfDays, setGfDays] = useState<GetFoundWindow>(7);
  const [gfTo, setGfTo] = useState(() => now());
  const gfMounted = useRef(false);
  useEffect(() => { if (gfMounted.current) setGfTo(now()); else gfMounted.current = true; }, [q, now]);
  const gfQ = useMemo(() => getFoundQuery(q, gfDays, gfTo), [q, gfDays, gfTo]);
  const gfView = useView(invoke, "get_found", gfQ, {});
  const gf = { ...gfView, reload: () => { setGfTo(now()); gfView.reload(); } };
  const pickDays = (n: GetFoundWindow) => { setGfDays(n); setGfTo(now()); };
  // Round 43: this week against the week before, to the same moment.
  const gfwQ = useMemo(() => getFoundWeekQuery(q, gfTo), [q, gfTo]);
  const gfwView = useView(invoke, "get_found_week", gfwQ, {});
  const gfw = { ...gfwView, reload: () => { setGfTo(now()); gfwView.reload(); } };
  const conv = obj(obj(all?.insights).conversion);
  const visitors = partOf(all, "overview").state === "ok" ? num(obj(all?.overview).actors) : 0;
  const convCols = (drill: (r: Row) => Patch | null): Column[] => [{ key: "key", label: "Value", drill }, { key: "actors", label: "People", numeric: true }, { key: "searched", label: "Searched", numeric: true }, { key: "fitted", label: "Check fit", numeric: true }, { key: "saved", label: "Saved", numeric: true }, { key: "applied", label: "Applied", numeric: true }, { key: "rate", label: "Applied ÷ searched", numeric: true, render: (r: Row) => pct(r.applied, r.searched) }];
  const part = (title: string, key: string, def: string, drill?: (r: Row) => Patch | null, share = true) => (
    <Panel key={key} title={title} definition={`${def}${share && visitors ? ` Shares are of the range's ${fmt(visitors)} visitors (the Visitors tile); a person who came more than once can be in more than one row, so shares can add up past 100%.` : ""}`} at={at}>
      <States loading={loading} error={partError(all, key)} empty={rows(all?.[key]).length === 0}>
        <BarList data={rows(all?.[key])} labelKey="key" valueKey="actors" name={title} drill={drill} total={share ? visitors : undefined} />
        <details className="mt-2"><summary className="text-xs text-muted-foreground cursor-pointer">Table</summary><DataTable name={key} data={rows(all?.[key])} columns={topCols(drill)} /></details>
      </States>
    </Panel>
  );
  return (
    <div className="space-y-4">
      <GetFound v={gf} days={gfDays} onDays={pickDays} tz={tz} q={gfQ} />
      <GetFoundWeek v={gfw} tz={tz} />
      <p className="text-xs text-muted-foreground">Choose a source, country or device to filter the whole dashboard by it; a landing page opens everything about that page.</p>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {part("Source", "sources", "How each visit started: organic search, an AI assistant, social, email, a referral, paid, or direct (source_class), people per value.", (r) => drillTo.filter("source", r.key))}
        {part("Referrers", "referrers", "The referring site of each visit's first page (session_start).")}
        {part("Campaigns", "campaigns", "utm_campaign of each visit's first page.")}
        {part("Landing pages", "landings", "The first page of each visit.", (r) => drillTo.route(r.key))}
        {part("Countries", "countries", "Approximate country from the network's geo header or, when an identifier may be kept, the browser's time zone.", (r) => drillTo.filter("country", r.key))}
        {part("Devices", "devices", "Device type from the browser's user agent.", (r) => drillTo.filter("device", r.key))}
        {part("Browsers", "browsers", "Browser family from the user agent.")}
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="Search → apply by source" definition="Per source: people, and how many of them searched, ran a Check fit, saved and clicked apply in the range. A person is counted once, under one value (when they came from several, the server keeps the alphabetically last). The rate is applied people ÷ searched people of the same row." at={at}>
          <States loading={loading} error={partError(all, "insights")} empty={rows(conv.by_source).length === 0}>
            <DataTable name="conversion_by_source" data={rows(conv.by_source)} columns={convCols((r) => drillTo.filter("source", r.key))} />
          </States>
        </Panel>
        <Panel title="Search → apply by country" definition="The same per country." at={at}>
          <States loading={loading} error={partError(all, "insights")} empty={rows(conv.by_country).length === 0}>
            <DataTable name="conversion_by_country" data={rows(conv.by_country)} columns={convCols((r) => drillTo.filter("country", r.key))} />
          </States>
        </Panel>
      </div>
    </div>
  );
}

// ── Pages & clicks ──────────────────────────────────────────────────────────
/** An element key is "route · element" (analytics_top dim element). */
export const routeOfElement = (key: unknown): string => String(key ?? "").split(" · ")[0];

export function PagesClicks({ all, loading, at }: SectionProps) {
  const paths = obj(all?.paths);
  const moves = rows(paths.moves);
  return (
    <div className="space-y-4">
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="Pages viewed" definition="page_view events per route (the path with ids folded), people and views. Choose a page for everything about it." at={at}>
          <States loading={loading} error={partError(all, "routes")} empty={rows(all?.routes).length === 0}>
            <DataTable name="pages" data={rows(all?.routes)} columns={topCols((r) => drillTo.route(r.key))} />
          </States>
        </Panel>
        <Panel title="Most clicked elements" definition="click events per page and element: data-track name, else role and accessible name (button:Save)." at={at}>
          <States loading={loading} error={partError(all, "elements")} empty={rows(all?.elements).length === 0}>
            <DataTable name="elements" data={rows(all?.elements)} columns={topCols((r) => drillTo.route(routeOfElement(r.key)))} />
          </States>
        </Panel>
      </div>
      <Panel title="Paths: page → next page" definition="Each page view and the page the same visit opened next; the widest flows first. Exits are page views with no next page in the visit." at={at}>
        <States loading={loading} error={partError(all, "paths")} empty={moves.length === 0 && rows(paths.exits).length === 0}>
          <div className="grid lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-1 min-w-0" data-flow>
              {moves.slice(0, 25).map((m, i) => {
                const peak = num(moves[0]?.n) || 1;
                return (
                  <div key={i} className="grid grid-cols-[1fr_auto_1fr_auto] items-center gap-2 text-xs">
                    <span className="truncate text-right text-foreground">{String(m.from)}</span>
                    <div className="h-2 rounded bg-primary" style={{ width: `${Math.max(8, (num(m.n) / peak) * 120)}px` }} aria-hidden />
                    <span className="truncate text-foreground">{String(m.to)}</span>
                    <span className="tabular-nums text-muted-foreground">{fmt(m.n)}</span>
                  </div>
                );
              })}
              {moves.length > 25 ? <p className="text-xs text-muted-foreground">+ {fmt(moves.length - 25)} smaller flows (CSV below).</p> : null}
              {moves.length ? <details><summary className="text-xs text-muted-foreground cursor-pointer">Table</summary><DataTable name="path_moves" data={moves} columns={[{ key: "from", label: "From", drill: (r) => drillTo.route(r.from) }, { key: "to", label: "To", drill: (r) => drillTo.route(r.to) }, { key: "n", label: "Moves", numeric: true }]} /></details> : null}
            </div>
            <div>
              <h4 className="text-xs font-medium text-muted-foreground mb-1">Where visits ended</h4>
              <BarList data={rows(paths.exits)} labelKey="route" valueKey="n" name="Exit pages" drill={(r) => drillTo.route(r.route)} />
            </div>
          </div>
        </States>
      </Panel>
      <Panel title="Rage and dead clicks" definition="Rage: three clicks on one element within two seconds. Dead: a click on a button or link after which nothing on the page, no request and no address changed for a second." at={at}>
        <States loading={loading} error={partError(all, "frustration")} empty={rows(all?.frustration).length === 0} emptyText="No rage or dead clicks in this range.">
          <DataTable name="frustration" data={rows(all?.frustration)} columns={[{ key: "kind", label: "Kind" }, { key: "route", label: "Page", drill: (r) => drillTo.route(r.route) }, { key: "element", label: "Element" }, { key: "events", label: "Clicks", numeric: true }, { key: "actors", label: "People", numeric: true }]} />
        </States>
      </Panel>
      <Panel title="Every event name" definition="Every event type recorded in the range, with people and counts." at={at}>
        <States loading={loading} error={partError(all, "events")} empty={rows(all?.events).length === 0}>
          <DataTable name="event_names" data={rows(all?.events)} columns={topCols()} />
        </States>
      </Panel>
    </div>
  );
}

// ── Jobs demand ─────────────────────────────────────────────────────────────
export function JobsDemand({ all, loading, at, q }: SectionProps) {
  // The owner can ask for every caller (Every board caller); demand then follows it, and says so.
  const everyCaller = q?.filter?.search_callers === "all";
  const demand = rows(obj(all?.insights).demand);
  const misses = rows(obj(all?.existing).board_misses);
  const ms = missSplit(obj(all?.existing));
  return (
    <div className="space-y-4">
      <Panel title="Demand against supply, per search term" basis={[everyCaller ? BASIS.allCallers : BASIS.people, BASIS.unfiltered]} definition={`First-page searches for a term ${everyCaller ? "by every caller, our own checks, digests and unlabelled calls included (the Every board caller filter is on)" : "by people (the site, MCP and API, never our own checks)"} (at least two in the range, job_board_search_events) against the median number of jobs those searches found. Demand per job = searches ÷ median jobs (a median of 0 counts as 1): the higher, the more the board should add for it.`} at={at}>
        <States loading={loading} error={partError(all, "insights")} empty={demand.length === 0}>
          <ChartOrTable
            label="Demand against supply"
            chart={
              <ResponsiveContainer width="100%" height={Math.max(160, Math.min(20, demand.length) * 22)}>
                <BarChart data={demand.slice(0, 20)} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
                  <XAxis type="number" tick={{ fontSize: 10, fill: CHART.muted }} allowDecimals={false} />
                  <YAxis type="category" dataKey="q" width={120} tick={{ fontSize: 10, fill: CHART.muted }} />
                  <RTooltip contentStyle={tip} />
                  <Bar dataKey="searches" name="Searches" fill={CHART.primary} isAnimationActive={false} />
                  <Bar dataKey="supply" name="Median jobs found" fill={CHART.success} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            }
            table={<DataTable name="demand" data={demand} columns={[{ key: "q", label: "Term", drill: (r) => drillTo.term(r.q) }, { key: "searches", label: "Searches", numeric: true }, { key: "supply", label: "Median jobs", numeric: true }, { key: "zero", label: "No results", numeric: true }, { key: "demand_per_job", label: "Demand per job", numeric: true, render: (r) => fmt(r.demand_per_job, 2) }, jobsNowCol]} />}
          />
        </States>
      </Panel>
      <Panel title="Searches the board missed" basis={[BASIS.unfiltered]} definition="job_board_search_misses: searches the board logged as unanswered, by term, place and source. The log names no caller, so each row is matched to the board's search event with the same words within a minute: People are matched to the site, MCP or API; rows matched to our own checks, a digest or an unlabelled call are left out; 'May include our checks' found no event to match and could be anyone's." at={at}>
        <States loading={loading} error={partError(all, "existing")} empty={misses.length === 0}>
          {ms.known ? (
            <p className="text-xs text-muted-foreground mb-1" data-miss-split>
              {fmt(ms.people)} by people · {fmt(ms.unmatched)} unmatched (may include our own checks) · {fmt(ms.ownChecks)} by our own checks and {fmt(ms.other)} by digests or unlabelled calls, not listed.
            </p>
          ) : (
            <p className="text-xs text-warning mb-1" data-miss-split="unknown">These rows have no caller and may include our own checks (the server does not match them yet).</p>
          )}
          <DataTable name="board_misses" data={misses} columns={[{ key: "q", label: "Term", drill: (r) => drillTo.term(r.q) }, { key: "location", label: "Place" }, { key: "src", label: "Source" }, { key: "n", label: "Searches", numeric: true },
            ...(ms.known ? [{ key: "people", label: "People", numeric: true }, { key: "unmatched", label: "May include our checks", numeric: true }] : []), jobsNowCol]} />
        </States>
      </Panel>
      <Panel title="Board clicks (the board's own log)" basis={[BASIS.allCallers, BASIS.unfiltered]} definition="job_board_search_clicks: results opened and apply links followed, as the board logged them, with the average position." at={at}>
        <States loading={loading} error={partError(all, "existing")} empty={rows(obj(all?.existing).board_clicks).length === 0}>
          <DataTable name="board_clicks" data={rows(obj(all?.existing).board_clicks)} filterable={false} columns={[{ key: "kind", label: "Kind" }, { key: "clicks", label: "Clicks", numeric: true }, { key: "searches", label: "Searches", numeric: true }, { key: "avg_position", label: "Avg position", numeric: true, render: (r) => fmt(r.avg_position, 1) }]} />
        </States>
      </Panel>
    </div>
  );
}

// ── Agents & API ────────────────────────────────────────────────────────────
export function Agents({ all, loading, at, utc }: SectionProps) {
  const a = obj(all?.agents);
  const board = obj(obj(all?.searches).board);
  const daily = fillDays(rows(a.mcp_daily), utc, ["calls"]).rows;
  return (
    <div className="space-y-4">
      <Panel title="MCP calls per day" basis={[BASIS.utc, BASIS.unfiltered]} definition="mcp_calls_daily: connector calls per UTC day, every tool and outcome; a day with none is 0. The range covers every UTC day it touches." at={at}>
        <States loading={loading} error={partError(all, "agents")} empty={!Array.isArray(a.mcp_daily)}>
          <ChartOrTable label="MCP calls per day" chart={
            <ResponsiveContainer width="100%" height={180}>
              <LineChart data={daily} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="day" tickFormatter={shortDay} tick={{ fontSize: 10, fill: CHART.muted }} minTickGap={16} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: CHART.muted }} />
                <RTooltip contentStyle={tip} />
                <Line type="linear" dataKey="calls" name="Calls" stroke={CHART.primary} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          } table={<DataTable name="mcp_daily" data={daily} filterable={false} columns={[{ key: "day", label: "Day (UTC)" }, { key: "calls", label: "Calls", numeric: true }]} />} />
          <p className="text-xs text-muted-foreground mt-1" data-mcp-total>{fmt(sum(daily, "calls"))} calls in {fmt(daily.length)} UTC days.</p>
        </States>
      </Panel>
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="MCP calls per tool" basis={[BASIS.unfiltered]} definition="mcp_calls_daily grouped by tool, host, surface and outcome." at={at}>
          <States loading={loading} error={partError(all, "agents")} empty={rows(a.mcp).length === 0}>
            <DataTable name="mcp_tools" data={rows(a.mcp)} columns={[{ key: "tool", label: "Tool" }, { key: "host", label: "Host" }, { key: "surface", label: "Surface" }, { key: "outcome", label: "Outcome" }, { key: "calls", label: "Calls", numeric: true }]} />
          </States>
        </Panel>
        <Panel title="API calls per key" basis={[BASIS.utc, BASIS.unfiltered]} definition="api_usage joined to api_keys: calls per key (prefix, name, tier) and endpoint." at={at}>
          <States loading={loading} error={partError(all, "agents")} empty={rows(a.api).length === 0}>
            <DataTable name="api_keys" data={rows(a.api)} columns={[{ key: "key_prefix", label: "Key" }, { key: "name", label: "Name" }, { key: "tier", label: "Tier" }, { key: "endpoint", label: "Endpoint" }, { key: "calls", label: "Calls", numeric: true }]} />
          </States>
        </Panel>
      </div>
      <Panel title="What agents search for" basis={[BASIS.unfiltered]} definition="job_board_search_events first pages from the MCP connector and the API, by term and place (our own checks and digests are not agents)." at={at}>
        <States loading={loading} error={partError(all, "searches")} empty={rows(board.agent_terms).length === 0}>
          <DataTable name="agent_terms" data={rows(board.agent_terms)} columns={[{ key: "caller", label: "Caller" }, { key: "q", label: "Term", drill: (r) => drillTo.term(r.q) }, { key: "location", label: "Place" }, { key: "n", label: "Searches", numeric: true }]} />
        </States>
      </Panel>
    </div>
  );
}

// ── Errors & speed ──────────────────────────────────────────────────────────
export const VITAL_GOOD: Record<string, number> = { LCP: 2500, INP: 200, CLS: 0.1, FCP: 1800, TTFB: 800 };

export function ErrorsSpeed({ all, loading, at, tz }: SectionProps) {
  const h = obj(all?.health);
  const vitals = rows(h.vitals);
  return (
    <div className="space-y-4">
      <Panel title="Speed (Core Web Vitals, 75th percentile)" definition="web_vital events from real visits: the 75th percentile per page and metric. Green when at or under Google's 'good' line (LCP 2.5 s, INP 200 ms, CLS 0.1, FCP 1.8 s, TTFB 0.8 s)." at={at}>
        <States loading={loading} error={partError(all, "health")} empty={vitals.length === 0}>
          <DataTable name="vitals" data={vitals} columns={[{ key: "route", label: "Page", drill: (r) => drillTo.route(r.route) }, { key: "metric", label: "Metric" }, { key: "n", label: "Samples", numeric: true },
            { key: "p75", label: "p75", numeric: true, render: (r) => {
              const limit = VITAL_GOOD[String(r.metric)];
              const v = num(r.p75);
              return <span className={limit !== undefined ? (v <= limit ? "text-success" : "text-destructive") : ""} data-vital={limit === undefined ? "unrated" : v <= limit ? "good" : "poor"}>{fmt(v, String(r.metric) === "CLS" ? 3 : 0)}</span>;
            } }]} />
        </States>
      </Panel>
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="Front-end errors" definition="error events: uncaught errors and rejected promises in visitors' browsers (message with emails and long numbers masked)." at={at}>
          <States loading={loading} error={partError(all, "health")} empty={rows(h.errors).length === 0} emptyText="No front-end errors in this range.">
            <DataTable name="frontend_errors" data={rows(h.errors)} columns={[{ key: "message", label: "Message" }, { key: "route", label: "Page", drill: (r) => drillTo.route(r.route) }, { key: "n", label: "Times", numeric: true }, { key: "actors", label: "People", numeric: true }, { key: "last_at", label: "Last", render: (r) => timeIn(r.last_at, tz, false) }]} />
          </States>
        </Panel>
        <Panel title="Failed and slow calls" definition="fetch_failed and slow_fetch events: a call to one of our functions that failed, answered 4xx/5xx or was slow, in the visitor's browser." at={at}>
          <States loading={loading} error={partError(all, "health")} empty={rows(h.fetch_failures).length === 0} emptyText="No failed calls in this range.">
            <DataTable name="fetch_failures" data={rows(h.fetch_failures)} columns={[{ key: "fn", label: "Function" }, { key: "status", label: "Status" }, { key: "route", label: "Page", drill: (r) => drillTo.route(r.route) }, { key: "n", label: "Times", numeric: true }, { key: "last_at", label: "Last", render: (r) => timeIn(r.last_at, tz, false) }]} />
          </States>
        </Panel>
      </div>
      <Panel title="Server errors" basis={[BASIS.unfiltered]} definition="error_telemetry: errors our edge functions logged, per function and code." at={at}>
        <States loading={loading} error={partError(all, "existing")} empty={rows(obj(all?.existing).server_errors).length === 0} emptyText="No server errors in this range.">
          <DataTable name="server_errors" data={rows(obj(all?.existing).server_errors)} columns={[{ key: "function_name", label: "Function" }, { key: "error_type", label: "Type" }, { key: "error_code", label: "Code" }, { key: "http_status", label: "HTTP" }, { key: "n", label: "Times", numeric: true }, { key: "last_at", label: "Last", render: (r) => timeIn(r.last_at, tz, false) }]} />
        </States>
      </Panel>
    </div>
  );
}

// ── Data quality ────────────────────────────────────────────────────────────
/** Yesterday as a UTC calendar day: the rollup check's default, as the server's. */
export const yesterdayUtc = (now: number) => new Date(now - 86_400_000).toISOString().slice(0, 10);

export function DataQuality({ all, loading, at, q, invoke, tz, now }: SectionProps) {
  const dq = obj(all?.quality);
  const qp = partOf(all, "quality");
  const shares = obj(dq.shares);
  const [day, setDay] = useState(() => yesterdayUtc(now()));
  const check = useView(invoke, "rollup_check", q, { day });
  const c = obj(check.data);
  // Round 6: asked for on its own (it reads the overview and existing readers again), so a slow or failed check never holds the page.
  const outcomes = useView(invoke, "outcomes", q, {});
  const silent = rows(dq.silent);
  const end = Date.parse(q.to), start = Math.max(Date.parse(q.from), end - 7 * 86_400_000);
  const hours = useMemo(() => fillBuckets(rows(dq.hours), "hour", start, end, 3_600_000, ["events", "bots"]), [dq.hours, start, end]);
  // The hour still running is not judged: it may yet record.
  const complete = hours.rows.filter((h) => Date.parse(String(h.hour)) + 3_600_000 <= now());
  const emptyHours = complete.filter((h) => h.filled).length;
  const asOf = dq.as_of ? Date.parse(String(dq.as_of)) : now();
  const errs = Object.entries(obj(all?.errors));
  const shareState = (k: string) => (qp.state === "failed" ? "failed" : shares[k] === undefined ? "absent" : "ok") as "ok" | "failed" | "absent";
  return (
    <div className="space-y-4">
      <CaptureHealth all={all} loading={loading} at={at} tz={tz} now={now} />
      <OutcomesCheck v={outcomes} tz={tz} />
      {silent.length ? (
        <div role="alert" className="rounded-xl border border-destructive bg-destructive/10 p-3 text-sm text-foreground" data-silent-banner>
          <strong className="font-semibold">Silent sources: </strong>
          {silent.map((s) => `${String(s.source)} (last ${s.last_at ? `${timeIn(s.last_at, tz, false)}, ${ago(s.last_at, asOf)}` : "never"})`).join(", ")}. A source past its normal gap may have stopped recording.
        </div>
      ) : null}
      <Panel title="This dashboard's own read" definition="Each part of the one request that fills the dashboard, and whether it answered. A failed part shows its message on its own cards; the rest stay." at={at}>
        <States loading={loading} empty={false}>
          {errs.length ? (
            <ul className="space-y-1 text-xs" data-part-errors>
              {errs.map(([k, v]) => <li key={k} className="text-foreground"><span className="font-medium text-destructive">{k}</span>: <span className="text-muted-foreground break-words">{String(v)}</span></li>)}
            </ul>
          ) : <p className="text-sm text-success" data-part-errors="none">Every part answered.</p>}
        </States>
      </Panel>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[["Events", "events", null], ["No visitor id", "no_visitor", "events"], ["No page", "no_route", "events"], ["Robot rows", "bots", "events"], ["Cookieless", "cookieless", "events"]].map(([label, key, of]) => (
          <Tile key={String(key)} label={String(label)} value={num(shares[String(key)])} state={shareState(String(key))} error={qp.state === "failed" ? qp.error : undefined} loading={loading}
            sub={of ? `${pct(shares[String(key)], shares[String(of)])} of events` : "in the range, every row"} data={{ "data-share": String(key) }} />
        ))}
      </div>
      <Panel title="Events per hour (last 7 days of the range)" basis={[BASIS.robots, BASIS.unfiltered]} definition={`analytics_events per hour, every row; an hour with nothing recorded is 0 and is the gap to look for. Hours shown in ${tz}.`} at={at}>
        <States loading={loading} error={partError(all, "quality")} empty={!Array.isArray(dq.hours)}>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={hours.rows} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
              <XAxis dataKey="hour" tickFormatter={(h) => timeIn(h, tz, false).replace(/:00 /, " ").replace(/ [A-Z+\d:-]+$/, "")} tick={{ fontSize: 10, fill: CHART.muted }} minTickGap={32} />
              <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: CHART.muted }} />
              <RTooltip contentStyle={tip} labelFormatter={(h) => timeIn(h, tz, false)} />
              <Bar dataKey="events" name="Events" fill={CHART.primary} isAnimationActive={false} />
              <Bar dataKey="bots" name="Robots" fill={CHART.muted} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
          <p className="text-xs text-muted-foreground mt-1" data-empty-hours={emptyHours}>
            {emptyHours ? <span className={emptyHours > 2 ? "text-destructive" : ""}>{fmt(emptyHours)} of {fmt(complete.length)} complete hours recorded nothing.</span> : `Every one of the ${fmt(complete.length)} complete hours recorded events.`}
          </p>
        </States>
      </Panel>
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="Freshness: last row per source" definition={`The newest row of every table this dashboard reads, how long ago that was (at ${timeIn(asOf, tz, false)}), and that source's normal gap. Silent: past its gap. A gap of — is never judged.`} at={at}>
          <States loading={loading} error={partError(all, "quality")} empty={rows(dq.sources).length === 0}>
            <DataTable name="sources_recency" data={rows(dq.sources)} filterable={false} columns={[
              { key: "source", label: "Source" }, { key: "present", label: "Table", render: (r) => (r.present ? "yes" : "missing") },
              { key: "last_at", label: "Last row", render: (r) => (r.last_at ? timeIn(r.last_at, tz, false) : "never") },
              { key: "age", label: "Age", render: (r) => (r.last_at ? ago(r.last_at, asOf) : "—") },
              { key: "normal_gap_s", label: "Normal gap", numeric: true, render: (r) => span(r.normal_gap_s) },
              { key: "silent", label: "State", render: (r) => (!r.present ? <span className="text-muted-foreground">no table</span> : r.silent ? <span className="text-destructive" data-fresh="silent">silent</span> : <span className="text-success" data-fresh="ok">recording</span>) },
            ]} />
          </States>
        </Panel>
        <Panel title="Daily totals against raw rows" basis={[BASIS.utc, BASIS.robots, BASIS.unfiltered]} definition="analytics_daily (the hourly rollup) summed for one UTC day against a count of that day's raw events. The two must be equal; today's rollup lags by up to an hour.">
          <label className="flex items-center gap-2 text-xs text-muted-foreground mb-2">UTC day
            <input type="date" value={day} max={new Date(now()).toISOString().slice(0, 10)} onChange={(e) => e.target.value && setDay(e.target.value)} className="h-7 rounded-md border border-border bg-background px-1 text-foreground" />
          </label>
          {check.state === "loading" ? <Loading rows={1} /> : check.state === "failed" || check.state === "unavailable" ? <Failed error={check.error ?? ""} onRetry={check.reload} /> : (
            <p className="text-sm text-foreground" data-rollup-check={num(c.rollup) === num(c.raw) ? "equal" : "differ"}>
              {String(c.day ?? day)}: rollup <span className="tabular-nums font-semibold">{fmt(c.rollup)}</span>, raw <span className="tabular-nums font-semibold">{fmt(c.raw)}</span>{" "}
              {num(c.rollup) === num(c.raw) ? <span className="text-success">· equal</span> : <span className="text-destructive">· differ by {fmt(Math.abs(num(c.rollup) - num(c.raw)))}</span>}
              {c.rollup_star !== undefined ? <span className="block text-xs text-muted-foreground">All-events rollup row: {fmt(c.rollup_star)}.</span> : null}
            </p>
          )}
          <p className="text-xs text-muted-foreground mt-2">Send retries recorded in the range: {shares.send_retries === undefined ? "no data" : fmt(shares.send_retries)} (a browser whose first sends failed and later went through).</p>
        </Panel>
      </div>
    </div>
  );
}

// ── Raw events ──────────────────────────────────────────────────────────────
/** A v2 reader the database does not hold yet (the migration not applied): the function's 502 names it as missing. */
export function notAppliedYet(e: unknown, fn: string): boolean {
  const m = e instanceof Error ? e.message : String(e ?? "");
  return m.includes(fn) && /could not find the function|does not exist|PGRST202/i.test(m);
}

export const RAW_PAGE = 400;

/**
 * Every row, newest first, a page at a time. v2's raw_page pages by a keyset
 * cursor on (at, event_id), so rows that share the last row's time are never
 * skipped (A-11); until the server offers it, v1's raw pages by time alone and
 * the page says so. The page asks for RAW_PAGE rows (the server's limit is
 * 4 × the args limit) and "Load older" shows while a page came back full.
 */
export function RawEvents({ q, invoke, tz }: SectionProps) {
  const [name, setName] = useState("");
  const [data, setData] = useState<Row[]>([]);
  const [state, setState] = useState<{ loading: boolean; error: string | null; next: { before_at: string; before_id: string } | null; v1: boolean; v1Before: string | null }>(
    { loading: true, error: null, next: null, v1: false, v1Before: null });
  const v1Ref = useRef(false);
  const load = useCallback(async (cursor: { before_at: string; before_id: string } | null, v1Before: string | null, append: boolean) => {
    setState((s) => ({ ...s, loading: true, error: null }));
    const nameArg = name.trim() || undefined;
    try {
      if (!v1Ref.current) {
        try {
          const r = obj(await invoke("raw_page", q, { name: nameArg, before_at: cursor?.before_at, before_id: cursor?.before_id, limit: RAW_PAGE / 4 }));
          const ev = rows(r.events);
          const nx = obj(r.next);
          setData((d) => (append ? [...d, ...ev] : ev));
          setState({ loading: false, error: null, next: ev.length >= RAW_PAGE && nx.before_at ? { before_at: String(nx.before_at), before_id: String(nx.before_id) } : null, v1: false, v1Before: null });
          return;
        } catch (e) {
          if (!isUnknownView(e) && !notAppliedYet(e, "analytics_raw_page")) throw e;
          v1Ref.current = true;
          append = false;
        }
      }
      const r = rows(await invoke("raw", q, { name: nameArg, before: v1Before ?? undefined, limit: RAW_PAGE / 4 }));
      setData((d) => (append ? [...d, ...r] : r));
      setState({ loading: false, error: null, next: null, v1: true, v1Before: r.length >= RAW_PAGE ? String(r[r.length - 1].at) : null });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e instanceof Error ? e.message : String(e), next: null, v1Before: null }));
    }
  }, [invoke, q, name]);
  useEffect(() => { void load(null, null, false); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const more = state.v1 ? state.v1Before !== null : state.next !== null;
  return (
    <Panel title="Raw events" definition={`Every recorded row in the range and filters, newest first, with every field; ${RAW_PAGE} a page. Filter by event name; Load older pages back${state.v1 ? " by time (the server's older reader: rows that share the last row's exact time can be skipped)" : " by time and id, so no row is skipped"}. Times in ${tz}.`}>
      <form className="flex flex-wrap gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); void load(null, null, false); }} data-track-ignore>
        <input type="search" value={name} onChange={(e) => setName(e.target.value)} placeholder="event name, e.g. apply_click" aria-label="Event name"
          className="h-8 w-64 max-w-full rounded-md border border-border bg-background px-2 text-xs text-foreground" />
        <button type="submit" className="h-8 px-3 rounded-md bg-primary text-primary-foreground text-xs font-semibold">Show</button>
      </form>
      {state.v1 ? <p className="text-xs text-muted-foreground mb-2" data-raw-reader="v1">Paged by v1's time cursor: the keyset reader (raw_page) is not on the server yet.</p> : null}
      {state.error ? <Failed error={state.error} onRetry={() => void load(null, null, false)} /> : null}
      {!state.error && !state.loading && data.length === 0 ? <Empty /> : null}
      {data.length ? (
        <DataTable name="raw_events" dense data={data} limit={RAW_PAGE * 10} columns={[
          { key: "at", label: "When", render: (r) => timeIn(r.at, tz) }, { key: "name", label: "Event" }, { key: "route", label: "Page", drill: (r) => drillTo.route(r.route) }, { key: "element", label: "Element" },
          { key: "target_id", label: "Target" }, { key: "visitor_id", label: "Visitor", render: (r) => String(r.visitor_id ?? "").slice(0, 8), drill: (r) => (r.visitor_id ? { who: `v:${String(r.visitor_id)}`, s: "members" } : null) },
          { key: "user_id", label: "Member", render: (r) => String(r.user_id ?? "").slice(0, 8), drill: (r) => (r.user_id ? { who: `u:${String(r.user_id)}`, s: "members" } : null) },
          { key: "consent", label: "Basis" }, { key: "country", label: "Country" }, { key: "device", label: "Device" }, { key: "is_bot", label: "Bot", render: (r) => (r.is_bot ? "yes" : "") },
          { key: "props", label: "Props" },
        ]} />
      ) : null}
      {state.loading ? <Loading rows={2} /> : null}
      {more && data.length && !state.loading ? (
        <button type="button" className="mt-2 text-xs text-primary hover:underline" data-raw-more onClick={() => void load(state.next, state.v1Before, true)}>Load older</button>
      ) : null}
      {data.length ? <p className="text-xs text-muted-foreground mt-1" data-raw-count>{fmt(data.length)} row(s) shown{more ? "" : ", the last page"}.</p> : null}
    </Panel>
  );
}
