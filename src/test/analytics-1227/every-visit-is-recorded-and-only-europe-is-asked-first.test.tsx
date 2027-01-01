/**
 * THE CONSENT RULE (owner 2026-12-27: "log everything automatically,
 * globally"), END TO END IN THE BROWSER:
 *
 *  - outside the EU/EEA, UK and Switzerland: recorded from the first view
 *    with a stored visitor id, and no banner;
 *  - in Europe, before a choice: recorded cookieless, and NOTHING is written
 *    to localStorage, sessionStorage or a cookie; the banner asks;
 *  - Allow: a stored id, the tab's events joined to it (the same id, or
 *    consent_granted naming the tab id when the browser already had one);
 *  - No thanks: still recorded, cookieless only;
 *  - a region check that fails, errors or times out is treated as Europe.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { CONSENT_KEY, REGION_KEY, consentRegion, resetConsentMemory } from "@/lib/consent";
import { VISITOR_ID_KEY, chooseAnalytics, getVisitorId } from "@/lib/track-transport";
import { QUEUE_KEY, __resetForTests, __setTransportForTests, flush, track } from "@/lib/analytics/core";
import { __resetRegionCheckForTests, resolveRegion } from "@/lib/analytics/region-check";
import { installIdentity, uninstallIdentity } from "@/lib/analytics/identity";
import { ConsentBanner } from "@/components/ConsentBanner";
import "@/i18n";

interface SentEvent { name?: string; props?: Record<string, unknown>; [k: string]: unknown }
interface Sent { ctx: Record<string, unknown>; events: SentEvent[] }
let sent: Sent[] = [];

const regionFetch = (answer: "us" | "eu" | "fail" | "500" | "hang") => vi.fn(async (_url: string, init?: RequestInit) => {
  if (answer === "fail") throw new TypeError("network");
  if (answer === "500") return new Response("{}", { status: 500 });
  if (answer === "hang") return new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
  return new Response(JSON.stringify({ consentRequired: answer === "eu" }), { status: 200 });
}) as unknown as typeof fetch;

function storageSnapshot(): string[] {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) keys.push(`local:${localStorage.key(i)}`);
  for (let i = 0; i < sessionStorage.length; i++) keys.push(`session:${sessionStorage.key(i)}`);
  if (document.cookie) keys.push(`cookie:${document.cookie}`);
  return keys.sort();
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  document.cookie.split(";").forEach((c) => { document.cookie = `${c.split("=")[0].trim()}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`; });
  resetConsentMemory();
  chooseAnalyticsReset();
  __resetForTests();
  __resetRegionCheckForTests();
  sent = [];
  __setTransportForTests(async (_url, body) => { sent.push(JSON.parse(body)); return 200; }, true);
});
afterEach(() => {
  uninstallIdentity();
  __setTransportForTests(null, false);
});

/** forgetVisitorIds also drops the tab's memory id; a fresh test starts with none. */
function chooseAnalyticsReset() {
  try { chooseAnalytics("denied"); } catch { /* */ }
  localStorage.clear();
  resetConsentMemory();
}

const allEvents = () => sent.flatMap((b) => b.events.map((e) => ({ ...e, basis: b.ctx.consent, vid: b.ctx.visitorId, ctx: b.ctx })));

describe("outside Europe", () => {
  it("the first page view is recorded with a stored visitor id, and no banner shows", async () => {
    await resolveRegion(regionFetch("us"));
    expect(consentRegion()).toBe("automatic");
    track("page_view");
    await flush();
    const [e] = allEvents();
    expect(e).toMatchObject({ name: "page_view", basis: "automatic" });
    expect(localStorage.getItem(VISITOR_ID_KEY)).toBe(e.vid);
    expect(e.ctx).toHaveProperty("tz");
    render(<ConsentBanner />);
    expect(document.querySelector("[data-consent-banner]")).toBeNull();
  });
});

describe("in Europe", () => {
  it("before a choice: recorded cookieless, nothing written to the browser, and the banner asks", async () => {
    const before = storageSnapshot();
    await resolveRegion(regionFetch("eu"));
    track("page_view");
    track("click", { el: "button:Search" });
    await flush();
    const evs = allEvents();
    expect(evs.map((e) => e.name)).toEqual(["page_view", "click"]);
    expect(new Set(evs.map((e) => e.basis))).toEqual(new Set(["cookieless"]));
    expect(evs[0].ctx).not.toHaveProperty("tz");
    expect(evs[0].ctx).not.toHaveProperty("screen");
    expect(storageSnapshot()).toEqual(before);
    expect(localStorage.getItem(QUEUE_KEY)).toBeNull();
    expect(sessionStorage.getItem(REGION_KEY)).toBeNull();
    render(<ConsentBanner />);
    expect(document.querySelector("[data-consent-banner]")).not.toBeNull();
  });

  it("Allow stores an id and the tab's events are the same visitor", async () => {
    await resolveRegion(regionFetch("eu"));
    installIdentity();
    track("page_view");
    await flush();
    const tabId = allEvents()[0].vid;
    render(<ConsentBanner />);
    act(() => { fireEvent.click(screen.getByRole("button", { name: /allow/i })); });
    expect(localStorage.getItem(CONSENT_KEY)).toBe("granted");
    track("board_search");
    await flush();
    const after = allEvents().filter((e) => e.name !== "page_view");
    expect(after.every((e) => e.basis === "granted")).toBe(true);
    expect(localStorage.getItem(VISITOR_ID_KEY)).toBe(tabId);
    expect(after.every((e) => e.vid === tabId)).toBe(true);
    expect(after.find((e) => e.name === "consent_granted")).toBeTruthy();
    expect(document.querySelector("[data-consent-banner]")).toBeNull();
  });

  it("Allow in a browser that already held an id joins the tab's events to it (consent_granted names the tab id)", async () => {
    const older = "8b2f1c2e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
    localStorage.setItem(VISITOR_ID_KEY, older);
    await resolveRegion(regionFetch("eu"));
    installIdentity();
    const tabId = getVisitorId();
    expect(tabId).not.toBe(older);
    track("page_view");
    chooseAnalytics("granted");
    await flush();
    const granted = allEvents().find((e) => e.name === "consent_granted")!;
    expect(granted.vid).toBe(older);
    expect((granted.props as Record<string, unknown>).from_visitor).toBe(tabId);
  });

  it("No thanks: still recorded, cookieless only, and no id is stored", async () => {
    await resolveRegion(regionFetch("eu"));
    installIdentity();
    render(<ConsentBanner />);
    act(() => { fireEvent.click(screen.getByRole("button", { name: /no thanks/i })); });
    track("page_view");
    await flush();
    const evs = allEvents();
    expect(evs.length).toBeGreaterThan(0);
    expect(evs.every((e) => e.basis === "cookieless")).toBe(true);
    expect(localStorage.getItem(VISITOR_ID_KEY)).toBeNull();
    expect(localStorage.getItem(QUEUE_KEY)).toBeNull();
  });

  it("the two answers are equally easy: the same kind of button, side by side", () => {
    resetConsentMemory();
    render(<ConsentBanner />);
    const allow = screen.getByRole("button", { name: /allow/i });
    const no = screen.getByRole("button", { name: /no thanks/i });
    expect(allow.className).toBe(no.className);
  });
});

describe("a region check that cannot answer is Europe", () => {
  for (const how of ["fail", "500"] as const) {
    it(`a ${how} is treated as Europe`, async () => {
      await resolveRegion(regionFetch(how));
      expect(consentRegion()).toBe("required");
    });
  }
  it("no answer within three seconds is treated as Europe", async () => {
    vi.useFakeTimers();
    try {
      const p = resolveRegion(regionFetch("hang"));
      await vi.advanceTimersByTimeAsync(3_100);
      await p;
      expect(consentRegion()).toBe("required");
    } finally {
      vi.useRealTimers();
    }
  });
  it("before the answer, nothing is stored and events are cookieless", async () => {
    track("page_view");
    await flush();
    expect(allEvents()[0].basis).toBe("cookieless");
    expect(localStorage.getItem(VISITOR_ID_KEY)).toBeNull();
  });
});
