/**
 * FIRST-PARTY ANALYTICS: ONE QUEUE, ONE DOOR (owner 2026-12-27: "I wanna know
 * everything they touch or search for on the platform").
 *
 * Every event the site records goes through track() into one queue, and the
 * queue goes to one edge function, track-event, in batches. The rules:
 *
 *   NEVER IN THE WAY. track() returns at once and never throws; nothing on a
 *   click path awaits the network. A send that fails is retried later; a
 *   server that is down or slow costs the page nothing.
 *
 *   EVERY EVENT ONCE. Each event is minted an id here. A retry, a beacon on
 *   unload and the offline queue may all send it; the table keeps it once.
 *
 *   EVERYONE, BY THE LAW'S RULE (src/lib/consent.ts):
 *     - "granted" (a yes) or "automatic" (a region whose law asks for none):
 *       this browser's stored visitor id, and the queue survives a reload or
 *       a lost connection in localStorage (bounded: QUEUE_MAX events);
 *     - "cookieless" (a yes is required and was not given): an id held in
 *       this tab's memory, the queue in memory, nothing written to or read
 *       from storage, and no screen size, language or time zone sent.
 *   Sampling is off: everything is recorded.
 *
 *   ONE MEMBER PER BATCH (analytics round 5). Each event is stamped with the
 *   member signed in when it was recorded (`mem`, null when signed out). A
 *   batch holds one member's events, and carries a token only when that
 *   member is still the one signed in (their current token). An event whose
 *   member has since signed out or been replaced is sent with NO token and
 *   marked `props.unclaimed`, so it is stored with no member and the stitch
 *   never hands it to anyone: an earlier person's queued events (offline, a
 *   lost beacon, a retry backoff, a 429 at a shared address) never land under
 *   the next person who signs in on this browser. sign_out is recorded under
 *   the member who signed out; their session is already ended when the page
 *   hears of it, so it too is sent unclaimed, and the visit's stitch stops at it.
 *
 *   NEVER SENT: passwords, payment details, work authorisation, and anything
 *   typed into a field other than a search or filter box (autocapture.ts
 *   reads no other value; the server drops such keys again).
 */
import { analyticsAllowed, analyticsBasis, type AnalyticsBasis } from "@/lib/consent";
import { getVisitorId, isTrackingDisabled } from "@/lib/track-transport";
import { touchVisit } from "@/lib/visit";
import { searchContextFor } from "./search-context";

const SUPA_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPA_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
export const TRACK_ENDPOINT = `${SUPA_URL}/functions/v1/track-event`;

export const QUEUE_KEY = "rb_analytics_queue";
export const QUEUE_MAX = 500;
export const BATCH_MAX = 40;
/** Under the browser's 64 KB keepalive budget, with room for headers. */
export const BATCH_MAX_CHARS = 56_000;
export const FLUSH_DELAY_MS = 3_000;
export const FLUSH_AT = 20;
export const RETRY_BASE_MS = 15_000;
export const RETRY_MAX_MS = 5 * 60_000;
/** A page load records at most this many events: the bound on a runaway loop. */
export const PAGE_EVENT_CAP = 5000;
let pageEvents = 0;
/** One event's own bound, under one batch's: a larger one is sent with its props cut, never refused whole (413) and lost (C-02). */
export const EVENT_MAX_CHARS = 8_000;
/** Events the bounded queue pushed out while it could not send: reported once a send gets through (C-03). */
let queueDropped = 0;
/**
 * Sent against stored (analytics round 2): every batch says how many event ids
 * it carries (ctx.sent), so the writer can tally what was sent beside what it
 * kept. A batch the server refused for good (400, 413: it is not sent again)
 * is counted here and reported as track_send_refused {events, batches,
 * by_status} once a later send is stored (200/202), never on a refusal (a
 * report that is itself refused would loop).
 */
let refusedEvents = 0;
let refusedBatches = 0;
let refusedBy: Record<string, number> = {};

export interface TrackOptions {
  /** A stable control name (data-track), or role:name. */
  el?: string | null;
  /** What the target is: job, company, search, item… */
  tk?: string | null;
  /** The target's id: a job id, a company token. */
  tid?: string | null;
  /** The search this came from. Filled from the search context for a job when absent. */
  sid?: string | null;
  /** 1-based position in that search's results. */
  pos?: number | null;
  props?: Record<string, unknown>;
  /** The page it happened on, when not the current one (a page_leave). */
  route?: string;
}

export interface QueuedEvent {
  id: string;
  name: string;
  at: number;
  route: string;
  el?: string | null;
  tk?: string | null;
  tid?: string | null;
  sid?: string | null;
  pos?: number | null;
  seq?: number;
  props: Record<string, unknown>;
  src?: SourceStamp;
  touch?: Record<string, unknown>;
  /** The basis the event was recorded under; a batch carries one basis. */
  basis: AnalyticsBasis;
  /** The visitor and session it belongs to, fixed when recorded. */
  vid: string;
  ses: string;
  /**
   * The member signed in when it was recorded (null: signed out). Absent on an
   * event an older page stored: unknown, so treated as another member's.
   */
  mem?: string | null;
}

export interface SourceStamp { cls?: string; ref?: string | null; us?: string | null; um?: string | null; uc?: string | null }

/** How a batch leaves. Swappable for tests and for the jsdom end-to-end run. */
export type Transport = (url: string, body: string, opts: { token: string | null; beacon: boolean }) => Promise<number>;

const uuid = (): string =>
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });

interface State {
  queue: QueuedEvent[];
  inFlight: Set<string>;
  timer: ReturnType<typeof setTimeout> | null;
  retryAt: number;
  failures: number;
  token: string | null;
  userId: string | null;
  source: SourceStamp;
  transport: Transport;
  forceEnabled: boolean;
  loaded: boolean;
  /** The page has heard who is signed in (setMember), so a stored member's events can be judged. */
  authKnown: boolean;
  /** Until then, a stored event of a member who is not (yet) the current one waits, at most this long. */
  authWaitUntil: number;
}

/**
 * On a reload the stored queue is read before the auth client has said who is
 * signed in. A stored event of member M waits up to this long for that answer,
 * so M's own events are not sent unclaimed only because the session was not
 * restored yet; after it, they go unclaimed (never under someone else).
 */
export const AUTH_WAIT_MS = 10_000;

/**
 * fetch with keepalive first, even when the page is going away: it carries
 * the apikey and Authorization headers, so it is accepted whether or not the
 * function's gateway checks a JWT (config.toml verify_jwt). sendBeacon carries
 * no headers, and a gateway that checks a JWT refuses it while the browser
 * reports it sent, so it is only the fallback for a browser whose fetch
 * cannot keep a request alive past the page.
 */
const defaultTransport: Transport = async (url, body, { token, beacon }) => {
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain", apikey: SUPA_KEY, Authorization: `Bearer ${token ?? SUPA_KEY}` },
      body,
      keepalive: true,
    });
    return r.status;
  } catch (e) {
    if (beacon && typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const ok = navigator.sendBeacon(`${url}?apikey=${encodeURIComponent(SUPA_KEY)}`, new Blob([body], { type: "text/plain" }));
      if (ok) return 202;
    }
    throw e;
  }
};

/** Sends under way, so a flush can wait for the ones a burst already started. */
const sending = new Set<Promise<number>>();

const state: State = {
  queue: [],
  inFlight: new Set(),
  timer: null,
  retryAt: 0,
  failures: 0,
  token: null,
  userId: null,
  source: {},
  transport: defaultTransport,
  forceEnabled: false,
  loaded: false,
  authKnown: false,
  authWaitUntil: Date.now() + AUTH_WAIT_MS,
};

/** Off in development and on localhost (the dev server talks to production), unless a test turns it on. */
export function analyticsEnabled(): boolean {
  return state.forceEnabled || !isTrackingDisabled();
}

function persistent(): boolean {
  return analyticsAllowed();
}

function loadQueue(): void {
  if (state.loaded || !persistent()) return;
  state.loaded = true;
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (!Array.isArray(parsed)) return;
    const have = new Set(state.queue.map((e) => e.id));
    for (const e of parsed as QueuedEvent[]) {
      if (e && typeof e.id === "string" && typeof e.name === "string" && !have.has(e.id)) state.queue.push(e);
    }
    trim();
  } catch {
    /* an unreadable queue is an empty one */
  }
}

function saveQueue(): void {
  if (!persistent()) return;
  try {
    const keep = state.queue.filter((e) => e.basis !== "cookieless");
    if (keep.length) localStorage.setItem(QUEUE_KEY, JSON.stringify(keep));
    else localStorage.removeItem(QUEUE_KEY);
  } catch {
    /* full or blocked storage: the memory queue still holds them */
  }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** Write the stored queue soon, once for a burst of events (a page-hide send writes it at once). */
function saveSoon(): void {
  if (!persistent() || saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveQueue();
  }, 250);
}

function trim(): void {
  if (state.queue.length > QUEUE_MAX) queueDropped += state.queue.splice(0, state.queue.length - QUEUE_MAX).length;
}

function currentRoute(): string {
  try {
    return window.location.pathname || "/";
  } catch {
    return "/";
  }
}

// This recorder's own place-in-visit counter (1, 2, 3, … per visit, per tab).
let seqVisit = "";
let seqNext = 0;

/** The owner's own dashboards: their use is not a visitor's, so nothing there is recorded. */
const OWNER_PATHS = ["/admin", "/analytics", "/errors", "/health-check", "/scan-metrics"];
export function isOwnerPath(path: string): boolean {
  return OWNER_PATHS.some((p) => path === p || path.startsWith(`${p}/`));
}

/** Record one event. Returns at once; never throws. */
export function track(name: string, opts: TrackOptions = {}): void {
  try {
    if (!analyticsEnabled()) return;
    if (isOwnerPath(opts.route ?? currentRoute())) return;
    if (++pageEvents > PAGE_EVENT_CAP) return;
    loadQueue();
    const basis = analyticsBasis();
    const ctx = opts.tk === "job" && opts.tid && !opts.sid ? searchContextFor(opts.tid) : null;
    const visit = touchVisit();
    if (visit !== seqVisit) { seqVisit = visit; seqNext = 0; }
    const stamp = { sid: visit, seq: ++seqNext };
    const ev: QueuedEvent = {
      id: uuid(),
      name,
      at: Date.now(),
      route: opts.route ?? currentRoute(),
      el: opts.el ?? null,
      tk: opts.tk ?? null,
      tid: opts.tid ?? null,
      sid: opts.sid ?? ctx?.sid ?? null,
      pos: opts.pos ?? ctx?.pos ?? null,
      seq: stamp.seq,
      props: opts.props ?? {},
      src: state.source,
      basis,
      vid: getVisitorId(),
      ses: stamp.sid,
      mem: state.userId,
    };
    if (name === "session_start" && opts.props?.touch && typeof opts.props.touch === "object") {
      ev.touch = opts.props.touch as Record<string, unknown>;
      const { touch: _t, ...rest } = opts.props;
      ev.props = rest;
    }
    if (JSON.stringify(ev).length > EVENT_MAX_CHARS) ev.props = { truncated: true };
    state.queue.push(ev);
    trim();
    saveSoon();
    schedule();
  } catch {
    /* analytics never surfaces an error */
  }
}

function schedule(): void {
  if (state.queue.length - state.inFlight.size >= FLUSH_AT && state.retryAt <= Date.now()
    && state.queue.filter((e) => !state.inFlight.has(e.id) && !held(e)).length >= FLUSH_AT) {
    void flush();
    return;
  }
  if (state.timer) return;
  const wait = Math.max(FLUSH_DELAY_MS, state.retryAt - Date.now());
  state.timer = setTimeout(() => {
    state.timer = null;
    void flush();
  }, wait);
}

function ctxOf(basis: AnalyticsBasis, vid: string, ses: string, token: string | null, beacon: boolean, sent: number): Record<string, unknown> {
  // `sent` first: track-event reads it from the head of a body too large to parse.
  const c: Record<string, unknown> = { sent, visitorId: vid, sessionId: ses, consent: basis, sentAt: Date.now() };
  if (beacon && token) c.token = token;
  try {
    c.webdriver = navigator.webdriver === true;
    c.headless = /HeadlessChrome/.test(navigator.userAgent);
    if (basis !== "cookieless") {
      c.lang = navigator.language;
      c.tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      c.screen = `${window.screen.width}x${window.screen.height}`;
    }
  } catch {
    /* a field the browser will not give is left out */
  }
  return c;
}

/** Whose an event is, as a batch key: "" signed out, "?" unknown (an older page's), else the member id. */
const memKey = (e: QueuedEvent): string => (e.mem === undefined ? "?" : e.mem ?? "");

/** Recorded under a member who is not the current one, while the page has not yet heard who is signed in. */
function held(e: QueuedEvent): boolean {
  return typeof e.mem === "string" && e.mem !== state.userId && e.basis !== "cookieless"
    && !state.authKnown && Date.now() < state.authWaitUntil;
}

/** The token a batch may carry: the current one, and only when the batch's member is the current member. */
function tokenFor(first: QueuedEvent): string | null {
  return typeof first.mem === "string" && first.mem === state.userId ? state.token : null;
}

/** The next batch: one basis, one visitor, one session, ONE MEMBER, under the size bound. */
function nextBatch(): QueuedEvent[] {
  const first = state.queue.find((e) => !state.inFlight.has(e.id) && !held(e));
  if (!first) return [];
  const out: QueuedEvent[] = [];
  let chars = 600;
  for (const e of state.queue) {
    if (out.length >= BATCH_MAX) break;
    if (state.inFlight.has(e.id) || held(e) || e.basis !== first.basis || e.vid !== first.vid || e.ses !== first.ses || memKey(e) !== memKey(first)) continue;
    const size = JSON.stringify(e).length;
    if (out.length && chars + size > BATCH_MAX_CHARS) break;
    chars += size;
    out.push(e);
  }
  return out;
}

/**
 * The event as sent. `unclaimed`: it was recorded under a member (or an older
 * page did not say) and goes without that member's token, so the server keeps
 * it with no member and never stitches it to anyone.
 */
function wire(e: QueuedEvent, unclaimed: boolean): Record<string, unknown> {
  const { basis: _b, vid: _v, ses: _s, mem: _m, ...rest } = e;
  return unclaimed ? { ...rest, props: { ...rest.props, unclaimed: true } } : rest;
}

function settle(batch: QueuedEvent[], status: number): void {
  for (const e of batch) state.inFlight.delete(e.id);
  const done = status === 200 || status === 202 || status === 400 || status === 413;
  if (status === 400 || status === 413) {
    refusedEvents += batch.length;
    refusedBatches++;
    refusedBy[String(status)] = (refusedBy[String(status)] ?? 0) + batch.length;
  }
  if (done) {
    const ids = new Set(batch.map((e) => e.id));
    state.queue = state.queue.filter((e) => !ids.has(e.id));
    // Sends that failed before this one went through: a data-quality signal.
    if (state.failures > 0) {
      const failures = state.failures;
      state.failures = 0;
      track("track_send_retry", { props: { failures } });
    }
    state.failures = 0;
    state.retryAt = 0;
    if (queueDropped > 0) {
      const dropped = queueDropped;
      queueDropped = 0;
      track("track_queue_dropped", { props: { dropped } });
    }
    if ((status === 200 || status === 202) && refusedBatches > 0) {
      const props = { events: refusedEvents, batches: refusedBatches, by_status: refusedBy };
      refusedEvents = 0;
      refusedBatches = 0;
      refusedBy = {};
      track("track_send_refused", { props });
    }
  } else {
    state.failures++;
    state.retryAt = Date.now() + Math.min(RETRY_BASE_MS * 2 ** (state.failures - 1), RETRY_MAX_MS);
  }
  saveQueue();
}

/**
 * Send what is queued. `beacon` on page hide: every batch starts at once
 * (fetch keepalive, sendBeacon as the fallback), and a stored batch stays
 * queued until its answer arrives, so the next page sends it again if the
 * page went first; the server keeps each event once.
 */
export async function flush(opts: { beacon?: boolean } = {}): Promise<void> {
  if (!analyticsEnabled()) return;
  if (opts.beacon) saveQueue();
  if (!opts.beacon && state.retryAt > Date.now()) {
    schedule();
    return;
  }
  for (let guard = 0; guard < 20; guard++) {
    const batch = nextBatch();
    if (!batch.length) {
      // A stored member's events waiting to hear who is signed in: look again soon (a timer, never at once).
      if (!state.timer && state.queue.some(held)) {
        state.timer = setTimeout(() => {
          state.timer = null;
          void flush();
        }, FLUSH_DELAY_MS);
      }
      return;
    }
    const first = batch[0];
    const token = tokenFor(first);
    const unclaimed = first.mem !== null && token === null;
    const body = JSON.stringify({
      v: 1,
      ctx: ctxOf(first.basis, first.vid, first.ses, token, !!opts.beacon, batch.length),
      events: batch.map((e) => wire(e, unclaimed)),
    });
    if (opts.beacon) {
      // The page may be going away: every batch starts now, none waits for
      // the one before. An answer settles it as usual; no answer leaves a
      // stored batch in storage for the next page (the server keeps each
      // event once), and a cookieless one, which has nowhere to wait, is gone.
      for (const e of batch) state.inFlight.add(e.id);
      const release = () => {
        if (first.basis === "cookieless") settle(batch, 202);
        else for (const e of batch) state.inFlight.delete(e.id);
      };
      try {
        const send = state.transport(TRACK_ENDPOINT, body, { token, beacon: true });
        sending.add(send);
        send.then(
          (status) => { sending.delete(send); if (status === 200 || status === 202 || status === 400 || status === 413) settle(batch, status); else release(); },
          () => { sending.delete(send); release(); },
        );
      } catch {
        release();
      }
      continue;
    }
    for (const e of batch) state.inFlight.add(e.id);
    let status = 0;
    const send = (async () => state.transport(TRACK_ENDPOINT, body, { token, beacon: false }))();
    sending.add(send);
    try {
      status = await send;
    } catch {
      status = 0;
    } finally {
      sending.delete(send);
    }
    settle(batch, status);
    if (status !== 200 && status !== 202 && status !== 400 && status !== 413) {
      schedule();
      return;
    }
  }
}

/** Wait for every send under way, then send what is left: the test seam and the sign-out path. */
export async function drain(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    if (sending.size) await Promise.allSettled([...sending]);
    await flush();
    if (!sending.size && state.queue.every((e) => !state.inFlight.has(e.id))) return;
  }
}

/** The member now signed in (their access token rides each batch), or null. */
export function setMember(userId: string | null, token: string | null): void {
  state.userId = userId;
  state.token = token;
  const wasKnown = state.authKnown;
  state.authKnown = true;
  if (!wasKnown && state.queue.length) schedule();
}

export function currentMember(): string | null {
  return state.userId;
}

/** The visit's source, stamped on every event (attribution.ts). */
export function setSourceStamp(s: SourceStamp): void {
  state.source = s;
}

/** A no (where a yes is required): what this browser stored for analytics goes. */
export function forgetStoredQueue(): void {
  try {
    localStorage.removeItem(QUEUE_KEY);
  } catch {
    /* nothing to forget */
  }
  state.loaded = false;
  for (const e of state.queue) e.basis = "cookieless";
}

/** A yes: everything queued under the tab's memory id may now be kept and sent under the stored one. */
export function adoptQueue(fromVid: string, toVid: string, basis: AnalyticsBasis): void {
  for (const e of state.queue) {
    if (e.vid === fromVid) {
      e.vid = toVid;
      e.basis = basis;
    }
  }
  saveQueue();
}

// ── test seams ───────────────────────────────────────────────────────────────
export function __setTransportForTests(t: Transport | null, enabled = true): void {
  state.transport = t ?? defaultTransport;
  state.forceEnabled = enabled;
}
export function __resetForTests(): void {
  if (state.timer) clearTimeout(state.timer);
  state.queue = [];
  state.inFlight.clear();
  state.timer = null;
  state.retryAt = 0;
  state.failures = 0;
  state.token = null;
  state.userId = null;
  state.source = {};
  state.loaded = false;
  state.authKnown = false;
  state.authWaitUntil = Date.now() + AUTH_WAIT_MS;
  pageEvents = 0;
  queueDropped = 0;
  refusedEvents = 0;
  refusedBatches = 0;
  refusedBy = {};
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  sending.clear();
}
export function __queueForTests(): QueuedEvent[] {
  return state.queue;
}
