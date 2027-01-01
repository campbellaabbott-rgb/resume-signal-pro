// deploy-stamp: 2026-10-08T12:00Z
// Owner notifications: emails the site owner when a new account is created
// (fired by a DB trigger on auth.users) or a scan completes (fired by
// free-keyword-scan). Recipient is fixed server-side.
//
// IT ANSWERED ANYONE (register L10-13). Any script could POST {type:'signup',
// email:'ceo@bigco.com'} in a loop: a forgeable "New account" signal (and this
// project has a recorded fake-audience history), and every send spent the
// Resend quota paid delivery shares, bounded only by a per-isolate counter.
// Now it answers only our own callers -- the auth.users trigger sends the
// vault's cron key as x-email-cron (20261008123000), free-keyword-scan sends
// the service role -- and the hourly ceiling is counted in the database
// (mail_door_take), not in one isolate's memory.
import { Resend } from "https://esm.sh/resend@2.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isScheduledCaller } from "../_shared/email-cron.ts";

// 2026-11-03.1 (S13-040): the keyless allowance's 50% alert is a note it
// knows. agent-mcp claims the alert (mcp_allowance_alert_claim, once per
// share per UTC day) and posts {type:'allowance', share, used, cap}; this
// answered 400 "unrecognized payload" to it, so the owner was never told a
// share had reached half its cap. The share is a short label and the two
// counts are whole numbers, or the note is refused.
// 2026-11-12.1 (bug round of 2026-11-08, part A, free-scan-page lane, owner S14X-101 'remove'): a new-account note says an account was created and when, never whose.
// 2026-12-31.1 (self-post R7, the owner queue): a self-posted role or project
// the automatic checks flagged is a note it knows ({type:'self_post_waiting'}),
// at most 20 a UTC day on its own door; past that the note is skipped and the
// queue page plus scan-heartbeat's self_post_queue_age check carry it. The note
// names the kind, what waits and the rule codes, never the poster or the text.
const FN_BUILD = "notify-owner.2026-12-31.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "x-fn-build": FN_BUILD,
};

const OWNER_EMAIL = Deno.env.get("OWNER_NOTIFY_EMAIL") ?? "resumeboostersupp@gmail.com";
/** Owner notes an hour, all kinds together, counted in the database. */
const MAX_PER_HOUR = 100;
/** Self-post review notes a day (design §5 "Owner mail": ≤ 20/day). */
const MAX_SELF_POST_PER_DAY = 20;
const SELF_POST_PENDING = ["submit", "edit", "renewal"];
const RULE_CODE = /^[A-Za-z][A-Za-z0-9]{0,9}$/;

function escapeHtml(text: string | number | undefined | null): string {
  if (text === undefined || text === null) return "";
  return String(text)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

/** One line for a subject: no control characters, no line breaks, clipped. */
const subjectSafe = (s: string, max = 120): string =>
  s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceKey);
    if (!(await isScheduledCaller(req.headers, admin, serviceKey))) {
      return json({ error: "Owner notes come from our own servers only." }, 401);
    }

    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    if (!RESEND_API_KEY) {
      console.error("[NOTIFY-OWNER] RESEND_API_KEY not configured; note not sent");
      return json({ error: "email not configured" }, 503);
    }

    const body = await req.json().catch(() => ({}));

    // DB webhook payloads (auth.users trigger) arrive as { type: "INSERT", record: {...} }
    let kind: "signup" | "scan" | "allowance" | "self_post" | null = null;
    let subject = "";
    let lines: string[] = [];

    // A NEW-ACCOUNT NOTE SAYS THAT AND WHEN, NEVER WHO (S14X-101, the
    // owner's answer 'remove'): the subject and the body carried the
    // account's address.
    if (body.type === "INSERT" && body.record?.email) {
      kind = "signup";
      subject = "🎉 New account";
      lines = [
        "A new account was created.",
        `Signed up at: ${escapeHtml(body.record.created_at ?? new Date().toISOString())}`,
      ];
    } else if (body.type === "signup" && body.email) {
      kind = "signup";
      subject = "🎉 New account";
      lines = ["A new account was created."];
    } else if (body.type === "scan") {
      kind = "scan";
      subject = subjectSafe(`📄 New scan: ${body.score ?? "?"}/100 (${body.industry ?? "unknown"})`);
      lines = [
        `Score: <b>${escapeHtml(body.score ?? "?")}</b>/100`,
        `Industry: <b>${escapeHtml(String(body.industry ?? "unknown").replace(/_/g, " "))}</b>`,
        body.country ? `Country: ${escapeHtml(body.country)}` : "",
        body.authed != null ? `Signed-in user: ${body.authed ? "yes" : "no"}` : "",
      ].filter(Boolean);
    } else if (body.type === "allowance" && typeof body.share === "string" && /^[a-z0-9_:-]{1,40}$/i.test(body.share)
      && Number.isSafeInteger(body.used) && Number.isSafeInteger(body.cap) && body.used >= 0 && body.cap > 0) {
      // THE KEYLESS ALLOWANCE AT HALF (S13-040): agent-mcp's 50% alert,
      // claimed once per share per UTC day before it is posted here.
      kind = "allowance";
      const pct = Math.round((body.used / body.cap) * 100);
      subject = subjectSafe(`⚠️ Keyless allowance: ${body.share} at ${body.used}/${body.cap} (${pct}%)`);
      lines = [
        `The keyless allowance share <b>${escapeHtml(body.share)}</b> has used <b>${escapeHtml(body.used)}</b> of <b>${escapeHtml(body.cap)}</b> lookups today (${pct}%, UTC day).`,
        `At its cap, keyless callers on this share are refused until midnight UTC. A spike past half is a scraper or a surge: read mcp_calls_daily by host and tool.`,
      ];
    } else if (body.type === "self_post_waiting" && (body.kind === "role" || body.kind === "project")
      && SELF_POST_PENDING.includes(body.pending) && Array.isArray(body.rules) && body.rules.length <= 40
      && body.rules.every((r: unknown) => typeof r === "string" && RULE_CODE.test(r))) {
      // A SELF-POSTED ROLE OR PROJECT WAITS FOR THE OWNER (self-post R7): the
      // rule codes only; the queue page shows the post itself.
      kind = "self_post";
      const rules = (body.rules as string[]).slice(0, 12);
      const what = body.pending === "edit" ? "an edit of a live" : body.pending === "renewal" ? "a renewal of a" : "a new";
      subject = subjectSafe(`🕐 Self-post waiting: ${what} ${body.kind}${rules.length ? ` (${rules.join(", ")})` : ""}`);
      lines = [
        `The automatic checks sent ${escapeHtml(what)} self-posted <b>${escapeHtml(body.kind)}</b> to you for review.`,
        rules.length ? `Flagged by: ${escapeHtml(rules.join(", "))}` : "",
        `Decide it at https://resumebooster.work/admin/self-posts (nothing goes live until you approve it).`,
      ].filter(Boolean);
    }

    if (!kind) return json({ error: "unrecognized payload" }, 400);

    if (kind === "self_post") {
      const { data: today, error: dayErr } = await admin.rpc("mail_door_take", {
        p_door: "notify-owner-self-post", p_bucket: new Date().toISOString().slice(0, 10), p_max: MAX_SELF_POST_PER_DAY, p_window_minutes: 1440,
      });
      if (dayErr) {
        console.error("[NOTIFY-OWNER] the self-post daily count could not be taken; note not sent:", dayErr.message?.slice(0, 160));
        return json({ error: "try again later" }, 503);
      }
      if (today !== true) return json({ skipped: "daily-cap" });
    }

    // The ceiling, counted where every isolate sees the same number.
    const { data: allowed, error: doorErr } = await admin.rpc("mail_door_take", {
      p_door: "notify-owner", p_bucket: "all", p_max: MAX_PER_HOUR, p_window_minutes: 60,
    });
    if (doorErr) {
      console.error("[NOTIFY-OWNER] the hourly count could not be taken; note not sent:", doorErr.message?.slice(0, 160));
      return json({ error: "try again later" }, 503);
    }
    if (allowed !== true) return json({ skipped: "rate-capped" });

    const resend = new Resend(RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: "Resume Booster <reports@resumebooster.work>",
      to: [OWNER_EMAIL],
      subject,
      html: `<div style="font-family:Helvetica,Arial,sans-serif;font-size:14px;color:#111">${lines.map(l => `<p style="margin:4px 0">${l}</p>`).join("")}<p style="font-size:11px;color:#94a3b8;margin-top:14px">Automated owner notification · resumebooster.work</p></div>`,
    });
    if (error) {
      console.error("[NOTIFY-OWNER] send failed:", error);
      return json({ error: "send failed" }, 502);
    }

    return json({ success: true, kind });
  } catch (e) {
    console.error("[NOTIFY-OWNER] Uncaught:", e);
    return json({ error: "unexpected" }, 500);
  }
});
