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
import { JOB_ALERT_ALL_FILTERS_ON } from "./all-filters-switch.ts";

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
  // The rest the saved-search digest forwards, kept only while
  // JOB_ALERT_ALL_FILTERS_ON (all-filters-switch.ts). Each in the board's own
  // wire shape; the board still validates and names what it ignored.
  experience?: string;
  maxYears?: number;
  salaryFloor?: number;
  salaryCeiling?: number;
  payBasis?: string;
  hasStatedPay?: boolean;
  includeUnstatedPay?: boolean;
  employmentType?: string;
  department?: string;
  vendor?: string;
  excludeAgencies?: boolean;
  maxAgeDays?: number;
  includeUncategorised?: boolean;
}

/** Every filter a kept alert may hold beyond the first six, in the order the key and the link name them. */
export const ALERT_MORE_FILTERS = [
  "experience", "maxYears", "salaryFloor", "salaryCeiling", "payBasis", "hasStatedPay", "includeUnstatedPay",
  "employmentType", "department", "vendor", "excludeAgencies", "maxAgeDays", "includeUncategorised",
] as const;

const WORD_LIST = /^[a-z_]{2,20}(,[a-z_]{2,20}){0,7}$/;
const COUNTRY_LIST = /^[A-Za-z]{2}(,[A-Za-z]{2}){0,19}$/;
const MODE_LIST = /^(remote|hybrid|onsite)(,(remote|hybrid|onsite)){0,2}$/;
const num = (v: unknown, min: number, max: number): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n) : undefined;
};

const TOKEN = /^[A-Za-z0-9._~-]{1,120}$/;
const clip = (v: unknown, max: number): string | undefined => {
  if (typeof v !== "string") return undefined;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  return s || undefined;
};

/**
 * The filters an alert keeps. `all` (the switch, by default) keeps every
 * filter the board can send; off, exactly the first six, as before.
 */
export function normaliseAlertParams(raw: unknown, all: boolean = JOB_ALERT_ALL_FILTERS_ON): AlertParams {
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
  else if (all && typeof r.country === "string" && COUNTRY_LIST.test(r.country)) out.country = [...new Set(r.country.toUpperCase().split(","))].join(",");
  if (typeof r.workMode === "string" && (ALERT_WORK_MODES as readonly string[]).includes(r.workMode)) out.workMode = r.workMode;
  else if (all && typeof r.workMode === "string" && MODE_LIST.test(r.workMode)) out.workMode = [...new Set(r.workMode.split(","))].join(",");
  // The board's Remote toggle on its own is work mode remote (Jobs.tsx's one definition).
  else if (all && r.remote === true && !out.workMode) out.workMode = "remote";
  if (all) {
    if (typeof r.experience === "string" && WORD_LIST.test(r.experience)) out.experience = r.experience;
    const years = num(r.maxYears, 1, 20); if (years !== undefined) out.maxYears = years;
    const floor = num(r.salaryFloor, 1, 2_000_000); if (floor !== undefined) out.salaryFloor = floor;
    const ceiling = num(r.salaryCeiling, 1, 2_000_000); if (ceiling !== undefined) out.salaryCeiling = ceiling;
    if (r.payBasis === "hourly" || r.payBasis === "salaried") out.payBasis = r.payBasis;
    if (r.hasStatedPay === true) out.hasStatedPay = true;
    if (r.includeUnstatedPay === true) out.includeUnstatedPay = true;
    if (typeof r.employmentType === "string" && WORD_LIST.test(r.employmentType)) out.employmentType = r.employmentType;
    const department = clip(r.department, 80); if (department) out.department = department;
    if (typeof r.vendor === "string" && WORD_LIST.test(r.vendor)) out.vendor = r.vendor;
    if (r.excludeAgencies === true) out.excludeAgencies = true;
    const days = num(r.maxAgeDays, 1, 90); if (days !== undefined) out.maxAgeDays = days;
    if (r.includeUncategorised === true && out.category) out.includeUncategorised = true;
  }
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
  // The rest only when present, so an alert of the first six keeps its key.
  for (const k of ALERT_MORE_FILTERS) {
    const v = p[k];
    if (v !== undefined && v !== false && v !== "") parts.push(`${k}=${String(v).toLowerCase()}`);
  }
  return (parts.join("&") || "all").slice(0, 600);
}

/** The board page the alert watches, the way Jobs.tsx reads its own address. */
export function alertBoardUrl(p: AlertParams, site = "https://resumebooster.work"): string {
  const qs = new URLSearchParams();
  if (p.q) qs.set("q", p.q);
  if (p.location) qs.set("location", p.location);
  if (p.workMode) qs.set("mode", p.workMode);
  if (p.country) qs.set("country", p.country);
  // The rest in the board's URL spellings (send-search-digest's boardUrl).
  if (p.experience) qs.set("experience", p.experience);
  if (p.salaryFloor) qs.set("salaryFloor", String(p.salaryFloor));
  if (p.category && p.includeUncategorised) qs.set("inclUncat", "1");
  if (p.maxAgeDays) qs.set("fresh", String(p.maxAgeDays));
  if (p.salaryCeiling) qs.set("salaryCeiling", String(p.salaryCeiling));
  if (p.payBasis) qs.set("payBasis", p.payBasis);
  if (p.hasStatedPay) qs.set("statedPay", "1");
  if (p.includeUnstatedPay) qs.set("inclUnstatedPay", "1");
  if (p.maxYears) qs.set("maxYears", String(p.maxYears));
  if (p.department) qs.set("department", p.department);
  if (p.vendor) qs.set("vendor", p.vendor);
  if (p.employmentType) qs.set("etype", p.employmentType);
  if (p.excludeAgencies) qs.set("noAgencies", "1");
  const more = ALERT_MORE_FILTERS.some((k) => p[k] !== undefined);
  // A field alone or one board alone reads as its own lander.
  const onlyField = p.category && !p.q && !p.companies?.length && !p.location && !p.workMode && !p.country && !more;
  const onlyCompany = p.companies?.length === 1 && !p.q && !p.category && !p.location && !p.workMode && !p.country && !more;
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

/** The board's list body for an alert: every kept filter, in the shape the board reads. */
export function alertBoardFilters(p: AlertParams): Record<string, unknown> {
  const out: Record<string, unknown> = {
    q: p.q, category: p.category, companies: p.companies, country: p.country, workMode: p.workMode, location: p.location,
  };
  for (const k of ALERT_MORE_FILTERS) if (p[k] !== undefined) out[k] = p[k];
  return out;
}
