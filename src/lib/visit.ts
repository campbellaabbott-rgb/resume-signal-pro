/**
 * ONE VISIT, AND WHERE IT CAME FROM (behaviour plan 2026-12-08, step 1).
 *
 * WHAT WAS MISSING. Every event carried the browser's one visitor id and
 * nothing else that tied it to the other events of the same sitting: the
 * funnel and the cohort hooks each kept a tab id of their own, the board, the
 * posting page and the sign-in rows carried none, so "came from X, searched,
 * opened, applied" could not be read in order. And the landing, the referrer
 * and the campaign were classified by a test that called any utm_source with
 * a "t" or an "x" in it social (chatgpt.com, newsletter), had no class for the
 * AI assistants this site's audience arrives from, called Android "Linux",
 * an iPhone "macOS" and Edge "Chrome".
 *
 * WHAT THIS HOLDS.
 * - The visit: an id, when it started, when it was last active, and how many
 *   events it has sent. A new id after VISIT_IDLE_MS without an event, as the
 *   usual analytics definition of a session. Kept through the analytics
 *   session store, so before the visitor allows analytics it lives in this
 *   page's memory only, moves into the tab's storage on a yes, and is
 *   forgotten on a no (src/lib/analytics-session-store.ts).
 * - The entry: the landing PATHNAME (never its query string or hash), the
 *   kind of page it is, the referrer's HOST (never its path or query), and the
 *   campaign tags, each cut short and dropped when it looks like an address.
 * - A latch that flips on the first real pointer, key, touch or wheel input,
 *   so a row can say whether a person ever touched the page.
 * - Automation hints: isAutomatedAgent (src/lib/home/automation.ts) and the
 *   plain browser signs of a driven or headless browser.
 * - The source classifier and the browser and system names the cohort hook
 *   records (src/hooks/use-cohort-tracking.ts reads them from here).
 *
 * Imports nothing from the transport: the transport imports this.
 */
import { analyticsSessionGet, analyticsSessionSet } from "./analytics-session-store";
import { isAutomatedAgent } from "./home/automation";

// ── The visit ───────────────────────────────────────────────────────────────

/** A visit ends after this long without an event; the next event starts a new one. */
export const VISIT_IDLE_MS = 30 * 60 * 1000;
/** The analytics-session key the visit is kept under. */
export const VISIT_KEY = "rb_visit";

export interface VisitState {
  id: string;
  startedAt: number;
  lastAt: number;
  /** Events this visit has sent so far. */
  seq: number;
}

const mint = (): string =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });

function readVisit(): VisitState | null {
  try {
    const raw = analyticsSessionGet(VISIT_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<VisitState> | null;
    if (!v || typeof v.id !== "string" || typeof v.startedAt !== "number" || typeof v.lastAt !== "number" || typeof v.seq !== "number") return null;
    return { id: v.id, startedAt: v.startedAt, lastAt: v.lastAt, seq: v.seq };
  } catch {
    return null;
  }
}

function writeVisit(v: VisitState): void {
  try {
    analyticsSessionSet(VISIT_KEY, JSON.stringify(v));
  } catch {
    /* held nowhere: the next read starts a visit again */
  }
}

/**
 * The visit as of `now`: the one held, or a new one when none is held or the
 * held one has been idle for VISIT_IDLE_MS. Never throws.
 */
export function currentVisit(now: number = Date.now()): VisitState {
  const held = readVisit();
  if (held && now - held.lastAt < VISIT_IDLE_MS && now >= held.startedAt) return held;
  const fresh: VisitState = { id: mint(), startedAt: now, lastAt: now, seq: 0 };
  writeVisit(fresh);
  return fresh;
}

/**
 * The visit's id, marking it active, WITHOUT counting an event: for the
 * owner's analytics (src/lib/analytics), which number their own events, so
 * track-ab-event's seq (1, 2, 3, …) still counts only the events it sends.
 * Never throws.
 */
export function touchVisit(now: number = Date.now()): string {
  const v = currentVisit(now);
  writeVisit({ ...v, lastAt: now });
  return v.id;
}

/**
 * What one outgoing event carries: the visit's id and its place in the visit
 * (1, 2, 3, …). Counts the event and marks the visit active. Never throws.
 */
export function nextVisitStamp(now: number = Date.now()): { sid: string; seq: number } {
  const v = currentVisit(now);
  const next: VisitState = { ...v, lastAt: now, seq: v.seq + 1 };
  writeVisit(next);
  return { sid: next.id, seq: next.seq };
}

// ── Real input ──────────────────────────────────────────────────────────────

const INPUT_EVENTS = ["pointerdown", "keydown", "touchstart", "wheel"] as const;
let humanSeen = false;
let latchTarget: EventTarget | null = null;
let latchHandler: ((e: Event) => void) | null = null;

/** True once a real pointer, key, touch or wheel input reached this page. */
export function humanInputSeen(): boolean {
  return humanSeen;
}

/**
 * Listen, once per page, for the first real input. `isReal` is the browser's
 * own word (Event.isTrusted: a script's dispatched event is not trusted); a
 * test passes its own. Never throws.
 */
export function installHumanInputLatch(
  target: EventTarget | null = typeof window === "undefined" ? null : window,
  isReal: (e: Event) => boolean = (e) => e.isTrusted === true,
): void {
  if (!target || latchTarget || humanSeen) return;
  try {
    const handler = (e: Event) => {
      if (!isReal(e)) return;
      humanSeen = true;
      for (const t of INPUT_EVENTS) target.removeEventListener(t, handler, true);
      latchTarget = null;
      latchHandler = null;
    };
    for (const t of INPUT_EVENTS) target.addEventListener(t, handler, { capture: true, passive: true });
    latchTarget = target;
    latchHandler = handler;
  } catch {
    /* no listeners: the latch stays false, which is the honest answer */
  }
}

// ── Automation ──────────────────────────────────────────────────────────────

export interface AutomationHints {
  /** isAutomatedAgent: a crawler's user agent or navigator.webdriver. */
  automated: boolean;
  webdriver: boolean;
  headless: boolean;
  noLanguages: boolean;
  zeroOuter: boolean;
}

interface NavLike {
  userAgent?: string;
  webdriver?: boolean;
  languages?: readonly string[];
}
interface WinLike {
  outerWidth?: number;
  outerHeight?: number;
}

/** The plain signs that the browser is driven or headless. Booleans only. Never throws. */
export function automationHints(
  nav: NavLike | null = typeof navigator === "undefined" ? null : navigator,
  win: WinLike | null = typeof window === "undefined" ? null : window,
): AutomationHints {
  try {
    const ua = String(nav?.userAgent ?? "");
    return {
      automated: isAutomatedAgent(nav),
      webdriver: nav?.webdriver === true,
      headless: /headlesschrome/i.test(ua),
      noLanguages: Array.isArray(nav?.languages) ? nav!.languages!.length === 0 : false,
      zeroOuter: !!win && win.outerWidth === 0 && win.outerHeight === 0,
    };
  } catch {
    return { automated: true, webdriver: false, headless: false, noLanguages: false, zeroOuter: false };
  }
}

// ── Where the visit came from ───────────────────────────────────────────────

/** The cohort's classes (TRAFFIC_SOURCES, which the writer admits) plus `ai`, which it does not yet. */
export type SourceClass = "organic" | "paid" | "social" | "referral" | "direct" | "email" | "ai";

/** `host` is `name` or a subdomain of it, never a substring of either. */
export const hostIs = (host: string, name: string): boolean => host === name || host.endsWith(`.${name}`);
const hostIn = (host: string, names: readonly string[]): boolean => names.some((n) => hostIs(host, n));

export const SOCIAL_HOSTS = [
  "facebook.com", "fb.com", "twitter.com", "x.com", "linkedin.com", "lnkd.in",
  "instagram.com", "tiktok.com", "youtube.com", "youtu.be", "reddit.com",
  "pinterest.com", "threads.net", "bsky.app", "t.co",
] as const;

/** utm_source words that name a social network, matched WHOLE: "x" is X, "newsletter" is not. */
export const SOCIAL_UTM = [
  "facebook", "fb", "twitter", "x", "linkedin", "lnkd", "instagram", "ig", "tiktok",
  "youtube", "reddit", "pinterest", "threads", "bsky", "bluesky",
] as const;

/** AI assistants a visitor follows a link out of. */
export const AI_HOSTS = [
  "chatgpt.com", "chat.openai.com", "claude.ai", "perplexity.ai", "gemini.google.com",
  "bard.google.com", "copilot.microsoft.com", "copilot.cloud.microsoft", "poe.com",
  "you.com", "phind.com", "chat.mistral.ai", "chat.deepseek.com", "meta.ai",
] as const;

/** utm_source values the assistants (and our own connector, `mcp`) put on a link, matched WHOLE. */
export const AI_UTM = [
  "chatgpt", "chatgpt.com", "openai", "claude", "claude.ai", "anthropic", "perplexity",
  "perplexity.ai", "gemini", "copilot", "mcp",
] as const;

export const SEARCH_HOSTS = [
  "bing.com", "duckduckgo.com", "yahoo.com", "search.yahoo.com", "baidu.com",
  "yandex.com", "yandex.ru", "ecosia.org", "startpage.com", "qwant.com",
  "search.brave.com", "naver.com", "sogou.com", "ask.com", "aol.com",
  "seznam.cz", "mojeek.com",
] as const;

/* Google serves search from ~190 ccTLDs, and several of its subdomains are
 * not search at all (mail, docs, news …), and one is an assistant (gemini,
 * tested before this). */
const GOOGLE_HOST = /(^|\.)google(\.[a-z]{2,3}){1,2}$/;
const GOOGLE_NOT_SEARCH = ["mail", "docs", "drive", "groups", "news", "translate", "sites", "meet"];
const isGoogleSearch = (host: string): boolean =>
  GOOGLE_HOST.test(host) && !GOOGLE_NOT_SEARCH.includes(host.split(".")[0]);

export interface SourceInput {
  utmSource?: string | null;
  utmMedium?: string | null;
  /** The referrer's hostname, or null when there was none. */
  referrerHost?: string | null;
  /** This site's hostname: a referrer from it is not a source. */
  ownHost?: string | null;
}

/** A campaign value as matched: trimmed, lower-case, a leading www. dropped. */
const norm = (v: string | null | undefined): string => (v ?? "").trim().toLowerCase().replace(/^www\./, "");

/**
 * Where a visit came from. A campaign outranks the page that linked it (a paid
 * or a mail click usually carries a referrer too); named referrers outrank
 * the catch-all `referral`. Every match is exact, a host match is the host or
 * a subdomain of it, never a substring.
 */
export function classifySource(input: SourceInput): SourceClass {
  const src = norm(input.utmSource);
  const medium = norm(input.utmMedium);
  const ref = norm(input.referrerHost);
  const own = norm(input.ownHost);

  if (medium === "cpc" || medium === "ppc" || medium === "paid") return "paid";
  if (src === "email" || medium === "email") return "email";
  if (src && ((AI_UTM as readonly string[]).includes(src) || hostIn(src, AI_HOSTS))) return "ai";
  if (src && ((SOCIAL_UTM as readonly string[]).includes(src) || hostIn(src, SOCIAL_HOSTS))) return "social";

  if (!ref) return "direct";
  if (own && hostIs(ref, own)) return "direct";
  if (hostIn(ref, AI_HOSTS)) return "ai";
  if (hostIn(ref, SOCIAL_HOSTS)) return "social";
  if (isGoogleSearch(ref) || hostIn(ref, SEARCH_HOSTS)) return "organic";
  return "referral";
}

/** The browser's name. Edge and Opera say "Chrome" in their user agent too, so they are asked first. */
export function browserOf(ua: string): string {
  if (/\bEdg(?:e|A|iOS)?\//.test(ua)) return "Edge";
  if (/\bOPR\/|\bOpera\b|\bOPT\//.test(ua)) return "Opera";
  if (/\bSamsungBrowser\//.test(ua)) return "Samsung";
  if (/\bFirefox\/|\bFxiOS\//.test(ua)) return "Firefox";
  if (/\bCriOS\/|\bChrome\//.test(ua)) return "Chrome";
  if (/\bSafari\//.test(ua)) return "Safari";
  return "Other";
}

/** The system's name. Android says "Linux" and an iPhone "like Mac OS X", so they are asked first. */
export function osOf(ua: string): string {
  if (/\bAndroid\b/.test(ua)) return "Android";
  if (/\b(?:iPhone|iPad|iPod)\b/.test(ua)) return "iOS";
  if (/\bWindows\b/.test(ua)) return "Windows";
  if (/\bCrOS\b/.test(ua)) return "ChromeOS";
  if (/\bMac\b|\bMacintosh\b/.test(ua)) return "macOS";
  if (/\bLinux\b/.test(ua)) return "Linux";
  return "Other";
}

// ── The entry ───────────────────────────────────────────────────────────────

export type EntryKind =
  | "home" | "jobs" | "posting" | "company" | "field" | "scanner" | "guide"
  | "pricing" | "agents" | "account" | "other";

/** The kind of page a pathname is. */
export function entryKindOf(path: string): EntryKind {
  const p = path.replace(/\/+$/, "") || "/";
  if (p === "/") return "home";
  if (p.startsWith("/jobs/posting/")) return "posting";
  if (p.startsWith("/jobs/company/") || p === "/companies") return "company";
  if (p.startsWith("/jobs/field/")) return "field";
  if (p === "/jobs") return "jobs";
  if (["/resume-checker", "/ats-resume-test", "/resume-score", "/es/revisar-curriculum"].includes(p)) return "scanner";
  if (/^\/(?:guides|ats|vs|industries|roles|cv-standards|research|es|fr|de|pt|nl)(?:\/|$)/.test(p)) return "guide";
  if (p === "/pricing") return "pricing";
  if (p === "/agents" || p.startsWith("/agents/")) return "agents";
  if (p === "/account" || p === "/auth" || p === "/shortlist") return "account";
  return "other";
}

export interface EntrySnapshot {
  /** The landing pathname: never a query string or a hash. */
  path: string;
  kind: EntryKind;
  referrerHost: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  source: SourceClass;
}

/** The pathname of a page field: cut at the first ? or #. */
const pathOnly = (v: string): string => {
  const cut = v.search(/[?#]/);
  return (cut === -1 ? v : v.slice(0, cut)) || "/";
};

/** A campaign tag as recorded: cut to 60, and nothing that looks like an address. */
const tag = (v: string | null): string | null => {
  if (!v) return null;
  const t = v.trim().slice(0, 60);
  return !t || t.includes("@") ? null : t;
};

const hostOf = (referrer: string): string | null => {
  if (!referrer) return null;
  try {
    return new URL(referrer).hostname || null;
  } catch {
    return null;
  }
};

/** Build the entry from a location and a referrer. Pure. */
export function entrySnapshotOf(
  loc: { pathname: string; search: string; hostname: string },
  referrer: string,
): EntrySnapshot {
  const params = new URLSearchParams(loc.search);
  const path = pathOnly(loc.pathname);
  const referrerHost = hostOf(referrer);
  const utmSource = tag(params.get("utm_source"));
  const utmMedium = tag(params.get("utm_medium"));
  return {
    path,
    kind: entryKindOf(path),
    referrerHost,
    utmSource,
    utmMedium,
    utmCampaign: tag(params.get("utm_campaign")),
    utmContent: tag(params.get("utm_content")),
    source: classifySource({ utmSource, utmMedium, referrerHost, ownHost: loc.hostname }),
  };
}

let entry: EntrySnapshot | null = null;

/**
 * This page's entry, read once, at the first call (VisitSource calls it
 * before any page's own effects can rewrite the address). Never throws.
 */
export function entrySnapshot(): EntrySnapshot | null {
  if (entry) return entry;
  try {
    entry = entrySnapshotOf(window.location, typeof document === "undefined" ? "" : document.referrer);
  } catch {
    entry = null;
  }
  return entry;
}

/** The entry and the automation hints, as flat metadata fields for the landing rows. */
export function entryFields(): Record<string, unknown> {
  const e = entrySnapshot();
  const h = automationHints();
  return {
    entryKind: e?.kind ?? "other",
    sourceClass: e?.source ?? "direct",
    referrerHost: e?.referrerHost ?? null,
    utmContent: e?.utmContent ?? null,
    automated: h.automated,
    webdriver: h.webdriver,
    headless: h.headless,
    noLanguages: h.noLanguages,
    zeroOuter: h.zeroOuter,
  };
}

/**
 * The visit's start, once per page, from the app shell: the entry is read,
 * the input latch is set, and the visit is opened (in memory until the
 * visitor allows analytics). Never throws.
 */
export function startVisit(): EntrySnapshot | null {
  try {
    installHumanInputLatch();
    currentVisit();
    return entrySnapshot();
  } catch {
    return null;
  }
}

/** Tests only: forget this page's entry and latch. */
export function resetVisitPageStateForTests(): void {
  entry = null;
  humanSeen = false;
  if (latchTarget && latchHandler) {
    for (const t of INPUT_EVENTS) latchTarget.removeEventListener(t, latchHandler, true);
  }
  latchTarget = null;
  latchHandler = null;
}
