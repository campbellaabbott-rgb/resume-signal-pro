/**
 * WHAT AN EMAIL-ONLY JOB ALERT WATCHES (owner, 2026-12-06: "a really good plg
 * motion").
 *
 * A visitor on /jobs, a field page or a company page leaves an address and
 * gets the new openings for that view once a week, no account needed. The
 * browser sends the view's filters; only the ones below are kept, each in the
 * shape the board accepts, so an alert can never ask the board for more than
 * the page showed. It imports only the ZIP table beside it, so the Node tests
 * import it too.
 */
// A byte-identical copy of ../agent-mcp/zip-state.ts (an import from a sibling
// function does not bundle). Never edit the copy; cp the original.
import { readsAsUsZip, zipState } from "./zip-state.ts";

export const ALERT_CATEGORIES = [
  "engineering", "data_ai", "design", "product", "marketing", "sales", "customer", "finance",
  "legal", "people_hr", "operations", "healthcare", "science", "education", "hospitality_retail",
  "security", "admin",
] as const;

export const ALERT_WORK_MODES = ["remote", "hybrid", "onsite"] as const;

export interface AlertParams {
  q?: string;
  category?: string;
  companies?: string[];
  country?: string;
  workMode?: string;
  location?: string;
}

const TOKEN = /^[A-Za-z0-9._~-]{1,120}$/;
const clip = (v: unknown, max: number): string | undefined => {
  if (typeof v !== "string") return undefined;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  return s || undefined;
};

/** The filters an alert keeps, or null when nothing is left to watch but the whole board. */
export function normaliseAlertParams(raw: unknown): AlertParams {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: AlertParams = {};
  const q = clip(r.q, 80);
  if (q) out.q = q;
  if (typeof r.category === "string" && (ALERT_CATEGORIES as readonly string[]).includes(r.category)) out.category = r.category;
  const companies = (Array.isArray(r.companies) ? r.companies : typeof r.company === "string" ? String(r.company).split(",") : [])
    .filter((c): c is string => typeof c === "string" && TOKEN.test(c.trim()))
    .map((c) => c.trim());
  if (companies.length) out.companies = [...new Set(companies)].slice(0, 12);
  if (typeof r.country === "string" && /^[A-Za-z]{2}$/.test(r.country)) out.country = r.country.toUpperCase();
  if (typeof r.workMode === "string" && (ALERT_WORK_MODES as readonly string[]).includes(r.workMode)) out.workMode = r.workMode;
  const location = clip(r.location, 80);
  // The board reads places by name, so a U.S. ZIP matched nothing, ever, and its
  // person confirmed an alert that could not mail: it watches the ZIP's state.
  if (location) out.location = (readsAsUsZip(out.country) ? zipState(location)?.state : undefined) ?? location;
  return out;
}

/** The alert's label with a ZIP it was asked for named as the state it watches, so the mail says what it holds. */
export function labelAsWatched(label: string, raw: unknown, p: AlertParams): string {
  const sent = clip((raw as { location?: unknown } | null)?.location, 80);
  return sent && p.location && sent !== p.location ? label.split(sent).join(p.location) : label;
}

/** One alert per address and search: the kept filters in a fixed order. */
export function alertKey(p: AlertParams): string {
  const parts: string[] = [];
  if (p.q) parts.push(`q=${p.q.toLowerCase()}`);
  if (p.category) parts.push(`category=${p.category}`);
  if (p.companies?.length) parts.push(`companies=${[...p.companies].sort().join(",")}`);
  if (p.country) parts.push(`country=${p.country}`);
  if (p.workMode) parts.push(`mode=${p.workMode}`);
  if (p.location) parts.push(`location=${p.location.toLowerCase()}`);
  return (parts.join("&") || "all").slice(0, 600);
}

/** The board page the alert watches, the way Jobs.tsx reads its own address. */
export function alertBoardUrl(p: AlertParams, site = "https://resumebooster.work"): string {
  const qs = new URLSearchParams();
  if (p.q) qs.set("q", p.q);
  if (p.location) qs.set("location", p.location);
  if (p.workMode) qs.set("mode", p.workMode);
  if (p.country) qs.set("country", p.country);
  // A field alone or one board alone reads as its own lander.
  const onlyField = p.category && !p.q && !p.companies?.length && !p.location && !p.workMode && !p.country;
  const onlyCompany = p.companies?.length === 1 && !p.q && !p.category && !p.location && !p.workMode && !p.country;
  if (onlyField) return `${site}/jobs/field/${encodeURIComponent(p.category!)}`;
  if (onlyCompany) return `${site}/jobs/company/${encodeURIComponent(p.companies![0])}`;
  if (p.category) qs.set("category", p.category);
  if (p.companies?.length) qs.set("company", p.companies.join(","));
  const s = qs.toString();
  return `${site}/jobs${s ? `?${s}` : ""}`;
}

/** An address worth sending to: one @, a dotted domain, nothing a mail header could be split on. */
export function normaliseEmail(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const e = v.trim().toLowerCase();
  if (e.length > 254 || /[\s<>,;"'\\]/.test(e)) return null;
  return /^[^@]+@[^@]+\.[^@.]{2,}$/.test(e) ? e : null;
}

/** The alert's label as the page names it: clipped plain text, or the board's own name. */
export function alertLabel(v: unknown): string {
  return clip(v, 120) ?? "New jobs";
}
