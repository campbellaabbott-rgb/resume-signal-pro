// THE CONNECTED AIS AND THE MAIL AN ACCOUNT GETS, READ AND SWITCHED OFF BY THE
// ACCOUNT ITSELF (plan CP-H, Account UX spec sections 6 "Connected AIs" and
// "Email preferences"; decision D12; wave 4 round 2, account-compliance).
//
// A key minted for a person's AI (agent-connect) could only be replaced, by
// minting another, and nothing on the account page said one existed. The
// market pulse could only be left from a link in one of its mails. Three
// actions, each for the caller's own account only:
//
//   POST {action:"read"} -> {connectors, mail, mailboxProven, mailStopped}
//        connectors: the account's live keys (api_keys bound to its user id):
//        id, prefix, name, created and last-used dates. Never the key.
//        mail: the market pulse rows under the account's PROVEN address
//        (_shared/account-proof.ts), or null while the address is unproven:
//        an auto-confirmed sign-up must not read or change a stranger's list.
//        A row that is off names no field (S14X-102: the stop clears it).
//        mailStopped (S14X-107): {reason, accountDeleted} when the PROVEN
//        address is on the do-not-mail list (suppressed_emails), so the page
//        can say no alert, report or pulse reaches it; null otherwise, and
//        null (the list unread) while the address is unproven.
//   POST {action:"revoke_connector", keyId} -> {revoked:true}: that key stops
//        working now (revoked_at). A key of another account, or one already
//        revoked, answers 404, the same as no key at all.
//   read also answers jobAlerts (accounts-tools round 4, audit M10/F5): the
//        email-only job alerts (job_alerts, 20261208100000) under the PROVEN
//        address that are not stopped, newest first, at most 50: id, label,
//        the filters it keeps, pending or confirmed, dates, paused_until and
//        cadence; null while the address is unproven or the read failed
//        (jobAlertsFailed says which). jobAlertControls is false while
//        20261230130000 (pause, cadence) is not applied: the list still shows,
//        with rename and stop only. Never the address, a token or a hash.
//   POST {action:"job_alert", id, op, ...} -> {alert}: one alert under the
//        proven address changes: op "pause" {days: 7|14|30}, "resume",
//        "cadence" {cadence: daily|weekly} (both confirmed alerts only),
//        "rename" {label}, "stop" (as its mail's own link: unsubscribed, the
//        tokens cleared). Another address's alert, a stopped one or an id
//        that is no alert answers 404, the same as no alert at all. 403
//        address_unproven while the address is unproven; 409 not_ready for
//        pause and cadence while 20261230130000 is not applied. NO MAIL is
//        sent by any of them.
//   POST {action:"pulse_off"} -> {unsubscribed:n}: every market pulse row under
//        the proven address stops (unsubscribed_at), as its mail's own link
//        does, and takes with it the score, field and language it gave
//        (S14X-102). 403 address_unproven while the address is unproven.
//
// A WEBSITE SESSION ONLY (plan CP-J, _shared/website-session.ts): a token
// minted for a connected app can neither list nor revoke the keys.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { accountProvenEmail } from "../_shared/account-proof.ts";
import type { MailboxEnv } from "../_shared/mailbox-proof.ts";
import { requireWebsiteSession } from "../_shared/website-session.ts";
import { mailSafeText } from "../_shared/mail-text.ts";

// Provable from outside without signing in: every response, the CORS
// preflight included, carries this in x-fn-build. It imports
// _shared/mailbox-proof.ts, which R1 stamped 2026-10-14.1, as account-order does.
// 2026-11-09.1 (cost wave, lane ci-edge, cost audit 2026-11-08 Do first #10): the CORS answer says Access-Control-Max-Age 7200, so a browser asks the preflight once per two hours instead of before every call.
// 2026-11-12.1 (bug round of 2026-11-08, part A, mail lane, S14X-102, S14X-107): a stopped list keeps no field, and the read says when the proven address is on the do-not-mail list.
// 2026-12-30.1 (accounts-tools round 4, M10/F5): read lists the email-only job alerts under the proven address; job_alert pauses, resumes, sets daily or weekly, renames and stops one. Sends no mail.
const FN_BUILD = "account-settings.2026-12-30.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Max-Age": "7200",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Expose-Headers": "x-fn-build",
  "x-fn-build": FN_BUILD,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Connector = { id: string; prefix: string; name: string; createdAt: string; lastUsedAt: string | null };
export type PulseRow = { industry: string | null; state: "subscribed" | "awaiting_confirmation" | "off" };
export type MailStopped = { reason: string; accountDeleted: boolean };
export type JobAlertRow = {
  id: string; label: string; params: Record<string, unknown>; state: "pending" | "confirmed";
  createdAt: string; confirmedAt: string | null; lastSentAt: string | null;
  pausedUntil: string | null; cadence: "daily" | "weekly";
};

/** The most alerts the page lists (one address may hold a few dozen at most: 5 sign-ups a day). */
export const JOB_ALERTS_LISTED = 50;
const ALERT_COLUMNS = "id, label, params, status, created_at, confirmed_at, last_sent_at";
const ALERT_CONTROL_COLUMNS = "paused_until, cadence";
const PAUSE_DAYS = [7, 14, 30];
/** A column 20261230130000 adds, refused because the database predates it. */
const missingColumn = (e: { code?: string; message?: string } | null | undefined): boolean =>
  !!e && (e.code === "PGRST204" || e.code === "42703" || /paused_until|cadence/.test(String(e.message ?? "")));

function alertRow(r: Record<string, unknown>): JobAlertRow {
  const params = r.params && typeof r.params === "object" && !Array.isArray(r.params) ? r.params as Record<string, unknown> : {};
  return {
    id: String(r.id),
    label: String(r.label ?? ""),
    params,
    state: r.status === "confirmed" ? "confirmed" : "pending",
    createdAt: String(r.created_at ?? ""),
    confirmedAt: typeof r.confirmed_at === "string" ? r.confirmed_at : null,
    lastSentAt: typeof r.last_sent_at === "string" ? r.last_sent_at : null,
    pausedUntil: typeof r.paused_until === "string" && Date.parse(r.paused_until) > Date.now() ? r.paused_until : null,
    cadence: r.cadence === "weekly" ? "weekly" : "daily",
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST an action." }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const anon = createClient(url, anonKey, { auth: { persistSession: false } });
    const session = await requireWebsiteSession(req, { auth: anon.auth, headers: corsHeaders });
    if (session instanceof Response) return session;
    const user = session.user;

    const body = await req.json().catch(() => ({})) as { action?: unknown; keyId?: unknown; id?: unknown; op?: unknown; days?: unknown; cadence?: unknown; label?: unknown };
    const action = body.action === "read" || body.action === "revoke_connector" || body.action === "pulse_off" || body.action === "job_alert" ? body.action : null;
    if (!action) return json({ error: "Name what you want to do." }, 400);

    const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });

    if (action === "revoke_connector") {
      const keyId = typeof body.keyId === "string" && UUID_RE.test(body.keyId) ? body.keyId : null;
      if (!keyId) return json({ error: "Name the key to revoke." }, 400);
      const { data, error } = await service.from("api_keys")
        .update({ revoked_at: new Date().toISOString() })
        .eq("id", keyId).eq("user_id", user.id).is("revoked_at", null)
        .select("id");
      if (error) return json({ error: "Could not revoke it right now. Try again in a minute." }, 503);
      if (!Array.isArray(data) || data.length === 0) return json({ error: "No such key on this account." }, 404);
      return json({ revoked: true });
    }

    const proofEnv: MailboxEnv = {
      db: service,
      confirmedSince: Deno.env.get("EMAIL_CONFIRMED_SINCE") ?? null,
      supabaseUrl: url,
      anonKey,
    };
    const provenEmail = await accountProvenEmail(user, session.jwt, proofEnv);

    if (action === "job_alert") {
      if (!provenEmail) {
        return json({ error: "Prove this address first by signing in with an emailed code. The link in any alert mail also stops it.", code: "address_unproven" }, 403);
      }
      const id = typeof body.id === "string" && UUID_RE.test(body.id) ? body.id : null;
      const op = body.op === "pause" || body.op === "resume" || body.op === "cadence" || body.op === "rename" || body.op === "stop" ? body.op : null;
      if (!id || !op) return json({ error: "Name the alert and what to change." }, 400);
      let change: Record<string, unknown>;
      if (op === "pause") {
        const days = typeof body.days === "number" && PAUSE_DAYS.includes(body.days) ? body.days : null;
        if (!days) return json({ error: "Pause for 7, 14 or 30 days." }, 400);
        change = { paused_until: new Date(Date.now() + days * 86_400_000).toISOString() };
      } else if (op === "resume") {
        change = { paused_until: null };
      } else if (op === "cadence") {
        if (body.cadence !== "daily" && body.cadence !== "weekly") return json({ error: "Daily or weekly." }, 400);
        change = { cadence: body.cadence };
      } else if (op === "rename") {
        // The name is printed in the alert's mail: plain text, no link, no address (_shared/mail-text.ts).
        const label = mailSafeText(typeof body.label === "string" ? body.label : "", 120).trim();
        if (!label) return json({ error: "Give the alert a name.", code: "empty_label" }, 400);
        change = { label };
      } else {
        change = { status: "unsubscribed", unsubscribed_at: new Date().toISOString(), confirm_token_hash: null };
      }
      // Pause and rhythm apply to an alert that mails; a pending one waits for its confirmation.
      const confirmedOnly = op === "pause" || op === "resume" || op === "cadence";
      const write = (patch: Record<string, unknown>, cols: string) => {
        let q = service.from("job_alerts").update(patch).eq("id", id).eq("email", provenEmail).neq("status", "unsubscribed");
        if (confirmedOnly) q = q.eq("status", "confirmed");
        return q.select(cols);
      };
      let { data, error } = await write(op === "stop" ? { ...change, confirm_token_hash_prev: null } : change, `${ALERT_COLUMNS}, ${ALERT_CONTROL_COLUMNS}`);
      if (missingColumn(error)) {
        if (confirmedOnly) return json({ error: "Pausing and the weekly rhythm are not switched on yet.", code: "not_ready" }, 409);
        ({ data, error } = await write(change, ALERT_COLUMNS));
      }
      if (error) return json({ error: "Could not change it right now. Try again in a minute." }, 503);
      const row = Array.isArray(data) ? (data as unknown[])[0] as Record<string, unknown> | undefined : undefined;
      if (!row) return json({ error: "No such alert on this address." }, 404);
      return json({ alert: alertRow(row), stopped: op === "stop" });
    }

    if (action === "pulse_off") {
      if (!provenEmail) {
        return json({ error: "Prove this address first by signing in with an emailed code. The link in any market pulse mail also stops it.", code: "address_unproven" }, 403);
      }
      // The stop takes the score and the field the address gave (S14X-102):
      // industry is NOT NULL, so it returns to 'general'; a new request
      // writes both again. The language is cleared on its own, after the
      // stop has landed, so a refusal there never costs the stop.
      const { data, error } = await service.from("market_pulse_subscribers")
        .update({ unsubscribed_at: new Date().toISOString(), last_score: null, industry: "general" })
        .eq("email", provenEmail).is("unsubscribed_at", null)
        .select("email");
      if (error) return json({ error: "Could not change it right now. Try again in a minute." }, 503);
      try {
        await service.from("market_pulse_subscribers").update({ locale: null }).eq("email", provenEmail);
      } catch { /* the nightly prune clears it */ }
      return json({ unsubscribed: Array.isArray(data) ? data.length : 0 });
    }

    // read
    // The email-only alerts under the proven address (round 4). A database
    // without 20261230130000 is read without its two columns.
    const readAlerts = async (): Promise<{ rows: JobAlertRow[] | null; controls: boolean }> => {
      if (!provenEmail) return { rows: null, controls: false };
      const ask = (cols: string) => service.from("job_alerts").select(cols)
        .eq("email", provenEmail).neq("status", "unsubscribed").order("created_at", { ascending: false }).limit(JOB_ALERTS_LISTED);
      let controls = true;
      let { data, error } = await ask(`${ALERT_COLUMNS}, ${ALERT_CONTROL_COLUMNS}`);
      if (missingColumn(error)) { controls = false; ({ data, error } = await ask(ALERT_COLUMNS)); }
      if (error) {
        console.warn("[ACCOUNT-SETTINGS] job alerts read failed:", String(error.message ?? "").slice(0, 120));
        return { rows: null, controls: false };
      }
      return { rows: ((data ?? []) as unknown as Array<Record<string, unknown>>).map(alertRow), controls };
    };
    const [keys, pulse, stopped, alerts] = await Promise.all([
      service.from("api_keys").select("id, key_prefix, name, created_at, last_used_at")
        .eq("user_id", user.id).is("revoked_at", null).order("created_at", { ascending: false }).limit(20),
      provenEmail
        ? service.from("market_pulse_subscribers").select("industry, confirmed_at, unsubscribed_at").eq("email", provenEmail).limit(20)
        : Promise.resolve({ data: null, error: null }),
      // THE DO-NOT-MAIL LIST, FOR THE PROVEN ADDRESS ONLY (S14X-107): an
      // address there gets no alert, report or pulse, and the page said
      // nothing. Every writer stores the address lower-cased. A read that
      // fails says nothing rather than failing the page.
      provenEmail
        ? service.from("suppressed_emails").select("reason, metadata").eq("email", provenEmail.toLowerCase()).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      readAlerts().catch(() => ({ rows: null, controls: false })),
    ]);
    if (keys.error || pulse.error) return json({ error: "Could not read your settings right now. Try again in a minute." }, 503);
    const connectors: Connector[] = ((keys.data ?? []) as Array<Record<string, unknown>>).map((k) => ({
      id: String(k.id),
      prefix: String(k.key_prefix ?? ""),
      name: String(k.name ?? ""),
      createdAt: String(k.created_at ?? ""),
      lastUsedAt: typeof k.last_used_at === "string" ? k.last_used_at : null,
    }));
    const mail = provenEmail
      ? {
        marketPulse: ((pulse.data ?? []) as Array<Record<string, unknown>>).map((p): PulseRow => ({
          industry: !p.unsubscribed_at && typeof p.industry === "string" ? p.industry : null,
          state: p.unsubscribed_at ? "off" : p.confirmed_at ? "subscribed" : "awaiting_confirmation",
        })),
      }
      : null;
    if (stopped.error) console.warn("[ACCOUNT-SETTINGS] do-not-mail read failed:", String(stopped.error.message ?? "").slice(0, 120));
    const stop = !stopped.error ? stopped.data as { reason?: unknown; metadata?: unknown } | null : null;
    const mailStopped: MailStopped | null = provenEmail && stop
      ? {
        reason: typeof stop.reason === "string" ? stop.reason : "unsubscribe",
        accountDeleted: (stop.metadata as { source?: unknown } | null)?.source === "account_deleted",
      }
      : null;
    return json({
      connectors, mail, mailboxProven: !!provenEmail, mailStopped,
      jobAlerts: alerts.rows,
      // A failed read is said on the page, never shown as "no alerts".
      jobAlertsFailed: !!provenEmail && alerts.rows === null,
      jobAlertControls: alerts.controls,
    });
  } catch (e) {
    console.error("[ACCOUNT-SETTINGS] Uncaught:", e instanceof Error ? e.message : String(e));
    return json({ error: "Unexpected error" }, 500);
  }
});
