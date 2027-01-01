/**
 * The dashboard's one reader: the analytics-dashboard edge function, behind
 * the owner's admin password (AdminAuthGate stores it for the tab session;
 * adminAuthHeaders sends it as x-admin-key). Nothing here reads a table.
 */
import { supabase } from "@/integrations/supabase/client";
import { adminAuthHeaders } from "@/lib/admin-auth";

export interface Filter { source?: string; country?: string; device?: string; signed_in?: "yes" | "no"; humans_only?: boolean; tz?: string; all_searches?: boolean; search_callers?: "all" }
export interface Query { from: string; to: string; filter: Filter }

export type Row = Record<string, unknown>;

export class DashboardError extends Error {
  constructor(message: string, readonly status: number | null) { super(message); }
}

export type Invoke = (view: string, q: Query, args?: Record<string, unknown>) => Promise<unknown>;

export const invokeDashboard: Invoke = async (view, q, args = {}) => {
  const { data, error } = await supabase.functions.invoke("analytics-dashboard", {
    body: { view, from: q.from, to: q.to, filter: q.filter, args },
    headers: adminAuthHeaders(),
  });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let status: number | null = null;
    let message = error.message;
    try {
      status = ctx?.status ?? null;
      const body = ctx ? await ctx.clone().json() : null;
      if (body?.error) message = String(body.error);
    } catch { /* keep the client's message */ }
    throw new DashboardError(message, status);
  }
  const d = data as { data?: unknown; error?: string } | null;
  if (d?.error) throw new DashboardError(d.error, null);
  return d?.data ?? null;
};

/** Numbers as people read them: thousands separators, no stray decimals. */
export function fmt(n: unknown, digits = 0): string {
  const v = typeof n === "number" ? n : typeof n === "string" && n.trim() !== "" && !Number.isNaN(Number(n)) ? Number(n) : null;
  if (v === null) return "—";
  return v.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

export function pct(part: unknown, whole: unknown, digits = 1): string {
  const p = Number(part), w = Number(whole);
  if (!Number.isFinite(p) || !Number.isFinite(w) || w <= 0) return "—";
  return `${((p / w) * 100).toFixed(digits)}%`;
}

export const num = (v: unknown): number => (typeof v === "number" ? v : Number(v ?? 0) || 0);
export const rows = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : []);
export const obj = (v: unknown): Row => (v && typeof v === "object" && !Array.isArray(v) ? (v as Row) : {});

/** A table as CSV, every cell quoted when it must be. */
export function toCsv(data: Row[], columns?: string[]): string {
  const cols = columns ?? Array.from(new Set(data.flatMap((r) => Object.keys(r))));
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.map(cell).join(","), ...data.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n");
}

export function downloadCsv(name: string, data: Row[], columns?: string[]): void {
  try {
    const blob = new Blob([toCsv(data, columns)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${name.replace(/[^a-z0-9_-]+/gi, "-")}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch { /* no download in this browser */ }
}

/**
 * A view this server does not offer yet: the function answers 400 with
 * "view must be one of …". A slot built for a view another builder is adding
 * shows "not available yet" for this, never an error and never a 0.
 */
export function isUnknownView(e: unknown): boolean {
  const status = (e as { status?: number | null } | null)?.status;
  const message = e instanceof Error ? e.message : String(e ?? "");
  return status === 400 && /view must be one of/i.test(message);
}

/**
 * One part of the "all" answer, in one of three states that never look alike:
 * ok (the data, which may hold zeros), failed (the server's own message for
 * that part), or absent (the server sent nothing for it and named no error).
 */
export type PartState = { state: "ok"; data: unknown } | { state: "failed"; error: string } | { state: "absent" };

export function partOf(all: Row | null | undefined, key: string): PartState {
  const err = obj(all?.errors)[key];
  if (err) return { state: "failed", error: String(err) };
  if (!all || all[key] === undefined || all[key] === null) return { state: "absent" };
  return { state: "ok", data: all[key] };
}

/** A timestamp in the owner's zone, with the zone named: "Dec 26, 10:00:05 AM EST". */
export function timeIn(t: unknown, tz: string, withSeconds = true): string {
  const ms = typeof t === "number" ? t : Date.parse(String(t ?? ""));
  if (!Number.isFinite(ms)) return "—";
  try {
    return new Date(ms).toLocaleString("en-US", {
      timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...(withSeconds ? { second: "2-digit" } : {}), timeZoneName: "short",
    });
  } catch {
    return new Date(ms).toISOString();
  }
}

/** "4 min ago", "3 h ago", "2 d ago": how long before `now`. */
export function ago(t: unknown, now: number): string {
  const ms = Date.parse(String(t ?? ""));
  if (!Number.isFinite(ms)) return "never";
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 90) return `${s} s ago`;
  if (s < 90 * 60) return `${Math.round(s / 60)} min ago`;
  if (s < 36 * 3600) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

/** A span of seconds as people read it: "1 h", "6 h", "2 d". */
export function span(seconds: unknown): string {
  const s = num(seconds);
  if (s <= 0) return "—";
  if (s < 3600) return `${Math.round(s / 60)} min`;
  if (s < 86400 * 2) return `${Math.round(s / 3600)} h`;
  return `${Math.round(s / 86400)} d`;
}

/** A ratio as "1.25 per search" — for counts that can exceed their base (not a share). */
export function per(part: unknown, whole: unknown, digits = 2): string {
  const p = Number(part), w = Number(whole);
  if (!Number.isFinite(p) || !Number.isFinite(w) || w <= 0) return "—";
  return (p / w).toFixed(digits);
}
