/**
 * JOBS LIKE THIS ONE, BY EMAIL, FROM THE POSTING'S OWN PAGE (owner, 2026-12-12:
 * free job alerts for the roles people want; "continue with our plg motion").
 *
 * Posting pages are where search engines send people, and many arrive on one
 * that suits them but is not quite it, or has closed. This puts the job alert
 * where they already are:
 *   - on a live posting, the board's alert box (JobAlertSignup, surface
 *     "posting") set to the posting's own role and place: the title with its
 *     requisition codes, brackets and " - Night shift" tails cut off, and the
 *     first place it names, or remote when the employer says remote;
 *   - on a posting that has gone, one line to /job-alerts, where the reader
 *     names the role themself (the page knows no title it can trust then).
 *
 * The box does not count itself "shown" here: every posting view would add an
 * event, against the per-visitor budget. Submit, sent and failed are counted.
 */
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BellRing } from "lucide-react";
import { JobAlertSignup, type JobAlertParams } from "@/components/jobs/JobAlertSignup";

// A title's tail that says when, how or where, not what the role is.
const SCHEDULE_TAIL = /\b(?:full|part)[ -]?time\b|\bshifts?\b|\bnights?\b|\bdays?\b|\bweekends?\b|\bevenings?\b|\bper diem\b|\bprn\b|\bremote\b|\bhybrid\b|\bon-?site\b|\btemporary\b|\btemp\b|\bcontract\b|\bhours?\b|\bunit\b|\bservices\b|\bdepartment\b|\bfloat\b|\bpool\b|\b\d/i;
const COUNTRY_LEAD = /^(?:united states(?: of america)?|usa|us|india|philippines|canada|united kingdom|uk|mexico|brazil|germany|france|ireland|australia)$/i;

/**
 * The role a posting's title names, or null when little is left. Measured on
 * 480 live titles (2026-12-12): brackets and requisition codes go; the part
 * after " - " or "," stays when it names a specialty ("Analyst - Accounting" is
 * "Analyst Accounting") and goes when it names a shift, schedule or the place
 * ("Car Wash Attendant - Indianapolis, IN" is "Car Wash Attendant").
 */
export function alertTitleFrom(title: string | null | undefined, location?: string | null): string | null {
  let s = String(title ?? "");
  s = s.replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, " ");
  s = s.replace(/\b(?:req(?:uisition)?|job|id|ref)\s*(?:no\.?|#|:)?\s*[A-Z0-9-]*\d[A-Z0-9-]*\b/gi, " ");
  s = s.replace(/#?\b[A-Z]*\d{3,}[A-Z0-9-]*\b/g, " ");
  const parts = s.split(/\s[-–—|:]\s|,|\s\/\s/).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
  let q = parts[0] ?? "";
  const tail = parts[1];
  const placeWords = String(location ?? "").toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 2);
  const namesPlace = (x: string) => /\b[A-Z]{2}$/.test(x) || x.toLowerCase().split(/[^\p{L}]+/u).some((w) => w.length > 2 && placeWords.includes(w));
  if (tail && tail.length <= 30 && q.split(" ").length <= 3 && !SCHEDULE_TAIL.test(tail) && !namesPlace(tail)) q = `${q} ${tail}`;
  q = q.slice(0, 60).trim();
  return /\p{L}{3,}/u.test(q) ? q : null;
}

/**
 * The place an alert names: a posting's first place when it reads as one
 * ("Atlanta, GA", "Pune, Maharashtra"), without a leading country ("India,
 * Chennai" is "Chennai") and cut to its first two parts. Office codes, street
 * names, "3 Locations" and anything with a digit are no place: the alert then
 * watches the role everywhere.
 */
export function alertPlaceFrom(location: string | null | undefined): string | null {
  const first = String(location ?? "").split(/\s*[;|/]\s*/)[0].replace(/\s+/g, " ").trim();
  if (!first || /\d/.test(first)) return null;
  let parts = first.split(/\s*,\s*/).filter(Boolean);
  if (parts.length > 1 && COUNTRY_LEAD.test(parts[0])) parts = parts.slice(1);
  if (parts.length < 2 || parts.some((x) => !/^[\p{L}][\p{L} .'-]*$/u.test(x))) return null;
  return parts.slice(0, 2).join(", ").slice(0, 80);
}

/** What an alert from this posting watches: its role, and its place or remote. */
export function postingAlertParams(job: { title?: string | null; location?: string | null; remote?: boolean | null; workMode?: string | null }): JobAlertParams | null {
  const q = alertTitleFrom(job.title, job.location);
  if (!q) return null;
  if (job.workMode === "remote" || (job.remote === true && job.workMode !== "hybrid" && job.workMode !== "onsite")) return { q, workMode: "remote" };
  const place = alertPlaceFrom(job.location);
  return place ? { q, location: place } : { q };
}

export default function PostingAlert({ job, gone, page }: {
  job: { title?: string | null; location?: string | null; remote?: boolean | null; workMode?: string | null } | null;
  gone?: boolean;
  page: string;
}) {
  const { t } = useTranslation();
  const params = !gone && job ? postingAlertParams(job) : null;
  if (!params) {
    return (
      <p className="mt-4 flex items-center gap-2 text-sm" data-posting-alert-link="">
        <BellRing className="h-4 w-4 text-primary" aria-hidden />
        <Link to="/job-alerts" className="text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary">
          {t("jobAlerts.posting.goneLink", "Get free email alerts for roles like this")}
        </Link>
      </p>
    );
  }
  const label = params.workMode === "remote"
    ? t("jobAlerts.labelRemote", "remote “{{q}}” jobs", { q: params.q })
    : params.location
      ? t("jobAlerts.labelSearchIn", "“{{q}}” jobs in {{place}}", { q: params.q, place: params.location })
      : t("jobAlerts.labelSearch", "“{{q}}” jobs", { q: params.q });
  return <JobAlertSignup params={params} label={label} page={page} surface="posting" countShown={false} className="mt-6" />;
}
