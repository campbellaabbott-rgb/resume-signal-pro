/**
 * A CHUNK THAT STAYS MISSING IS FILED, AND NOT CALLED A NEW VERSION (REG-02).
 *
 * WHAT WAS WRONG. Both error boundaries treated any chunk the browser could
 * not fetch as a deploy, whether or not a reload was under way: they showed
 * "Loading the new version" and filed nothing. But every lazy import passes
 * through Vite's preload helper, which raises vite:preloadError before the
 * import fails, and the handler reloads the tab and marks it. So a chunk
 * error that reaches a boundary unmarked is one the handler declined to
 * reload for: the chunk was still missing a moment after the last reload.
 * The visitor was promised a reload nobody had started, and the owner's
 * error log never heard of a page that could not open.
 *
 * WHAT HOLDS NOW, with the real boundaries, the real handler and the real
 * crash reporter (only the database client and the transport faked):
 *   - the handler declining a second reload inside its guard, the import's
 *     own error reaching the route boundary is the crash screen, and one
 *     row in the error log, in Chrome's, Firefox's and Safari's words;
 *   - the same in a section's card boundary;
 *   - while a reload is under way, a render error is still "Loading the new
 *     version" and files nothing (NB-41 is kept);
 *   - a chunk error nobody awaited (a prefetch's rejection) files nothing:
 *     it opened no page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const posted = vi.fn();
vi.mock("@/lib/track-transport", () => ({ postTrackEvent: (...a: unknown[]) => posted(...a), getVisitorId: () => "v" }));
const rpc = vi.fn(async (..._a: unknown[]) => ({ data: true, error: null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { ErrorBoundary, RouteErrorBoundary } from "@/components/ErrorBoundary";
import { CardErrorBoundary } from "@/components/CardErrorBoundary";
import { RELOAD_GUARD_MS, RELOAD_KEY, reloadForNewVersion, resetNewVersionReloadForTests } from "@/lib/new-version-reload";
import { installWindowCrashReporting, resetCrashReportsForTests } from "@/lib/client-crash-report";

function Boom({ error }: { error: Error }): JSX.Element {
  throw error;
}
const preloadError = () => new Event("vite:preloadError", { cancelable: true });
type Row = { p_error_code: string; p_error_message: string; p_context: { source: string } };
const rows = (): Row[] => rpc.mock.calls.filter(([fn]) => fn === "log_error_telemetry").map(([, a]) => a as Row);
const crashScreen = () => screen.queryByRole("heading", { level: 1, name: "Something went wrong" });
const newVersionScreen = () => screen.queryByText("Loading the new version…");
const NOW = 1_800_000_000_000;

/** The second failure: the tab reloaded a moment ago and the chunk is still not there. */
function handlerDeclines(): void {
  sessionStorage.setItem(RELOAD_KEY, String(NOW - RELOAD_GUARD_MS + 5_000));
  const ev = preloadError();
  const reload = vi.fn();
  expect(reloadForNewVersion(ev, reload, NOW), "the handler reloaded again inside its guard").toBe(false);
  expect(reload).not.toHaveBeenCalled();
}

let uninstall: (() => void) | null = null;
beforeEach(() => {
  sessionStorage.clear();
  resetNewVersionReloadForTests();
  resetCrashReportsForTests();
  rpc.mockClear();
  posted.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  uninstall?.();
  uninstall = null;
  vi.restoreAllMocks();
  resetNewVersionReloadForTests();
});

describe("a chunk still missing after the reload", () => {
  for (const [browser, message] of [
    ["Chrome", "Failed to fetch dynamically imported module: https://resumebooster.work/assets/Jobs-Cq3x9a1F.js"],
    ["Firefox", "error loading dynamically imported module: https://resumebooster.work/assets/Jobs-Cq3x9a1F.js"],
    ["Safari", "Importing a module script failed."],
  ] as const) {
    it(`is the crash screen, and filed, in the page's boundary (${browser})`, () => {
      handlerDeclines();
      render(<MemoryRouter initialEntries={["/jobs"]}><RouteErrorBoundary><Boom error={new TypeError(message)} /></RouteErrorBoundary></MemoryRouter>);
      expect(newVersionScreen(), "the visitor was told a new version is loading when nothing was").toBeNull();
      expect(crashScreen(), "a page that cannot open showed no crash screen").not.toBeNull();
      expect(rows(), "a page that could not open was never filed").toHaveLength(1);
      expect(rows()[0]).toMatchObject({ p_error_code: "CRASH_PAGE", p_error_message: message });
    });
  }

  it("is filed from the app's boundary and from a section's card boundary too", () => {
    handlerDeclines();
    render(<ErrorBoundary><Boom error={new TypeError("Importing a module script failed.")} /></ErrorBoundary>);
    render(<CardErrorBoundary section="fit"><Boom error={new TypeError("Failed to fetch dynamically imported module: https://resumebooster.work/assets/FitCard-A1b2.js")} /></CardErrorBoundary>);
    expect(rows().map((r) => r.p_error_code).sort()).toEqual(["CRASH_APP", "CRASH_CARD"]);
    expect(posted.mock.calls.filter(([b]) => (b as { testName?: string }).testName === "client_error"), "a crash reached the A/B list").toEqual([]);
  });
});

describe("what stays a deploy", () => {
  it("while the reload is under way, a render error is still Loading the new version, and files nothing", () => {
    expect(reloadForNewVersion(preloadError(), () => undefined, NOW)).toBe(true);
    render(<MemoryRouter><RouteErrorBoundary><Boom error={new TypeError("Cannot read properties of undefined (reading 'default')")} /></RouteErrorBoundary></MemoryRouter>);
    render(<ErrorBoundary><Boom error={new TypeError("Importing a module script failed.")} /></ErrorBoundary>);
    expect(screen.getAllByText("Loading the new version…")).toHaveLength(2);
    expect(crashScreen()).toBeNull();
    expect(rows()).toEqual([]);
  });

  it("a chunk import nobody awaited (a prefetch's rejection) files nothing: it opened no page", () => {
    uninstall = installWindowCrashReporting(window);
    const e = new Event("unhandledrejection");
    Object.defineProperty(e, "reason", { value: new TypeError("Failed to fetch dynamically imported module: https://resumebooster.work/assets/Pricing-Zz9.js") });
    window.dispatchEvent(e);
    expect(rows()).toEqual([]);
  });
});
