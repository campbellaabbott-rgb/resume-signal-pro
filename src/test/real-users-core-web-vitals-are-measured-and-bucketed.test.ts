/**
 * REAL USERS' CORE WEB VITALS ARE MEASURED AND BUCKETED (SEO audit
 * 2026-11-28, upgrade 16). The site had no field data at all; lab runs read
 * the lighter page automated readers get. src/lib/web-vitals.ts measures LCP,
 * CLS and INP in the visitor's browser and sends each once, as
 * `${page kind}:${metric}:${rating}`, through the consent-gated transport.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { admits } from "../../supabase/functions/track-ab-event/allowlist";
import { PAGE_KINDS, clsOf, pageKindOf, rateVital, startWebVitals, vitalVariant, type VitalMetric } from "@/lib/web-vitals";

describe("the ratings are Google's thresholds", () => {
  it("good at the first threshold, ni to the second, poor past it", () => {
    expect(rateVital("lcp", 2500)).toBe("good");
    expect(rateVital("lcp", 2501)).toBe("ni");
    expect(rateVital("lcp", 4001)).toBe("poor");
    expect(rateVital("inp", 200)).toBe("good");
    expect(rateVital("inp", 500)).toBe("ni");
    expect(rateVital("inp", 501)).toBe("poor");
    expect(rateVital("cls", 0.1)).toBe("good");
    expect(rateVital("cls", 0.26)).toBe("poor");
  });
});

describe("the page kinds", () => {
  it("name the board's pages and fold the rest into other", () => {
    expect(pageKindOf("/")).toBe("home");
    expect(pageKindOf("/jobs")).toBe("jobs");
    expect(pageKindOf("/jobs/")).toBe("jobs");
    expect(pageKindOf("/jobs/field/healthcare")).toBe("field");
    expect(pageKindOf("/jobs/company/jci~wd5~JCI")).toBe("company");
    expect(pageKindOf("/jobs/posting/greenhouse/x/1")).toBe("posting");
    expect(pageKindOf("/pricing")).toBe("pricing");
    expect(pageKindOf("/resume-checker")).toBe("other");
  });
});

describe("CLS is the largest session window", () => {
  it("shifts within 1 s count together; a gap starts a new window", () => {
    expect(clsOf([])).toBe(0);
    expect(clsOf([{ startTime: 0, value: 0.05 }, { startTime: 500, value: 0.05 }, { startTime: 3000, value: 0.02 }])).toBeCloseTo(0.1);
    // A window closes at 5 s even with no gap.
    const steady = Array.from({ length: 12 }, (_, i) => ({ startTime: i * 900, value: 0.01 }));
    expect(clsOf(steady)).toBeLessThanOrEqual(0.06 + 1e-9);
  });
});

describe("the writer admits every variant the browser can send, and nothing else", () => {
  it("each page kind, metric and rating", () => {
    for (const k of PAGE_KINDS) for (const m of ["lcp", "inp", "cls"] as VitalMetric[]) for (const r of ["good", "ni", "poor"] as const) {
      expect(admits("web_vitals", vitalVariant(k, m, r), "view"), `${k}:${m}:${r}`).toBe(true);
    }
    expect(admits("web_vitals", "jobs:fid:good", "view")).toBe(false);
    expect(admits("web_vitals", "jobs:lcp:good", "conversion")).toBe(false);
  });
});

describe("measuring in a browser", () => {
  it("sends each metric once on hide, LCP and CLS for the landing page and INP for the page it happened on", () => {
    const observers: Array<{ type: string; cb: (l: { getEntries: () => unknown[] }) => void }> = [];
    class PO {
      static supportedEntryTypes = ["largest-contentful-paint", "layout-shift", "event"];
      cb: (l: { getEntries: () => unknown[] }) => void;
      constructor(cb: (l: { getEntries: () => unknown[] }) => void) { this.cb = cb; }
      observe(o: { type: string }) { observers.push({ type: o.type, cb: this.cb }); }
    }
    const listeners: Record<string, Array<() => void>> = {};
    const doc = { visibilityState: "visible", addEventListener: (t: string, f: () => void) => { (listeners[t] ??= []).push(f); } };
    const win = { PerformanceObserver: PO, location: { pathname: "/jobs/field/healthcare" }, document: doc, addEventListener: (t: string, f: () => void) => { (listeners[t] ??= []).push(f); } };
    const emit = (type: string, entries: unknown[]) => observers.filter((o) => o.type === type).forEach((o) => o.cb({ getEntries: () => entries }));
    const send = vi.fn();

    startWebVitals(send, win as never);
    emit("largest-contentful-paint", [{ startTime: 1800 }, { startTime: 3100 }]);
    emit("layout-shift", [{ startTime: 100, value: 0.3, hadRecentInput: true }, { startTime: 200, value: 0.04, hadRecentInput: false }]);
    win.location.pathname = "/jobs";
    emit("event", [{ interactionId: 0, duration: 900 }, { interactionId: 7, duration: 320 }, { interactionId: 8, duration: 120 }]);

    doc.visibilityState = "hidden";
    listeners.visibilitychange.forEach((f) => f());
    listeners.pagehide.forEach((f) => f());

    expect(send).toHaveBeenCalledTimes(3);
    expect(send).toHaveBeenCalledWith("lcp", 3100, "field", expect.any(Object));
    expect(send).toHaveBeenCalledWith("cls", 0.04, "field", expect.any(Object));
    expect(send).toHaveBeenCalledWith("inp", 320, "jobs", expect.any(Object));
  });

  // Owner 2026-12-27: sent everywhere; where a yes is required and none was
  // given, cookieless (the transport's getVisitorId answers a memory id).
  it("the app starts it after mount, the transport sends it on any basis but the developer's own machine, and the privacy page says so", () => {
    expect(readFileSync("src/main.tsx", "utf8")).toMatch(/import\("\.\/lib\/web-vitals"\)\.then\(\(m\) => m\.startWebVitals\(\)\)/);
    expect(readFileSync("src/lib/track-transport.ts", "utf8")).toMatch(/export function postTrackEvent\(body: unknown\): void \{\n  if \(isTrackingDisabled\(\)\) return;/);
    expect(readFileSync("src/pages/Privacy.tsx", "utf8")).toContain("how quickly pages load and respond on your device");
  });
});
