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

/**
 * WHERE EACH METRIC CAME FROM (get found, round 8, 2026-12-30).
 *
 * A rating says a page kind is slow; it does not say what to fix, and this
 * site cannot be lab-measured from the repo (no PageSpeed key; lab tools are
 * served the automated page). So each metric carries, beside its value, the
 * few facts that name the fix:
 *
 *   LCP  `el`, the element that painted largest (tag and id only); `from`,
 *        which copy of the page it was in: "baked" (the prerendered HTML),
 *        "app" (what React rendered), "removed" (a node gone from the page by
 *        the time it was read: on a baked page, the prerendered markup React
 *        replaced) or "other" (outside the page, a banner); `kind`, text or
 *        image; `ttfb`, when the first byte of the HTML arrived. An LCP from
 *        "app" on a baked page means the largest paint waited for the app.
 *   CLS  `el` and `from` of the node that moved most in the worst window.
 *   INP  `event` (click, keydown...), `el`, and the three parts of the
 *        slowest interaction: `delay` (waiting for the main thread), `proc`
 *        (the handlers) and `pres` (the next paint).
 *
 * Only an element's tag and its id are read, never its text, classes or
 * address, so nothing a visitor typed or saw leaves the page: the same
 * "how quickly pages load and respond" the privacy page describes.
 */
export type VitalWhere = Record<string, string | number>;

const ID_MAX = 40;

/** An element as tag and id ("h1", "input#board-search"), or null for anything that is not an element. */
export function describeElement(node: unknown): string | null {
  const el = node as { nodeType?: number; tagName?: unknown; id?: unknown } | null;
  if (!el || el.nodeType !== 1 || typeof el.tagName !== "string") return null;
  const tag = el.tagName.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 20);
  return withId(tag, el.id);
}

/**
 * `tag#id` with the id cleaned: only letters, digits, "_" and "-", and every
 * run that could identify a person or a row (a UUID, a hex run of 8+, any 4+
 * digits) folded to "*". The account pages key inputs by the user's id
 * (input#goal-<uuid>); that never leaves the page.
 */
export function withId(tag: string, rawId: unknown): string {
  const id = typeof rawId === "string"
    ? rawId.replace(/[^\w-]/g, "")
        .replace(/[0-9a-f]{8}(?:-?[0-9a-f]{4}){3}-?[0-9a-f]{12}/gi, "*")
        .replace(/[0-9a-f]{8,}/gi, "*")
        .replace(/\d{4,}/g, "*")
        .slice(0, ID_MAX)
    : "";
  return id ? `${tag}#${id}` : tag;
}

export type VitalFrom = "baked" | "app" | "removed" | "other";

/** Which copy of the page an element belongs to (see above). `prerendered`: the page was served baked. */
export function elementFrom(node: unknown, prerendered: boolean): VitalFrom | null {
  const el = node as (Element & { isConnected?: boolean }) | null;
  if (!el || (el as { nodeType?: number }).nodeType !== 1 || typeof el.closest !== "function") return null;
  if (el.isConnected === false) return "removed"; // engines that keep a removed node's reference
  if (el.closest("[data-app-mount]")) return "app";
  if (el.closest("#root")) return prerendered ? "baked" : "app";
  return "other";
}

/** Drops the keys whose value could not be read. */
function where(parts: Record<string, string | number | null | undefined>): VitalWhere {
  const out: VitalWhere = {};
  for (const [k, v] of Object.entries(parts)) if (v !== null && v !== undefined && v !== "" && !(typeof v === "number" && !Number.isFinite(v))) out[k] = v;
  return out;
}

/** The attribution of the largest single shift inside the worst session window (clsOf's windows), or {} with no shifts. */
export function worstShiftAt(shifts: ReadonlyArray<{ startTime: number; value: number }>, at: ReadonlyArray<VitalWhere>): VitalWhere {
  let best = 0, sum = 0, first = -Infinity, last = -Infinity, start = 0, bestRange: [number, number] | null = null;
  shifts.forEach((s, i) => {
    if (s.startTime - last > 1000 || s.startTime - first > 5000) { sum = 0; first = s.startTime; start = i; }
    sum += s.value;
    last = s.startTime;
    if (sum > best) { best = sum; bestRange = [start, i]; }
  });
  if (!bestRange) return {};
  let top = bestRange[0];
  for (let i = bestRange[0]; i <= bestRange[1]; i++) if (shifts[i].value > shifts[top].value) top = i;
  return at[top] ?? {};
}

type Send = (metric: VitalMetric, value: number, kind: PageKind, at?: VitalWhere) => void;

const sendVital: Send = (metric, value, kind, at = {}) => {
  postTrackEvent({
    testName: "web_vitals",
    variant: vitalVariant(kind, metric, rateVital(metric, value)),
    eventType: "view",
    metadata: { ...at, metric, value: metric === "cls" ? Math.round(value * 1000) / 1000 : Math.round(value), page: kind },
  });
};

let started = false;

/** Start measuring. Safe to call more than once; does nothing for an automated agent or a browser without the APIs. */
export function startWebVitals(send: Send = sendVital, win: (Window & typeof globalThis) | undefined = typeof window === "undefined" ? undefined : window): void {
  if (started || !win || typeof win.PerformanceObserver === "undefined" || isAutomatedAgent()) return;
  started = true;
  const supported = new Set<string>(win.PerformanceObserver.supportedEntryTypes ?? []);
  const landing = pageKindOf(win.location.pathname);
  const doc = win.document as Document | undefined;
  // Baked = React was mounted BESIDE prerendered markup (keep-prerendered-page.ts
  // adds [data-app-mount] only then). The fallback index.html carries the
  // x-prerendered meta too but empties #root, so the meta alone would call the
  // app's own elements baked. startWebVitals runs after createRoot, so the
  // mount exists by now.
  let prerendered = false;
  try { prerendered = !!doc?.querySelector?.("[data-app-mount]"); } catch { /* read as unbaked */ }
  let ttfb: number | null = null;
  try {
    const nav = win.performance?.getEntriesByType?.("navigation")?.[0] as (PerformanceEntry & { responseStart?: number }) | undefined;
    if (nav && typeof nav.responseStart === "number" && nav.responseStart > 0) ttfb = Math.round(nav.responseStart);
  } catch { /* no navigation timing: sent without it */ }

  let lcp: number | null = null;
  let lcpAt: VitalWhere = {};
  const shifts: Array<{ startTime: number; value: number }> = [];
  // The node that moved most in each shift, read when the shift is seen, by its index in `shifts`.
  const shiftAt: VitalWhere[] = [];
  let inp: { value: number; kind: PageKind; at: VitalWhere } | null = null;

  const observe = (type: string, onEntry: (e: PerformanceEntry) => void, extra: Record<string, unknown> = {}) => {
    if (!supported.has(type)) return;
    try {
      new win.PerformanceObserver((list) => list.getEntries().forEach(onEntry)).observe({ type, buffered: true, ...extra } as PerformanceObserverInit);
    } catch {
      /* an older engine: that metric is simply not sent */
    }
  };

  // Attribution never stops a metric: a read that throws sends the value alone.
  const safely = (read: () => VitalWhere): VitalWhere => { try { return read(); } catch { return {}; } };

  observe("largest-contentful-paint", (e) => {
    lcp = e.startTime;
    const l = e as PerformanceEntry & { element?: unknown; url?: string; id?: string };
    lcpAt = safely(() => {
      // Chrome answers element null once the node has left the page (the baked
      // markup React replaced); the entry's own id string survives.
      const gone = l.element === null || l.element === undefined;
      return where({
        el: gone ? withId("", l.id) || null : describeElement(l.element),
        from: gone ? (prerendered ? "removed" : null) : elementFrom(l.element, prerendered),
        kind: l.url ? "image" : "text",
        ttfb,
      });
    });
  });
  observe("layout-shift", (e) => {
    const s = e as PerformanceEntry & { value: number; hadRecentInput: boolean; sources?: ReadonlyArray<{ node?: unknown; previousRect?: DOMRectReadOnly; currentRect?: DOMRectReadOnly }> };
    if (s.hadRecentInput) return;
    shifts.push({ startTime: s.startTime, value: s.value });
    shiftAt.push(safely(() => {
      const area = (r?: DOMRectReadOnly) => (r ? Math.max(0, r.width) * Math.max(0, r.height) : 0);
      const top = [...(s.sources ?? [])].sort((a, b) => Math.max(area(b.previousRect), area(b.currentRect)) - Math.max(area(a.previousRect), area(a.currentRect)))[0];
      return where({ el: describeElement(top?.node), from: elementFrom(top?.node, prerendered) });
    }));
  });
  observe("event", (e) => {
    const ev = e as PerformanceEntry & { interactionId?: number; target?: unknown; processingStart?: number; processingEnd?: number };
    if (!ev.interactionId) return;
    if (!inp || ev.duration > inp.value) {
      const at = safely(() => {
        const ps = ev.processingStart ?? NaN;
        const pe = ev.processingEnd ?? NaN;
        return where({
          event: String(ev.name || "").replace(/[^a-z]/g, "").slice(0, 20),
          el: describeElement(ev.target),
          delay: Math.round(ps - ev.startTime),
          proc: Math.round(pe - ps),
          pres: Math.max(0, Math.round(ev.startTime + ev.duration - pe)),
        });
      });
      inp = { value: ev.duration, kind: pageKindOf(win.location.pathname), at };
    }
  }, { durationThreshold: 40 });

  let sent = false;
  const flush = () => {
    if (sent) return;
    sent = true;
    if (lcp !== null) send("lcp", lcp, landing, lcpAt);
    if (supported.has("layout-shift")) send("cls", clsOf(shifts), landing, worstShiftAt(shifts, shiftAt));
    if (inp) send("inp", inp.value, inp.kind, inp.at);
  };
  win.document.addEventListener("visibilitychange", () => { if (win.document.visibilityState === "hidden") flush(); });
  win.addEventListener("pagehide", flush);
}
