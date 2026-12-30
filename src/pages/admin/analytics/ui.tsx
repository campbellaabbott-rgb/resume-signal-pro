/**
 * The dashboard's parts: a card that says what its number means and when the
 * data was read, a table every column of which sorts, filters and exports, a
 * sparkline, and the loading, empty and error states every view shows.
 * Tokens only (src/index.css): no raw palette, so both themes stay measured.
 */
import { Component, createContext, useContext, useMemo, useState, type ErrorInfo, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Clock, Download, Info, TriangleAlert } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { downloadCsv, fmt, type Row } from "./api";

/**
 * Drill-down: any cell can open a filtered view. The page provides one
 * function that writes the patch into the address (filters, drill, who).
 */
export type Patch = Record<string, string | null>;
export const DrillContext = createContext<(patch: Patch) => void>(() => undefined);
export const useDrill = () => useContext(DrillContext);

export function asOf(at: Date | null): string {
  if (!at) return "";
  return at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function Definition({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" aria-label="What this counts" className="text-muted-foreground hover:text-foreground">
            <Info className="w-3.5 h-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs text-xs leading-relaxed">{text}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

/** The basis a number is counted on, when it differs from the page's own (see BasisLine). */
export function BasisChips({ basis }: { basis?: string[] }) {
  if (!basis?.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1" data-basis>
      {basis.map((b) => <span key={b} className="rounded border border-border px-1 text-xs leading-4 text-muted-foreground whitespace-nowrap">{b}</span>)}
    </span>
  );
}

export function Panel({ title, definition, at, actions, children, className = "", id, basis }: {
  title: string; definition?: string; at?: Date | null; actions?: React.ReactNode; children: React.ReactNode; className?: string; id?: string; basis?: string[];
}) {
  return (
    <section id={id} className={`rounded-xl border border-border bg-card p-3 sm:p-4 min-w-0 ${className}`} aria-label={title}>
      <header className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <h3 className="text-sm font-semibold text-foreground truncate">{title}</h3>
          <Definition text={definition} />
          <BasisChips basis={basis} />
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {actions}
          {at ? <span className="text-xs text-muted-foreground" data-as-of>Data as of {asOf(at)}</span> : null}
        </div>
      </header>
      {children}
    </section>
  );
}

export function Loading({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2" data-state="loading" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-5 w-full" />)}
    </div>
  );
}

export function Empty({ text = "Nothing recorded in this range yet." }: { text?: string }) {
  return <p className="text-sm text-muted-foreground py-6 text-center" data-state="empty">{text}</p>;
}

export function Failed({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-destructive bg-destructive/10 p-3 text-sm text-foreground" role="alert" data-state="error">
      <TriangleAlert className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
      <div className="min-w-0">
        <p className="font-medium">This view could not be read.</p>
        <p className="text-xs text-muted-foreground break-words">{error}</p>
        {onRetry ? <button type="button" onClick={onRetry} className="mt-1 text-xs text-primary underline">Try again</button> : null}
      </div>
    </div>
  );
}

/** A slot for a view the server does not offer yet (it answered 400 unknown view). */
export function Unavailable({ view, text }: { view: string; text?: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground" data-state="unavailable" data-view={view}>
      <Clock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
      <p>{text ?? `Not available yet: the server does not offer the “${view}” view. This card fills in by itself once it does.`}</p>
    </div>
  );
}

/**
 * A single number in one of four looks that never resemble each other: the
 * number (0 included), "no data" (the server sent nothing for it), "failed"
 * (with the server's message), or a skeleton while loading.
 */
export function StatValue({ value, state, error, loading, digits = 0, className = "text-2xl" }: {
  value: number | null | undefined; state: "ok" | "failed" | "absent"; error?: string; loading?: boolean; digits?: number; className?: string;
}) {
  if (loading) return <Skeleton className="h-7 w-16" data-state="loading" />;
  if (state === "failed") {
    return (
      <span className="inline-flex items-center gap-1 text-sm font-medium text-destructive" data-stat="failed" title={error} role="status">
        <TriangleAlert className="w-3.5 h-3.5" aria-hidden /> failed<span className="sr-only">: {error}</span>
      </span>
    );
  }
  if (state === "absent" || value === null || value === undefined || !Number.isFinite(value)) {
    return <span className="text-sm text-muted-foreground" data-stat="absent">no data</span>;
  }
  return <span className={`${className} font-semibold tabular-nums text-foreground`} data-stat="ok" data-kpi-value>{fmt(value, digits)}</span>;
}

/** A view's three states before its content: loading, failed, empty. */
export function States({ loading, error, empty, onRetry, children, emptyText }: {
  loading: boolean; error?: string | null; empty: boolean; onRetry?: () => void; children: React.ReactNode; emptyText?: string;
}) {
  if (loading) return <Loading />;
  if (error) return <Failed error={error} onRetry={onRetry} />;
  if (empty) return <Empty text={emptyText} />;
  return <>{children}</>;
}

export function Spark({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) return <div className="h-8" aria-hidden />;
  const max = Math.max(...values, 1), min = Math.min(...values, 0);
  const w = 120, h = 32;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - ((v - min) / (max - min || 1)) * (h - 4) - 2}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-8 w-full text-primary" role="img" aria-label={`${label}: ${values.join(", ")}`} preserveAspectRatio="none">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function DeltaBadge({ value, good }: { value: number | null; good: "up" | "down" }) {
  if (value === null || !Number.isFinite(value)) return <span className="text-xs text-muted-foreground">no earlier data</span>;
  const up = value >= 0;
  const better = (up && good === "up") || (!up && good === "down");
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${value === 0 ? "text-muted-foreground" : better ? "text-success" : "text-destructive"}`} data-delta={value.toFixed(3)}>
      <Icon className="w-3 h-3" aria-hidden />
      {Math.abs(value * 100).toFixed(Math.abs(value) < 0.1 ? 1 : 0)}%
      <span className="sr-only">{up ? "up" : "down"} on the previous period</span>
    </span>
  );
}

export interface Column {
  key: string; label: string; numeric?: boolean; render?: (r: Row) => React.ReactNode;
  /** The address patch that opens this row's filtered view (a route, a term, a source, a person). */
  drill?: (r: Row) => Patch | null;
}

/** Sortable, filterable, exportable. Every table in the dashboard is this one. */
export function DataTable({ data, columns, name, limit = 100, filterable = true, dense = false, caption }: {
  data: Row[]; columns: Column[]; name: string; limit?: number; filterable?: boolean; dense?: boolean; caption?: string;
}) {
  const drill = useDrill();
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [q, setQ] = useState("");
  const [showAll, setShowAll] = useState(false);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let out = needle ? data.filter((r) => columns.some((c) => String(r[c.key] ?? "").toLowerCase().includes(needle))) : data;
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      out = [...out].sort((a, b) => {
        const x = a[sort.key], y = b[sort.key];
        if (col?.numeric) return (Number(x ?? 0) - Number(y ?? 0)) * sort.dir;
        return String(x ?? "").localeCompare(String(y ?? "")) * sort.dir;
      });
    }
    return out;
  }, [data, columns, q, sort]);
  const visible = showAll ? shown : shown.slice(0, limit);
  return (
    <div className="space-y-2" data-table={name}>
      <div className="flex items-center gap-2">
        {filterable && data.length > 5 ? (
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter rows"
            aria-label={`Filter ${name}`}
            data-track-ignore
            className="h-7 flex-1 min-w-0 rounded-md border border-border bg-background px-2 text-xs text-foreground"
          />
        ) : <span className="flex-1" />}
        <span className="text-xs text-muted-foreground tabular-nums" data-row-count>{shown.length === data.length ? `${fmt(data.length)} rows` : `${fmt(shown.length)} of ${fmt(data.length)} rows`}</span>
        <button type="button" onClick={() => downloadCsv(name, shown, columns.map((c) => c.key))} className="inline-flex items-center gap-1 text-xs text-primary hover:underline" aria-label={`Export ${name} as CSV`}>
          <Download className="w-3 h-3" /> CSV
        </button>
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-xs">
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <thead className="bg-muted">
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" aria-sort={sort?.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : "none"} className={`px-2 py-1.5 font-medium text-muted-foreground ${c.numeric ? "text-right" : "text-left"}`}>
                  <button type="button" className="hover:text-foreground" onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, dir: s.dir === 1 ? -1 : 1 } : { key: c.key, dir: c.numeric ? -1 : 1 }))}>
                    {c.label}{sort?.key === c.key ? (sort.dir === 1 ? " ↑" : " ↓") : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && data.length > 0 ? (
              <tr><td colSpan={columns.length} className="px-2 py-3 text-center text-muted-foreground" data-state="no-match">No row matches “{q}”.</td></tr>
            ) : null}
            {visible.map((r, i) => (
              <tr key={i} className="border-t border-border hover:bg-muted">
                {columns.map((c) => (
                  <td key={c.key} className={`px-2 ${dense ? "py-0.5" : "py-1"} text-foreground ${c.numeric ? "text-right tabular-nums" : "text-left"} max-w-[28rem] truncate`}>
                    {(() => {
                      const inner = c.render ? c.render(r) : c.numeric ? fmt(r[c.key]) : cellText(r[c.key]);
                      const patch = c.drill?.(r);
                      return patch ? (
                        <button type="button" className="text-primary hover:underline text-left truncate max-w-full" onClick={() => drill(patch)} title={`Open ${cellText(r[c.key])}`} data-drill>
                          {inner}
                        </button>
                      ) : inner;
                    })()}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length > limit ? (
        <button type="button" className="text-xs text-primary hover:underline" onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Show fewer" : `Show all ${fmt(shown.length)}`}
        </button>
      ) : null}
    </div>
  );
}

export function cellText(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/** A ranked list with bars: the quick read of a top-N table. */
export function BarList({ data, labelKey, valueKey, name, max = 10, drill, total }: {
  data: Row[]; labelKey: string; valueKey: string; name: string; max?: number; drill?: (r: Row) => Patch | null;
  /** When given, each bar also shows its share of this one base (the same base for every row). */
  total?: number;
}) {
  const open = useDrill();
  const top = data.slice(0, max);
  const peak = Math.max(...top.map((r) => Number(r[valueKey] ?? 0)), 1);
  return (
    <ul className="space-y-1" aria-label={name} data-barlist={name}>
      {top.map((r, i) => {
        const v = Number(r[valueKey] ?? 0);
        const patch = drill?.(r);
        const label = <span className="truncate text-foreground">{cellText(r[labelKey])}</span>;
        return (
          <li key={i} className="relative rounded-md overflow-hidden">
            <div className="absolute inset-y-0 left-0 bg-primary/15" style={{ width: `${(v / peak) * 100}%` }} aria-hidden />
            <div className="relative flex justify-between gap-2 px-2 py-1 text-xs">
              {patch ? <button type="button" className="truncate text-left hover:underline" onClick={() => open(patch)} data-drill>{label}</button> : label}
              <span className="tabular-nums text-muted-foreground" data-bar-value>
                {fmt(v)}{total && total > 0 ? <span className="ml-1">· {((v / total) * 100).toFixed(1)}%</span> : null}
              </span>
            </div>
          </li>
        );
      })}
      {data.length > max ? <li className="px-2 text-xs text-muted-foreground">+ {fmt(data.length - max)} more in the table</li> : null}
    </ul>
  );
}

/** A chart with a table behind it: the table is the accessible reading. */
export function ChartOrTable({ chart, table, label }: { chart: React.ReactNode; table: React.ReactNode; label: string }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <div>
      <div className="flex justify-end mb-1">
        <button type="button" className="text-xs text-primary hover:underline" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable} aria-label={`Show ${label} as ${asTable ? "a chart" : "a table"}`}>
          {asTable ? "Chart" : "Table"}
        </button>
      </div>
      {asTable ? table : <div role="img" aria-label={`${label} chart; choose Table for the numbers`}>{chart}</div>}
    </div>
  );
}

export const CHART = {
  primary: "hsl(var(--primary))",
  success: "hsl(var(--success))",
  warning: "hsl(var(--warning))",
  destructive: "hsl(var(--destructive))",
  muted: "hsl(var(--muted-foreground))",
  grid: "hsl(var(--border))",
};

/** One view that throws while drawing shows its error; the rest of the dashboard stays. */
export class SectionBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: string | null; key: string }> {
  state = { error: null as string | null, key: this.props.resetKey };
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  static getDerivedStateFromProps(p: { resetKey: string }, s: { error: string | null; key: string }) {
    return p.resetKey !== s.key ? { error: null, key: p.resetKey } : null;
  }
  componentDidCatch(_e: unknown, _info: ErrorInfo) { /* shown in place */ }
  render() {
    return this.state.error ? <Failed error={`This view could not be drawn: ${this.state.error}`} /> : this.props.children;
  }
}
