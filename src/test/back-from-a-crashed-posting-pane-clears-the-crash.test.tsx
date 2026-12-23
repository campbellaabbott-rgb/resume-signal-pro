/**
 * BACK FROM A CRASHED POSTING PANE CLEARS THE CRASH (NB-40).
 *
 * WHAT WAS WRONG. The route boundary cleared a crash when the PATH changed.
 * The board opens a posting by writing /jobs?job=<id> into the history with
 * a raw history.pushState, outside the router (src/pages/Jobs.tsx). A posting
 * pane that crashed and was left with Back landed on /jobs: the same path,
 * the same key, so the crash screen stayed until Refresh or the homepage
 * link. The existing test (a-crash-in-one-page-stays-in-that-page-and-back-
 * leaves-it) only moves between different paths, through the router.
 *
 * WHAT HOLDS NOW, with the real boundary and crash screen inside a real
 * BrowserRouter on jsdom's own history:
 *   - a pane opened by a raw pushState that crashes shows the crash screen,
 *     and Back to /jobs clears it: the board is on screen again;
 *   - a move that changes only the query through the router clears it too;
 *   - a page that crashes on the very move that changed the key keeps its
 *     crash screen (it is not cleared in the same commit and crashed again).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { BrowserRouter, Route, Routes, useLocation, useNavigate, type NavigateFunction } from "react-router-dom";

vi.mock("@/lib/track-transport", () => ({ postTrackEvent: vi.fn(), getVisitorId: () => "v" }));
const rpc = vi.fn(async (..._a: unknown[]) => ({ data: true, error: null }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { RouteErrorBoundary } from "@/components/ErrorBoundary";
import { resetCrashReportsForTests } from "@/lib/client-crash-report";

let renders = 0;
function BrokenPane(): JSX.Element {
  renders++;
  throw new Error("Cannot read properties of undefined (reading 'title')");
}

/** The board as it opens a posting: a raw pushState, then the pane in its own state. */
function Board() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <p>the board's list</p>
      <button
        type="button"
        onClick={() => {
          window.history.pushState(null, "", "/jobs?job=gh-123");
          setOpen(true);
        }}
      >
        open the posting
      </button>
      {open && <BrokenPane />}
    </div>
  );
}

/** A pane the router opens: its query names the posting. */
function QueryPane() {
  const params = new URLSearchParams(useLocation().search);
  if (params.get("job")) return <BrokenPane />;
  return <p>the board's list</p>;
}

let go: NavigateFunction;
function Nav() {
  go = useNavigate();
  return null;
}

const mount = (element: JSX.Element) =>
  render(
    <BrowserRouter>
      <Nav />
      <RouteErrorBoundary>
        <Routes>
          <Route path="/jobs" element={element} />
        </Routes>
      </RouteErrorBoundary>
    </BrowserRouter>,
  );

const crashShown = () => screen.queryByRole("heading", { level: 1, name: "Something went wrong" }) !== null;

beforeEach(() => {
  window.history.replaceState(null, "", "/jobs");
  renders = 0;
  resetCrashReportsForTests();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("a posting pane that crashed", () => {
  it("is left by Back to /jobs, though the path never changed", async () => {
    mount(<Board />);
    fireEvent.click(screen.getByRole("button", { name: "open the posting" }));
    expect(crashShown(), "the pane did not crash").toBe(true);
    expect(window.location.pathname + window.location.search).toBe("/jobs?job=gh-123");

    await act(async () => { window.history.back(); });
    await waitFor(() => expect(window.location.search).toBe(""));
    await waitFor(() => expect(crashShown(), "Back to /jobs kept the crash screen: the key was the path alone").toBe(false));
    expect(screen.getByText("the board's list")).toBeTruthy();
  });

  it("is left by a router move that changes only the query", () => {
    window.history.replaceState(null, "", "/jobs?job=gh-123");
    mount(<QueryPane />);
    expect(crashShown()).toBe(true);
    act(() => go("/jobs"));
    expect(crashShown(), "a move from /jobs?job=… to /jobs kept the crash screen").toBe(false);
    expect(screen.getByText("the board's list")).toBeTruthy();
  });

  it("keeps its crash screen when it crashes on the move that changed the key, and renders it once", () => {
    mount(<QueryPane />);
    expect(crashShown()).toBe(false);
    act(() => go("/jobs?job=gh-123"));
    expect(crashShown(), "the crash was cleared in the commit that caught it").toBe(true);
    // React renders a throwing child twice before it gives up (its retry), so
    // one crash is two renders; a reset in the same commit would make it four.
    expect(renders).toBeLessThanOrEqual(2);
  });
});
