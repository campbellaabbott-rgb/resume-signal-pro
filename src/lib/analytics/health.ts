/**
 * WHERE PEOPLE HIT PROBLEMS.
 *   error         an uncaught error or an unhandled promise rejection: its
 *                 message (cut, masked) and the file and line it came from.
 *   fetch_failed  a call to one of our edge functions that failed or
 *                 answered 4xx/5xx: the function, the status, how long it took.
 *   slow_fetch    a call to one of our functions that took over SLOW_MS.
 *   web_vital     the page's Largest Contentful Paint, Interaction to Next
 *                 Paint (the slowest interaction), Cumulative Layout Shift,
 *                 First Contentful Paint and Time to First Byte, sent once
 *                 when the page is first hidden.
 *
 * The fetch watch wraps window.fetch and hands the caller the ORIGINAL
 * promise: a call's result, timing and errors are exactly what they were.
 * Calls to track-event itself are not watched.
 */
import { track } from "./core";
import { mask } from "./mask";

export const SLOW_MS = 5_000;
const MAX_PER_MESSAGE = 3;
const MAX_ERRORS = 30;

let started = 0;
/** How many fetches have started on this page: dead-click detection reads it. */
export function fetchesStarted(): number {
  return started;
}

const FN_PATH = /\/functions\/v1\/([a-z0-9_-]+)/i;
let originalFetch: typeof fetch | null = null;
let removers: Array<() => void> = [];

export function installHealth(win: Window = window): void {
  if (removers.length) return;
  const seen = new Map<string, number>();
  let errors = 0;
  const report = (kind: string, message: string, file?: string, line?: number) => {
    const m = mask(message || "unknown").slice(0, 200);
    const n = (seen.get(m) ?? 0) + 1;
    seen.set(m, n);
    if (n > MAX_PER_MESSAGE || ++errors > MAX_ERRORS) return;
    let src: string | undefined;
    try { src = file ? new URL(file).pathname.split("/").pop()?.slice(0, 80) : undefined; } catch { src = undefined; }
    track("error", { props: { kind, message: m, file: src, line: typeof line === "number" ? line : undefined } });
  };
  const onError = (e: ErrorEvent) => { try { report("error", e.message, e.filename, e.lineno); } catch { /* ignore */ } };
  const onRejection = (e: PromiseRejectionEvent) => {
    try {
      const r = e.reason as { message?: unknown } | string | null;
      report("rejection", typeof r === "string" ? r : typeof r?.message === "string" ? r.message : String(r));
    } catch { /* ignore */ }
  };
  win.addEventListener("error", onError);
  win.addEventListener("unhandledrejection", onRejection);
  removers.push(() => win.removeEventListener("error", onError), () => win.removeEventListener("unhandledrejection", onRejection));

  if (typeof win.fetch === "function") {
    const orig = win.fetch;
    originalFetch = orig;
    const watched = function (this: unknown, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      started++;
      const p = orig.call(this ?? win, input, init);
      try {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
        const fn = FN_PATH.exec(url ?? "")?.[1];
        if (fn && fn !== "track-event") {
          const t0 = Date.now();
          p.then(
            (r) => {
              const ms = Date.now() - t0;
              if (!r.ok) track("fetch_failed", { props: { fn, status: r.status, ms } });
              else if (ms > SLOW_MS) track("slow_fetch", { props: { fn, status: r.status, ms } });
            },
            () => track("fetch_failed", { props: { fn, status: 0, ms: Date.now() - t0, offline: typeof navigator !== "undefined" && navigator.onLine === false } }),
          );
        }
      } catch { /* the caller's promise is untouched */ }
      return p;
    } as typeof fetch;
    win.fetch = watched;
    removers.push(() => { if (win.fetch === watched && originalFetch) win.fetch = originalFetch; });
  }

  installVitals(win);
}

function installVitals(win: Window): void {
  const PO = (win as unknown as { PerformanceObserver?: typeof PerformanceObserver }).PerformanceObserver;
  if (!PO) return;
  const v: Record<string, number> = {};
  const observers: PerformanceObserver[] = [];
  const observe = (type: string, cb: (entries: PerformanceEntry[]) => void, extra: Record<string, unknown> = {}) => {
    try {
      const o = new PO((list) => cb(list.getEntries()));
      o.observe({ type, buffered: true, ...extra } as PerformanceObserverInit);
      observers.push(o);
    } catch { /* this browser does not report it */ }
  };
  observe("largest-contentful-paint", (es) => { const last = es[es.length - 1]; if (last) v.LCP = Math.round(last.startTime); });
  observe("layout-shift", (es) => {
    for (const e of es as Array<PerformanceEntry & { value?: number; hadRecentInput?: boolean }>) if (!e.hadRecentInput) v.CLS = (v.CLS ?? 0) + (e.value ?? 0);
  });
  observe("event", (es) => { for (const e of es) v.INP = Math.max(v.INP ?? 0, Math.round(e.duration)); }, { durationThreshold: 40 });
  observe("paint", (es) => { for (const e of es) if (e.name === "first-contentful-paint") v.FCP = Math.round(e.startTime); });
  try {
    const nav = win.performance?.getEntriesByType?.("navigation")?.[0] as (PerformanceEntry & { responseStart?: number }) | undefined;
    if (nav?.responseStart) v.TTFB = Math.round(nav.responseStart);
  } catch { /* no navigation timing */ }
  let sent = false;
  const send = () => {
    if (sent) return;
    sent = true;
    for (const [metric, value] of Object.entries(v)) {
      track("web_vital", { props: { metric, value: metric === "CLS" ? Math.round(value * 1000) / 1000 : value } });
    }
    for (const o of observers) o.disconnect();
  };
  const onHide = () => { if (win.document.visibilityState === "hidden") send(); };
  win.document.addEventListener("visibilitychange", onHide);
  win.addEventListener("pagehide", send);
  removers.push(() => win.document.removeEventListener("visibilitychange", onHide), () => win.removeEventListener("pagehide", send));
}

export function uninstallHealth(): void {
  for (const off of removers.reverse()) off();
  removers = [];
}
