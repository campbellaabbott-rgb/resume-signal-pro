// deploy-stamp: 2026-10-11T00:00Z
// Self-serve issuance for the public data API -- behind a mailbox.
//
// THE KEY USED TO BE HANDED TO WHOEVER TYPED AN ADDRESS (defect sweep 1.43).
// Issuance was unauthenticated, the address was checked by a regex, the first
// key for any address came back in the HTTP response, and every mint mailed
// that address. So a script posting made-up addresses received a working key
// per post: N keys, N times the per-key rate and daily quota, which made the
// whole of the metering bound nothing. That is the harvesting door, and it is
// what this file closes.
//
// TWO STEPS NOW, and the key exists only after the second:
//
//   POST {email, name?}            -> a single-use confirmation link is mailed
//                                     to THAT address (only its sha256 is
//                                     stored). No key exists yet; the response
//                                     never carries one.
//   POST {action:"confirm", token} -> the link's page sends this. The token is
//                                     redeemed and the key is minted and shown
//                                     ONCE to whoever clicked -- someone who can
//                                     read that mailbox.
//
// The bounds live in SQL (api_key_request_open, api_key_issue) so they are
// atomic: two confirmation mails per mailbox a day (+tags and Gmail dots are
// one mailbox), five requests an hour and twenty a day per network; five keys
// a day per network, five per domain outside the big shared providers; three
// live keys per mailbox, and a fourth that its owner confirms retires the one
// used least recently. Each daily total has a soft ceiling, past which only
// networks that have not yet used the door today are served, and a hard one
// that stops it for everyone; reaching either tells the owner, once a day.
// A free key that goes unused for 30 days is retired by a daily job.
//
// THE ANSWER TO A REQUEST DOES NOT DESCRIBE THE ADDRESS. Whether an address
// bounced, complained, or was already sent two links today is its owner's
// business: all three get the same "if that address can receive mail from us,
// a link is on its way" as a request that was mailed, and the real reason is
// logged here only.
//
// The network is the caller's /24 (IPv4) or /48 (IPv6) from the platform's
// address -- never a header the caller writes -- and only a keyed hash of it
// reaches the database.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { networkBucket } from "../_shared/network-bucket.ts";
import { alertOwnerOnce } from "../_shared/owner-alert.ts";
import { termsVersionOf } from "../_shared/checkout-policy.ts";
import { CUSTOMER_REPLY_TO } from "../_shared/customer-mail.ts";
import { KEY_COPY, mailLanguageOf, type MailLanguage } from "./copy.ts";

// Provable from outside without minting anything: every response, the CORS
// preflight included, carries this in x-fn-build. 2026-10-11.1: the minted
// key states its free fit allowance beside its request limits. 2026-11-03.1
// (S13-072): a confirmation mail the provider refused, or whose send threw, is
// marked on its request row (api_key_request_unsent, 20261103170000), so it no
// longer counts toward the mailbox's two links a day: after two refusals the
// next request was answered "a link is on its way" and nothing was sent.
// Also 2026-11-03.1 (S13-102, the audit-rest fixer): the confirmation mail
// is written in the asking page's language (body.language, else the
// browser's Accept-Language, else English; ./copy.ts).
// 2026-11-09.1 (cost wave, lane ci-edge, cost audit 2026-11-08 Do first #10): the CORS answer says Access-Control-Max-Age 7200, so a browser asks the preflight once per two hours instead of before every call.
// 2026-12-27: re-stamped for the copy audit's shared changes (Terms version 2026-12-27
// accepted beside 2026-07-10; seller named, mail footer with the contact address).
// 2027-01-01.1 (full debug D6): a JSON body that is no object is refused 400 bad_json with CORS, never a bare 500.
const FN_BUILD = "api-key-request.2027-01-01.1";

/**
 * Résumé fit scoring calls a UTC day on the key this door mints (owner
 * decision 2026-10-11). Every key minted here is a free key behind a confirmed
 * mailbox, which is exactly what POST /v1/fit's free allowance asks for. The
 * number is _shared/fit-allowance.ts's (the connector and /v1 share it); this
 * door only reports it, and a test holds the two equal.
 */
const FREE_KEY_FIT_PER_DAY = 25;

const SITE = "https://resumebooster.work";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Max-Age": "7200",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "x-fn-build": FN_BUILD,
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json", ...cors } });
const refuse = (code: string, message: string, status: number) => json({ error: { code, message } }, status);

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Mail to the fixed owner address through Resend; used only for ceiling alerts. */
function ownerMailer(resendKey: string | undefined) {
  return async (m: { to: string[]; subject: string; html: string }) => {
    if (!resendKey) return;
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: "Resume Booster <reports@resumebooster.work>", ...m }),
    });
  };
}

/** The one answer every accepted-looking request gets, mailed or not. */
const REQUESTED = {
  requested: true,
  expiresInHours: 24,
  message: "If that address can receive mail from us, a link is on its way. Open it within 24 hours and your key is shown on the page it opens.",
  docs: `${SITE}/data-api`,
};

function confirmationHtml(link: string, liveKeys: number, lang: MailLanguage = "en"): string {
  const c = KEY_COPY[lang];
  return `<div lang="${lang}" style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:560px;line-height:1.5">
            <h2 style="margin:0 0 12px">${c.heading}</h2>
            <p style="margin:0 0 12px">${c.ask}</p>
            <p style="margin:16px 0"><a href="${link}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;font-weight:600;padding:10px 18px;border-radius:8px">${c.button}</a></p>
            <p style="margin:0 0 12px;color:#52525b;font-size:14px">${c.expiry}</p>
            ${liveKeys >= 3 ? `<p style="margin:0 0 12px;color:#52525b;font-size:14px">${c.full}</p>` : ""}
            <p style="margin:16px 0 0;color:#71717a;font-size:13px">${c.ignore}</p>
          </div>`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return refuse("method_not_allowed", "POST an email address.", 405);

  let body: { action?: unknown; email?: unknown; name?: unknown; token?: unknown; termsVersion?: unknown; language?: unknown };
  try { body = await req.json(); } catch { return refuse("bad_json", "Body must be JSON.", 400); }
  // JSON that is no object (null, a number, a list) is the same refusal (debug
  // D6-06): reading .action off null threw, and the runtime answered a bare 500
  // with no CORS headers, so the page could not even read why.
  if (!body || typeof body !== "object" || Array.isArray(body)) return refuse("bad_json", "Body must be a JSON object.", 400);

  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const client = createClient(Deno.env.get("SUPABASE_URL") ?? "", serviceKey);
  const net = await networkBucket(req.headers, serviceKey, "api-key");

  // ── Step 2: the link was opened. Redeem the token, mint, show once. ──────
  if (body.action === "confirm") {
    const token = String(body.token ?? "");
    if (!/^[0-9a-f]{64}$/.test(token)) return refuse("invalid_link", "That link is not valid. Request a new one.", 400);

    // 32 bytes of CSPRNG. `rb_live_` is a visible prefix so a leaked key is
    // recognisable as ours in a log or a public repo.
    const rand = crypto.getRandomValues(new Uint8Array(32));
    const raw = "rb_live_" + hex(rand);

    const { data, error } = await client.rpc("api_key_issue", {
      p_token_hash: await sha256Hex(token),
      p_key_hash: await sha256Hex(raw),
      p_key_prefix: raw.slice(0, 16),
      p_net: net,
    }).maybeSingle();
    if (error) {
      console.error("[API-KEY-REQUEST] issue failed:", error.message?.slice(0, 160));
      return refuse("issue_failed", "Could not create the key right now. Open the link again shortly.", 503);
    }
    const d = (data ?? null) as
      | { ik_issued: boolean; ik_reason: string; ik_tier: string; ik_rate: number; ik_quota: number; ik_retired: string[] | null }
      | null;
    if (!d?.ik_issued) {
      switch (d?.ik_reason) {
        case "already_used":
          return refuse("already_used", "This link was already used, and its key was shown then. Request a new link if you did not keep it.", 410);
        case "expired":
          return refuse("expired", "This link has expired (they last 24 hours). Request a new one.", 410);
        case "network_limit":
          return refuse("network_limit", "Several keys were created from your network today. Open the link again tomorrow; it stays valid for 24 hours.", 429);
        case "shed":
          await alertOwnerOnce(client, "api-key-request:mint", "passed its soft ceiling and is serving only new networks", ownerMailer(Deno.env.get("RESEND_API_KEY")));
          return refuse("network_limit", "Free key creation is busy today, and a key was already created from your network. Open the link again tomorrow; it stays valid for 24 hours.", 429);
        case "domain_limit":
          return refuse("domain_limit", "Several keys were created for addresses at this domain today. Open the link again tomorrow, or email us.", 429);
        case "paused":
          console.error("[API-KEY-REQUEST] the daily ceiling on new free keys was reached");
          await alertOwnerOnce(client, "api-key-request:mint", "reached its daily ceiling", ownerMailer(Deno.env.get("RESEND_API_KEY")));
          return refuse("paused", "Free key creation has reached today's limit. Open the link again tomorrow, or email us.", 503);
        default:
          return refuse("invalid_link", "That link is not valid. Request a new one.", 400);
      }
    }
    return json({
      key: raw,
      shownOnce: true,
      tier: d.ik_tier,
      // The request limits are the row's (api_key_issue); fitPerDay is the
      // free fit allowance the same key carries on POST /v1/fit.
      limits: { perMinute: d.ik_rate, perDay: d.ik_quota, fitPerDay: FREE_KEY_FIT_PER_DAY },
      retiredPrefixes: d.ik_retired ?? [],
      docs: `${SITE}/data-api`,
    });
  }

  // ── Step 1: a request. A link goes to the address; no key exists yet. ────
  const email = String(body.email ?? "").trim().toLowerCase().slice(0, 254);
  const name = String(body.name ?? "").trim().slice(0, 80);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return refuse("invalid_email", "Enter a valid email address.", 400);
  }

  const resendKey = Deno.env.get("RESEND_API_KEY");
  if (!resendKey) return refuse("email_unavailable", "We cannot send the confirmation email right now. Try again shortly.", 503);

  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = await sha256Hex(token);
  const { data, error } = await client.rpc("api_key_request_open", {
    p_email: email,
    p_name: name,
    p_token_hash: tokenHash,
    p_net: net,
  }).maybeSingle();
  if (error) {
    console.error("[API-KEY-REQUEST] request failed:", error.message?.slice(0, 160));
    return refuse("request_failed", "Could not take the request right now. Try again shortly.", 503);
  }
  const d = (data ?? null) as { rq_send: boolean; rq_reason: string; rq_live_keys: number } | null;
  if (!d?.rq_send) {
    switch (d?.rq_reason) {
      // About the ADDRESS: the same answer as a mailed request (see the head
      // of this file). Nothing is sent, and only this log says why.
      case "too_many_requests":
      case "undeliverable":
        console.log(`[API-KEY-REQUEST] not mailed: ${d.rq_reason}`);
        return json(REQUESTED);
      // About the caller's NETWORK or the day: saying so describes no address.
      case "network_busy":
        return refuse("network_busy", "Too many key requests from your network. Try again in an hour.", 429);
      case "shed":
        await alertOwnerOnce(client, "api-key-request:request", "passed its soft ceiling and is serving only new networks", ownerMailer(resendKey));
        return refuse("network_busy", "Key requests are busy today, and your network has already made one. Try again tomorrow.", 429);
      case "paused":
        console.error("[API-KEY-REQUEST] the daily ceiling on confirmation mail was reached");
        await alertOwnerOnce(client, "api-key-request:request", "reached its daily ceiling", ownerMailer(resendKey));
        return refuse("paused", "Key requests are paused for today. Try again tomorrow, or email us.", 503);
      default:
        return refuse("invalid_email", "Enter a valid email address.", 400);
    }
  }

  // The Terms the line above the button showed, on the request row the link
  // redeems (commercial-readiness item 12; 20261009132000). Never blocks.
  const termsVersion = termsVersionOf(body);
  if (termsVersion) {
    try {
      const { error: tErr } = await client.from("api_key_requests").update({ terms_version: termsVersion }).eq("token_hash", tokenHash);
      if (tErr) console.warn("[API-KEY-REQUEST] terms version not recorded:", tErr.message?.slice(0, 120));
    } catch (e) {
      console.warn("[API-KEY-REQUEST] terms version not recorded:", e instanceof Error ? e.message.slice(0, 120) : String(e));
    }
  }

  // The link goes ONLY to the address that asked, and the mail carries no text
  // the requester wrote: the name they typed is stored, never sent.
  const link = `${SITE}/data-api#confirm=${token}`;
  // The asking page's language (S13-102, ./copy.ts).
  const lang = mailLanguageOf(body, req.headers.get("accept-language"));
  let emailed = false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "Resume Booster <reports@resumebooster.work>",
        to: [email],
        reply_to: CUSTOMER_REPLY_TO,
        subject: KEY_COPY[lang].subject,
        html: confirmationHtml(link, Number(d.rq_live_keys) || 0, lang),
      }),
    });
    emailed = res.ok;
    if (!res.ok) console.error("[API-KEY-REQUEST] resend returned", res.status);
  } catch (e) {
    console.error("[API-KEY-REQUEST] email threw:", e instanceof Error ? e.message.slice(0, 120) : String(e));
  }
  if (!emailed) {
    // Best effort: a mark that fails leaves the row counting, as before.
    try {
      const { error: uErr } = await client.rpc("api_key_request_unsent", { p_token_hash: tokenHash });
      if (uErr) console.error("[API-KEY-REQUEST] unsent mark failed:", uErr.message?.slice(0, 120));
    } catch (e) {
      console.error("[API-KEY-REQUEST] unsent mark threw:", e instanceof Error ? e.message.slice(0, 120) : String(e));
    }
    return refuse("email_failed", "We could not send the confirmation email. Try again shortly.", 502);
  }

  return json(REQUESTED);
});
