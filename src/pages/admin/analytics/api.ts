/**
 * The dashboard's one reader: the analytics-dashboard edge function, behind
 * the owner's admin password (AdminAuthGate stores it for the tab session;
 * adminAuthHeaders sends it as x-admin-key). Nothing here reads a table.
 */
import { supabase } from "@/integrations/supabase/client";
import { adminAuthHeaders } from "@/lib/admin-auth";

export interface Filter { source?: string; country?: string; device?: string; signed_in?: "yes" | "no"; humans_only?: boolean; tz?: string; all_searches?: boolean }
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
