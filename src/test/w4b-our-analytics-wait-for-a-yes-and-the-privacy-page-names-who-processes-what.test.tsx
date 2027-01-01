// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://resumebooster.work/" }
/**
 * OUR ANALYTICS WAIT FOR A YES (S12-011), AND THE PRIVACY PAGE NAMES WHO
 * PROCESSES WHAT (S12-049; plan CP-039, CP-041, D14).
 *
 * WHAT WAS WRONG.
 *   S12-011  A persistent visitor id (rb_visitor_id) was written and funnel
 *            events were posted to track-ab-event from the first page view,
 *            with no consent anywhere; the Privacy page said cookies were
 *            managed "through your browser settings".
 *   S12-049  The homepage claimed "Data Never Used for Training", unverified;
 *            the Privacy page said data improves "our AI algorithms", named no
 *            mail, address-lookup or font processor, still described the
 *            retired apply agent and said an uploaded CV had to be erased by
 *            email although deleting the account removes it.
 *
 * WHAT HOLDS NOW (owner 2026-12-27, "log everything automatically, globally";
 * the rule in src/lib/consent.ts and src/test/analytics-1227/):
 *   - Where a yes is required (the EU/EEA, the UK, Switzerland, or a region
 *     that could not be told), before a choice: events are recorded
 *     COOKIELESS, under an id held in this page's memory; no stored visitor id
 *     is read or written; a checkout still gets that per-page id.
 *   - After "Allow": the id persists. After "No thanks": the stored ids are
 *     removed, and events are still recorded cookieless.
 *   - The banner asks only where a yes is required, says the host's own
 *     counter is not controlled by it, and the Privacy page can open it again.
 *   - The comparison table makes no training claim and offers no LinkedIn row;
 *     the Privacy page names its processors and the Shortlist rule.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { MOUNT_TEST_BUDGET } from "./helpers/mount-budget";

vi.setConfig(MOUNT_TEST_BUDGET);

import { CONSENT_KEY, analyticsConsent, resetConsentMemory, setAnalyticsConsent, setConsentRegion } from "@/lib/consent";
import { checkoutContext, chooseAnalytics, getVisitorId, postTrackEvent, VISITOR_ID_KEY } from "@/lib/track-transport";
import { ConsentBanner, openConsentChoice } from "@/components/ConsentBanner";
import { ComparisonTable, COMPARISON_FEATURES } from "@/components/ComparisonTable";

const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ status: "recorded" }), { status: 200 }));
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetConsentMemory();
  fetchSpy.mockClear();
  // A production address with DEV off, so the transport would send (as a-repeat-the-writer-would-refuse runs it).
  vi.stubEnv("DEV", false);
  vi.stubGlobal("fetch", fetchSpy);
  setConsentRegion("required");
});
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const sends = () => fetchSpy.mock.calls.filter((c) => String(c[0]).includes("/functions/v1/track-ab-event"));

describe("S12-011, where a yes is required: before a choice, cookieless", () => {
  it("the event goes under the page's memory id; no stored visitor id is read or stored; a checkout has the same per-page id", () => {
    localStorage.setItem(VISITOR_ID_KEY, "11111111-1111-4111-8111-111111111111");
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    postTrackEvent({ testName: "t", variant: "a", eventType: "view" });
    expect(sends()).toHaveLength(1);
    const id = getVisitorId();
    expect(JSON.parse(String(sends()[0][1]?.body)).visitorId).toBe(id);
    expect(id).not.toBe("11111111-1111-4111-8111-111111111111");
    expect(getItem.mock.calls.filter((c) => c[0] === VISITOR_ID_KEY)).toEqual([]);
    getItem.mockRestore();
    expect(checkoutContext().visitorId).toBe(id);
  });

  it("after Allow, the id persists; after No thanks, the ids are removed and events still go, cookieless", async () => {
    setAnalyticsConsent("granted");
    postTrackEvent({ testName: "t", variant: "a", eventType: "view" });
    expect(sends()).toHaveLength(1);
    const id = getVisitorId();
    expect(localStorage.getItem(VISITOR_ID_KEY)).toBe(id);
    localStorage.setItem("ab_some_test", "control");
    chooseAnalytics("denied");
    expect(localStorage.getItem(VISITOR_ID_KEY)).toBeNull();
    expect(localStorage.getItem("ab_some_test")).toBeNull();
    postTrackEvent({ testName: "t2", variant: "a", eventType: "view" });
    expect(sends()).toHaveLength(2);
    expect(localStorage.getItem(VISITOR_ID_KEY)).toBeNull();
    expect(localStorage.getItem(CONSENT_KEY)).toBe("denied");
  });
});

describe("the banner", () => {
  it("shows until a choice where a yes is required, names the host's own counter, and records the choice", () => {
    render(<ConsentBanner />);
    const banner = screen.getByRole("dialog", { name: "Analytics choice" });
    expect(banner.textContent).toMatch(/without storing anything in your browser/);
    expect(banner.textContent).toMatch(/hosting provider runs its own page-visit counter, which this choice does not control/);
    fireEvent.click(screen.getByRole("button", { name: "Allow analytics" }));
    expect(analyticsConsent()).toBe("granted");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("never shows where no yes is required", () => {
    resetConsentMemory();
    setConsentRegion("automatic");
    render(<ConsentBanner />);
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => openConsentChoice());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays away after a choice, and the Privacy page's control opens it again", () => {
    setAnalyticsConsent("denied");
    render(<ConsentBanner />);
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => openConsentChoice());
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});

describe("S12-049: no unverified claim, and the processors named", () => {
  it("the comparison makes no training claim and has no LinkedIn row", () => {
    expect(COMPARISON_FEATURES.map((f) => f.key)).not.toEqual(expect.arrayContaining(["privacyFirst"]));
    expect(COMPARISON_FEATURES.map((f) => f.key)).not.toContain("linkedinAnalysis");
    render(<MemoryRouter><ComparisonTable /></MemoryRouter>);
    expect(document.body.textContent).not.toMatch(/Never Used for Training|LinkedIn/i);
  });

  it("the Privacy page names every processor, the Shortlist rule and the analytics choice, and no retired agent", async () => {
    const Privacy = (await import("@/pages/Privacy")).default;
    render(<HelmetProvider><MemoryRouter><Privacy /></MemoryRouter></HelmetProvider>);
    const text = document.body.textContent ?? "";
    const processors = document.querySelector("[data-processors]")!.textContent!;
    for (const name of ["Stripe", "Lovable", "Supabase", "Google and OpenAI", "Mailgun", "Resend", "ipinfo"]) expect(processors, name).toContain(name);
    // The fonts are served from the site itself (audit-rest account round;
    // the fixer's review): Google Fonts is no longer a processor, and the
    // page says no font host is asked.
    expect(processors).not.toContain("Google Fonts");
    expect(document.querySelector("[data-fonts]")!.textContent).toMatch(/served from this site itself/);
    expect(text).toMatch(/record no candidate's sex or race/);
    expect(text).toMatch(/We do not train AI models on your resume/);
    expect(text).not.toMatch(/AI algorithms|through your browser settings|apply agent/i);
    expect(text).toMatch(/Deleting your account erases them all, including the uploaded CV files/);
    fireEvent.click(document.querySelector("[data-change-consent]")!);
  });

  // S14X-181 (privacy-retention): the third-party list named Google for
  // "AI models and fonts" while the processors list says no font host is
  // asked; the sign-in line named Mailgun only, though process-email-queue
  // sends a sign-in email Lovable cannot send through Resend.
  it("the third-party list names no font, and the sign-in line names the Resend fallback", async () => {
    const Privacy = (await import("@/pages/Privacy")).default;
    render(<HelmetProvider><MemoryRouter><Privacy /></MemoryRouter></HelmetProvider>);
    const text = document.body.textContent ?? "";
    expect(text).not.toMatch(/AI models and fonts/);
    expect(text).toMatch(/Google \(AI models, reached through Lovable's AI gateway\)/);
    const items = [...document.querySelectorAll("li")].map((li) => li.textContent ?? "");
    expect(items.filter((t) => /font/i.test(t) && /Google/.test(t) && !/No font host/.test(t))).toEqual([]);
    const signIn = document.querySelector("[data-signin-mail]")?.textContent ?? "";
    expect(signIn).toMatch(/Mailgun from the EU/);
    expect(signIn).toMatch(/Resend, from the United States/);
  });

  // S14X-097 (the Privacy half): signing out deletes the builder resume, the
  // scan history and the reports kept in this browser, and the page said only
  // the Clear Browser Data button or clearing site data did.
  it("the In Your Browser item says signing out clears what this browser keeps", async () => {
    const Privacy = (await import("@/pages/Privacy")).default;
    render(<HelmetProvider><MemoryRouter><Privacy /></MemoryRouter></HelmetProvider>);
    const item = [...document.querySelectorAll("li")].map((li) => li.textContent ?? "").find((t) => t.startsWith("In Your Browser:")) ?? "";
    expect(item).toMatch(/Signing out on this device clears them too, apart from anything you choose to keep on this device/);
  });

  // NB-38: the board's searches and clicks are kept 180 days and then only as
  // daily totals (roll_up_and_prune_search_demand(180), nightly), and only
  // the connector row of the AI table said so.
  it("section 6 says how long the board's searches are kept, and Usage Data names them", async () => {
    const Privacy = (await import("@/pages/Privacy")).default;
    render(<HelmetProvider><MemoryRouter><Privacy /></MemoryRouter></HelmetProvider>);
    const line = document.querySelector("[data-search-retention]")?.textContent ?? "";
    expect(line).toMatch(/kept for 180 days with no account, address or visitor id attached, then only as daily totals/);
    const usage = [...document.querySelectorAll("li")].map((li) => li.textContent ?? "").find((t) => t.startsWith("Usage Data:")) ?? "";
    expect(usage).toMatch(/searches run on the job board/);
  });
});
