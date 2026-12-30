// THE SHAPE A BATCH MUST HAVE, AND EVERY BOUND ON IT.
//
// Pure: no Deno, no network. The handler parses the body, hands it here, and
// writes only what comes back. Anything over a bound is cut or dropped here,
// so the table's own CHECKs are a second fence, never the first.
//
// WHAT IS NEVER KEPT, WHATEVER THE PAGE SENDS: a property whose key names a
// password, a card, a bank or government number, a token or key, or work
// authorisation (FORBIDDEN_KEY); an email address inside any string (masked);
// a run of six or more digits (masked: phone and account numbers).

export const MAX_BODY_CHARS = 64 * 1024;
export const MAX_EVENTS = 50;
export const MAX_PROPS_CHARS = 4000;
export const MAX_STRING = 300;
/** Events older than this (an offline queue left for a week) take the time they arrive. */
export const MAX_AGE_MS = 7 * 86_400_000;
export const MAX_FUTURE_MS = 60_000;

export const NAME_RE = /^[a-z][a-z0-9_.:-]{0,63}$/;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const FORBIDDEN_KEY =
  /pass(word|wd|code)?$|^pass|pwd|card|cvc|cvv|iban|routing|account.?number|ssn|social.?security|national.?id|passport|secret|token|api.?key|bearer|cookie|^auth$|authori[sz]|work.?auth|visa|sponsor|right.?to.?work|citizen|immigra|otp|one.?time/i;
/** Our own identifiers that a FORBIDDEN_KEY word happens to sit inside. */
export const ALLOWED_KEY = /^company_?token$|^board_?token$/i;
const EMAIL_RE = /[^\s@<>"']+@[^\s@<>"']+\.[a-z]{2,}/gi;
const DIGITS_RE = /\d[\d\s().-]{4,}\d/g;

export const SOURCE_CLASSES = new Set(["organic", "paid", "social", "referral", "direct", "email", "ai"]);

export function maskText(s: string): string {
  return s.replace(EMAIL_RE, "[email]").replace(DIGITS_RE, (m) => (m.replace(/\D/g, "").length >= 6 ? "[number]" : m));
}

function str(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? maskText(t).slice(0, max) : null;
}

/** The kinds whose target id is one of our own identifiers (a posting, a company token, a search id). */
export const ID_KINDS: ReadonlySet<string> = new Set(["job", "company", "search"]);
const OUR_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/;

/**
 * A target's id. For a job, a company or a search it is our own identifier
 * (a numeric posting id, a uuid): kept as sent when it looks like one, since
 * the six-digit mask would turn every numeric posting id into "[number]" and
 * cut a uuid apart (C-01: target_id, the job lookup and the top-targets list
 * could not name a job). Any other kind, or anything with a space or an @,
 * is masked like every other string.
 */
export function targetIdOf(v: unknown, kind: string | null): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (!t) return null;
  if (kind !== null && ID_KINDS.has(kind) && OUR_ID.test(t)) return t;
  return maskText(t).slice(0, 200);
}

/** `/jobs?q=x#y` → `/jobs`; anything not a path → null. */
export function routeOf(v: unknown): string | null {
  if (typeof v !== "string") return null;
  let p = v.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(p)) {
    try { p = new URL(p).pathname; } catch { return null; }
  }
  const cut = p.search(/[?#]/);
  if (cut !== -1) p = p.slice(0, cut);
  if (!p.startsWith("/")) return null;
  return maskText(p).slice(0, 200);
}

/** A referrer: its origin and path, never its query. */
export function referrerOf(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  try {
    const u = new URL(v.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return (u.origin + u.pathname).slice(0, 300);
  } catch {
    return null;
  }
}

/** Props made safe: forbidden keys gone, strings masked and cut, depth 3, 40 keys, 20 items. */
export function cleanProps(v: unknown, depth = 0): unknown {
  if (v === null || typeof v === "boolean") return v;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  // A uuid is one of our own ids (a visitor, a search, a session): the six-digit
  // mask would cut it apart, and Accept's from_visitor would then match nothing (C-04).
  if (typeof v === "string") return UUID_RE.test(v.trim()) ? v.trim().toLowerCase() : maskText(v).slice(0, MAX_STRING);
  if (depth >= 3) return null;
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => cleanProps(x, depth + 1));
  if (typeof v === "object") {
    const out: Record<string, unknown> = {};
    let n = 0;
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (n >= 40) break;
      if (k.length > 40 || (FORBIDDEN_KEY.test(k) && !ALLOWED_KEY.test(k))) continue;
      const c = cleanProps(x, depth + 1);
      if (c === undefined) continue;
      out[k] = c;
      n++;
    }
    return out;
  }
  return null;
}

export type Basis = "granted" | "automatic" | "cookieless";
export const BASES: ReadonlySet<string> = new Set(["granted", "automatic", "cookieless"]);

export interface Ctx {
  visitorId: string | null;
  sessionId: string | null;
  /** granted: a yes in this browser; automatic: a region whose law asks for none; cookieless: neither, so no stored id. */
  consent: Basis;
  language: string | null;
  timezone: string | null;
  screen: string | null;
  webdriver: boolean;
  headless: boolean;
  sentAt: number | null;
  token: string | null;
  /** The page's own count of the event ids in this batch (round 2: sent against stored); null from an older page. */
  sent: number | null;
}

export interface CleanEvent {
  event_id: string;
  at: string;
  name: string;
  route: string | null;
  element: string | null;
  target_kind: string | null;
  target_id: string | null;
  search_id: string | null;
  position: number | null;
  seq: number | null;
  props: Record<string, unknown>;
  source_class: string | null;
  referrer: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
}

/** Why a batch was refused before the writer: the reasons analytics_ingest_refusals holds. */
export type RefusalReason = "too_large" | "not_json" | "bad_shape" | "bad_ctx" | "no_events" | "too_many" | "no_valid_event";

export type Parsed =
  | { ok: true; ctx: Ctx; events: CleanEvent[]; dropped: number }
  | { ok: false; status: 400 | 413; error: string; reason: RefusalReason; events: number };

/** A batch's declared count, when the page sent one: the field the page writes first in ctx, read without parsing a body that is too large to parse. */
export function declaredSent(text: string): number | null {
  const m = /"sent"\s*:\s*(\d{1,4})\b/.exec(text.slice(0, 2048));
  return m ? sentOf(Number(m[1])) : null;
}
/**
 * A declared count no page can send (over MAX_EVENTS: the page's own batch is
 * at most BATCH_MAX = 40) is not believed (round 2 review): one forged batch
 * could otherwise add up to 1,000 "lost" events to the Capture panel.
 */
function sentOf(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_EVENTS ? v : null;
}

export function parseCtx(raw: unknown): Ctx | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const c = raw as Record<string, unknown>;
  if (typeof c.consent !== "string" || !BASES.has(c.consent)) return null;
  const uuid = (v: unknown) => (typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null);
  const tz = typeof c.tz === "string" && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(c.tz) ? c.tz.slice(0, 64) : null;
  const lang = typeof c.lang === "string" && /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/.test(c.lang) ? c.lang.slice(0, 20) : null;
  const screen = typeof c.screen === "string" && /^\d{2,5}x\d{2,5}$/.test(c.screen) ? c.screen : null;
  const token = typeof c.token === "string" && c.token.length < 4096 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(c.token) ? c.token : null;
  return {
    visitorId: uuid(c.visitorId),
    sessionId: uuid(c.sessionId),
    consent: c.consent as Basis,
    language: lang,
    timezone: tz,
    screen,
    webdriver: c.webdriver === true,
    headless: c.headless === true,
    sentAt: typeof c.sentAt === "number" && Number.isFinite(c.sentAt) ? c.sentAt : null,
    token,
    sent: sentOf(c.sent),
  };
}

/** The event's time on the server's clock: the client's clock skew removed, then clamped. */
export function eventTime(at: unknown, sentAt: number | null, now: number): string {
  let t = typeof at === "number" && Number.isFinite(at) ? at : now;
  if (sentAt !== null && Math.abs(now - sentAt) < 86_400_000) t += now - sentAt;
  if (t > now + MAX_FUTURE_MS || t < now - MAX_AGE_MS) t = now;
  return new Date(t).toISOString();
}

export function parseBatch(text: string, now: number): Parsed {
  const declared = declaredSent(text) ?? 0;
  if (text.length > MAX_BODY_CHARS) return { ok: false, status: 413, error: "batch too large", reason: "too_large", events: declared };
  let body: unknown;
  try { body = JSON.parse(text); } catch { return { ok: false, status: 400, error: "body must be JSON", reason: "not_json", events: declared }; }
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, status: 400, error: "body must be an object", reason: "bad_shape", events: declared };
  const b = body as Record<string, unknown>;
  const count = (sentOf((b.ctx as Record<string, unknown> | null)?.sent ?? null) ?? (Array.isArray(b.events) ? b.events.length : 0));
  const ctx = parseCtx(b.ctx);
  if (!ctx) return { ok: false, status: 400, error: "ctx missing or invalid", reason: "bad_ctx", events: count };
  if (!Array.isArray(b.events) || b.events.length === 0) return { ok: false, status: 400, error: "events must be a non-empty array", reason: "no_events", events: count };
  if (b.events.length > MAX_EVENTS) return { ok: false, status: 413, error: `at most ${MAX_EVENTS} events a batch`, reason: "too_many", events: count };

  const seen = new Set<string>();
  const events: CleanEvent[] = [];
  let dropped = 0;
  for (const raw of b.events) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) { dropped++; continue; }
    const e = raw as Record<string, unknown>;
    const id = typeof e.id === "string" && UUID_RE.test(e.id) ? e.id.toLowerCase() : null;
    const name = typeof e.name === "string" && NAME_RE.test(e.name) ? e.name : null;
    if (!id || !name || seen.has(id)) { dropped++; continue; }
    seen.add(id);
    // Read from the RAW props: cleanProps keeps 40 keys, and the page adds `unclaimed` last (review R5 LOW-1).
    const unclaimed = !!e.props && typeof e.props === "object" && (e.props as Record<string, unknown>).unclaimed === true;
    let props = cleanProps(e.props ?? {}) as Record<string, unknown> | null;
    if (!props || typeof props !== "object" || Array.isArray(props)) props = {};
    if (unclaimed) props.unclaimed = true;
    if (name === "session_start" && e.touch && typeof e.touch === "object") {
      const t = e.touch as Record<string, unknown>;
      props.touch = {
        referrer: referrerOf(t.referrer),
        landing: routeOf(t.landing),
        utm_source: str(t.utm_source, 100), utm_medium: str(t.utm_medium, 100), utm_campaign: str(t.utm_campaign, 100),
        utm_term: str(t.utm_term, 100), utm_content: str(t.utm_content, 100),
        rb_src: str(t.rb_src, 60),
        source_class: typeof t.source_class === "string" && SOURCE_CLASSES.has(t.source_class) ? t.source_class : null,
      };
    }
    // Round 5: `unclaimed` (sent without the token of the member it was recorded under) survives the cut,
    // as the stitch reads it.
    if (JSON.stringify(props).length > MAX_PROPS_CHARS) props = unclaimed ? { truncated: true, unclaimed: true } : { truncated: true };
    const pos = typeof e.pos === "number" && Number.isInteger(e.pos) && e.pos >= 1 && e.pos <= 100000 ? e.pos : null;
    const seq = typeof e.seq === "number" && Number.isInteger(e.seq) && e.seq >= 0 && e.seq <= 1_000_000 ? e.seq : null;
    const src = e.src && typeof e.src === "object" && !Array.isArray(e.src) ? (e.src as Record<string, unknown>) : {};
    const tk = typeof e.tk === "string" && /^[a-z_]{1,32}$/.test(e.tk) ? e.tk : null;
    events.push({
      event_id: id,
      at: eventTime(e.at, ctx.sentAt, now),
      name,
      route: routeOf(e.route),
      element: str(e.el, 120),
      target_kind: tk,
      target_id: targetIdOf(e.tid, tk),
      search_id: typeof e.sid === "string" && UUID_RE.test(e.sid) ? e.sid.toLowerCase() : null,
      position: pos,
      seq,
      props,
      source_class: typeof src.cls === "string" && SOURCE_CLASSES.has(src.cls) ? src.cls : null,
      referrer: referrerOf(src.ref),
      utm_source: str(src.us, 100),
      utm_medium: str(src.um, 100),
      utm_campaign: str(src.uc, 100),
    });
  }
  if (events.length === 0) return { ok: false, status: 400, error: "no valid event in the batch", reason: "no_valid_event", events: ctx.sent ?? b.events.length };
  return { ok: true, ctx, events, dropped };
}
