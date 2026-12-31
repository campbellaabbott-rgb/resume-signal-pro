/**
 * NEW JOBS LIKE THIS PAGE'S, BY EMAIL, ON THE PAGES SEARCH SENDS PEOPLE TO
 * (get-found round 32, 2026-12-31: "return visits").
 *
 * A reader lands on "Healthcare jobs in Austin, TX", "Jobs in Chicago, IL" or
 * the remote hub from a search and leaves. The board already has a free,
 * no-account alert (JobAlertSignup -> the job-alerts function: one
 * confirmation link first, then mail only on a day new matches appear, one
 * click to stop, a per-network sign-up limit). This puts that same box on the
 * landers, set to the page's own filters.
 *
 * THE ALERT ASKS THE BOARD WHAT THE PAGE ASKED IT, OR IT IS NOT OFFERED. Each
 * lander reads the board with one request body (fieldCityBoardBody, the city
 * page's list body, demandHubBoardBody). alertFromBoardBody keeps that body's filters
 * only when every one of them is a filter job-alerts keeps in the same shape
 * (supabase/functions/job-alerts/alert.ts normaliseAlertParams; a test holds
 * the two together). A page with any other filter (entry level, part time, no
 * degree, a list of more than 12 employers) gets no prefilled box: an alert
 * that silently dropped the hub's filter would mail jobs the page leaves out.
 * Such a page gets one line to /job-alerts, where the reader names a role.
 * One known difference (review r32 M1): a city page also drops rows the
 * board's place search let in from a namesake town in another state
 * (city-pages.ts cityReadFrom); job-alerts' send has no such step, so a city
 * alert can mail such a row. Closing it is a job-alerts change (owner step).
 *
 * Shown to every reader, signed in or not (as on a posting page), so nothing
 * appears or vanishes once the session is known. No box is ticked for anyone:
 * typing an address and pressing the button is the ask, and the mail that
 * follows only asks them to confirm. Counted as its own surface, "lander"
 * (alert_shown/submit/sent/failed_lander: job_board views the writer's WORD
 * pattern already admits, no deploy), so landers are not mixed into the /jobs
 * foot box's funnel; the page it was signed up on rides to job-alerts as
 * `page`, as on every surface.
 */
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BellRing } from "lucide-react";
import { JobAlertSignup, type JobAlertParams, type JobAlertSurface } from "@/components/jobs/JobAlertSignup";

// Not yet in JobAlertSurface (JobAlertSignup.tsx is held; r32/alert-JobAlertSignup-surface.patch adds it).
export const LANDER_SURFACE = "lander" as string as JobAlertSurface;
// job-alerts/alert.ts ALERT_CATEGORIES (a test holds the two equal): a field it
// does not list is dropped there, which would widen the alert to every field.
export const LANDER_ALERT_CATEGORIES: readonly string[] = [
  "engineering", "data_ai", "design", "product", "marketing", "sales", "customer", "finance",
  "legal", "people_hr", "operations", "healthcare", "science", "education", "hospitality_retail",
  "security", "admin",
];

/** Request keys that shape the answer, not which postings it holds. */
const NOT_FILTERS = new Set(["action", "sort", "limit", "offset", "includeFacets", "groupSimilar", "page"]);
const MODES = new Set(["remote", "hybrid", "onsite"]);
// job-alerts/alert.ts: a board token, at most 12 kept.
const TOKEN = /^[A-Za-z0-9._~-]{1,120}$/;
const MAX_COMPANIES = 12;
const text = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  return s && s.length <= max && !/[\u0000-\u001f\u007f]/.test(s) ? s : null;
};

/**
 * The alert for a lander's board request: its filters, each in the shape the
 * alert keeps, or null when any filter of the page is one the alert cannot
 * carry whole (the page then offers no prefilled box).
 */
export function alertFromBoardBody(body: Record<string, unknown> | null | undefined): JobAlertParams | null {
  if (!body || typeof body !== "object") return null;
  const out: JobAlertParams = {};
  for (const [k, v] of Object.entries(body)) {
    if (NOT_FILTERS.has(k) || v === undefined || v === null || v === "") continue;
    switch (k) {
      case "q": { const s = text(v, 80); if (!s) return null; out.q = s; break; }
      case "category": { if (typeof v !== "string" || !LANDER_ALERT_CATEGORIES.includes(v)) return null; out.category = v; break; }
      case "location": { const s = text(v, 80); if (!s || /^\d{5}(?:-\d{4})?$/.test(s)) return null; out.location = s; break; }
      case "country": { if (typeof v !== "string" || !/^[A-Za-z]{2}$/.test(v)) return null; out.country = v.toUpperCase(); break; }
      case "workMode": { if (typeof v !== "string" || !MODES.has(v)) return null; out.workMode = v; break; }
      case "company":
      case "companies": {
        const list = (Array.isArray(v) ? v : String(v).split(",")).map((c) => (typeof c === "string" ? c.trim() : ""));
        if (!list.length || list.some((c) => !TOKEN.test(c))) return null;
        const all = [...new Set([...(out.companies ?? []), ...list])];
        if (all.length > MAX_COMPANIES) return null;
        out.companies = all;
        break;
      }
      // experience, employmentType, noDegree, remote, salary, … : the alert would drop it.
      default: return null;
    }
  }
  return Object.keys(out).length ? out : null;
}

type T = (key: string, defaultValue: string, vars?: Record<string, unknown>) => string;

/**
 * What the alert's heading names: built from the params it watches, never from
 * the page's prose; null for a shape the heading could not name whole (words,
 * employers, a work mode beside a place or field), which then gets no box.
 */
export function landerAlertLabel(p: JobAlertParams, t: T, fieldLabel?: (slug: string) => string): string | null {
  if (p.q || p.companies?.length) return null;
  if (p.workMode && (p.workMode !== "remote" || p.category || p.location)) return null;
  const field = p.category ? (fieldLabel ? fieldLabel(p.category) : t(`jobsPage.categories.${p.category}`, p.category)) : null;
  const place = p.location ?? null;
  if (p.workMode === "remote" && !field && !place && !p.q && !p.companies?.length) {
    return p.country === "US"
      ? t("siteShell.alert.labelRemoteUs", "remote jobs in the US")
      : t("siteShell.alert.labelRemote", "remote jobs");
  }
  if (field && place) return t("siteShell.alert.labelFieldIn", "{{field}} jobs in {{place}}", { field, place });
  if (place) return t("siteShell.alert.labelIn", "jobs in {{place}}", { place });
  if (field) return t("jobAlerts.labelField", "{{field}} jobs", { field });
  return null;
}

export default function LanderAlert({ body, page, fieldLabel, className }: {
  /** The page's own board request (the one its rows came from). */
  body: Record<string, unknown> | null | undefined;
  /** The page's path, stored with the alert so a sign-up says which lander it came from. */
  page: string;
  fieldLabel?: (slug: string) => string;
  className?: string;
}) {
  const { t } = useTranslation();
  const tx: T = (key, defaultValue, vars) => String(t(key, { defaultValue, ...(vars ?? {}) }));
  const params = alertFromBoardBody(body);
  const label = params ? landerAlertLabel(params, tx, fieldLabel) : null;
  if (!params || !label) {
    return (
      <p className={`flex items-center gap-2 text-sm ${className ?? ""}`} data-lander-alert-link="">
        <BellRing className="h-4 w-4 text-primary" aria-hidden />
        <Link to="/job-alerts" className="text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary">
          {tx("siteShell.alert.nameRole", "Get free email alerts for a role you name")}
        </Link>
      </p>
    );
  }
  return (
    <div data-lander-alert="" className={className}>
      <JobAlertSignup params={params} label={label} page={page} surface={LANDER_SURFACE} />
    </div>
  );
}
