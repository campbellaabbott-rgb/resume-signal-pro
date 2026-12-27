/**
 * THE DASHBOARD'S VIEWS. Each reads the one "all" answer it is handed (or
 * asks the edge function for its own: Live, Funnels, Members, Raw events),
 * and each shows loading, empty and error states of its own. Every number
 * names its definition (insights.ts DEFINITIONS, docs/user-analytics-definitions.md).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis,
} from "recharts";
import { fmt, num, obj, pct, rows, type Invoke, type Query, type Row } from "./api";
import { calloutsOf, delta, kpisOf, DEFINITIONS } from "./insights";
import { BarList, CHART, ChartOrTable, DataTable, DeltaBadge, Empty, Failed, Loading, Panel, Spark, States, cellText } from "./ui";

export interface SectionProps {
  all: Row | null;
  loading: boolean;
  error: string | null;
  at: Date | null;
  q: Query;
  invoke: Invoke;
  reload: () => void;
  compare: boolean;
}

const partError = (all: Row | null, key: string): string | null => {
  const e = obj(all?.errors)[key];
  return e ? String(e) : null;
};

const shortDay = (d: unknown) => String(d ?? "").slice(5, 10);
const time = (t: unknown) => {
  const d = new Date(String(t ?? ""));
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });
};

function Series({ data, keys, height = 220 }: { data: Row[]; keys: Array<[string, string, string]>; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
        <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="day" tickFormatter={shortDay} tick={{ fontSize: 11, fill: CHART.muted }} />
        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: CHART.muted }} />
        <RTooltip contentStyle={{ background: "hsl(var(--popover))", border: `1px solid ${CHART.grid}`, fontSize: 12 }} />
        {keys.map(([k, label, color]) => (
          <Area key={k} type="monotone" dataKey={k} name={label} stroke={color} fill={color} fillOpacity={0.12} strokeWidth={1.5} />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
}

// ── Overview ────────────────────────────────────────────────────────────────
export function Overview({ all, loading, error, at, reload, compare }: SectionProps) {
  const kpis = useMemo(() => (all ? kpisOf(all) : []), [all]);
  const callouts = useMemo(() => (all ? calloutsOf(all) : []), [all]);
  const daily = rows(obj(all?.overview).daily);
  if (error) return <Failed error={error} onRetry={reload} />;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3" data-kpis>
        {(loading ? Array.from({ length: 10 }, () => null) : kpis).map((k, i) => (
          <div key={k?.key ?? i} className="rounded-xl border border-border bg-card p-3" data-kpi={k?.key}>
            {k ? (
              <>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs text-muted-foreground truncate">{k.label}</span>
                  <span title={k.definition} className="sr-only">{k.definition}</span>
                </div>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-semibold tabular-nums text-foreground" data-kpi-value>{fmt(k.value)}</span>
                  {compare ? <DeltaBadge value={delta(k.value, k.previous)} good={k.good} /> : null}
                </div>
                <Spark values={k.series} label={k.label} />
                <details className="mt-1">
                  <summary className="text-xs text-muted-foreground cursor-pointer">Definition</summary>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{k.definition}</p>
                </details>
              </>
            ) : <Loading rows={3} />}
          </div>
        ))}
      </div>
      <Panel title="What changed" definition="Written from the numbers above and below, no AI: a KPI moving 20% or more (and by at least 5), searches that found nothing, the biggest funnel drop, top source and country, the most frequent error, rage clicks and silent sources." at={at}>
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
      <Panel title="Every day" definition="Per day in the chosen time zone: distinct people, searches, Check fits, saves and apply clicks, from analytics_events." at={at}>
        <States loading={loading} empty={daily.length === 0}>
          <ChartOrTable
            label="Every day"
            chart={<Series data={daily} keys={[["actors", "Visitors", CHART.primary], ["searches", "Searches", CHART.success], ["applies", "Apply clicks", CHART.warning]]} />}
            table={<DataTable name="daily" data={daily} columns={[{ key: "day", label: "Day" }, ...["actors", "members", "page_views", "searches", "fits", "saves", "applies", "errors", "events"].map((k) => ({ key: k, label: k.replace("_", " "), numeric: true }))]} />}
          />
        </States>
      </Panel>
      <ExistingSummary all={all} loading={loading} at={at} />
    </div>
  );
}

function ExistingSummary({ all, loading, at }: { all: Row | null; loading: boolean; at: Date | null }) {
  const ex = obj(all?.existing);
  const err = partError(all, "existing");
  return (
    <div className="grid md:grid-cols-2 gap-4">
      <Panel title="Funnel events (the /analytics view)" definition="ab_test_events: the funnel and A/B events the site has sent since before this dashboard, per test, variant and step. The classic view keeps every chart of /analytics." at={at}>
        <States loading={loading} error={err} empty={rows(ex.ab_events).length === 0}>
          <DataTable name="ab_events" data={rows(ex.ab_events)} columns={[{ key: "test_name", label: "Test" }, { key: "variant", label: "Variant" }, { key: "event_type", label: "Step" }, { key: "events", label: "Events", numeric: true }, { key: "visitors", label: "Visitors", numeric: true }]} limit={12} />
        </States>
      </Panel>
      <Panel title="Checkouts started" definition="checkout_starts: a Stripe checkout session opened, per product and the page it was opened from." at={at}>
        <States loading={loading} error={err} empty={rows(ex.checkout_starts).length === 0}>
          <DataTable name="checkout_starts" data={rows(ex.checkout_starts)} columns={[{ key: "product_type", label: "Product" }, { key: "origin_path", label: "From" }, { key: "starts", label: "Starts", numeric: true }, { key: "visitors", label: "Visitors", numeric: true }, { key: "amount_cents", label: "Amount", numeric: true, render: (r) => `$${fmt(num(r.amount_cents) / 100, 2)}` }]} limit={8} />
        </States>
      </Panel>
      <Panel title="Tracker stages (all time)" definition="user_applications: rows per status, members holding them, and rows added in the range." at={at}>
        <States loading={loading} error={err} empty={rows(ex.tracker).length === 0}>
          <DataTable name="tracker" data={rows(ex.tracker)} columns={[{ key: "status", label: "Stage" }, { key: "rows", label: "Rows", numeric: true }, { key: "members", label: "Members", numeric: true }, { key: "added_in_range", label: "Added in range", numeric: true }]} filterable={false} />
        </States>
      </Panel>
      <Panel title="Saved searches and job alerts" definition="user_job_searches (saved searches) and job_alerts (email alerts by status), all time and created in the range." at={at}>
        <States loading={loading} error={err} empty={!ex.saved_searches && rows(ex.email_alerts).length === 0}>
          <p className="text-xs text-muted-foreground mb-2">Saved searches: <span className="text-foreground tabular-nums">{fmt(obj(ex.saved_searches).total)}</span> by {fmt(obj(ex.saved_searches).members)} members, {fmt(obj(ex.saved_searches).created)} in range.</p>
          <DataTable name="email_alerts" data={rows(ex.email_alerts)} columns={[{ key: "status", label: "Alert status" }, { key: "alerts", label: "Alerts", numeric: true }, { key: "created_in_range", label: "Created in range", numeric: true }]} filterable={false} />
        </States>
      </Panel>
      <Panel title="Scans" definition="scan_metrics: résumé scans per type and status, with average time and score." at={at}>
        <States loading={loading} error={err} empty={rows(ex.scans).length === 0}>
          <DataTable name="scans" data={rows(ex.scans)} columns={[{ key: "scan_type", label: "Type" }, { key: "status", label: "Status" }, { key: "scans", label: "Scans", numeric: true }, { key: "visitors", label: "Visitors", numeric: true }, { key: "avg_ms", label: "Avg ms", numeric: true }, { key: "avg_score", label: "Avg score", numeric: true }]} limit={10} />
        </States>
      </Panel>
      <Panel title="Sign-ups" definition="auth.users: accounts created in the range, and all accounts." at={at}>
        <States loading={loading} error={err} empty={!ex.sign_ups}>
          <p className="text-sm text-foreground"><span className="text-2xl font-semibold tabular-nums">{fmt(obj(ex.sign_ups).in_range)}</span> in range · {fmt(obj(ex.sign_ups).total)} accounts in all</p>
          <Spark values={rows(obj(ex.sign_ups).daily).map((d) => num(d.n))} label="Sign-ups per day" />
        </States>
      </Panel>
    </div>
  );
}

// ── Live ────────────────────────────────────────────────────────────────────
export const LIVE_REFRESH_MS = 15_000;

export function Live({ q, invoke }: SectionProps) {
  const [data, setData] = useState<Row | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [at, setAt] = useState<Date | null>(null);
  const [paused, setPaused] = useState(false);
  const busy = useRef(false);
  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      setData(obj(await invoke("live", q, { minutes: 30 })));
      setError(null);
      setAt(new Date());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      busy.current = false;
    }
  }, [invoke, q]);
  useEffect(() => {
    void load();
    if (paused) return;
    const id = setInterval(() => { if (document.visibilityState === "visible") void load(); }, LIVE_REFRESH_MS);
    return () => clearInterval(id);
  }, [load, paused]);
  const perMinute = rows(data?.per_minute);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        {[["People now", "actors"], ["Events", "events"], ["Robot events", "bots"]].map(([label, key]) => (
          <div key={key} className="rounded-xl border border-border bg-card p-3">
            <span className="text-xs text-muted-foreground">{label} · last 30 min</span>
            <div className="text-2xl font-semibold tabular-nums text-foreground" data-live={key}>{data ? fmt(data[key]) : "—"}</div>
          </div>
        ))}
      </div>
      <Panel title="Every minute" definition="Events per minute in the last 30 minutes, robots included. Refreshes every 15 seconds while this tab is visible." at={at}
        actions={<button type="button" className="text-xs text-primary hover:underline" onClick={() => setPaused((p) => !p)} aria-pressed={paused}>{paused ? "Resume" : "Pause"}</button>}>
        <States loading={!data && !error} error={error} empty={perMinute.length === 0} onRetry={load} emptyText="Nobody in the last 30 minutes.">
          <ResponsiveContainer width="100%" height={140}>
            <BarChart data={perMinute} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
              <XAxis dataKey="minute" tickFormatter={(m) => String(m).slice(11, 16)} tick={{ fontSize: 10, fill: CHART.muted }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: CHART.muted }} />
              <RTooltip contentStyle={{ background: "hsl(var(--popover))", fontSize: 12 }} />
              <Bar dataKey="n" name="Events" fill={CHART.primary} />
            </BarChart>
          </ResponsiveContainer>
        </States>
      </Panel>
      <div className="grid lg:grid-cols-3 gap-4">
        <Panel title="Pages open now" at={at}>
          <States loading={!data && !error} error={error} empty={rows(data?.pages).length === 0}>
            <BarList data={rows(data?.pages)} labelKey="route" valueKey="n" name="Pages open now" />
          </States>
        </Panel>
        <Panel title="As it happens" className="lg:col-span-2" at={at}>
          <States loading={!data && !error} error={error} empty={rows(data?.recent).length === 0}>
            <DataTable name="live" dense data={rows(data?.recent)} columns={[
              { key: "at", label: "When", render: (r) => time(r.at) }, { key: "actor", label: "Who", render: (r) => String(r.actor ?? "").slice(0, 10) },
              { key: "name", label: "Event" }, { key: "route", label: "Page" }, { key: "element", label: "Element" }, { key: "country", label: "Country" }, { key: "device", label: "Device" },
            ]} limit={60} />
          </States>
        </Panel>
      </div>
    </div>
  );
}

// ── Searches ────────────────────────────────────────────────────────────────
export function Searches({ all, loading, at, reload }: SectionProps) {
  const s = obj(all?.searches), site = obj(s.site), board = obj(s.board);
  const err = partError(all, "searches");
  const terms = rows(site.terms).map((t) => ({ ...t, click_rate: num(t.searches) ? num(t.clicks) / num(t.searches) : 0, apply_rate: num(t.searches) ? num(t.applies) / num(t.searches) : 0 }));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          ["Searches on the site", fmt(site.searches), DEFINITIONS.searches],
          ["…with a result opened", `${fmt(site.with_click)} · ${pct(site.with_click, site.searches)}`, "Searches whose search id was followed by a result_click."],
          ["…with an apply click", `${fmt(site.with_apply)} · ${pct(site.with_apply, site.searches)}`, "Searches whose search id was followed by an apply_click."],
          ["All board calls (every caller)", fmt(board.total), "job_board_search_events: every search the board answered, from the site, the API, the MCP connector, digests and upkeep."],
        ].map(([label, value, def]) => (
          <div key={label} className="rounded-xl border border-border bg-card p-3" title={def}>
            <span className="text-xs text-muted-foreground">{label}</span>
            <div className="text-xl font-semibold tabular-nums text-foreground">{loading ? "…" : value}</div>
          </div>
        ))}
      </div>
      <Panel title="Search terms → clicks, fits, saves, applies" definition="Per search term typed on the site: how many searches, and how many of those searches led to a result opened, a Check fit, a save or an apply click (linked by search id)." at={at}>
        <States loading={loading} error={err} empty={terms.length === 0} onRetry={reload}>
          <DataTable name="search_terms" data={terms} columns={[
            { key: "q", label: "Term" }, { key: "searches", label: "Searches", numeric: true }, { key: "zero", label: "No results", numeric: true },
            { key: "clicks", label: "Opened", numeric: true }, { key: "fits", label: "Check fits", numeric: true }, { key: "saves", label: "Saves", numeric: true },
            { key: "applies", label: "Applies", numeric: true }, { key: "click_rate", label: "Open rate", numeric: true, render: (r) => pct(r.clicks, r.searches) },
            { key: "apply_rate", label: "Apply rate", numeric: true, render: (r) => pct(r.applies, r.searches) },
          ]} />
        </States>
      </Panel>
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="Searches that found nothing" definition="job_board_search_events with no result, every caller: the demand we cannot answer yet." at={at}>
          <States loading={loading} error={err} empty={rows(board.zero_terms).length === 0}>
            <DataTable name="zero_result_terms" data={rows(board.zero_terms)} columns={[{ key: "q", label: "Term" }, { key: "location", label: "Place" }, { key: "n", label: "Searches", numeric: true }]} limit={20} />
          </States>
        </Panel>
        <Panel title="Where a result was opened" definition="result_click events by their position in the list (1 = first result)." at={at}>
          <States loading={loading} error={err} empty={rows(site.positions).length === 0}>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={rows(site.positions).slice(0, 30)} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                <XAxis dataKey="position" tick={{ fontSize: 10, fill: CHART.muted }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: CHART.muted }} />
                <RTooltip contentStyle={{ background: "hsl(var(--popover))", fontSize: 12 }} />
                <Bar dataKey="clicks" name="Clicks" fill={CHART.primary} />
              </BarChart>
            </ResponsiveContainer>
          </States>
        </Panel>
        <Panel title="Top board terms, every caller" definition="job_board_search_events grouped by term: what is searched on the board through the site, the API and agents." at={at}>
          <States loading={loading} error={err} empty={rows(board.top_terms).length === 0}>
            <DataTable name="board_terms" data={rows(board.top_terms)} columns={[{ key: "q", label: "Term" }, { key: "n", label: "Searches", numeric: true }, { key: "zero", label: "No results", numeric: true }]} limit={20} />
          </States>
        </Panel>
        <Panel title="Places and callers" definition="job_board_search_events by place searched, and by caller (web, api, mcp, digest, maintenance)." at={at}>
          <States loading={loading} error={err} empty={rows(board.places).length === 0 && rows(board.callers).length === 0}>
            <div className="grid grid-cols-2 gap-3">
              <BarList data={rows(board.places)} labelKey="location" valueKey="n" name="Places" />
              <BarList data={rows(board.callers)} labelKey="caller" valueKey="n" name="Callers" />
            </div>
          </States>
        </Panel>
        <Panel title="Filters and suggestions used" definition="filter_set, filter_removed and search_suggestion events, by element." at={at}>
          <States loading={loading} error={err} empty={rows(site.suggestions).length === 0}>
            <DataTable name="filters_used" data={rows(site.suggestions)} columns={Object.keys(rows(site.suggestions)[0] ?? { key: 1 }).map((k) => ({ key: k, label: k, numeric: k === "n" || k === "events" }))} limit={15} />
          </States>
        </Panel>
        <Panel title="Board searches per day" definition="job_board_search_events per day, every caller." at={at}>
          <States loading={loading} error={err} empty={rows(board.trend).length === 0}>
            <DataTable name="board_trend" data={rows(board.trend)} columns={Object.keys(rows(board.trend)[0] ?? { day: 1 }).map((k) => ({ key: k, label: k, numeric: k !== "day" }))} limit={14} />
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
      <Panel title="Build a funnel" definition="Two to five steps. A person reaches a step when they did it after the step before, in the range (a signed-in member is one person across devices). tracker:interviewing and tracker:offer are a tracker row moved to that stage." at={at}>
        <div className="flex flex-wrap items-end gap-2">
          {steps.map((s, i) => (
            <label key={i} className="text-xs text-muted-foreground">
              Step {i + 1}
              <input list="funnel-steps" value={s} onChange={(e) => setSteps((x) => x.map((v, j) => (j === i ? e.target.value.trim() : v)))} data-track-value
                className="block h-8 w-44 rounded-md border border-border bg-background px-2 text-xs text-foreground" aria-label={`Funnel step ${i + 1}`} />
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
                <li key={i}>
                  <div className="flex justify-between text-xs mb-0.5">
                    <span className="text-foreground">{i + 1}. {String(r.step)}</span>
                    <span className="tabular-nums text-muted-foreground">{fmt(n)} · {pct(n, first)} of start{i ? ` · ${pct(n, prev)} of step ${i}` : ""}</span>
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

export function Retention({ all, loading, at, reload }: SectionProps) {
  const err = partError(all, "retention");
  const grid = retentionGrid(rows(all?.retention));
  const life = obj(obj(all?.insights).lifecycle);
  const ttv = obj(obj(all?.insights).time_to_value);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[["New", "new", "Members whose first event falls in the range (they may also be Active)."], ["Active", "active", "Members with an event in the 7 days before the range's end."], ["Quiet", "quiet", "Members whose last event was 7 to 14 days before the range's end."], ["At risk", "at_risk", "Members whose last event was 14 to 30 days before the range's end."], ["Churned", "churned", "Members with no event in the 30 days before the range's end."]].map(([label, key, def]) => (
          <div key={key} className="rounded-xl border border-border bg-card p-3" title={def}>
            <span className="text-xs text-muted-foreground">{label}</span>
            <div className="text-xl font-semibold tabular-nums text-foreground" data-lifecycle={key}>{loading ? "…" : fmt(life[key])}</div>
            <span className="text-xs text-muted-foreground">{pct(life[key], life.members)} of members</span>
          </div>
        ))}
      </div>
      <Panel title="Weekly retention" definition="People grouped by the week of their first event (the cohort); each cell is the share of that cohort with any event in the week after (week 0 is the first week). Weeks start Monday in the chosen time zone." at={at}>
        <States loading={loading} error={err} empty={grid.cohorts.length === 0} onRetry={reload}>
          <div className="overflow-x-auto">
            <table className="text-xs" data-retention>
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
                        <td key={w} className="px-2 py-1 text-center tabular-nums text-foreground rounded" style={{ background: `hsl(var(--primary) / ${(0.08 + share * 0.6).toFixed(2)})` }} title={`${fmt(n)} of ${fmt(c.size)}`}>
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
      <Panel title="Time to first value" definition="From a person's first event to their first Check fit, save or apply click: the median and the 90th percentile, among the people who got there in the range." at={at}>
        <States loading={loading} empty={!num(ttv.actors)}>
          <p className="text-sm text-foreground">
            <span className="tabular-nums font-semibold">{fmt(ttv.reached)}</span> of {fmt(ttv.actors)} people ({pct(ttv.reached, ttv.actors)}) reached a first Check fit, save or apply.
            Median <span className="tabular-nums font-semibold">{fmt(ttv.median_minutes, 1)} min</span>, 90th percentile <span className="tabular-nums font-semibold">{fmt(ttv.p90_minutes, 1)} min</span>.
          </p>
        </States>
      </Panel>
    </div>
  );
}

// ── Members (lookup, timelines) ─────────────────────────────────────────────
export function Timeline({ data }: { data: Row }) {
  const visitors = rows(data.visitors), events = rows(data.events), tracker = rows(data.tracker);
  return (
    <div className="space-y-3" data-timeline>
      {visitors.length ? (
        <DataTable name="timeline_visitors" data={visitors} filterable={false} columns={[
          { key: "visitor_id", label: "Browser id" }, { key: "first_seen", label: "First seen", render: (r) => time(r.first_seen) }, { key: "last_seen", label: "Last seen", render: (r) => time(r.last_seen) },
          { key: "first_touch", label: "First came from", render: (r) => cellText(obj(r.first_touch).referrer ?? obj(r.first_touch).utm_source ?? obj(r.first_touch).landing) },
          { key: "country", label: "Country" }, { key: "device", label: "Device" }, { key: "browser", label: "Browser" }, { key: "events", label: "Events", numeric: true },
        ]} />
      ) : null}
      {tracker.length ? <p className="text-xs text-muted-foreground">Tracker: {tracker.map((t) => `${String(t.status)} ${fmt(t.n ?? t.rows)}`).join(" · ")}</p> : null}
      {events.length ? (
        <ol className="relative border-l border-border ml-2 space-y-1.5 max-h-[32rem] overflow-y-auto pr-2">
          {events.map((e, i) => (
            <li key={String(e.event_id ?? i)} className="ml-3">
              <span className="absolute -left-1 mt-1.5 h-2 w-2 rounded-full bg-primary" aria-hidden />
              <span className="text-xs text-muted-foreground tabular-nums">{time(e.at)}</span>{" "}
              <span className="text-xs font-medium text-foreground">{String(e.name)}</span>{" "}
              <span className="text-xs text-muted-foreground">{[e.route, e.element, e.target_id].filter(Boolean).map(String).join(" · ")}</span>
              {e.props && Object.keys(obj(e.props)).length ? <code className="block text-xs text-muted-foreground truncate">{JSON.stringify(e.props)}</code> : null}
            </li>
          ))}
        </ol>
      ) : <Empty text="No events for this person." />}
    </div>
  );
}

export function Members({ all, loading, at, q, invoke }: SectionProps) {
  const [needle, setNeedle] = useState("");
  const [found, setFound] = useState<Row | null>(null);
  const [timeline, setTimeline] = useState<Row | null>(null);
  const [state, setState] = useState<{ loading: boolean; error: string | null }>({ loading: false, error: null });
  const open = useCallback(async (args: { visitor?: string; user?: string }) => {
    setState({ loading: true, error: null });
    try {
      setTimeline(obj(await invoke("timeline", q, args)));
      setState({ loading: false, error: null });
    } catch (e) {
      setState({ loading: false, error: e instanceof Error ? e.message : String(e) });
    }
  }, [invoke, q]);
  const search = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!needle.trim()) return;
    setState({ loading: true, error: null });
    setTimeline(null);
    try {
      const r = obj(await invoke("lookup", q, { q: needle.trim() }));
      setFound(r);
      setState({ loading: false, error: null });
      const users = rows(r.users), visitors = rows(r.visitors);
      if (users.length === 1) void open({ user: String(users[0].user_id ?? users[0].id) });
      else if (!users.length && visitors.length === 1) void open({ visitor: String(visitors[0].visitor_id) });
    } catch (err) {
      setState({ loading: false, error: err instanceof Error ? err.message : String(err) });
    }
  };
  const actors = rows(all?.actors);
  return (
    <div className="space-y-4">
      <Panel title="Find a person or a job" definition="An email (a member's account), a member id, a visitor id, or a job id: every event that names it, oldest browser first." at={at}>
        <form onSubmit={search} className="flex gap-2" role="search" data-track-ignore>
          <input id="analytics-lookup" type="search" value={needle} onChange={(e) => setNeedle(e.target.value)} placeholder="email, member id, visitor id or job id   (press /)"
            className="h-9 flex-1 rounded-md border border-border bg-background px-3 text-sm text-foreground" aria-label="Find a person or a job" />
          <button type="submit" className="h-9 px-4 rounded-md bg-primary text-primary-foreground text-sm font-semibold">Find</button>
        </form>
        {state.error ? <div className="mt-3"><Failed error={state.error} /></div> : null}
        {found ? (
          <div className="mt-3 space-y-2">
            {rows(found.users).map((u, i) => (
              <button key={i} type="button" onClick={() => void open({ user: String(u.user_id ?? u.id) })} className="block text-left text-xs text-primary hover:underline">
                Member {String(u.email ?? u.user_id ?? u.id)} · joined {time(u.created_at)}
              </button>
            ))}
            {rows(found.visitors).slice(0, 20).map((v, i) => (
              <button key={i} type="button" onClick={() => void open(v.user_id ? { user: String(v.user_id) } : { visitor: String(v.visitor_id) })} className="block text-left text-xs text-primary hover:underline">
                Browser {String(v.visitor_id).slice(0, 8)}… · {cellText(v.country)} · {cellText(v.device)} · {fmt(v.events)} events · last {time(v.last_seen)}
              </button>
            ))}
            {rows(found.job_events).length ? (
              <DataTable name="job_events" data={rows(found.job_events)} columns={Object.keys(rows(found.job_events)[0]).map((k) => ({ key: k, label: k, numeric: k === "n" || k === "events" || k === "actors" }))} />
            ) : null}
            {!rows(found.users).length && !rows(found.visitors).length && !rows(found.job_events).length ? <Empty text="Nothing matches." /> : null}
          </div>
        ) : null}
      </Panel>
      {state.loading ? <Loading /> : timeline ? <Panel title="Timeline"><Timeline data={timeline} /></Panel> : null}
      <Panel title="Most active people" definition="People ranked by events in the range; a signed-in member is one row across devices. Choose one for the timeline." at={at}>
        <States loading={loading} error={partError(all, "actors")} empty={actors.length === 0}>
          <DataTable name="actors" data={actors} columns={[
            { key: "actor", label: "Who", render: (r) => (
              <button type="button" className="text-primary hover:underline" onClick={() => void open(r.user_id ? { user: String(r.user_id) } : { visitor: String(r.visitor_id) })}>
                {r.user_id ? `member ${String(r.user_id).slice(0, 8)}…` : `browser ${String(r.visitor_id ?? "").slice(0, 8)}…`}
              </button>) },
            { key: "events", label: "Events", numeric: true }, { key: "searches", label: "Searches", numeric: true }, { key: "first_at", label: "First", render: (r) => time(r.first_at) },
            { key: "last_at", label: "Last", render: (r) => time(r.last_at) }, { key: "source_class", label: "Source" }, { key: "country", label: "Country" }, { key: "device", label: "Device" },
          ]} />
        </States>
      </Panel>
    </div>
  );
}

// ── Sources ─────────────────────────────────────────────────────────────────
const topCols = [{ key: "key", label: "Value" }, { key: "actors", label: "People", numeric: true }, { key: "events", label: "Events", numeric: true }];

export function Sources({ all, loading, at }: SectionProps) {
  const conv = obj(obj(all?.insights).conversion);
  const convCols = [{ key: "key", label: "Value" }, { key: "actors", label: "People", numeric: true }, { key: "searched", label: "Searched", numeric: true }, { key: "fitted", label: "Check fit", numeric: true }, { key: "saved", label: "Saved", numeric: true }, { key: "applied", label: "Applied", numeric: true }, { key: "rate", label: "Search → apply", numeric: true, render: (r: Row) => pct(r.applied, r.searched) }];
  const part = (title: string, key: string, def: string) => (
    <Panel key={key} title={title} definition={def} at={at}>
      <States loading={loading} error={partError(all, key)} empty={rows(all?.[key]).length === 0}>
        <BarList data={rows(all?.[key])} labelKey="key" valueKey="actors" name={title} />
        <details className="mt-2"><summary className="text-xs text-muted-foreground cursor-pointer">Table</summary><DataTable name={key} data={rows(all?.[key])} columns={topCols} /></details>
      </States>
    </Panel>
  );
  return (
    <div className="space-y-4">
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {part("Source", "sources", "How each visit started: organic search, an AI assistant, social, email, a referral, paid, or direct. First event of each visit (source_class).")}
        {part("Referrers", "referrers", "The referring site of each visit's first page (session_start).")}
        {part("Campaigns", "campaigns", "utm_campaign of each visit's first page.")}
        {part("Landing pages", "landings", "The first page of each visit.")}
        {part("Countries", "countries", "Approximate country from the network's geo header or, when an identifier may be kept, the browser's time zone.")}
        {part("Devices", "devices", "Device type from the browser's user agent.")}
        {part("Browsers", "browsers", "Browser family from the user agent.")}
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="Search → apply by source" definition="Per source: people, and how many of them searched, ran a Check fit, saved and clicked apply in the range." at={at}>
          <States loading={loading} error={partError(all, "insights")} empty={rows(conv.by_source).length === 0}>
            <DataTable name="conversion_by_source" data={rows(conv.by_source)} columns={convCols} />
          </States>
        </Panel>
        <Panel title="Search → apply by country" definition="The same per country." at={at}>
          <States loading={loading} error={partError(all, "insights")} empty={rows(conv.by_country).length === 0}>
            <DataTable name="conversion_by_country" data={rows(conv.by_country)} columns={convCols} />
          </States>
        </Panel>
      </div>
    </div>
  );
}

// ── Pages & clicks ──────────────────────────────────────────────────────────
export function PagesClicks({ all, loading, at }: SectionProps) {
  const paths = obj(all?.paths);
  const moves = rows(paths.moves);
  return (
    <div className="space-y-4">
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="Pages viewed" definition="page_view events per route (the path with ids folded), people and views." at={at}>
          <States loading={loading} error={partError(all, "routes")} empty={rows(all?.routes).length === 0}>
            <DataTable name="pages" data={rows(all?.routes)} columns={topCols} />
          </States>
        </Panel>
        <Panel title="Most clicked elements" definition="click events per element: data-track name, else role and accessible name (button:Save)." at={at}>
          <States loading={loading} error={partError(all, "elements")} empty={rows(all?.elements).length === 0}>
            <DataTable name="elements" data={rows(all?.elements)} columns={topCols} />
          </States>
        </Panel>
      </div>
      <Panel title="Paths: page → next page" definition="Each page view and the page the same visit opened next; the widest flows first. Exits are page views with no next page in the visit." at={at}>
        <States loading={loading} error={partError(all, "paths")} empty={moves.length === 0 && rows(paths.exits).length === 0}>
          <div className="grid lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-1" data-flow>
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
            </div>
            <div>
              <h4 className="text-xs font-medium text-muted-foreground mb-1">Where visits ended</h4>
              <BarList data={rows(paths.exits)} labelKey="route" valueKey="n" name="Exit pages" />
            </div>
          </div>
        </States>
      </Panel>
      <Panel title="Rage and dead clicks" definition="Rage: three clicks on one element within two seconds. Dead: a click on a button or link after which nothing on the page, no request and no address changed for a second." at={at}>
        <States loading={loading} error={partError(all, "frustration")} empty={rows(all?.frustration).length === 0} emptyText="No rage or dead clicks in this range.">
          <DataTable name="frustration" data={rows(all?.frustration)} columns={[{ key: "kind", label: "Kind" }, { key: "route", label: "Page" }, { key: "element", label: "Element" }, { key: "events", label: "Clicks", numeric: true }, { key: "actors", label: "People", numeric: true }]} />
        </States>
      </Panel>
      <Panel title="Every event name" definition="Every event type recorded in the range, with people and counts." at={at}>
        <States loading={loading} error={partError(all, "events")} empty={rows(all?.events).length === 0}>
          <DataTable name="event_names" data={rows(all?.events)} columns={topCols} />
        </States>
      </Panel>
    </div>
  );
}

// ── Jobs demand ─────────────────────────────────────────────────────────────
export function JobsDemand({ all, loading, at }: SectionProps) {
  const demand = rows(obj(all?.insights).demand);
  const misses = rows(obj(all?.existing).board_misses);
  return (
    <div className="space-y-4">
      <Panel title="Demand against supply, per search term" definition="Searches for a term (at least two in the range, job_board_search_events, every caller) against the median number of jobs those searches found. Demand per job = searches ÷ median jobs: the higher, the more the board should add for it." at={at}>
        <States loading={loading} error={partError(all, "insights")} empty={demand.length === 0}>
          <ChartOrTable
            label="Demand against supply"
            chart={
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={demand.slice(0, 20)} layout="vertical" margin={{ top: 4, right: 16, left: 40, bottom: 0 }}>
                  <XAxis type="number" tick={{ fontSize: 10, fill: CHART.muted }} />
                  <YAxis type="category" dataKey="q" width={120} tick={{ fontSize: 10, fill: CHART.muted }} />
                  <RTooltip contentStyle={{ background: "hsl(var(--popover))", fontSize: 12 }} />
                  <Bar dataKey="searches" name="Searches" fill={CHART.primary} />
                  <Bar dataKey="supply" name="Median jobs found" fill={CHART.success} />
                </BarChart>
              </ResponsiveContainer>
            }
            table={<DataTable name="demand" data={demand} columns={[{ key: "q", label: "Term" }, { key: "searches", label: "Searches", numeric: true }, { key: "supply", label: "Median jobs", numeric: true }, { key: "zero", label: "No results", numeric: true }, { key: "demand_per_job", label: "Demand per job", numeric: true, render: (r) => fmt(r.demand_per_job, 2) }]} />}
          />
        </States>
      </Panel>
      <Panel title="Searches the board missed" definition="job_board_search_misses: searches the board logged as unanswered, by term, place and source." at={at}>
        <States loading={loading} error={partError(all, "existing")} empty={misses.length === 0}>
          <DataTable name="board_misses" data={misses} columns={[{ key: "q", label: "Term" }, { key: "location", label: "Place" }, { key: "src", label: "Source" }, { key: "n", label: "Searches", numeric: true }]} />
        </States>
      </Panel>
      <Panel title="Board clicks (the board's own log)" definition="job_board_search_clicks: results opened and apply links followed, as the board logged them, with the average position." at={at}>
        <States loading={loading} error={partError(all, "existing")} empty={rows(obj(all?.existing).board_clicks).length === 0}>
          <DataTable name="board_clicks" data={rows(obj(all?.existing).board_clicks)} filterable={false} columns={[{ key: "kind", label: "Kind" }, { key: "clicks", label: "Clicks", numeric: true }, { key: "searches", label: "Searches", numeric: true }, { key: "avg_position", label: "Avg position", numeric: true, render: (r) => fmt(r.avg_position, 1) }]} />
        </States>
      </Panel>
    </div>
  );
}

// ── Agents & API ────────────────────────────────────────────────────────────
export function Agents({ all, loading, at }: SectionProps) {
  const a = obj(all?.agents);
  const board = obj(obj(all?.searches).board);
  return (
    <div className="space-y-4">
      <Panel title="MCP calls per day" definition="mcp_calls_daily: connector calls per day, every tool and outcome." at={at}>
        <States loading={loading} error={partError(all, "agents")} empty={rows(a.mcp_daily).length === 0}>
          <ResponsiveContainer width="100%" height={180}>
            <LineChart data={rows(a.mcp_daily)} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid stroke={CHART.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="day" tickFormatter={shortDay} tick={{ fontSize: 10, fill: CHART.muted }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: CHART.muted }} />
              <RTooltip contentStyle={{ background: "hsl(var(--popover))", fontSize: 12 }} />
              <Line type="monotone" dataKey="calls" name="Calls" stroke={CHART.primary} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </States>
      </Panel>
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="MCP calls per tool" definition="mcp_calls_daily grouped by tool, host, surface and outcome." at={at}>
          <States loading={loading} error={partError(all, "agents")} empty={rows(a.mcp).length === 0}>
            <DataTable name="mcp_tools" data={rows(a.mcp)} columns={[{ key: "tool", label: "Tool" }, { key: "host", label: "Host" }, { key: "surface", label: "Surface" }, { key: "outcome", label: "Outcome" }, { key: "calls", label: "Calls", numeric: true }]} />
          </States>
        </Panel>
        <Panel title="API calls per key" definition="api_usage joined to api_keys: calls per key (prefix, name, tier) and endpoint." at={at}>
          <States loading={loading} error={partError(all, "agents")} empty={rows(a.api).length === 0}>
            <DataTable name="api_keys" data={rows(a.api)} columns={[{ key: "key_prefix", label: "Key" }, { key: "name", label: "Name" }, { key: "tier", label: "Tier" }, { key: "endpoint", label: "Endpoint" }, { key: "calls", label: "Calls", numeric: true }]} />
          </States>
        </Panel>
      </div>
      <Panel title="What agents search for" definition="job_board_search_events whose caller is the API or the MCP connector, by term and place." at={at}>
        <States loading={loading} error={partError(all, "searches")} empty={rows(board.agent_terms).length === 0}>
          <DataTable name="agent_terms" data={rows(board.agent_terms)} columns={[{ key: "caller", label: "Caller" }, { key: "q", label: "Term" }, { key: "location", label: "Place" }, { key: "n", label: "Searches", numeric: true }]} />
        </States>
      </Panel>
    </div>
  );
}

// ── Errors & speed ──────────────────────────────────────────────────────────
export function ErrorsSpeed({ all, loading, at }: SectionProps) {
  const h = obj(all?.health);
  const vitals = rows(h.vitals);
  const good: Record<string, number> = { LCP: 2500, INP: 200, CLS: 0.1, FCP: 1800, TTFB: 800 };
  return (
    <div className="space-y-4">
      <Panel title="Speed (Core Web Vitals, 75th percentile)" definition="web_vital events from real visits: the 75th percentile per page and metric. Green when under Google's 'good' line (LCP 2.5 s, INP 200 ms, CLS 0.1, FCP 1.8 s, TTFB 0.8 s)." at={at}>
        <States loading={loading} error={partError(all, "health")} empty={vitals.length === 0}>
          <DataTable name="vitals" data={vitals} columns={[{ key: "route", label: "Page" }, { key: "metric", label: "Metric" }, { key: "n", label: "Samples", numeric: true },
            { key: "p75", label: "p75", numeric: true, render: (r) => {
              const limit = good[String(r.metric)];
              const v = num(r.p75);
              return <span className={limit !== undefined ? (v <= limit ? "text-success" : "text-destructive") : ""}>{fmt(v, String(r.metric) === "CLS" ? 3 : 0)}</span>;
            } }]} />
        </States>
      </Panel>
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="Front-end errors" definition="error events: uncaught errors and rejected promises in visitors' browsers (message with emails and long numbers masked)." at={at}>
          <States loading={loading} error={partError(all, "health")} empty={rows(h.errors).length === 0} emptyText="No front-end errors in this range.">
            <DataTable name="frontend_errors" data={rows(h.errors)} columns={[{ key: "message", label: "Message" }, { key: "route", label: "Page" }, { key: "n", label: "Times", numeric: true }, { key: "actors", label: "People", numeric: true }, { key: "last_at", label: "Last", render: (r) => time(r.last_at) }]} />
          </States>
        </Panel>
        <Panel title="Failed and slow calls" definition="fetch_failed events: a call to one of our functions that failed or answered 4xx/5xx in the visitor's browser." at={at}>
          <States loading={loading} error={partError(all, "health")} empty={rows(h.fetch_failures).length === 0} emptyText="No failed calls in this range.">
            <DataTable name="fetch_failures" data={rows(h.fetch_failures)} columns={[{ key: "fn", label: "Function" }, { key: "status", label: "Status" }, { key: "route", label: "Page" }, { key: "n", label: "Times", numeric: true }, { key: "last_at", label: "Last", render: (r) => time(r.last_at) }]} />
          </States>
        </Panel>
      </div>
      <Panel title="Server errors" definition="error_telemetry: errors our edge functions logged, per function and code." at={at}>
        <States loading={loading} error={partError(all, "existing")} empty={rows(obj(all?.existing).server_errors).length === 0} emptyText="No server errors in this range.">
          <DataTable name="server_errors" data={rows(obj(all?.existing).server_errors)} columns={[{ key: "function_name", label: "Function" }, { key: "error_type", label: "Type" }, { key: "error_code", label: "Code" }, { key: "http_status", label: "HTTP" }, { key: "n", label: "Times", numeric: true }, { key: "last_at", label: "Last", render: (r) => time(r.last_at) }]} />
        </States>
      </Panel>
    </div>
  );
}

// ── Data quality ────────────────────────────────────────────────────────────
export function DataQuality({ all, loading, at, q, invoke }: SectionProps) {
  const dq = obj(all?.quality);
  const shares = obj(dq.shares);
  const [check, setCheck] = useState<Row | null>(null);
  useEffect(() => {
    let live = true;
    invoke("rollup_check", q, {}).then((r) => { if (live) setCheck(obj(r)); }, () => undefined);
    return () => { live = false; };
  }, [invoke, q]);
  const silent = rows(dq.silent);
  return (
    <div className="space-y-4">
      {silent.length ? (
        <div role="alert" className="rounded-xl border border-destructive bg-destructive/10 p-3 text-sm text-foreground" data-silent-banner>
          <strong className="font-semibold">Silent sources: </strong>
          {silent.map((s) => `${String(s.source)} (last ${s.last_at ? time(s.last_at) : "never"})`).join(", ")}. A source past its normal gap may have stopped recording.
        </div>
      ) : null}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[["Events", "events", null], ["No visitor id", "no_visitor", "events"], ["No page", "no_route", "events"], ["Robot rows", "bots", "events"], ["Cookieless", "cookieless", "events"]].map(([label, key, of]) => (
          <div key={String(key)} className="rounded-xl border border-border bg-card p-3">
            <span className="text-xs text-muted-foreground">{label}</span>
            <div className="text-xl font-semibold tabular-nums text-foreground">{loading ? "…" : fmt(shares[String(key)])}</div>
            {of ? <span className="text-xs text-muted-foreground">{pct(shares[String(key)], shares[String(of)])}</span> : null}
          </div>
        ))}
      </div>
      <Panel title="Events per hour (last 7 days of the range)" definition="analytics_events per hour; a gap is an hour nothing was recorded." at={at}>
        <States loading={loading} error={partError(all, "quality")} empty={rows(dq.hours).length === 0}>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={rows(dq.hours)} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
              <XAxis dataKey="hour" tickFormatter={(h) => String(h).slice(5, 13).replace("T", " ")} tick={{ fontSize: 10, fill: CHART.muted }} minTickGap={24} />
              <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: CHART.muted }} />
              <RTooltip contentStyle={{ background: "hsl(var(--popover))", fontSize: 12 }} />
              <Bar dataKey="events" name="Events" fill={CHART.primary} />
              <Bar dataKey="bots" name="Robots" fill={CHART.muted} />
            </BarChart>
          </ResponsiveContainer>
        </States>
      </Panel>
      <div className="grid lg:grid-cols-2 gap-4">
        <Panel title="Last row per source" definition="The newest row of every table this dashboard reads, against that source's normal gap." at={at}>
          <States loading={loading} error={partError(all, "quality")} empty={rows(dq.sources).length === 0}>
            <DataTable name="sources_recency" data={rows(dq.sources)} filterable={false} columns={[{ key: "source", label: "Source" }, { key: "present", label: "Table", render: (r) => (r.present ? "yes" : "missing") }, { key: "last_at", label: "Last row", render: (r) => time(r.last_at) }, { key: "silent", label: "State", render: (r) => (r.silent ? <span className="text-destructive">silent</span> : <span className="text-success">recording</span>) }]} />
          </States>
        </Panel>
        <Panel title="Daily totals against raw rows (yesterday, UTC)" definition="analytics_daily (the hourly rollup) summed for yesterday against a count of yesterday's raw events. The two must be equal." at={at}>
          {check ? (
            <p className="text-sm text-foreground" data-rollup-check>
              {String(check.day)}: rollup <span className="tabular-nums font-semibold">{fmt(check.rollup)}</span>, raw <span className="tabular-nums font-semibold">{fmt(check.raw)}</span>{" "}
              {num(check.rollup) === num(check.raw) ? <span className="text-success">· equal</span> : <span className="text-destructive">· differ by {fmt(Math.abs(num(check.rollup) - num(check.raw)))}</span>}
            </p>
          ) : <Loading rows={1} />}
          <p className="text-xs text-muted-foreground mt-2">Send retries recorded: {fmt(shares.send_retries)} (a browser whose first sends failed and later went through).</p>
        </Panel>
      </div>
    </div>
  );
}

// ── Raw events ──────────────────────────────────────────────────────────────
export function RawEvents({ q, invoke }: SectionProps) {
  const [name, setName] = useState("");
  const [data, setData] = useState<Row[]>([]);
  const [state, setState] = useState<{ loading: boolean; error: string | null; done: boolean }>({ loading: true, error: null, done: false });
  const load = useCallback(async (before: string | null, append: boolean) => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const r = rows(await invoke("raw", q, { name: name.trim() || undefined, before: before ?? undefined, limit: 100 }));
      setData((d) => (append ? [...d, ...r] : r));
      setState({ loading: false, error: null, done: r.length < 400 });
    } catch (e) {
      setState({ loading: false, error: e instanceof Error ? e.message : String(e), done: true });
    }
  }, [invoke, q, name]);
  useEffect(() => { void load(null, false); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Panel title="Raw events" definition="Every recorded row, newest first, with every field. Filter by event name; Load older pages back.">
      <form className="flex gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); void load(null, false); }} data-track-ignore>
        <input type="search" value={name} onChange={(e) => setName(e.target.value)} placeholder="event name, e.g. apply_click" aria-label="Event name"
          className="h-8 w-64 rounded-md border border-border bg-background px-2 text-xs text-foreground" />
        <button type="submit" className="h-8 px-3 rounded-md bg-primary text-primary-foreground text-xs font-semibold">Show</button>
      </form>
      {state.error ? <Failed error={state.error} onRetry={() => void load(null, false)} /> : null}
      {!state.error && !state.loading && data.length === 0 ? <Empty /> : null}
      {data.length ? (
        <DataTable name="raw_events" dense data={data} limit={400} columns={[
          { key: "at", label: "When", render: (r) => time(r.at) }, { key: "name", label: "Event" }, { key: "route", label: "Page" }, { key: "element", label: "Element" },
          { key: "target_id", label: "Target" }, { key: "visitor_id", label: "Visitor", render: (r) => String(r.visitor_id ?? "").slice(0, 8) }, { key: "user_id", label: "Member", render: (r) => String(r.user_id ?? "").slice(0, 8) },
          { key: "consent", label: "Basis" }, { key: "country", label: "Country" }, { key: "device", label: "Device" }, { key: "is_bot", label: "Bot", render: (r) => (r.is_bot ? "yes" : "") },
          { key: "props", label: "Props" },
        ]} />
      ) : null}
      {state.loading ? <Loading rows={2} /> : null}
      {!state.done && data.length ? (
        <button type="button" className="mt-2 text-xs text-primary hover:underline" onClick={() => void load(String(data[data.length - 1].at), true)}>Load older</button>
      ) : null}
    </Panel>
  );
}
