/**
 * REAL-USER CORE WEB VITALS (SEO audit 2026-11-28, upgrade 16).
 *
 * The site had no field data: src held no web-vitals or PerformanceObserver
 * code, and lab runs measure the lighter page served to automated readers
 * (src/lib/home/automation.ts counts lighthouse and headlesschrome as
 * automated), so whether /jobs is slow to respond on a seeker's phone was a
 * guess. This measures the three Core Web Vitals in the visitor's own
 * browser, with no added dependency, and sends one bucketed event per metric
 * through the site's own analytics, which send nothing until the visitor
 * allows analytics (track-transport.ts analyticsAllowed):
 *
 *   LCP  the largest paint of the page the visit landed on;
 *   CLS  the largest session window of unexpected layout shifts (1 s gap, 5 s cap);
 *   INP  the slowest interaction of the visit, attributed to the page it
 *        happened on (with under 50 interactions the 98th percentile Google
 *        uses is the slowest one).
 *
 * The variant is `${page kind}:${metric}:${rating}`, rated by Google's
 * published thresholds, so the admin rollups count good / ni / poor per page
 * kind without parsing numbers; the value itself rides in the metadata.
 * Automated agents send nothing. Each metric is sent once, when the page is
 * first hidden.
 */
import { postTrackEvent } from "@/lib/track-transport";
import { isAutomatedAgent } from "@/lib/home/automation";

export type VitalMetric = "lcp" | "inp" | "cls";
export type VitalRating = "good" | "ni" | "poor";
export const PAGE_KINDS = ["home", "jobs", "field", "company", "posting", "pricing", "other"] as const;
export type PageKind = (typeof PAGE_KINDS)[number];

/** Google's thresholds: good at or under the first, poor over the second. */
export const VITAL_THRESHOLDS: Readonly<Record<VitalMetric, readonly [number, number]>> = {
  lcp: [2500, 4000],
  inp: [200, 500],
  cls: [0.1, 0.25],
};

export function rateVital(metric: VitalMetric, value: number): VitalRating {
  const [good, poor] = VITAL_THRESHOLDS[metric];
  return value <= good ? "good" : value <= poor ? "ni" : "poor";
}

/** The kind of page an address is, the grain the vitals are counted at. */
export function pageKindOf(pathname: string): PageKind {
  const p = String(pathname || "/").replace(/\/+$/, "") || "/";
  if (p === "/") return "home";
  if (p === "/jobs") return "jobs";
  if (p.startsWith("/jobs/field/")) return "field";
  if (p.startsWith("/jobs/company/")) return "company";
  if (p.startsWith("/jobs/posting/")) return "posting";
  if (p === "/pricing") return "pricing";
  return "other";
}

/** The variant one vital is sent under. */
export const vitalVariant = (kind: PageKind, metric: VitalMetric, rating: VitalRating) => `${kind}:${metric}:${rating}`;

/** CLS by session windows: shifts within 1 s of each other and 5 s of the window's first count together; the largest window wins. */
export function clsOf(shifts: ReadonlyArray<{ startTime: number; value: number }>): number {
  let best = 0;
  let sum = 0;
  let first = -Infinity;
  let last = -Infinity;
  for (const s of shifts) {
    if (s.startTime - last > 1000 || s.startTime - first > 5000) {
      sum = 0;
      first = s.startTime;
    }
    sum += s.value;
    last = s.startTime;
    if (sum > best) best = sum;
  }
  return best;
}

type Send = (metric: VitalMetric, value: number, kind: PageKind) => void;

const sendVital: Send = (metric, value, kind) => {
  postTrackEvent({
    testName: "web_vitals",
    variant: vitalVariant(kind, metric, rateVital(metric, value)),
    eventType: "view",
    metadata: { metric, value: metric === "cls" ? Math.round(value * 1000) / 1000 : Math.round(value), page: kind },
  });
};

let started = false;

/** Start measuring. Safe to call more than once; does nothing for an automated agent or a browser without the APIs. */
export function startWebVitals(send: Send = sendVital, win: (Window & typeof globalThis) | undefined = typeof window === "undefined" ? undefined : window): void {
  if (started || !win || typeof win.PerformanceObserver === "undefined" || isAutomatedAgent()) return;
  started = true;
  const supported = new Set<string>(win.PerformanceObserver.supportedEntryTypes ?? []);
  const landing = pageKindOf(win.location.pathname);

  let lcp: number | null = null;
  const shifts: Array<{ startTime: number; value: number }> = [];
  let inp: { value: number; kind: PageKind } | null = null;

  const observe = (type: string, onEntry: (e: PerformanceEntry) => void, extra: Record<string, unknown> = {}) => {
    if (!supported.has(type)) return;
    try {
      new win.PerformanceObserver((list) => list.getEntries().forEach(onEntry)).observe({ type, buffered: true, ...extra } as PerformanceObserverInit);
    } catch {
      /* an older engine: that metric is simply not sent */
    }
  };

  observe("largest-contentful-paint", (e) => { lcp = e.startTime; });
  observe("layout-shift", (e) => {
    const s = e as PerformanceEntry & { value: number; hadRecentInput: boolean };
    if (!s.hadRecentInput) shifts.push({ startTime: s.startTime, value: s.value });
  });
  observe("event", (e) => {
    const ev = e as PerformanceEntry & { interactionId?: number };
    if (!ev.interactionId) return;
    if (!inp || ev.duration > inp.value) inp = { value: ev.duration, kind: pageKindOf(win.location.pathname) };
  }, { durationThreshold: 40 });

  let sent = false;
  const flush = () => {
    if (sent) return;
    sent = true;
    if (lcp !== null) send("lcp", lcp, landing);
    if (supported.has("layout-shift")) send("cls", clsOf(shifts), landing);
    if (inp) send("inp", inp.value, inp.kind);
  };
  win.document.addEventListener("visibilitychange", () => { if (win.document.visibilityState === "hidden") flush(); });
  win.addEventListener("pagehide", flush);
}
