/**
 * THE OWNER'S ANALYTICS DASHBOARD, /admin/analytics (feat/1227-user-analytics).
 *
 * Behind the admin password (AdminAuthGate; the analytics-dashboard edge
 * function checks it with adminKeyAccepted, the same check get-analytics
 * makes). Never indexed (OwnerOnly in App.tsx, SEO noIndex here, /admin/ in
 * robots.txt, absent from the sitemap). English only: the owner's page.
 *
 * One request fills every view ("all"); Live, Funnels, Members and Raw
 * events ask for their own. Every choice (section, range, compare, filters,
 * time zone) is in the address, so a view can be bookmarked or shared with
 * the owner's other tab. Keys: "/" finds a person, "g" then a letter opens a
 * section (g o Overview, g l Live, g s Searches, g f Funnels, g r Retention,
 * g m Members, g u Sources, g p Pages, g j Jobs demand, g a Agents, g e Errors,
 * g q Data quality, g x Raw), 1-4 pick Today/7d/30d/90d, "c" compare, "h"
 * humans only, "r" reloads, "?" lists them, Esc closes a drill-down.
 *
 * Every number says what it is counted on: the line under the filters names
 * the days (midnight to midnight in the chosen zone, the same days the server
 * groups by), humans only or not, the filters, and the comparison period;
 * a card whose source differs (UTC days, every caller, no filters, all time)
 * carries a chip saying so. A part of the "all" answer that failed shows
 * "failed" on its own cards and in a banner; it never reads as 0.
 */
import { Fragment, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Activity, BarChart3, Bot, Briefcase, Database, Filter, Gauge, LayoutDashboard, ListTree, MousePointerClick, RefreshCw, Repeat, Search, ShieldCheck, Users, Waypoints,
} from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import { AdminAuthGate } from "@/components/dashboard/AdminAuthGate";
import { invokeDashboard, obj, timeIn, type Filter as F, type Invoke, type Query, type Row } from "./analytics/api";
import { comparisonRange, DEFAULT_TZ, describeDays, describeRange, PRESETS, rangeDays, rangeFor, utcDays, validTz, zoneLabel, type Preset } from "./analytics/range";
import { type Previous } from "./analytics/insights";
import { DrillPanel, parseDrill } from "./analytics/drill";
import {
  Agents, DataQuality, ErrorsSpeed, Funnels, JobsDemand, Live, Members, Overview, PagesClicks, RawEvents, Retention, Searches, Sources, type SectionProps,
} from "./analytics/sections";
import { DrillContext, Failed, Loading, SectionBoundary } from "./analytics/ui";

const Classic = lazy(() => import("@/pages/AnalyticsDashboard"));

export const SECTIONS = [
  { id: "overview", label: "Overview", key: "o", icon: LayoutDashboard, C: Overview },
  { id: "live", label: "Live", key: "l", icon: Activity, C: Live },
  { id: "searches", label: "Searches", key: "s", icon: Search, C: Searches },
  { id: "funnels", label: "Funnels", key: "f", icon: Filter, C: Funnels },
  { id: "retention", label: "Retention", key: "r", icon: Repeat, C: Retention },
  { id: "members", label: "Members", key: "m", icon: Users, C: Members },
  { id: "sources", label: "Sources", key: "u", icon: Waypoints, C: Sources },
  { id: "pages", label: "Pages & clicks", key: "p", icon: MousePointerClick, C: PagesClicks },
  { id: "demand", label: "Jobs demand", key: "j", icon: Briefcase, C: JobsDemand },
  { id: "agents", label: "Agents & API", key: "a", icon: Bot, C: Agents },
  { id: "errors", label: "Errors & speed", key: "e", icon: Gauge, C: ErrorsSpeed },
  { id: "quality", label: "Data quality", key: "q", icon: ShieldCheck, C: DataQuality },
  { id: "raw", label: "Raw events", key: "x", icon: Database, C: RawEvents },
  { id: "classic", label: "Classic /analytics", key: "c", icon: BarChart3, C: null },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

const TZ_CHOICES = [DEFAULT_TZ, "America/Chicago", "America/Denver", "America/Los_Angeles", "UTC", "Europe/London", "Europe/Berlin", "Asia/Kolkata", "Asia/Manila"];

/** The page's state, read from and written to the address. */
export function useDashboardState() {
  const [params, setParams] = useSearchParams();
  const section = (SECTIONS.find((s) => s.id === params.get("s"))?.id ?? "overview") as SectionId;
  const preset = ((PRESETS as readonly string[]).includes(params.get("r") ?? "") ? params.get("r") : "7d") as Preset;
  const tz = validTz(params.get("tz"));
  const filter: F = {
    tz,
    humans_only: params.get("humans") !== "0",
    all_searches: params.get("all") === "1" || undefined,
    // Board searches count people (site, MCP, API) unless the owner asks for every caller, our own checks included (round 3 review).
    search_callers: params.get("callers") === "all" ? "all" : undefined,
    source: params.get("source") || undefined,
    country: params.get("country") || undefined,
    device: params.get("device") || undefined,
    signed_in: (params.get("signed") as "yes" | "no" | null) || undefined,
  };
  const compare = params.get("cmp") !== "0";
  const set = useCallback((patch: Record<string, string | null>) => {
    setParams((p) => {
      const n = new URLSearchParams(p);
      for (const [k, v] of Object.entries(patch)) {
        if (v === null || v === "") n.delete(k);
        else n.set(k, v);
      }
      return n;
    }, { replace: true });
  }, [setParams]);
  return { params, section, preset, tz, filter, compare, set, from: params.get("from") ?? "", to: params.get("to") ?? "" };
}

/** The active filters, as words, for the basis line and the filter chips. */
export function filterWords(f: F): Array<{ key: string; param: string; text: string }> {
  const out: Array<{ key: string; param: string; text: string }> = [];
  if (f.source) out.push({ key: "source", param: "source", text: `source: ${f.source}` });
  if (f.country) out.push({ key: "country", param: "country", text: `country: ${f.country}` });
  if (f.device) out.push({ key: "device", param: "device", text: `device: ${f.device}` });
  if (f.signed_in) out.push({ key: "signed_in", param: "signed", text: f.signed_in === "yes" ? "signed-in members" : "not signed in" });
  if (f.all_searches) out.push({ key: "all_searches", param: "all", text: "all searches (browse and listing loads too)" });
  if (f.search_callers === "all") out.push({ key: "search_callers", param: "callers", text: "board searches by every caller (our own checks, digests and unlabelled calls too)" });
  return out;
}

const SHORTCUTS: Array<[string, string]> = [
  ["/", "Find a person (Members)"], ["g then a letter", "Open a section (letters beside each section)"], ["1 2 3 4", "Today, 7 days, 30 days, 90 days"],
  ["c", "Compare with the previous period on or off"], ["h", "Humans only on or off"], ["r", "Reload"], ["Esc", "Close the drill-down, the timeline or this help"], ["?", "This help"],
];

export function Dashboard({ invoke = invokeDashboard, now: nowProp = () => Date.now() }: { invoke?: Invoke; now?: () => number }) {
  const st = useDashboardState();
  // One clock for the whole page (a new function each render would re-run every reader).
  const nowRef = useRef(nowProp);
  nowRef.current = nowProp;
  const now = useCallback(() => nowRef.current(), []);
  const [tick, setTick] = useState(0);
  const [help, setHelp] = useState(false);
  const filterKey = JSON.stringify(st.filter);
  const custom = useMemo(() => ({ from: st.from, to: st.to }), [st.from, st.to]);
  const { q, days, utc, prevRange } = useMemo(() => {
    const t = now();
    const r = rangeFor(st.preset, st.tz, t, custom);
    return {
      q: { from: r.from, to: r.to, filter: st.filter } as Query,
      days: rangeDays(st.preset, st.tz, t, custom),
      utc: utcDays(r),
      prevRange: comparisonRange(st.preset, st.tz, t, custom),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.preset, st.tz, custom, filterKey, tick, now]);
  const [all, setAll] = useState<Row | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unauthorized, setUnauthorized] = useState(false);
  const [at, setAt] = useState<Date | null>(null);
  const [prev, setPrev] = useState<Previous | undefined>(undefined);
  const seq = useRef(0);

  useEffect(() => {
    const mine = ++seq.current;
    setLoading(true);
    setError(null);
    invoke("all", q).then(
      (d) => { if (mine === seq.current) { setAll(obj(d)); setAt(new Date(now())); setLoading(false); } },
      (e) => {
        if (mine !== seq.current) return;
        const status = (e as { status?: number | null }).status;
        if (status === 401) setUnauthorized(true);
        setError(e instanceof Error ? e.message : String(e));
        setLoading(false);
      },
    );
  }, [invoke, q, now]);

  // The comparison period, like for like (range.ts comparisonRange): its own
  // overview and existing reads, so the deltas never mix a partial day with a
  // whole one.
  useEffect(() => {
    if (!st.compare) { setPrev({ off: true }); return; }
    let live = true;
    setPrev(undefined);
    const pq: Query = { from: prevRange.from, to: prevRange.to, filter: st.filter };
    Promise.allSettled([invoke("overview", pq), invoke("existing", pq)]).then(([o, e]) => {
      if (!live) return;
      const errors: Record<string, string> = {};
      if (o.status === "rejected") errors.overview = o.reason instanceof Error ? o.reason.message : String(o.reason);
      if (e.status === "rejected") errors.existing = e.reason instanceof Error ? e.reason.message : String(e.reason);
      setPrev({ overview: o.status === "fulfilled" ? o.value : undefined, existing: e.status === "fulfilled" ? e.value : undefined, errors });
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoke, prevRange.from, prevRange.to, filterKey, st.compare]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const drillTarget = parseDrill(st.params.get("drill"));
  const who = st.params.get("who");

  // Keyboard: "/" finds a person, "g" + letter opens a section, digits pick a
  // range, "c" compare, "h" humans only, "r" reloads, "?" help, Esc closes.
  useEffect(() => {
    let g = 0;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === "Escape") {
        if (help) { setHelp(false); return; }
        if (st.params.get("drill")) { st.set({ drill: null }); return; }
        if (st.params.get("who")) { st.set({ who: null }); return; }
        return;
      }
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        st.set({ s: "members" });
        setTimeout(() => document.getElementById("analytics-lookup")?.focus(), 50);
        return;
      }
      if (e.key === "?") { setHelp((h) => !h); return; }
      if (e.key === "g") { g = Date.now(); return; }
      if (Date.now() - g < 1500) {
        const s = SECTIONS.find((x) => x.key === e.key);
        if (s) { st.set({ s: s.id }); g = 0; return; }
      }
      const preset = ({ "1": "today", "2": "7d", "3": "30d", "4": "90d" } as Record<string, string>)[e.key];
      if (preset) { st.set({ r: preset }); return; }
      if (e.key === "c") { st.set({ cmp: st.compare ? "0" : null }); return; }
      if (e.key === "h") { st.set({ humans: st.filter.humans_only !== false ? "0" : null }); return; }
      if (e.key === "r") reload();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [st, reload, help]);

  const current = SECTIONS.find((s) => s.id === st.section) ?? SECTIONS[0];
  const props: SectionProps = { all, loading, error, at, q, invoke, reload, compare: st.compare, tz: st.tz, days, utc, now, prev, who };
  const sourceOptions = ["organic", "ai", "social", "email", "referral", "direct", "paid"];
  const filters = filterWords(st.filter);
  const partErrors = Object.entries(obj(all?.errors));
  const zone = zoneLabel(st.tz, now());
  const prevDays = st.compare ? describeRange(prevRange, st.tz) : null;

  if (unauthorized) {
    return (
      <div className="p-8 text-sm text-foreground" role="alert" data-refused>
        That password was not accepted. Choose “Lock dashboard” above and enter the admin password again.
      </div>
    );
  }

  const control = "h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <DrillContext.Provider value={st.set}>
      <div className="min-h-screen bg-background text-foreground" data-user-analytics>
        <div className="flex">
          <nav aria-label="Dashboard sections" className="hidden md:flex md:flex-col w-52 shrink-0 border-r border-border h-screen p-3 gap-0.5 sticky top-0 overflow-y-auto">
            <p className="px-2 pb-2 text-xs font-semibold text-muted-foreground">User analytics</p>
            {SECTIONS.map((s) => (
              <button key={s.id} type="button" onClick={() => st.set({ s: s.id })} aria-current={s.id === st.section ? "page" : undefined}
                className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${s.id === st.section ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted"}`}>
                <s.icon className="w-4 h-4 shrink-0" aria-hidden />
                <span className="flex-1 truncate">{s.label}</span>
                {s.id === "quality" && partErrors.length ? <span className="h-2 w-2 rounded-full bg-destructive" aria-label={`${partErrors.length} parts failed`} /> : null}
                <kbd className="text-xs text-muted-foreground font-sans" aria-label={`g then ${s.key}`}>{s.key}</kbd>
              </button>
            ))}
            <button type="button" onClick={() => setHelp(true)} className="mt-3 px-2 text-left text-xs text-muted-foreground hover:text-foreground">Keyboard shortcuts (?)</button>
          </nav>
          <div className="flex-1 min-w-0">
            <div className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur px-3 sm:px-4 py-2 space-y-2" data-topbar>
              <div className="flex flex-wrap items-center gap-2">
                <label className="md:hidden">
                  <span className="sr-only">Section</span>
                  <select value={st.section} onChange={(e) => st.set({ s: e.target.value })} className={control}>
                    {SECTIONS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </select>
                </label>
                <h1 className="hidden md:block text-lg font-semibold mr-2">{current.label}</h1>
                <div role="group" aria-label="Date range" className="flex rounded-md border border-border overflow-hidden">
                  {PRESETS.map((p) => (
                    <button key={p} type="button" onClick={() => st.set({ r: p })} aria-pressed={st.preset === p}
                      className={`px-2.5 h-8 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${st.preset === p ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted"}`}>
                      {p === "today" ? "Today" : p === "custom" ? "Custom" : p}
                    </button>
                  ))}
                </div>
                {st.preset === "custom" ? (
                  <span className="flex items-center gap-1 text-xs">
                    <input type="date" value={st.from} max={st.to || undefined} onChange={(e) => st.set({ from: e.target.value })} aria-label="From" className={control} />
                    –
                    <input type="date" value={st.to} min={st.from || undefined} onChange={(e) => st.set({ to: e.target.value })} aria-label="To" className={control} />
                  </span>
                ) : null}
                <label className="flex items-center gap-1 text-xs text-muted-foreground">
                  <input type="checkbox" checked={st.compare} onChange={(e) => st.set({ cmp: e.target.checked ? null : "0" })} />
                  Compare
                </label>
                <span className="flex-1" />
                <span className="text-xs text-muted-foreground" data-as-of-top>{at ? `Data as of ${timeIn(at.getTime(), st.tz, false)}` : loading ? "Loading…" : ""}</span>
                <button type="button" onClick={reload} aria-label="Reload (r)" className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-border hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                </button>
                <button type="button" onClick={() => setHelp(true)} aria-label="Keyboard shortcuts" className="h-8 w-8 hidden sm:inline-flex items-center justify-center rounded-md border border-border hover:bg-muted text-xs">?</button>
              </div>
              <div className="flex items-center gap-2 text-xs overflow-x-auto pb-0.5" aria-label="Filters" role="group">
                <ListTree className="w-3.5 h-3.5 text-muted-foreground shrink-0" aria-hidden />
                <select aria-label="Source" value={st.filter.source ?? ""} onChange={(e) => st.set({ source: e.target.value })} className={control}>
                  <option value="">Every source</option>
                  {Array.from(new Set([...(st.filter.source ? [st.filter.source] : []), ...sourceOptions])).map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <input aria-label="Country (two letters)" placeholder="Country" maxLength={2} value={st.filter.country ?? ""} onChange={(e) => st.set({ country: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })}
                  className={`${control} w-20`} />
                <select aria-label="Device" value={st.filter.device ?? ""} onChange={(e) => st.set({ device: e.target.value })} className={control}>
                  <option value="">Every device</option>
                  {Array.from(new Set([...(st.filter.device ? [st.filter.device] : []), "desktop", "mobile", "tablet", "other"])).map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
                <select aria-label="Signed in" value={st.filter.signed_in ?? ""} onChange={(e) => st.set({ signed: e.target.value })} className={control}>
                  <option value="">Signed in or not</option>
                  <option value="yes">Signed-in members</option>
                  <option value="no">Not signed in</option>
                </select>
                <label className="flex items-center gap-1 text-muted-foreground whitespace-nowrap"><input type="checkbox" checked={st.filter.humans_only !== false} onChange={(e) => st.set({ humans: e.target.checked ? null : "0" })} /> Humans only</label>
                <label className="flex items-center gap-1 text-muted-foreground whitespace-nowrap"><input type="checkbox" checked={!!st.filter.all_searches} onChange={(e) => st.set({ all: e.target.checked ? "1" : null })} /> All searches</label>
                <label className="flex items-center gap-1 text-muted-foreground whitespace-nowrap" title="Board search figures count people (the site, MCP, API) by default. Tick to count every caller: our own checks, digests and unlabelled calls too."><input type="checkbox" data-filter-control="search_callers" checked={st.filter.search_callers === "all"} onChange={(e) => st.set({ callers: e.target.checked ? "all" : null })} /> Every board caller</label>
                <select aria-label="Time zone for days" value={st.tz} onChange={(e) => st.set({ tz: e.target.value === DEFAULT_TZ ? null : e.target.value })} className={control}>
                  {Array.from(new Set([st.tz, ...TZ_CHOICES])).map((z) => <option key={z} value={z}>{z}</option>)}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground" data-basis-line>
                <span className="text-foreground font-medium" data-range-days={days.length}>{describeDays(days)}</span>
                <span>· {days.length} {days.length === 1 ? "day" : "days"}, each midnight to midnight {st.tz} ({zone}){st.preset !== "custom" ? ", up to now" : ""}</span>
                <span>· {st.filter.humans_only !== false ? "humans only" : "robots included"}</span>
                {prevDays ? <span data-compare-range>· compared with {prevDays}{st.preset !== "custom" ? " up to the same time of day" : ""}</span> : null}
                {filters.map((f) => (
                  <button key={f.key} type="button" onClick={() => st.set({ [f.param]: null })} className="inline-flex items-center gap-1 rounded-full border border-primary px-2 py-0.5 text-primary hover:bg-muted" aria-label={`Remove filter ${f.text}`} data-filter-chip={f.key}>
                    {f.text} <span aria-hidden>×</span>
                  </button>
                ))}
                {filters.length > 1 ? <button type="button" className="underline hover:text-foreground" onClick={() => st.set({ source: null, country: null, device: null, signed: null, all: null })}>clear filters</button> : null}
              </div>
            </div>
            <main className="p-3 sm:p-4 space-y-4" aria-live="polite" data-section={current.id}>
              {!error && partErrors.length && current.id !== "quality" && current.id !== "classic" ? (
                <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive bg-destructive/10 px-3 py-2 text-xs text-foreground" data-parts-failed={partErrors.length}>
                  <span><strong>{partErrors.length} of the dashboard’s parts could not be read</strong> ({partErrors.map(([k]) => k).join(", ")}); their cards say “failed”, every other number is whole.</span>
                  <button type="button" className="text-primary underline" onClick={() => st.set({ s: "quality" })}>Details</button>
                </div>
              ) : null}
              {drillTarget && current.id !== "classic" ? <DrillPanel all={all} target={drillTarget} tz={st.tz} loading={loading} /> : null}
              {error && current.id !== "live" && current.id !== "raw" && current.id !== "classic" ? (
                <Failed error={error} onRetry={reload} />
              ) : current.C ? <SectionBoundary resetKey={`${current.id}:${tick}`}><current.C {...props} /></SectionBoundary> : (
                <Suspense fallback={<Loading />}><Classic /></Suspense>
              )}
            </main>
          </div>
        </div>
        {help ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onClick={() => setHelp(false)}>
            <div className="w-full max-w-md rounded-xl border border-border bg-card p-4 shadow-lg" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-sm font-semibold">Keyboard shortcuts</h2>
                <button type="button" autoFocus onClick={() => setHelp(false)} className="text-xs text-primary hover:underline">Close</button>
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
                {SHORTCUTS.map(([k, v]) => <Fragment key={k}><dt><kbd className="rounded border border-border px-1 font-sans">{k}</kbd></dt><dd className="text-muted-foreground">{v}</dd></Fragment>)}
              </dl>
            </div>
          </div>
        ) : null}
      </div>
    </DrillContext.Provider>
  );
}

export default function UserAnalytics() {
  return (
    <>
      <SEO title="User analytics — Resume Booster (owner)" description="Owner-only analytics." path="/admin/analytics" noIndex />
      <AdminAuthGate>
        <Dashboard />
      </AdminAuthGate>
    </>
  );
}
