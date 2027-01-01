// track-event: the one door every first-party analytics event comes through.
//
// The page batches events (src/lib/analytics/) and posts them here; this
// parses and bounds them (./validate.ts), works out what the request itself
// says (device, browser, system, robot or not, country: ./ua.ts), names the
// member from their own session token when they are signed in, and writes
// the batch with ONE call, analytics_ingest, which holds the per-address
// hourly limit, the dedup on the event id and the visitor-to-member stitch.
//
// No Deno import, so the vitest suite drives it with a fake RPC and a fake
// token check; ./index.ts is the thin server around it.
import { parseBatch, type CleanEvent, type Ctx } from "./validate.ts";
import { botVerdict, browserOf, countryOf, deviceOf, osOf } from "./ua.ts";
import { regionAnswer } from "./region.ts";

// 2026-12-27.1: first build (feat/1227-user-analytics).
// 2026-12-28.1: a job's, company's or search's own id is kept as sent, not masked as a number (validate.ts targetIdOf, C-01).
// 2026-12-29.1: sent against stored (analytics round 2). The writer is handed the page's own count of the
//   batch's ids and what validation dropped (p_meta); a batch refused before the writer is tallied by reason
//   (analytics_ingest_refused), summed in memory and written at most once per REFUSAL_FLUSH_MS per isolate.
//   Review: a writer without p_meta is remembered for META_RETRY_MS; a declared count over MAX_EVENTS is not believed.
// 2026-12-29.2: a token's member is trusted for MEMBER_CACHE_MS (one minute, was five), so a deleted account
//   stops being recorded under its id within a minute (analytics round 4).
// 2026-12-29.3: an event the page marks unclaimed (recorded under a member, sent without their token) is
//   stored with no member even if the request carries a token, and keeps the mark through the props bound,
//   so the stitch never hands it to anyone (analytics round 5).
// 2026-12-30.1: the unclaimed mark is read from the raw props, so the 40-key cut cannot drop it (review R5 LOW-1).
export const FN_BUILD = "track-event.2026-12-30.1";

/** One address's events an hour, held in the database across isolates. */
export const ADDRESS_HOUR_CAP = 3000;
/** One address's events a minute, held in this isolate's memory: the burst bound before any database call. */
export const ADDRESS_MINUTE_CAP = 300;
/** Refusals are summed in memory and written at most this often per isolate (a burst of bad or refused batches must not become a burst of writes). */
export const REFUSAL_FLUSH_MS = 10_000;
/** After the writer refuses p_meta (the migration not applied yet), this isolate writes without it for this long before it tries p_meta again. */
export const META_RETRY_MS = 5 * 60_000;
/**
 * How long an isolate trusts its answer about a token's member (Round 4): a
 * deleted account's token is believed for at most this long after the
 * delete, so its events are recorded under it for at most a minute (was five).
 * One auth lookup per token per minute per isolate.
 */
export const MEMBER_CACHE_MS = 60_000;

export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Max-Age": "7200",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Expose-Headers": "x-fn-build",
  "x-fn-build": FN_BUILD,
};

export type RpcResult = { data: unknown; error: { message: string } | null };
export interface Deps {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<RpcResult>;
  /** The member a session token belongs to, verified by the auth server; null when it is not a live member token. */
  userOf: (token: string) => Promise<string | null>;
  /** The keyed hash the address is counted under. */
  bucketOf: (address: string) => Promise<string>;
  now?: () => number;
}

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify({ ...body, build: FN_BUILD }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

/** The platform's address: cf-connecting-ip, else the last x-forwarded-for hop (never the first: the caller writes that). */
export function addressOf(h: Headers): string {
  const cf = h.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const hops = (h.get("x-forwarded-for") ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  return hops.at(-1) ?? "unknown";
}

/** The burst limiter: per address, per wall-clock minute, in memory. */
export class MinuteLimiter {
  private counts = new Map<string, { minute: number; n: number }>();
  constructor(private cap = ADDRESS_MINUTE_CAP) {}
  take(bucket: string, n: number, now: number): boolean {
    const minute = Math.floor(now / 60_000);
    if (this.counts.size > 10_000) for (const [k, v] of this.counts) if (v.minute !== minute) this.counts.delete(k);
    const cur = this.counts.get(bucket);
    const used = cur && cur.minute === minute ? cur.n : 0;
    if (used + n > this.cap) return false;
    this.counts.set(bucket, { minute, n: used + n });
    return true;
  }
}

/** A JWT's payload, unverified: only to skip the auth call for the anon key. */
export function jwtClaims(token: string): { role?: unknown; exp?: unknown; sub?: unknown } | null {
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    return JSON.parse(atob(b64));
  } catch {
    return null;
  }
}

function bearerOf(h: Headers): string | null {
  const a = h.get("authorization") ?? "";
  const m = /^Bearer\s+(\S+)$/i.exec(a);
  return m ? m[1] : null;
}

/**
 * A writer that does not take p_meta yet (track-event deployed before the
 * round-2 migration applied): PostgREST names the missing function or the
 * unknown argument. The batch is then written without it, never lost.
 */
export function noMetaYet(message: string): boolean {
  return /p_meta|could not find the function|function public\.analytics_ingest\(.*\) does not exist|PGRST202/i.test(message);
}

export function makeHandler(deps: Deps, limiter = new MinuteLimiter()) {
  const userCache = new Map<string, { user: string | null; until: number }>();
  const now = () => (deps.now ? deps.now() : Date.now());
  // Refusals not yet written, by reason: one write per reason per REFUSAL_FLUSH_MS at most. What an
  // isolate holds when it is stopped is lost (at most REFUSAL_FLUSH_MS of refusals): the tally is a floor.
  const pending = new Map<string, { batches: number; events: number }>();
  let flushedAt = 0;
  // Until when this isolate writes without p_meta (the database answered that it does not take it yet).
  let metaOffUntil = 0;
  function refuse(reason: string, events: number): void {
    const p = pending.get(reason) ?? { batches: 0, events: 0 };
    p.batches++;
    p.events += Math.max(0, events);
    pending.set(reason, p);
  }
  async function flushRefusals(): Promise<void> {
    if (!pending.size || now() - flushedAt < REFUSAL_FLUSH_MS) return;
    flushedAt = now();
    const due = [...pending];
    pending.clear();
    await Promise.all(due.map(async ([reason, p]) => {
      try {
        const { error } = await deps.rpc("analytics_ingest_refused", { p_reason: reason, p_batches: p.batches, p_events: p.events });
        if (error) console.error(`[TRACK-EVENT] refusal tally failed: ${error.message}`);
      } catch (e) {
        console.error("[TRACK-EVENT] refusal tally failed:", e instanceof Error ? e.message : e);
      }
    }));
  }

  async function memberOf(tokens: Array<string | null>): Promise<string | null> {
    for (const t of tokens) {
      if (!t) continue;
      const c = jwtClaims(t);
      if (!c || c.role !== "authenticated" || typeof c.exp !== "number" || c.exp * 1000 < now()) continue;
      const hit = userCache.get(t);
      if (hit && hit.until > now()) { if (hit.user) return hit.user; continue; }
      let user: string | null = null;
      try { user = await deps.userOf(t); } catch { user = null; }
      if (userCache.size > 1000) userCache.clear();
      userCache.set(t, { user, until: now() + MEMBER_CACHE_MS });
      if (user) return user;
    }
    return null;
  }

  return async function handle(req: Request): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
    if (req.method === "GET") {
      // The region check (./region.ts): writes nothing, reads nothing stored.
      const url = new URL(req.url);
      if (!url.searchParams.has("region")) return json(405, { error: "GET answers ?region only" });
      const rawTz = url.searchParams.get("tz") ?? "";
      const tz = /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(rawTz) ? rawTz.slice(0, 64) : null;
      return json(200, { ...regionAnswer(addressOf(req.headers), tz) });
    }
    if (req.method !== "POST") return json(405, { error: "POST only" });

    let text: string;
    try { text = await req.text(); } catch { return json(400, { error: "unreadable body" }); }
    const t = now();
    const parsed = parseBatch(text, t);
    if (parsed.ok === false) {
      const bad = parsed as Extract<typeof parsed, { ok: false }>;
      refuse(bad.reason, bad.events);
      await flushRefusals();
      return json(bad.status, { error: bad.error });
    }
    const { ctx, events, dropped } = parsed as Extract<typeof parsed, { ok: true }>;

    const bucket = await deps.bucketOf(addressOf(req.headers));
    if (!limiter.take(bucket, events.length, t)) {
      refuse("minute_limit", ctx.sent ?? events.length + dropped);
      await flushRefusals();
      return json(429, { error: "slow down", recorded: 0 });
    }
    await flushRefusals();

    const userId = await memberOf([bearerOf(req.headers), ctx.token]);

    const rows = shapeRows(events, ctx, userId, req.headers);
    const meta = { sent: ctx.sent, invalid: dropped };
    const plain = { p_events: rows, p_bucket: bucket, p_hour_cap: ADDRESS_HOUR_CAP };
    let { data, error } = now() < metaOffUntil
      ? await deps.rpc("analytics_ingest", plain)
      : await deps.rpc("analytics_ingest", { ...plain, p_meta: meta });
    if (error && now() >= metaOffUntil && noMetaYet(error.message)) {
      // Round 2 review: remembered for META_RETRY_MS, so a database without p_meta costs one extra call per isolate per interval, not one per batch.
      metaOffUntil = now() + META_RETRY_MS;
      ({ data, error } = await deps.rpc("analytics_ingest", plain));
    }
    if (error) {
      console.error(`[TRACK-EVENT] ingest failed: ${error.message}`);
      refuse("write_failed", ctx.sent ?? events.length + dropped);
      await flushRefusals();
      return json(500, { error: "could not record" });
    }
    const r = (data ?? {}) as { recorded?: number; duplicate?: number; limited?: number };
    if ((r.limited ?? 0) > 0) return json(429, { error: "slow down", recorded: 0 });
    return json(200, { recorded: r.recorded ?? 0, duplicate: r.duplicate ?? 0, dropped });
  };
}

/** The rows as the table stores them: what the page sent, bounded, plus what the request says. */
export function shapeRows(events: CleanEvent[], ctx: Ctx, userId: string | null, h: Headers): Record<string, unknown>[] {
  const ua = h.get("user-agent") ?? "";
  const bot = botVerdict(ua, { webdriver: ctx.webdriver, headless: ctx.headless });
  // Cookieless: the page sends no screen, language or time zone, and none is kept even if sent.
  const cookieless = ctx.consent === "cookieless";
  const device = deviceOf(ua, bot.isBot);
  const country = countryOf(h, cookieless ? null : ctx.timezone);
  return events
    .map((e) => ({
      ...e,
      visitor_id: ctx.visitorId,
      session_id: ctx.sessionId,
      user_id: e.props.unclaimed === true ? null : userId,
      country,
      language: cookieless ? null : ctx.language,
      timezone: cookieless ? null : ctx.timezone,
      screen: cookieless ? null : ctx.screen,
      device,
      browser: browserOf(ua),
      os: osOf(ua),
      is_bot: bot.isBot,
      bot_reason: bot.reason,
      consent: ctx.consent,
    }));
}
