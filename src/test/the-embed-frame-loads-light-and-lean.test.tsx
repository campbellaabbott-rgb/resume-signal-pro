/**
 * THE WIDGET'S FRAME LOADS IN ITS OWN THEME, ONLY ONCE DRAWN, AND LEAN
 * (review round 3 on the second-chance widget, 2026-12-29).
 *
 * Held here:
 *   - public/embed.js grows a frame up to 20,000 px (a list board pages to 100
 *     rows: about 11,400 px on a 360 px phone), not 4,000;
 *   - the frame stays hidden and flat, the div's own link in view, until the
 *     frame's first height message; then the frame shows and the link goes. A
 *     frame silent for 12 s once near the screen is taken away, the link
 *     stays, and a later scan may try again;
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
    expect(document.getElementById("fallback")).toBeNull();
    expect(f.parentElement!.children).toHaveLength(1);
  });

  it("a frame silent for 12 seconds is taken away and the link stays; one that spoke stays", () => {
    vi.useFakeTimers();
    document.body.innerHTML = `<div class="${WIDGET_CLASS}" id="dead"><a href="https://resumebooster.work/jobs" id="fallback">Jobs</a></div><div class="${WIDGET_CLASS}" id="live"><a href="#">x</a></div>`;
    const api = embed()!;
    const live = document.querySelector<HTMLIFrameElement>("#live > iframe")!;
    expect(api.count()).toBe(2);
    vi.advanceTimersByTime(5000);
    speak(live, 300);
    vi.advanceTimersByTime(6999);
    expect(document.querySelector("#dead > iframe")).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(document.querySelector("#dead > iframe")).toBeNull();
    expect(document.getElementById("fallback")!.textContent).toBe("Jobs");
    expect(document.getElementById("dead")!.getAttribute("data-rb-mounted")).toBe("failed");
    expect(document.querySelector("#live > iframe")).toBe(live);
    expect(live.style.visibility).toBe("visible");
    expect(api.count()).toBe(1);
    // A later scan (a second copy of the script) tries the failed board again.
    api.scan();
    expect(document.querySelectorAll("#dead > iframe")).toHaveLength(1);
    expect(document.getElementById("fallback")).not.toBeNull();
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
