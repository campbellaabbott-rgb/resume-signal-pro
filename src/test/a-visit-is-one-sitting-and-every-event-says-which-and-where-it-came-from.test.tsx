// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://resumebooster.work/" }
/**
 * A VISIT IS ONE SITTING, AND EVERY EVENT SAYS WHICH, AND WHERE IT CAME FROM
 * (behaviour plan 2026-12-08, step 1).
 *
 * WHAT WAS WRONG. No event carried the sitting it belonged to, so a visit's
 * rows could not be read in order; the entry, referrer and campaign were
 * recorded by a classifier that called any utm_source with a "t" or an "x" in
 * it social (chatgpt.com, newsletter), had no class for AI assistants, and
 * called Android "Linux", an iPhone "macOS" and Edge "Chrome"; and an apply
 * click on a standalone posting page was recorded nowhere.
 *
 * WHAT THIS HOLDS, with the real visit module, the real transport and the
 * real posting page:
 *   - a visit keeps its id while active and rolls to a new one after thirty
 *     idle minutes, and is held in memory only until the visitor says yes;
 *   - every event that leaves carries the visit id and a sequence number that
 *     counts up, inside metadata (the one place the writer stores), and a
 *     suppressed repeat does not move the count;
 *   - the entry carries a pathname and a referrer HOST, never a query string,
 *     and drops a campaign tag that looks like an address;
 *   - the real-input latch ignores a script's synthetic events and flips on a
 *     real one;
 *   - the classifier: utm_source=chatgpt.com is `ai`, sent under `referral`
 *     until the writer admits `ai`; t.co is social as a referrer while
 *     "newsletter" and "freelance_boost" are not social; Android, iPhone and
 *     Edge are named as themselves;
 *   - every entry kind's nav_entry_<kind> row is one the writer admits today;
 *   - the posting page wires onApply: an apply click fires the job-board
 *     click beacon and an admitted analytics row.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { allowAnalytics } from "./helpers/analytics-consent";
import { resetConsentMemory } from "@/lib/consent";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";
import {
  VISIT_IDLE_MS,
  VISIT_KEY,
  browserOf,
  classifySource,
  currentVisit,
  entryKindOf,
  entrySnapshot,
  entrySnapshotOf,
  humanInputSeen,
  installHumanInputLatch,
  nextVisitStamp,
  osOf,
  resetVisitPageStateForTests,
  type EntryKind,
} from "@/lib/visit";
import { forgetAnalyticsSession } from "@/lib/analytics-session-store";
import { postTrackEvent } from "@/lib/track-transport";
import { admittedSource, detectSourceClass, detectTrafficSource, TRAFFIC_SOURCES } from "@/hooks/use-cohort-tracking";
import { admits } from "../../supabase/functions/track-ab-event/allowlist";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
    rpc: async () => ({ data: [] }),
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));

import JobPosting from "../pages/JobPosting";

type Body = { testName: string; variant: string; eventType: string; metadata?: Record<string, unknown> };
function hookFetch() {
  vi.stubEnv("DEV", false);
  const spy = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({ success: true, status: "recorded" }), { status: 200 }));
  vi.stubGlobal("fetch", spy);
  return () =>
    spy.mock.calls
      .filter(([u]) => String(u).endsWith("/functions/v1/track-ab-event"))
      .map(([, init]) => JSON.parse(String((init as RequestInit).body)) as Body);
}
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  resetConsentMemory();
  forgetAnalyticsSession();
  resetVisitPageStateForTests();
  invoke.mockReset();
  clearBoardBudgetRefusal();
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  Object.defineProperty(document, "referrer", { value: "", configurable: true });
  window.history.replaceState(null, "", "/");
});

describe("a visit is one sitting", () => {
  it("keeps its id while active and rolls to a new one after thirty idle minutes", () => {
    allowAnalytics();
    const t0 = Date.UTC(2026, 11, 8, 9, 0, 0);
    const first = currentVisit(t0);
    const a = nextVisitStamp(t0 + 60_000);
    const b = nextVisitStamp(t0 + 25 * 60_000);
    expect(a).toEqual({ sid: first.id, seq: 1 });
    // Idle is measured from the last event, not from the start.
    const c = nextVisitStamp(t0 + 25 * 60_000 + VISIT_IDLE_MS - 1);
    expect(b).toEqual({ sid: first.id, seq: 2 });
    expect(c).toEqual({ sid: first.id, seq: 3 });
    const d = nextVisitStamp(t0 + 25 * 60_000 + 2 * VISIT_IDLE_MS);
    expect(d.sid).not.toBe(first.id);
    expect(d.seq).toBe(1);
    expect(d.sid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(JSON.parse(sessionStorage.getItem(VISIT_KEY)!).id).toBe(d.sid);
  });

  it("is held in memory only before the visitor says yes", () => {
    const v = currentVisit();
    expect(sessionStorage.getItem(VISIT_KEY)).toBeNull();
    expect(currentVisit().id, "the same visit for the page").toBe(v.id);
  });
});

describe("every event that leaves carries the visit and its place in it", () => {
  it("adds sid, seq and human to metadata, counting up, and a suppressed repeat does not count", async () => {
    allowAnalytics();
    const sent = hookFetch();
    postTrackEvent({ testName: "job_board", variant: "board_view", eventType: "view" });
    await settle();
    postTrackEvent({ testName: "job_board", variant: "board_view", eventType: "view" }); // a repeat: suppressed
    postTrackEvent({ testName: "job_board", variant: "search_run", eventType: "view", metadata: { page: "/jobs?q=nurse" } });
    await settle();
    const rows = sent();
    expect(rows.map((r) => r.variant)).toEqual(["board_view", "search_run"]);
    expect(rows[0].metadata).toMatchObject({ seq: 1, human: false });
    expect(rows[1].metadata).toMatchObject({ seq: 2, page: "/jobs" });
    expect(rows[0].metadata!.sid).toBe(rows[1].metadata!.sid);
    // Not `sessionId`: the writer reads that as a purchase's Stripe session.
    expect(rows[0].metadata).not.toHaveProperty("sessionId");
    for (const r of rows) expect(admits(r.testName, r.variant, r.eventType)).toBe(true);
  });

  // Owner 2026-12-27: where a yes is required and none was given, the event
  // still goes, cookieless: under an id in this page's memory, storing nothing.
  it("before the yes, sends cookieless and opens nothing in storage", async () => {
    const sent = hookFetch();
    postTrackEvent({ testName: "job_board", variant: "board_view", eventType: "view" });
    await settle();
    expect(sent()).toHaveLength(1);
    expect(sent()[0].metadata).toMatchObject({ seq: 1 });
    expect(sessionStorage.getItem(VISIT_KEY)).toBeNull();
    expect(localStorage.getItem("rb_visitor_id")).toBeNull();
  });
});

describe("the entry is a pathname and a host, never a query string", () => {
  it("cuts the landing to its path and the referrer to its host, and drops a tag that looks like an address", () => {
    const e = entrySnapshotOf(
      { pathname: "/jobs/posting/greenhouse/acme/1", search: "?utm_source=chatgpt.com&utm_campaign=me@example.com&rid=42&email=me@example.com", hostname: "resumebooster.work" },
      "https://www.google.com/search?q=private+words",
    );
    expect(e.path).toBe("/jobs/posting/greenhouse/acme/1");
    expect(e.kind).toBe("posting");
    expect(e.referrerHost).toBe("www.google.com");
    expect(e.utmSource).toBe("chatgpt.com");
    expect(e.utmCampaign).toBeNull();
    expect(e.source).toBe("ai");
    const flat = JSON.stringify(e);
    for (const leak of ["?", "#", "rid", "42", "@", "private", "/search"]) expect(flat, leak).not.toContain(leak);
  });

  it("reads the page's own address once, with no query string in it", () => {
    window.history.replaceState(null, "", "/jobs/field/nursing?utm_source=newsletter&q=icu#top");
    Object.defineProperty(document, "referrer", { value: "https://t.co/abc?x=1", configurable: true });
    const e = entrySnapshot()!;
    expect(e.path).toBe("/jobs/field/nursing");
    expect(e.kind).toBe("field");
    expect(e.referrerHost).toBe("t.co");
    // "newsletter" is not social; the t.co referrer is.
    expect(e.source).toBe("social");
    window.history.replaceState(null, "", "/pricing");
    expect(entrySnapshot()!.path, "the entry is the landing, read once").toBe("/jobs/field/nursing");
  });
});

describe("the real-input latch", () => {
  it("ignores a script's synthetic input and flips on real input", () => {
    installHumanInputLatch(window); // the browser's own word: isTrusted
    window.dispatchEvent(new Event("pointerdown"));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
    expect(humanInputSeen(), "a dispatched event is not a person").toBe(false);

    resetVisitPageStateForTests();
    installHumanInputLatch(window, () => true); // stands in for a trusted event
    expect(humanInputSeen()).toBe(false);
    window.dispatchEvent(new Event("wheel"));
    expect(humanInputSeen()).toBe(true);
  });
});

describe("the source classifier", () => {
  it.each([
    [{ utmSource: "chatgpt.com" }, "ai"],
    [{ utmSource: "mcp", utmMedium: "connector" }, "ai"],
    [{ referrerHost: "chatgpt.com" }, "ai"],
    [{ referrerHost: "claude.ai" }, "ai"],
    [{ referrerHost: "www.perplexity.ai" }, "ai"],
    [{ referrerHost: "gemini.google.com" }, "ai"],
    [{ referrerHost: "copilot.microsoft.com" }, "ai"],
    [{ referrerHost: "t.co" }, "social"],
    [{ utmSource: "twitter", referrerHost: "t.co" }, "social"],
    [{ utmSource: "x" }, "social"],
    [{ utmSource: "newsletter" }, "direct"],
    [{ utmSource: "freelance_boost", referrerHost: "someblog.example" }, "referral"],
    [{ utmSource: "text" }, "direct"],
    [{ referrerHost: "notchatgpt.com" }, "referral"],
    [{ referrerHost: "www.google.co.uk" }, "organic"],
    [{ utmMedium: "cpc", referrerHost: "www.google.com" }, "paid"],
    [{ utmMedium: "email", referrerHost: "mail.google.com" }, "email"],
    [{ referrerHost: "resumebooster.work", ownHost: "resumebooster.work" }, "direct"],
  ] as const)("%o -> %s", (input, want) => {
    expect(classifySource(input)).toBe(want);
  });

  it("an ai visit is sent under a variant the writer admits today, with its own class beside it", () => {
    window.history.replaceState(null, "", "/jobs?utm_source=chatgpt.com");
    expect(detectSourceClass()).toBe("ai");
    expect(detectTrafficSource()).toBe("referral");
    expect(admits("cohort_analysis", detectTrafficSource(), "view")).toBe(true);
    expect(admits("cohort_analysis", "ai", "view"), "the writer admits `ai` now: send it as itself").toBe(false);
    for (const s of TRAFFIC_SOURCES) expect(admittedSource(s)).toBe(s);
  });

  const UA = {
    android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
    edge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
    opera: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/115.0.0.0",
    chrome: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    linux: "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
  };
  it("names Android, iPhone, Edge and Opera as themselves", () => {
    expect(osOf(UA.android)).toBe("Android");
    expect(browserOf(UA.android)).toBe("Chrome");
    expect(osOf(UA.iphone)).toBe("iOS");
    expect(browserOf(UA.iphone)).toBe("Safari");
    expect(browserOf(UA.edge)).toBe("Edge");
    expect(osOf(UA.edge)).toBe("Windows");
    expect(browserOf(UA.opera)).toBe("Opera");
    expect(browserOf(UA.chrome)).toBe("Chrome");
    expect(osOf(UA.chrome)).toBe("macOS");
    expect(osOf(UA.linux)).toBe("Linux");
    expect(browserOf(UA.linux)).toBe("Firefox");
  });
});

describe("the entry row the app shell sends is admitted today", () => {
  it("every entry kind's nav_entry_<kind> passes the writer's nav rule", () => {
    const kinds = new Set<EntryKind>(
      ["/", "/jobs", "/jobs/posting/a/b/c", "/jobs/company/acme", "/jobs/field/nursing", "/resume-checker",
        "/guides/x", "/pricing", "/agents", "/account", "/somewhere"].map(entryKindOf),
    );
    expect(kinds.size).toBe(11);
    for (const k of kinds) expect(admits("nav", `nav_entry_${k}`, "view"), k).toBe(true);
  });
});

describe("an apply click on a standalone posting page is recorded", () => {
  const PATH = "/jobs/posting/greenhouse/acme/4012345";
  const DESCRIPTION = "We are hiring a staff accountant to own month-end close, reconciliations and audit support. ".repeat(4);
  const row = () => ({
    id: "greenhouse:acme:4012345", title: "Staff Accountant", company: "Acme", location: "Austin, TX", country: "US",
    workMode: null, token: "acme", source: "greenhouse", postedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
    missingSince: null, applyUrl: "https://boards.greenhouse.io/acme/jobs/4012345", salary: null, agency: false,
  });

  it("fires the board's click beacon and an admitted analytics row", async () => {
    allowAnalytics();
    const sent = hookFetch();
    invoke.mockResolvedValue({ data: { job: row(), description: DESCRIPTION }, error: null });
    render(
      <MemoryRouter initialEntries={[PATH]}>
        <Routes><Route path="/jobs/posting/:source/:token/:key" element={<JobPosting />} /></Routes>
      </MemoryRouter>,
    );
    const apply = await screen.findByRole("link", { name: /Apply on Acme's site/ });
    fireEvent.click(apply);

    await waitFor(() => {
      const clicks = invoke.mock.calls.filter(([, o]) => (o as { body?: { action?: string } })?.body?.action === "click");
      expect(clicks).toHaveLength(1);
    });
    const detail = invoke.mock.calls.find(([, o]) => (o as { body?: { action?: string } })?.body?.action === "detail")!;
    const click = invoke.mock.calls.find(([, o]) => (o as { body?: { action?: string } })?.body?.action === "click")!;
    expect(click[0]).toBe("job-board");
    expect((click[1] as { body: Record<string, unknown> }).body).toMatchObject({
      action: "click", kind: "apply", postingId: (detail[1] as { body: { id: string } }).body.id,
    });

    await waitFor(() => expect(sent().some((b) => b.variant === "posting_apply")).toBe(true));
    const ev = sent().find((b) => b.variant === "posting_apply")!;
    expect(ev.testName).toBe("job_board");
    expect(admits(ev.testName, ev.variant, ev.eventType)).toBe(true);
    expect(ev.metadata).toMatchObject({ page: PATH, company: "Acme", title: "Staff Accountant" });
    expect(typeof ev.metadata!.sid).toBe("string");
  });
});
