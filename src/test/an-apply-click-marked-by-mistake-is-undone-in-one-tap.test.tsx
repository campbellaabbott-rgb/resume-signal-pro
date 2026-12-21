/**
 * AN APPLY CLICK MARKED BY MISTAKE IS UNDONE IN ONE TAP (2026-12-20).
 *
 * The board marks a posting applied when Apply is clicked, before anyone knows
 * whether the form was sent, and says so when the reader comes back. Someone
 * who only looked had to find the row in their account and change it by hand.
 * The notice now carries "I didn't apply": a row the click created is removed,
 * a saved one is saved again with the date it had, the card's mark goes, and an
 * undo that changed nothing says so and leaves the mark.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET, SLOW } from "./helpers/mount-budget";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";

type Call = { table: string; op: string; args: unknown[]; filters: Array<[string, unknown]> };
const invoke = vi.fn();
const calls: Call[] = [];
/** The tracker's rows for the open posting, as the database holds them. */
let tracked: Array<{ job_id: string; status: string; applied_at: string }> = [];
let writeFails = false;
/** The posting is in the tracker already, though this tab does not know it. */
let duplicate = false;
/** Rows an undo finds to change. */
let undoMatches = 1;

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: (table: string) => stubTable(table),
    rpc: async () => ({ data: [], error: null }),
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  },
}));
// One session object for the whole file: the page's effects are keyed on it,
// and a new object on every render would re-run them on every render.
const AUTH = { user: { id: "u1" }, session: { user: { id: "u1" }, access_token: "t" } };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => AUTH }));
function stubTable(table: string) {
  const c: Call = { table, op: "select", args: [], filters: [] };
  const th: Record<string, unknown> = {};
  for (const k of ["order", "not", "in", "gte", "lte", "is"]) th[k] = () => th;
  // A select after a write asks for the rows it changed.
  let returning = false;
  th.select = () => { if (c.op !== "select") returning = true; return th; };
  for (const op of ["insert", "update", "upsert", "delete"]) th[op] = (...args: unknown[]) => { c.op = op; c.args = args; calls.push(c); return th; };
  th.eq = (col: string, v: unknown) => { c.filters.push([col, v]); return th; };
  // The "is this posting already in my tracker" read: every column the row has.
  th.limit = async () => ({ data: table === "user_applications" ? tracked : [], error: null });
  th.maybeSingle = async () => ({ data: table === "user_applications" ? tracked[0] ?? null : null, error: null });
  th.single = async () => ({ data: null, error: null });
  th.then = (ok: (v: unknown) => void, bad?: (e: unknown) => void) => Promise.resolve(
    c.op === "insert" && duplicate ? { data: null, error: { code: "23505", message: "duplicate key" } }
      : c.op !== "select" && writeFails ? { data: null, error: { code: "XX000", message: "write refused" } }
      : { data: returning ? Array.from({ length: undoMatches }, () => ({ id: "row" })) : table === "user_applications" && c.op === "select" ? tracked : [], error: null },
  ).then(ok, bad);
  return th;
}

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ toast, useToast: () => ({ toast, toasts: [], dismiss: () => {} }) }));

import Jobs from "@/pages/Jobs";

vi.setConfig(MOUNT_TEST_BUDGET);

type Body = Record<string, unknown>;
const RESUME = "Registered nurse with eight years of acute care experience in a level one trauma centre. ".repeat(3);
// A Greenhouse posting: one whose real application questions the board reads, so Prep answers is offered.
const ROW = {
  id: "greenhouse:acme:4411", token: "acme", company: "Acme", title: "Staff Nurse", location: "Austin, TX, USA", country: "US",
  salary: null, applyUrl: "https://boards.greenhouse.io/acme/jobs/4411", source: "greenhouse",
  postedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(), recheckedAt: new Date(Date.now() - 3600_000).toISOString(),
};

function mountOpen() {
  invoke.mockImplementation(async (fn: string, o: { body?: Body } | undefined) => {
    const b = o?.body ?? {};
    if (fn === "job-fit" && b.action === "fit-terms") return { data: { terms: [] }, error: null };
    if (fn === "job-fit" && b.action === "fit-batch") {
      const ids = (b.ids as string[]) ?? [];
      return { data: { fits: Object.fromEntries(ids.map((id) => [id, 44])), unscored: {}, missing: {}, matched: {} }, error: null };
    }
    if (fn !== "job-board") return { data: null, error: null };
    if (b.action === "detail") return { data: { job: ROW, description: "Care for patients on a busy medical ward." }, error: null };
    if (b.action === "list") {
      if (b.countOnly) return { data: { total: 1 }, error: null };
      if (b.facetCounts) return { data: { categories: {} }, error: null };
      return { data: { jobs: [ROW], total: 1, totalAllCompanies: 1, companies: [], companiesCount: 0, categories: {}, failedSources: [], failedCount: 0, refreshedAt: null, hasMore: false }, error: null };
    }
    if (b.action === "facets") return { data: { categories: {}, sources: {} }, error: null };
    return { data: null, error: null };
  });
  window.history.replaceState({}, "", `/jobs?job=${encodeURIComponent(ROW.id)}`);
  return render(<MemoryRouter><Jobs /></MemoryRouter>);
}

const text = () => document.body.textContent ?? "";
const card = () => document.querySelector<HTMLElement>(`[data-job-id="${ROW.id}"]`);
const trackerWrites = (op: string) => calls.filter((c) => c.table === "user_applications" && c.op === op);

async function applyAndComeBack() {
  mountOpen();
  await waitFor(() => expect(text()).toContain("Care for patients"), SLOW);
  await waitFor(() => expect(card()).not.toBeNull(), SLOW);
  fireEvent.click(document.querySelector<HTMLElement>("[data-apply-link]")!);
  if (!writeFails) await waitFor(() => expect(card()!.textContent).toContain("✓ Applied"), SLOW);
}
type Shown = { title?: string; variant?: string; action?: { label: string; onClick: () => void } };
const shown = () => toast.mock.calls.map(([a]) => a as Shown);
const notice = () => shown().find((a) => a.title === "Marked as applied in your tracker");
const comeBack = () => fireEvent(document, new Event("visibilitychange"));
async function pressUndo() {
  comeBack();
  await waitFor(() => expect(notice()).toBeTruthy(), SLOW);
  expect(notice()!.action?.label).toBe("I didn't apply");
  notice()!.action!.onClick();
}

beforeEach(() => {
  try { sessionStorage.clear(); localStorage.clear(); } catch { /* blocked */ }
  sessionStorage.setItem("rb_board_resume", RESUME);
  calls.length = 0;
  tracked = [];
  writeFails = false;
  duplicate = false;
  undoMatches = 1;
  invoke.mockReset();
  toast.mockReset();
  clearBoardBudgetRefusal();
});
afterEach(cleanup);

describe("I didn't apply", () => {
  it("removes the row the click created, and the card's mark", async () => {
    await applyAndComeBack();
    await pressUndo();
    await waitFor(() => expect(trackerWrites("delete")).toHaveLength(1), SLOW);
    expect(trackerWrites("delete")[0].filters).toEqual([["user_id", "u1"], ["job_id", ROW.id], ["status", "applied"]]);
    await waitFor(() => expect(card()!.textContent).not.toContain("✓ Applied"), SLOW);
    expect(shown().some((a) => /^Undone/.test(a.title ?? ""))).toBe(true);
  });

  it("puts a saved row back to saved with the date it had, and removes nothing", async () => {
    tracked = [{ job_id: ROW.id, status: "saved", applied_at: "2026-11-02" }];
    await applyAndComeBack();
    await pressUndo();
    await waitFor(() => expect(trackerWrites("update")).toHaveLength(2), SLOW);
    expect(trackerWrites("update")[1].args[0]).toEqual({ status: "saved", applied_at: "2026-11-02" });
    expect(trackerWrites("update")[1].filters).toEqual([["user_id", "u1"], ["job_id", ROW.id], ["status", "applied"]]);
    expect(trackerWrites("delete")).toHaveLength(0);
    await waitFor(() => expect(card()!.textContent).not.toContain("✓ Applied"), SLOW);
  });

  it.each(["the write is refused", "no row was changed"])("says so and keeps the mark when %s", async (why) => {
    await applyAndComeBack();
    if (why === "the write is refused") writeFails = true; else undoMatches = 0;
    await pressUndo();
    await waitFor(() => expect(shown().some((a) => /^Couldn't undo/.test(a.title ?? "") && a.variant === "destructive")).toBe(true), SLOW);
    expect(card()!.textContent).toContain("✓ Applied");
    expect(shown().some((a) => /^Undone/.test(a.title ?? ""))).toBe(false);
  });

  it("a second Apply click before coming back keeps the first one's undo", async () => {
    await applyAndComeBack();
    fireEvent.click(document.querySelector<HTMLElement>("[data-apply-link]")!);
    await waitFor(() => expect(trackerWrites("update")).toHaveLength(1), SLOW);
    await pressUndo();
    await waitFor(() => expect(trackerWrites("delete")).toHaveLength(1), SLOW);
  });

  it("a posting saved in another tab becomes applied", async () => {
    duplicate = true;
    await applyAndComeBack();
    expect(trackerWrites("update")[0].args[0]).toMatchObject({ status: "applied" });
    comeBack();
    await waitFor(() => expect(notice()).toBeTruthy(), SLOW);
  });

  it("one already further along is left alone, and nothing is announced", async () => {
    duplicate = true;
    undoMatches = 0;
    await applyAndComeBack();
    expect(trackerWrites("update")[0].filters).toContainEqual(["status", "saved"]);
    comeBack();
    await new Promise((r) => setTimeout(r, 100));
    expect(notice()).toBeUndefined();
  });

  it("a saved row removed in another tab is tracked again", async () => {
    tracked = [{ job_id: ROW.id, status: "saved", applied_at: "2026-11-02" }];
    undoMatches = 0;
    await applyAndComeBack();
    await waitFor(() => expect(trackerWrites("insert")).toHaveLength(1), SLOW);
  });

  it("a click the tracker refused is not announced as marked", async () => {
    writeFails = true;
    await applyAndComeBack();
    await waitFor(() => expect(trackerWrites("insert")).toHaveLength(1), SLOW);
    comeBack();
    await new Promise((r) => setTimeout(r, 100));
    expect(notice()).toBeUndefined();
  });
});
