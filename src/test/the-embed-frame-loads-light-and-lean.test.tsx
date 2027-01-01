/**
 * THE WIDGET'S FRAME LOADS IN ITS OWN THEME, ONLY ONCE DRAWN, AND LEAN
 * (review round 3 on the second-chance widget, 2026-12-29).
 *
 * Held here:
 *   - public/embed.js grows a frame up to 20,000 px (a list board pages to 100
 *     rows: about 11,400 px on a 360 px phone), not 4,000;
 *   - the frame stays hidden and flat, the div's own link in view, until the
 *     frame's first height message; then the frame shows and the link is
 *     hidden (the hidden attribute, kept in the div, so a copy carries it). A
 *     frame silent for 12 s once near the screen leaves the link in view and
 *     stays in place, hidden: one that speaks later still takes the link's
 *     place (round 4). Only its error event takes it away. The near-the-screen
 *     watcher is disconnected once the clock starts, on show and at 12 s;
 *   - embed.js always names the theme (light unless data-theme="dark"), and
 *     the frame's first paint takes it without remembering it (main.tsx,
 *     src/lib/theme.ts embedTheme);
 *   - the board's calls carry a 15 s timeout, and one that times out is the
 *     board's error with Try again;
 *   - the owner's analytics record a list board's search as list: "scbc",
 *     never the list's board tokens, while the board is still asked for them;
 *   - a browser with no module scripts keeps the link and gets no frame;
 *   - /embed/jobs renders in a shell without sign-in, the visit tracker, the
 *     roles dialog or the toaster (src/EmbedApp.tsx), and the page views stay.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";

type Sent = { body: Record<string, unknown>; timeout?: number };
const sent: Sent[] = [];
let reply: () => { data: unknown; error: unknown } = () => ({ data: { total: 0, jobs: [] }, error: null });
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: {
      invoke: async (_fn: string, o: Sent) => {
        sent.push(o);
        return reply();
      },
    },
  },
}));
const observed: unknown[] = [];
vi.mock("@/lib/analytics/board", () => ({ observeBoardCall: (body: unknown) => { observed.push(body); } }));
vi.mock("@/lib/analytics/AnalyticsRoot", () => ({ AnalyticsRoot: () => <span data-analytics-root="" /> }));

import { WIDGET_BOARD_TIMEOUT_MS, WIDGET_CLASS, WIDGET_MAX_HEIGHT, WIDGET_HEIGHT_MESSAGE, DEFAULT_WIDGET, widgetListBody, widgetObservedBody } from "@/lib/job-widget";
import { listTokens, SCBC_LIST } from "@/lib/second-chance-list";
import { embedTheme, readStoredTheme, THEME_STORAGE_KEY } from "@/lib/theme";
import EmbedJobs from "@/pages/EmbedJobs";
import EmbedApp, { isEmbedBoardPath } from "@/EmbedApp";

const JS = readFileSync("public/embed.js", "utf8");
const ORIGIN = "https://resumebooster.work";
const withModules = () => Object.defineProperty(HTMLScriptElement.prototype, "noModule", { configurable: true, value: false });
const embed = () => {
  new Function(JS)();
  return (window as unknown as { __resumeboosterJobs?: { count: () => number; scan: () => void; stop: () => void } }).__resumeboosterJobs;
};
const stopEmbed = () => {
  const w = window as unknown as { __resumeboosterJobs?: { stop?: () => void } };
  w.__resumeboosterJobs?.stop?.();
  delete w.__resumeboosterJobs;
  document.body.innerHTML = "";
};
const speak = (f: HTMLIFrameElement, height: number) =>
  window.dispatchEvent(new MessageEvent("message", { origin: ORIGIN, source: f.contentWindow, data: { type: WIDGET_HEIGHT_MESSAGE, id: new URL(f.src).searchParams.get("wid"), height } }));

beforeEach(() => withModules());
afterEach(() => {
  cleanup();
  stopEmbed();
  vi.useRealTimers();
  sent.length = 0;
  observed.length = 0;
  reply = () => ({ data: { total: 0, jobs: [] }, error: null });
  window.history.replaceState(null, "", "/");
});

describe("how tall a frame may grow", () => {
  it("is 20,000 px: a hundred rows on a phone fit", () => {
    expect(JS).toContain("var MAX_HEIGHT = 20000;");
    expect(Number(/var MAX_HEIGHT = (\d+);/.exec(JS)![1])).toBeGreaterThanOrEqual(16000);
    expect(JS).not.toContain("Math.min(4000");
    // The builder's preview grows as far.
    expect(WIDGET_MAX_HEIGHT).toBe(20000);
    expect(readFileSync("src/pages/JobWidgetPage.tsx", "utf8")).toContain("Math.min(WIDGET_MAX_HEIGHT, Math.ceil(d.height))");
    document.body.innerHTML = `<div class="${WIDGET_CLASS}" data-list="scbc"></div>`;
    embed();
    const f = document.querySelector("iframe")!;
    // The list board at its hundredth row, 360 px wide (measured 2026-12-29).
    speak(f, 11419);
    expect(f.style.height).toBe("11419px");
    speak(f, 25000);
    expect(f.style.height).toBe("20000px");
  });
});

describe("the frame shows only once it has drawn itself", () => {
  it("stays hidden and flat, the link in view, until its first height message", () => {
    document.body.innerHTML = `<div class="${WIDGET_CLASS}" data-list="scbc"><a href="https://resumebooster.work/jobs" id="fallback">Jobs</a></div>`;
    embed();
    const f = document.querySelector("iframe")!;
    expect(f.style.visibility).toBe("hidden");
    expect(f.style.height).toBe("0px");
    expect(document.getElementById("fallback")).not.toBeNull();
    // Another origin's message changes nothing.
    window.dispatchEvent(new MessageEvent("message", { origin: "https://evil.example", source: f.contentWindow, data: { type: WIDGET_HEIGHT_MESSAGE, id: new URL(f.src).searchParams.get("wid"), height: 400 } }));
    expect(f.style.visibility).toBe("hidden");
    expect(document.getElementById("fallback")).not.toBeNull();
    speak(f, 400);
    expect(f.style.visibility).toBe("visible");
    expect(f.style.height).toBe("400px");
    // The link is hidden, not removed: out of view and out of the reading order, still in the div.
    const link = document.getElementById("fallback")!;
    expect(link.parentElement).toBe(f.parentElement);
    expect(link.hidden).toBe(true);
    expect(link.style.display).toBe("none");
    expect(link.getAttribute("href")).toBe("https://resumebooster.work/jobs");
  });

  it("bare text in the div is hidden in a span the same way, and a copy of a shown board shows its link again", () => {
    document.body.innerHTML = `<div class="${WIDGET_CLASS}" id="a">Jobs at <a href="https://resumebooster.work/jobs" id="fallback">Resume Booster</a></div>`;
    const api = embed()!;
    const f = document.querySelector("iframe")!;
    speak(f, 300);
    const div = document.getElementById("a")!;
    const span = div.querySelector("span[data-rb-fallback]") as HTMLElement;
    expect(span.hidden).toBe(true);
    expect(span.textContent).toBe("Jobs at ");
    // A page builder's clone: its link is in view again until its own frame speaks.
    const copy = div.cloneNode(true) as HTMLElement;
    copy.id = "b";
    document.body.appendChild(copy);
    api.scan();
    // (By tag: two elements now share the id, and jsdom's id lookup finds the original's.)
    const link = copy.querySelector<HTMLElement>("a")!;
    expect((copy.querySelector("span") as HTMLElement).hidden).toBe(false);
    expect(link.hidden).toBe(false);
    expect(link.style.display).toBe("");
    expect(copy.querySelectorAll("iframe")).toHaveLength(1);
    expect(copy.querySelector("iframe")!.style.visibility).toBe("hidden");
  });

  it("at 12 seconds the link stays in view and the hidden frame stays; one that speaks later still takes the link's place", () => {
    vi.useFakeTimers();
    document.body.innerHTML = `<div class="${WIDGET_CLASS}" id="slow"><a href="https://resumebooster.work/jobs" id="fallback">Jobs</a></div><div class="${WIDGET_CLASS}" id="live"><a href="#">x</a></div>`;
    const api = embed()!;
    const live = document.querySelector<HTMLIFrameElement>("#live > iframe")!;
    const slow = document.querySelector<HTMLIFrameElement>("#slow > iframe")!;
    expect(api.count()).toBe(2);
    vi.advanceTimersByTime(5000);
    speak(live, 300);
    vi.advanceTimersByTime(7000);
    // 12 s: nothing is taken away. The link is in view, the frame is still there, hidden and flat.
    expect(document.querySelector("#slow > iframe")).toBe(slow);
    expect(slow.style.visibility).toBe("hidden");
    expect(slow.style.height).toBe("0px");
    const link = document.getElementById("fallback")!;
    expect(link.hidden).toBe(false);
    expect(link.style.display).toBe("");
    expect(document.getElementById("slow")!.getAttribute("data-rb-mounted")).not.toBe("failed");
    expect(document.getElementById("slow")!.hasAttribute("data-rb-slow")).toBe(true);
    expect(api.count()).toBe(2);
    expect(live.style.visibility).toBe("visible");
    // A scan does not mount it twice.
    api.scan();
    expect(document.querySelectorAll("#slow > iframe")).toHaveLength(1);
    // The late speaker, at 30 s, still replaces the link.
    vi.advanceTimersByTime(18000);
    speak(slow, 500);
    expect(slow.style.visibility).toBe("visible");
    expect(slow.style.height).toBe("500px");
    expect(link.hidden).toBe(true);
    expect(document.getElementById("slow")!.hasAttribute("data-rb-slow")).toBe(false);
  });

  it("a frame that fails to load (its error event) is taken away, the link stays, and a later scan tries again", () => {
    document.body.innerHTML = `<div class="${WIDGET_CLASS}" id="dead"><a href="https://resumebooster.work/jobs" id="fallback">Jobs</a></div>`;
    const api = embed()!;
    const f = document.querySelector("iframe")!;
    f.dispatchEvent(new Event("error"));
    expect(document.querySelector("#dead > iframe")).toBeNull();
    expect(document.getElementById("fallback")!.hidden).toBe(false);
    expect(document.getElementById("dead")!.getAttribute("data-rb-mounted")).toBe("failed");
    expect(api.count()).toBe(0);
    api.scan();
    expect(document.querySelectorAll("#dead > iframe")).toHaveLength(1);
  });
});

describe("the near-the-screen watcher is let go", () => {
  const made: Array<{ disconnect: ReturnType<typeof vi.fn>; fire: (hit: boolean) => void }> = [];
  const real = (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver;
  beforeEach(() => {
    made.length = 0;
    (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
      disconnect = vi.fn();
      cb: (e: Array<{ isIntersecting: boolean }>) => void;
      constructor(cb: (e: Array<{ isIntersecting: boolean }>) => void) {
        this.cb = cb;
        made.push({ disconnect: this.disconnect, fire: (hit) => this.cb([{ isIntersecting: hit }]) });
      }
      observe() {}
    };
  });
  afterEach(() => { (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = real; });

  it("when the frame speaks before it is near the screen", () => {
    document.body.innerHTML = `<div class="${WIDGET_CLASS}"><a href="#">Jobs</a></div>`;
    embed();
    expect(made).toHaveLength(1);
    expect(made[0].disconnect).not.toHaveBeenCalled();
    speak(document.querySelector("iframe")!, 300);
    expect(made[0].disconnect).toHaveBeenCalled();
  });

  it("when it comes near the screen, and the clock runs out", () => {
    vi.useFakeTimers();
    document.body.innerHTML = `<div class="${WIDGET_CLASS}"><a href="#">Jobs</a></div>`;
    embed();
    made[0].fire(false);
    expect(made[0].disconnect).not.toHaveBeenCalled();
    made[0].fire(true);
    expect(made[0].disconnect).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(12000);
    // Nothing left to let go twice, and nothing thrown.
    expect(made[0].disconnect).toHaveBeenCalledTimes(1);
  });
});

describe("the theme is always named and never remembered", () => {
  it("embed.js sends theme=light unless the div asks for dark", () => {
    document.body.innerHTML = ["", ' data-theme="dark"', ' data-theme="DARK"', ' data-theme="blue"', ' data-theme=""']
      .map((a) => `<div class="${WIDGET_CLASS}"${a}></div>`).join("");
    embed();
    const themes = Array.from(document.querySelectorAll("iframe")).map((f) => new URL(f.src).searchParams.getAll("theme"));
    expect(themes).toEqual([["light"], ["dark"], ["dark"], ["light"], ["light"]]);
  });

  it("the frame's first paint takes the address's theme, light by default, and stores nothing", () => {
    localStorage.removeItem(THEME_STORAGE_KEY);
    expect(embedTheme("?theme=light")).toBe("light");
    expect(embedTheme("?theme=dark")).toBe("dark");
    expect(embedTheme("")).toBe("light");
    expect(embedTheme("?theme=blue")).toBe("light");
    expect(readStoredTheme()).toBeNull();
    const main = readFileSync("src/main.tsx", "utf8");
    expect(main).toContain('applyTheme(embedded ? embedTheme(window.location.search) : resolveTheme(window.location.search));');
  });
});

describe("the board's calls wait 15 seconds at most", () => {
  const mount = (qs: string) => {
    window.history.replaceState(null, "", `/embed/jobs?${qs}`);
    return render(<HelmetProvider><MemoryRouter><EmbedJobs /></MemoryRouter></HelmetProvider>);
  };

  it("passes the timeout on a list board and an ordinary one", async () => {
    expect(WIDGET_BOARD_TIMEOUT_MS).toBe(15000);
    mount("list=scbc");
    await waitFor(() => expect(sent.length).toBeGreaterThan(0));
    cleanup();
    mount("field=healthcare");
    await waitFor(() => expect(sent.some((s) => s.body.category === "healthcare")).toBe(true));
    for (const s of sent) expect(s.timeout).toBe(15000);
  });

  it("a call that timed out is the board's error, with Try again on a list board", async () => {
    reply = () => ({ data: null, error: Object.assign(new Error("aborted"), { name: "FunctionsFetchError" }) });
    mount("list=scbc");
    expect(await screen.findByText("These jobs could not load just now.", { exact: false })).toBeTruthy();
    expect(document.querySelector("[data-embed-retry]")!.textContent).toBe("Try again");
  });
});

describe("the owner's analytics record a list board by its id", () => {
  it("records list: scbc and no tokens, while the board is still asked for the tokens", async () => {
    const body = widgetListBody({ ...DEFAULT_WIDGET, list: "scbc", q: "driver" });
    const seen = widgetObservedBody({ ...DEFAULT_WIDGET, list: "scbc", q: "driver" }, body);
    expect(seen.list).toBe("scbc");
    expect(seen).not.toHaveProperty("companies");
    expect(seen.q).toBe("driver");
    expect(body.companies).toEqual(listTokens(SCBC_LIST));
    // An ordinary board's body is recorded as sent.
    const plain = widgetListBody(DEFAULT_WIDGET);
    expect(widgetObservedBody(DEFAULT_WIDGET, plain)).toBe(plain);

    window.history.replaceState(null, "", "/embed/jobs?list=scbc&q=driver");
    render(<HelmetProvider><MemoryRouter><EmbedJobs /></MemoryRouter></HelmetProvider>);
    await waitFor(() => expect(observed.length).toBeGreaterThan(0));
    expect(sent[0].body.companies).toEqual(listTokens(SCBC_LIST));
    for (const o of observed as Array<Record<string, unknown>>) {
      expect(o.list).toBe("scbc");
      expect(o).not.toHaveProperty("companies");
      expect(JSON.stringify(o)).not.toContain("cvshealth");
    }
  });
});

describe("a browser with no module scripts", () => {
  it("keeps the link and gets no frame", () => {
    delete (HTMLScriptElement.prototype as unknown as { noModule?: boolean }).noModule;
    expect("noModule" in document.createElement("script")).toBe(false);
    document.body.innerHTML = `<div class="${WIDGET_CLASS}"><a href="https://resumebooster.work/jobs" id="fallback">Jobs</a></div>`;
    const api = embed();
    expect(api).toBeUndefined();
    expect(document.querySelector("iframe")).toBeNull();
    expect(document.getElementById("fallback")).not.toBeNull();
  });
});

describe("the frame's shell carries only the board", () => {
  it("is picked for the board's address only", () => {
    expect(isEmbedBoardPath("/embed/jobs")).toBe(true);
    expect(isEmbedBoardPath("/embed/jobs/")).toBe(true);
    // In any case, as the router matches it (round 4, L6).
    expect(isEmbedBoardPath("/Embed/jobs")).toBe(true);
    expect(isEmbedBoardPath("/EMBED/JOBS/")).toBe(true);
    for (const p of ["/", "/jobs", "/embed/other", "/embed/jobsx"]) expect(isEmbedBoardPath(p), p).toBe(false);
    expect(readFileSync("src/main.tsx", "utf8")).toContain("{isEmbedBoardPath(window.location.pathname) ? <EmbedApp /> : <App />}");
  });

  it("has no sign-in, visit tracker, roles dialog, default head, toaster or help button, and keeps the page views", () => {
    const src = readFileSync("src/EmbedApp.tsx", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const w of ["AuthProvider", "VisitSource", "TargetRolesDialog", "RouteDefaultHead", "Sonner", "Toaster", "FloatingHelpButton", "QueryClientProvider"]) expect(src, w).not.toContain(w);
    expect(src).toContain("<AnalyticsRoot />");
  });

  it("renders the board with no sign-in provider around it", async () => {
    reply = () => ({ data: { total: 1, jobs: [{ id: "x:1", title: "Pharmacy Technician", company: "CVS Health", token: "cvshealth~wd1~CVS_Health_Careers", location: "Houston, TX" }] }, error: null });
    window.history.replaceState(null, "", "/embed/jobs?list=scbc");
    render(<HelmetProvider><EmbedApp /></HelmetProvider>);
    expect(await screen.findByText("Pharmacy Technician")).toBeTruthy();
    expect(document.querySelector("[data-analytics-root]")).not.toBeNull();
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
  });
});
