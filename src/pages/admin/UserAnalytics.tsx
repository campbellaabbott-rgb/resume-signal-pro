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
 * g q Data quality, g x Raw), "r" reloads.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Activity, BarChart3, Bot, Briefcase, Database, Filter, Gauge, LayoutDashboard, ListTree, MousePointerClick, RefreshCw, Repeat, Search, ShieldCheck, Users, Waypoints,
} from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import { AdminAuthGate } from "@/components/dashboard/AdminAuthGate";
import { invokeDashboard, obj, type Filter as F, type Invoke, type Query, type Row } from "./analytics/api";
import { DEFAULT_TZ, PRESETS, rangeFor, validTz, type Preset } from "./analytics/range";
import {
  Agents, DataQuality, ErrorsSpeed, Funnels, JobsDemand, Live, Members, Overview, PagesClicks, RawEvents, Retention, Searches, Sources, type SectionProps,
} from "./analytics/sections";
import { Failed, Loading, SectionBoundary } from "./analytics/ui";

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

export function Dashboard({ invoke = invokeDashboard, now = () => Date.now() }: { invoke?: Invoke; now?: () => number }) {
  const st = useDashboardState();
  const [tick, setTick] = useState(0);
  const filterKey = JSON.stringify(st.filter);
  const q: Query = useMemo(() => {
    const r = rangeFor(st.preset, st.tz, now(), { from: st.from, to: st.to });
    return { from: r.from, to: r.to, filter: st.filter };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st.preset, st.tz, st.from, st.to, filterKey, tick]);
  const [all, setAll] = useState<Row | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unauthorized, setUnauthorized] = useState(false);
  const [at, setAt] = useState<Date | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const mine = ++seq.current;
    setLoading(true);
    setError(null);
    invoke("all", q).then(
      (d) => { if (mine === seq.current) { setAll(obj(d)); setAt(new Date()); setLoading(false); } },
      (e) => {
        if (mine !== seq.current) return;
        const status = (e as { status?: number | null }).status;
        if (status === 401) setUnauthorized(true);
        setError(e instanceof Error ? e.message : String(e));
        setLoading(false);
      },
    );
  }, [invoke, q]);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  // Keyboard: "/" finds a person, "g" + letter opens a section, "r" reloads.
  useEffect(() => {
    let g = 0;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        st.set({ s: "members" });
        setTimeout(() => document.getElementById("analytics-lookup")?.focus(), 50);
        return;
      }
      if (e.key === "g") { g = Date.now(); return; }
      if (Date.now() - g < 1500) {
        const s = SECTIONS.find((x) => x.key === e.key);
        if (s) { st.set({ s: s.id }); g = 0; return; }
      }
      if (e.key === "r") reload();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [st, reload]);

  const current = SECTIONS.find((s) => s.id === st.section) ?? SECTIONS[0];
  const props: SectionProps = { all, loading, error, at, q, invoke, reload, compare: st.compare };
  const sourceOptions = ["organic", "ai", "social", "email", "referral", "direct", "paid"];

  if (unauthorized) {
    return (
      <div className="p-8 text-sm text-foreground" role="alert" data-refused>
        That password was not accepted. Choose “Lock dashboard” above and enter the admin password again.
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground" data-user-analytics>
      <div className="flex">
        <nav aria-label="Dashboard sections" className="hidden md:flex md:flex-col w-52 shrink-0 border-r border-border min-h-screen p-3 gap-0.5 sticky top-0 self-start">
          <p className="px-2 pb-2 text-xs font-semibold text-muted-foreground">User analytics</p>
          {SECTIONS.map((s) => (
            <button key={s.id} type="button" onClick={() => st.set({ s: s.id })} aria-current={s.id === st.section ? "page" : undefined}
              className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-left ${s.id === st.section ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted"}`}>
              <s.icon className="w-4 h-4 shrink-0" aria-hidden />
              <span className="flex-1 truncate">{s.label}</span>
              <kbd className="text-xs text-muted-foreground font-sans" aria-label={`g then ${s.key}`}>{s.key}</kbd>
            </button>
          ))}
          <p className="px-2 pt-3 text-xs text-muted-foreground leading-relaxed">“/” find a person · “g” + letter opens a section · “r” reloads</p>
        </nav>
        <div className="flex-1 min-w-0">
          <div className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur px-4 py-2 space-y-2" data-topbar>
            <div className="flex flex-wrap items-center gap-2">
              <label className="md:hidden">
                <span className="sr-only">Section</span>
                <select value={st.section} onChange={(e) => st.set({ s: e.target.value })} className="h-8 rounded-md border border-border bg-background px-2 text-sm text-foreground">
                  {SECTIONS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </label>
              <h1 className="hidden md:block text-lg font-semibold mr-2">{current.label}</h1>
              <div role="group" aria-label="Date range" className="flex rounded-md border border-border overflow-hidden">
                {PRESETS.map((p) => (
                  <button key={p} type="button" onClick={() => st.set({ r: p })} aria-pressed={st.preset === p}
                    className={`px-2.5 h-8 text-xs ${st.preset === p ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted"}`}>
                    {p === "today" ? "Today" : p === "custom" ? "Custom" : p}
                  </button>
                ))}
              </div>
              {st.preset === "custom" ? (
                <span className="flex items-center gap-1 text-xs">
                  <input type="date" value={st.from} onChange={(e) => st.set({ from: e.target.value })} aria-label="From" className="h-8 rounded-md border border-border bg-background px-1 text-foreground" />
                  –
                  <input type="date" value={st.to} onChange={(e) => st.set({ to: e.target.value })} aria-label="To" className="h-8 rounded-md border border-border bg-background px-1 text-foreground" />
                </span>
              ) : null}
              <label className="flex items-center gap-1 text-xs text-muted-foreground">
                <input type="checkbox" checked={st.compare} onChange={(e) => st.set({ cmp: e.target.checked ? null : "0" })} />
                Compare
              </label>
              <span className="flex-1" />
              <span className="text-xs text-muted-foreground" data-as-of-top>{at ? `Data as of ${at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}` : loading ? "Loading…" : ""}</span>
              <button type="button" onClick={reload} aria-label="Reload" className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-border hover:bg-muted">
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs" aria-label="Filters" role="group">
              <ListTree className="w-3.5 h-3.5 text-muted-foreground" aria-hidden />
              <select aria-label="Source" value={st.filter.source ?? ""} onChange={(e) => st.set({ source: e.target.value })} className="h-7 rounded-md border border-border bg-background px-1 text-foreground">
                <option value="">Every source</option>
                {sourceOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <input aria-label="Country (two letters)" placeholder="Country" maxLength={2} value={st.filter.country ?? ""} onChange={(e) => st.set({ country: e.target.value.toUpperCase().replace(/[^A-Z]/g, "") })}
                className="h-7 w-20 rounded-md border border-border bg-background px-2 text-foreground" />
              <select aria-label="Device" value={st.filter.device ?? ""} onChange={(e) => st.set({ device: e.target.value })} className="h-7 rounded-md border border-border bg-background px-1 text-foreground">
                <option value="">Every device</option>
                {["desktop", "mobile", "tablet", "other"].map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              <select aria-label="Signed in" value={st.filter.signed_in ?? ""} onChange={(e) => st.set({ signed: e.target.value })} className="h-7 rounded-md border border-border bg-background px-1 text-foreground">
                <option value="">Signed in or not</option>
                <option value="yes">Signed-in members</option>
                <option value="no">Not signed in</option>
              </select>
              <label className="flex items-center gap-1 text-muted-foreground"><input type="checkbox" checked={st.filter.humans_only !== false} onChange={(e) => st.set({ humans: e.target.checked ? null : "0" })} /> Humans only</label>
              <label className="flex items-center gap-1 text-muted-foreground"><input type="checkbox" checked={!!st.filter.all_searches} onChange={(e) => st.set({ all: e.target.checked ? "1" : null })} /> All searches</label>
              <select aria-label="Time zone for days" value={st.tz} onChange={(e) => st.set({ tz: e.target.value === DEFAULT_TZ ? null : e.target.value })} className="h-7 rounded-md border border-border bg-background px-1 text-foreground">
                {Array.from(new Set([st.tz, ...TZ_CHOICES])).map((z) => <option key={z} value={z}>{z}</option>)}
              </select>
            </div>
          </div>
          <main className="p-4" aria-live="polite" data-section={current.id}>
            {error && current.id !== "live" && current.id !== "raw" && current.id !== "classic" ? (
              <Failed error={error} onRetry={reload} />
            ) : current.C ? <SectionBoundary resetKey={`${current.id}:${tick}`}><current.C {...props} /></SectionBoundary> : (
              <Suspense fallback={<Loading />}><Classic /></Suspense>
            )}
          </main>
        </div>
      </div>
    </div>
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
