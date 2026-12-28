/**
 * PAGES, TIME AND WHERE A VISIT CAME FROM.
 *   session_start  the first event of a visit (src/lib/visit.ts: a visit ends
 *                  after thirty idle minutes), with its source: referrer
 *                  (origin and path), utm_source/medium/campaign/term/content,
 *                  the landing page, rb_src (the mail a link came from: job
 *                  alerts and digests carry it when their links do) and the
 *                  source class. Every later event of the visit carries the
 *                  class, referrer and campaign too.
 *   page_view      every route change.
 *   page_leave     the page left (another route, or the tab closed: exit),
 *                  with time on page, engaged time (visible, and an input in
 *                  the last thirty seconds) and the deepest scroll.
 *   scroll_depth   25, 50, 75 and 100 percent, once each per page view.
 */
import { classifySource } from "@/lib/visit";
import { currentVisit } from "@/lib/visit";
import { analyticsEnabled, flush, setSourceStamp, track } from "./core";
import { resetCaps } from "./autocapture";

const ACTIVE_MS = 30_000;
const THRESHOLDS = [25, 50, 75, 100];

interface Page { path: string; start: number; engaged: number; maxScroll: number; hit: Set<number> }
let page: Page | null = null;
let lastInput = 0;
let lastTick = 0;
let sessionSeen: string | null = null;
let removers: Array<() => void> = [];

/** The address the tab landed on, read when this module loads (before a page tidies its query away). */
let landingHref: string | null = typeof window !== "undefined" ? window.location.href : null;

function touchOf(): Record<string, unknown> {
  const url = new URL(landingHref ?? window.location.href);
  landingHref = null;
  const p = url.searchParams;
  let refHost: string | null = null;
  let referrer: string | null = null;
  try {
    if (document.referrer) {
      const r = new URL(document.referrer);
      if (r.host !== window.location.host) { refHost = r.hostname; referrer = r.origin + r.pathname; }
    }
  } catch { /* no referrer */ }
  const utm = (k: string) => (p.get(k) ?? "").slice(0, 100) || null;
  const rb = (p.get("rb_src") ?? "").slice(0, 60) || null;
  const cls = rb ? "email" : classifySource({ utmSource: utm("utm_source"), utmMedium: utm("utm_medium"), referrerHost: refHost, ownHost: window.location.hostname });
  return {
    referrer, landing: url.pathname, utm_source: utm("utm_source"), utm_medium: utm("utm_medium"),
    utm_campaign: utm("utm_campaign"), utm_term: utm("utm_term"), utm_content: utm("utm_content"), rb_src: rb, source_class: cls,
  };
}

/** Called on every route change (AnalyticsRoot) and once at start. */
export function notePage(path: string): void {
  if (!analyticsEnabled()) return;
  try {
    const visit = currentVisit();
    if (visit.id !== sessionSeen) {
      sessionSeen = visit.id;
      const touch = touchOf();
      setSourceStamp({
        cls: touch.source_class as string, ref: touch.referrer as string | null,
        us: touch.utm_source as string | null, um: touch.utm_medium as string | null, uc: touch.utm_campaign as string | null,
      });
      track("session_start", { props: { touch } });
    }
    if (page && page.path === path) return;
    leavePage(false);
    resetCaps();
    page = { path, start: Date.now(), engaged: 0, maxScroll: 0, hit: new Set() };
    lastInput = Date.now();
    lastTick = Date.now();
    track("page_view", { route: path, props: { title: document.title.slice(0, 120) } });
    measureScroll();
  } catch { /* never in the way */ }
}

function leavePage(exit: boolean): void {
  if (!page) return;
  tick();
  track("page_leave", {
    route: page.path,
    props: { ms: Date.now() - page.start, engaged_ms: page.engaged, max_scroll: page.maxScroll, exit },
  });
  page = null;
}

function tick(): void {
  const now = Date.now();
  if (page && document.visibilityState === "visible" && now - lastInput < ACTIVE_MS) page.engaged += Math.min(now - lastTick, 5_000);
  lastTick = now;
}

function measureScroll(): void {
  if (!page) return;
  const doc = document.documentElement;
  const height = Math.max(doc.scrollHeight, document.body?.scrollHeight ?? 0);
  const seen = window.scrollY + window.innerHeight;
  const pct = height <= window.innerHeight ? 100 : Math.min(100, Math.round((seen / height) * 100));
  page.maxScroll = Math.max(page.maxScroll, pct);
  for (const t of THRESHOLDS) {
    if (pct >= t && !page.hit.has(t)) {
      page.hit.add(t);
      // A short page is fully seen at once: only scrolling past the first screen is a scroll.
      if (height > window.innerHeight) track("scroll_depth", { props: { pct: t } });
    }
  }
}

export function installPages(): void {
  if (removers.length) return;
  let raf = 0;
  const onScroll = () => {
    lastInput = Date.now();
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; measureScroll(); });
  };
  const onInput = () => { tick(); lastInput = Date.now(); };
  const onVisibility = () => {
    tick();
    if (document.visibilityState === "hidden") void flush();
  };
  const onHide = () => {
    leavePage(true);
    void flush({ beacon: true });
  };
  const timer = setInterval(tick, 1_000);
  window.addEventListener("scroll", onScroll, { passive: true });
  for (const t of ["pointerdown", "keydown", "touchstart", "mousemove"]) window.addEventListener(t, onInput, { passive: true, capture: true });
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", onHide);
  removers = [
    () => clearInterval(timer),
    () => window.removeEventListener("scroll", onScroll),
    () => { for (const t of ["pointerdown", "keydown", "touchstart", "mousemove"]) window.removeEventListener(t, onInput, { capture: true }); },
    () => document.removeEventListener("visibilitychange", onVisibility),
    () => window.removeEventListener("pagehide", onHide),
  ];
}

export function uninstallPages(): void {
  for (const off of removers) off();
  removers = [];
  page = null;
  sessionSeen = null;
}
