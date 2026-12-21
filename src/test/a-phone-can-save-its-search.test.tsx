/**
 * A PHONE CAN SAVE ITS SEARCH WITHOUT OPENING THE FILTERS (2026-12-20). "Save
 * this search" was the last item of the filter panel, which a phone keeps
 * folded away. It now sits beside the chips there, and only one copy exists at
 * any width.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET, SLOW } from "./helpers/mount-budget";

const h = vi.hoisted(() => ({ invoke: vi.fn(async () => ({ data: { jobs: [], total: 0 }, error: null })) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: h.invoke },
    rpc: async () => ({ data: [] }),
    from: () => { const c: Record<string, unknown> = {}; for (const m of ["select", "eq", "in", "order", "limit", "gte", "is", "not"]) c[m] = () => c; c.maybeSingle = async () => ({ data: null, error: null }); c.then = (r: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(r); return c; },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));
vi.mock("@/lib/invoke-job-board", async (o) => ({ ...(await o<typeof import("@/lib/invoke-job-board")>()), invokeJobBoard: h.invoke }));

import Jobs from "../pages/Jobs";
vi.setConfig(MOUNT_TEST_BUDGET);

const atWidth = (w: number) => vi.stubGlobal("matchMedia", (query: string) => {
  const min = /min-width:\s*(\d+)/.exec(query), max = /max-width:\s*(\d+)/.exec(query);
  return { matches: (!min || w >= +min[1]) && (!max || w <= +max[1]), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} };
});
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.replaceState({}, "", "/jobs?q=nurse"); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

/** The class of the closest block that a phone folds away. */
const folded = (el: HTMLElement) => el.closest(".hidden.md\\:flex");

it("on a phone with the filters closed, the one Save button is on screen", async () => {
  atWidth(375);
  render(<MemoryRouter><Jobs /></MemoryRouter>);
  const save = await screen.findAllByRole("button", { name: "Save this search" }, SLOW);
  expect(save).toHaveLength(1);
  expect(folded(save[0])).toBeNull();
  // Opening the filters adds no second one.
  fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
  expect(screen.getAllByRole("button", { name: "Save this search" })).toHaveLength(1);
});

it("on a desktop it stays at the end of the filter panel, once", async () => {
  atWidth(1280);
  render(<MemoryRouter><Jobs /></MemoryRouter>);
  const save = await screen.findAllByRole("button", { name: "Save this search" }, SLOW);
  expect(save).toHaveLength(1);
  expect(folded(save[0])).not.toBeNull();
});
