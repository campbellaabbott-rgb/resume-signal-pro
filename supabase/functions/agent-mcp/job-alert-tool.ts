/**
 * create_job_alert (lane plg/1212-mcp-alerts, 2026-12-12): a person chatting
 * in Claude or ChatGPT says "email me new nurse jobs in Austin" and gets the
 * site's free job alert. This module holds everything that can be pure: the
 * arguments read, the label and params built the way the site builds them,
 * the request to the job-alerts function, and what each of its answers means
 * for the agent. index.ts only supplies the caller's bucket and the fetch.
 *
 * THE CONTRACT with supabase/functions/job-alerts (built on its own branch):
 * POST {SUPABASE_URL}/functions/v1/job-alerts, service-role bearer, body
 * {action:"subscribe", channel:"agent", agentBucket, email, params, label,
 * page:"/mcp", locale:"en"}. 200 {ok, check:"inbox"} is the same whether the
 * address is new, already has the alert or is suppressed (never which); 400
 * is a bad address; 429 is the agent channel over its limit; anything else
 * is the service not answering.
 */

import { zipNote, zipState } from "./zip-state.ts";

/** The page a person can set the same alert up on themselves. */
export const JOB_ALERTS_PAGE_URL = "https://resumebooster.work/job-alerts";
/**
 * The same page with the person's search already filled in (src/pages/JobAlertsPage.tsx
 * reads q, location and remote=1), so a person who would rather not hand an
 * address to the chat, or whose confirmation did not arrive, types only the
 * address. Owner, 2026-12-14: "get job alerts super easy".
 */
export function jobAlertPageLink(a: { q?: string; location?: string; remote?: boolean }): string {
  const sp = new URLSearchParams();
  const q = (a.q ?? "").trim().replace(/\s+/g, " ").slice(0, JOB_ALERT_QUERY_MAX);
  const where = (a.location ?? "").trim().replace(/\s+/g, " ").slice(0, JOB_ALERT_LOCATION_MAX);
  if (q) sp.set("q", q);
  if (where) sp.set("location", where);
  if (a.remote) sp.set("remote", "1");
  const qs = sp.toString();
  return qs ? `${JOB_ALERTS_PAGE_URL}?${qs}` : JOB_ALERTS_PAGE_URL;
}

/** The longest role the alert takes, as on the site. */
export const JOB_ALERT_QUERY_MAX = 60;
/** The longest place the alert takes. */
export const JOB_ALERT_LOCATION_MAX = 80;
/** RFC 5321's longest address. */
const EMAIL_MAX = 254;

/** What the tool says it does. Seeker copy names no AI product but Claude, ChatGPT and Claude Code. */
export const JOB_ALERT_DESCRIPTION =
  "Free job alert: email the person new roles matching a search. We email a confirmation link and nothing is sent until the person clicks it; " +
  "then one email on any day new matching roles are added, none on days with none, each with a one-click stop link. " +
  "Only call it with an address the person gave you in this conversation for this purpose, never one found elsewhere. " +
  "Then tell them to check their inbox (and spam) for the link.";

export type JobAlertArgs = { email: string; q: string; location?: string; remote: boolean; /** Set when the place was a U.S. ZIP, read as its state. */ zip?: string };
export type JobAlertReading = { ok: true; value: JobAlertArgs } | { ok: false; message: string; fix: string };

/**
 * An address's shape, checked here so a typo is answered without a call out:
 * one @, no spaces or brackets, a dot in the domain and a final label of two
 * letters or more. The service judges deliverability; this judges only shape.
 */
export function isEmailShape(s: string): boolean {
  if (!s || s.length > EMAIL_MAX) return false;
  const m = /^([^\s@<>()[\],;:"\\]+)@([^\s@<>()[\],;:"\\]+)$/.exec(s);
  if (!m) return false;
  const [, local, domain] = m;
  if (local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
  const labels = domain.split(".");
  if (labels.length < 2 || labels.some((l) => !l || l.startsWith("-") || l.endsWith("-"))) return false;
  return /^[A-Za-z]{2,}$/.test(labels[labels.length - 1]);
}

const isTrue = (v: unknown): boolean => v === true || v === 1 || (typeof v === "string" && /^(true|yes|1)$/i.test(v.trim()));

/** The arguments, trimmed and judged. Every refusal names its fix; nothing here calls out. */
export function readJobAlertArgs(args: Record<string, unknown>): JobAlertReading {
  const email = typeof args.email === "string" ? args.email.trim() : "";
  const q = typeof args.query === "string" ? args.query.trim().replace(/\s+/g, " ") : "";
  const sentPlace = typeof args.location === "string" ? args.location.trim().replace(/\s+/g, " ") : "";
  // The board reads places by name, so an alert on a bare ZIP could never match: it watches the ZIP's state, as search_jobs searches it.
  const zip = zipState(sentPlace);
  const location = zip ? zip.state : sentPlace;
  if (!email) {
    const own = q && q.length <= JOB_ALERT_QUERY_MAX && location.length <= JOB_ALERT_LOCATION_MAX
      ? ` Or give them this link, already filled in, where they only type their address: ${jobAlertPageLink({ q, location, remote: isTrue(args.remote) })}`
      : "";
    return { ok: false, message: "create_job_alert needs the email address the person asked for alerts at.", fix: `Ask the person which address to send their job alert to, then call again with {email, query}.${own}` };
  }
  if (!isEmailShape(email)) {
    return { ok: false, message: "That does not look like an email address, so no alert was set up.", fix: "Check the address with the person (for example name@example.com) and call again." };
  }
  if (!q) {
    return { ok: false, message: "create_job_alert needs query, the role to watch for.", fix: "Send {query: 'registered nurse'} with the role the person wants, and location for a place." };
  }
  if (q.length > JOB_ALERT_QUERY_MAX) {
    return { ok: false, message: `query is ${q.length} characters; an alert's role is at most ${JOB_ALERT_QUERY_MAX}.`, fix: "Send the job title alone (\"registered nurse\"), not a description." };
  }
  if (location.length > JOB_ALERT_LOCATION_MAX) {
    return { ok: false, message: `location is ${location.length} characters; an alert's place is at most ${JOB_ALERT_LOCATION_MAX}.`, fix: "Send one place, a city or a country (\"Austin, TX\")." };
  }
  return { ok: true, value: { email, q, ...(location ? { location } : {}), remote: isTrue(args.remote), ...(zip ? { zip: zip.zip } : {}) } };
}

/** The alert's name, as the site names it. */
export function jobAlertLabel(a: { q: string; location?: string; remote?: boolean }): string {
  if (a.location) return `“${a.q}” jobs in ${a.location}`;
  if (a.remote) return `remote “${a.q}” jobs`;
  return `“${a.q}” jobs`;
}

/** The saved search the alert runs, in the board's own names. */
export function jobAlertParams(a: { q: string; location?: string; remote?: boolean }): Record<string, string> {
  return { q: a.q, ...(a.location ? { location: a.location } : {}), ...(a.remote ? { workMode: "remote" } : {}) };
}

/** A caller bucket fit to send: lowercase hex, 16 to 64 characters. */
export const isAgentBucket = (s: string): boolean => /^[0-9a-f]{16,64}$/.test(s);

/** The request to the job-alerts function, whole. */
export function jobAlertRequest(
  supabaseUrl: string,
  serviceKey: string,
  agentBucket: string,
  a: JobAlertArgs,
  /** True when the bucket is a whole platform's (every Claude user is one): the service then counts only its channel-wide limit. */
  agentShared = false,
): { url: string; init: { method: "POST"; headers: Record<string, string>; body: string } } {
  if (!isAgentBucket(agentBucket)) throw new Error("agentBucket must be lowercase hex, 16-64 characters");
  return {
    url: `${supabaseUrl.replace(/\/+$/, "")}/functions/v1/job-alerts`,
    init: {
      method: "POST",
      headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "subscribe",
        channel: "agent",
        agentBucket,
        ...(agentShared ? { agentShared: true } : {}),
        email: a.email,
        params: jobAlertParams(a),
        label: jobAlertLabel(a),
        page: "/mcp",
        locale: "en",
      }),
    },
  };
}

export type JobAlertOutcome =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; reason: "bad_email" | "limited" | "unreachable"; message: string; fix: string; retryAfter?: string };

/**
 * What the service's answer means for the agent. A 200 is said the same way
 * whatever the address's state, because the service never says which.
 */
export function jobAlertOutcome(status: number, a: JobAlertArgs, retryAfter?: string | null): JobAlertOutcome {
  const label = jobAlertLabel(a);
  const own = jobAlertPageLink(a);
  if (status === 200) {
    return {
      ok: true,
      data: {
        requested: true,
        alert: label,
        search: jobAlertParams(a),
        ...(a.zip && a.location ? { locationNote: zipNote(a.zip, a.location, false) } : {}),
        check: "inbox",
        tellThePerson:
          `Check your inbox (and your spam folder) for an email from Resume Booster with a confirmation link for ${label}. ` +
          "Nothing is sent until you click it; after that you get an email on any day new matching roles are added, none on days with none, and every email has a one-click stop link.",
        note: "If the person does not see the confirmation email within a few minutes, they can set the same alert up themselves at " + own + " (already filled in).",
        manage: own,
      },
    };
  }
  if (status === 400) {
    return { ok: false, reason: "bad_email", message: "The alert service did not accept that email address, so no alert was set up.", fix: "Check the address with the person and call again with the corrected one." };
  }
  if (status === 429) {
    return {
      ok: false,
      reason: "limited",
      message: "Too many job alerts have been requested through this connector just now, so this one was not set up.",
      fix: `Try again later, or the person can set it up themselves at ${own} (already filled in).`,
      ...(retryAfter && /^\d+$/.test(retryAfter) ? { retryAfter } : {}),
    };
  }
  return {
    ok: false,
    reason: "unreachable",
    message: "The job alert service could not be reached just now, so no alert was set up.",
    fix: `Try again in a few minutes, or the person can set it up themselves at ${own} (already filled in).`,
  };
}
