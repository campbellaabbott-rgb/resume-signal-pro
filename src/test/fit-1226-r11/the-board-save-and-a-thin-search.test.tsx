// THE BOARD'S SAVE SENDS THE JOB ID, AND A THIN SEARCH OFFERS A SIMILAR ONE
// (Check fit round 11, 2026-12-26), on the board mounted signed in.
//
// 1. Saving a posting scores it for the tracker (application-fit). The call
//    named no posting, so application-fit could not read the posting's stated
//    minimum years (it does for a jobId) and the account could not tie the
//    score to the posting. It now sends jobId.
// 2. "staff accountant" in Chicago ends at two results. Beside "Remove …" the
//    end card now offers "Try a similar search: “accountant” — 23 openings",
//    counted by the same countOnly probe as the removals, and clicking it
//    runs that search.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET, SLOW } from "../helpers/mount-budget";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";

type Call = { table: string; op: string; args: unknown[]; filters: Array<[string, unknown]> };
const invoke = vi.fn();
const calls: Call[] = [];

const LATEST = "Staff accountant with five years of general ledger, account reconciliation, month-end close, accounts payable, GAAP and Excel in manufacturing.";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: (table: string) => stubTable(table),
    rpc: async () => ({ data: [], error: null }),
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  },
}));
const AUTH = { user: { id: "u1" }, session: { user: { id: "u1" }, access_token: "t" } };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => AUTH }));
function stubTable(table: string) {
  const c: Call = { table, op: "select", args: [], filters: [] };
  const th: Record<string, unknown> = {};
  for (const k of ["select", "order", "not", "in", "gte", "lte", "is"]) th[k] = () => th;
  for (const op of ["insert", "update", "upsert", "delete"]) th[op] = (...args: unknown[]) => { c.op = op; c.args = args; calls.push(c); return th; };
  th.eq = (col: string, v: unknown) => { c.filters.push([col, v]); return th; };
  // The account's latest scan is a different résumé from the one on the board.
  const rows = () => (table === "user_scans" ? [{ id: "scan-latest", ats_score: 71, resume_text: LATEST }] : []);
  th.limit = async () => ({ data: rows(), error: null });
  th.maybeSingle = async () => ({ data: null, error: null });
  th.single = async () => ({ data: null, error: null });
  th.then = (ok: (v: unknown) => void, bad?: (e: unknown) => void) => Promise.resolve({ data: c.op === "select" ? rows() : null, error: null }).then(ok, bad);
  return th;
}

import Jobs from "@/pages/Jobs";

vi.setConfig(MOUNT_TEST_BUDGET);

type Body = Record<string, unknown>;
const row = (n: number, title: string) => ({
  id: `greenhouse:acme:${n}`, token: "acme", company: "Acme Health", title, location: "Chicago, IL, USA", country: "US",
  salary: null, applyUrl: `https://x/${n}`, source: "greenhouse",
  postedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(), recheckedAt: new Date(Date.now() - 3600_000).toISOString(),
});
const ROWS = [row(1, "Staff Accountant"), row(2, "Staff Accountant II")];
/** What the board would count for each search: the similar one reaches 23. */
const COUNT = (b: Body) => (b.q === "accountant" ? 23 : !b.q ? 7957 : !b.location ? 40 : 2);

function mount(url: string) {
  invoke.mockImplementation(async (fn: string, o: { body?: Body } | undefined) => {
    const b = o?.body ?? {};
    if (fn === "job-fit") {
      const ids = (b.ids as string[] | undefined) ?? [];
      return { data: { fits: Object.fromEntries(ids.map((id) => [id, 64])) }, error: null };
    }
    if (fn === "application-fit") return { data: { success: true, data: { pct: 64, missing: ["gaap"] } }, error: null };
    if (fn !== "job-board") return { data: null, error: null };
    if (b.action === "detail") return { data: { description: `Acme Health is hiring a staff accountant for posting ${String(b.id)}: general ledger, reconciliation, GAAP, month-end close.` }, error: null };
    if (b.action === "list") {
      if (b.countOnly) return { data: { total: COUNT(b) }, error: null };
      if (b.facetCounts) return { data: { categories: {} }, error: null };
      const rows = b.q === "accountant" ? [...ROWS, row(3, "Accountant")] : ROWS;
      return { data: { jobs: rows, total: rows.length, totalAllCompanies: rows.length, companies: [], companiesCount: 0, categories: {}, failedSources: [], failedCount: 0, refreshedAt: null, hasMore: false }, error: null };
    }
    if (b.action === "facets") return { data: { categories: {}, sources: {} }, error: null };
    return { data: null, error: null };
  });
  window.history.replaceState({}, "", url);
  return render(<MemoryRouter initialEntries={[url]}><Jobs /></MemoryRouter>);
}

const fitCalls = () => invoke.mock.calls.filter(([fn]) => fn === "application-fit").map(([, o]) => (o as { body: Body }).body);
const lists = () => invoke.mock.calls.filter(([fn, o]) => fn === "job-board" && (o as { body: Body }).body.action === "list" && !(o as { body: Body }).body.countOnly).map(([, o]) => (o as { body: Body }).body);

beforeEach(() => {
  calls.length = 0;
  invoke.mockReset();
  clearBoardBudgetRefusal();
  try { sessionStorage.clear(); localStorage.clear(); } catch { /* blocked */ }
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
});
afterEach(cleanup);

describe("saving a posting from the board", () => {
  it("sends the posting's id with the fit check, so the score belongs to it", async () => {
    mount("/jobs");
    fireEvent.click(await screen.findByRole("button", { name: /^Save Staff Accountant(?! II)/ }, SLOW));
    await waitFor(() => expect(fitCalls().length, "the save never scored the posting").toBeGreaterThan(0), SLOW);
    expect(fitCalls()[0]).toMatchObject({ jobId: "greenhouse:acme:1", resumeText: LATEST });
  });
});

describe("a thin search", () => {
  it("offers the similar search first, with its measured count, and clicking it runs it", async () => {
    mount("/jobs?q=staff+accountant&location=Chicago");
    const similar = await screen.findByRole("button", { name: /Try a similar search: “accountant” — 23 openings/ }, SLOW);
    // The removals are still offered after it.
    const all = [...document.querySelectorAll("button")].map((b) => b.textContent ?? "");
    const at = all.findIndex((s) => s.includes("Try a similar search"));
    const removeQ = all.findIndex((s) => /Remove .staff accountant. — 7,957 openings/.test(s));
    expect(removeQ, all.filter((s) => /Remove|similar/.test(s)).join(" | ")).toBeGreaterThan(at);
    fireEvent.click(similar);
    await waitFor(() => expect(lists().some((b) => b.q === "accountant" && b.location === "Chicago")).toBe(true), SLOW);
  });

  it("offers nothing similar for a one-word search", async () => {
    mount("/jobs?q=accountant&location=Chicago");
    await screen.findAllByText(/Staff Accountant/, undefined, SLOW);
    await waitFor(() => expect(invoke.mock.calls.some(([fn, o]) => fn === "job-board" && (o as { body: Body }).body.countOnly)).toBe(true), SLOW);
    expect(screen.queryByText(/Try a similar search/)).toBeNull();
  });
});
