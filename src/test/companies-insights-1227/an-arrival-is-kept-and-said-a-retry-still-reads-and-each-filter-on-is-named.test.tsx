// @vitest-environment jsdom
/**
 * ROUND 13: AN ARRIVAL IS KEPT AND SAID, A RETRIED READ STILL READS, AND
 * EACH FILTER ON IS NAMED (compare-model.ts, use-directory-facts.ts,
 * CompareTray.tsx, DirectoryControls.tsx, directory-model.ts, Companies.tsx).
 *
 * - r12 review L4: a company arriving from its own page while the comparison
 *   is full is kept, said, and offered as "Add <name>" once a place frees; an
 *   arrival already compared is said, not silent.
 * - r12 review L5: the status region is on the page before the list answers,
 *   and the same sentence twice is a new node each time.
 * - r12 review L6: a board asked again after a failed read shows "Still
 *   reading", not the blank that means "no reading".
 * - r12 review L7: a failed facts read reaches the tray as blank cells, never
 *   a cell still reading, on the page itself.
 * - Round 13's UI: each filter on is a removable chip under the toolbar, and
 *   an empty list says how many each removal would bring back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const invoke = vi.fn();
const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    rpc: (...a: unknown[]) => rpc(...a),
    from: vi.fn(),
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));
vi.mock("@/lib/track-transport", () => ({ getVisitorId: () => "v", postTrackEvent: () => undefined }));
vi.mock("@/components/companies/well-known", () => ({
  KNOWN_CATEGORIES: ["ai", "tech", "finance", "health", "retail", "consumer", "industry", "government"],
  WELL_KNOWN: [],
}));

import { COMPARE_STORE_KEY, compareSubjectPending, planArrival } from "@/components/companies/compare-model";
import { activeFilters, matchesWithout, NO_FILTERS, type BoardFacts, type DirectoryRow, type RowView } from "@/components/companies/directory-model";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";
import { resetDirectoryReaders, useDirectoryFacts } from "@/components/companies/use-directory-facts";
import Companies from "@/pages/Companies";

const SLOW = { timeout: 4000 } as const;
const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const row = (token: string, o: Partial<DirectoryRow> = {}): DirectoryRow => ({ token, name: token[0].toUpperCase() + token.slice(1), scope: [token], open: 120, group: false, collided: false, ...o });
const never = () => false;

beforeEach(() => { window.sessionStorage.clear(); invoke.mockReset(); rpc.mockReset(); clearBoardBudgetRefusal(); resetDirectoryReaders(); });
afterEach(() => { cleanup(); window.sessionStorage.clear(); clearBoardBudgetRefusal(); vi.useRealTimers(); });

describe("a company arriving from its own page (r12 review L4)", () => {
  const list = [row("acme"), row("bolt"), row("cora"), row("dart")];
  const stored = (toks: string[]) => toks.map((t) => ({ token: t, name: t[0].toUpperCase() + t.slice(1), scope: [t] }));

  it("joins a comparison with room, and is said", () => {
    const p = planArrival({ stored: stored(["acme"]), asked: "bolt", askedName: "Bolt", listRows: list, collided: never });
    expect(p.rows.map((r) => r.token)).toEqual(["acme", "bolt"]);
    expect(p.said).toBe("added");
    expect(p.kept).toBeNull();
  });

  it("is kept for later when the comparison is full, never dropped", () => {
    const p = planArrival({ stored: stored(["acme", "bolt", "cora"]), asked: "dart", askedName: "Dart", listRows: list, collided: never });
    expect(p.rows.map((r) => r.token)).toEqual(["acme", "bolt", "cora"]);
    expect(p.said).toBe("kept");
    expect(p.kept?.row.token).toBe("dart");
    expect(p.kept?.fromFacts).toBe(false);
    // One the list does not carry keeps its facts-reader count for later.
    const q = planArrival({ stored: stored(["acme", "bolt", "cora"]), asked: "smallco", askedName: "Small Co", listRows: list, collided: never });
    expect(q.kept).toEqual({ row: expect.objectContaining({ token: "smallco", name: "Small Co", open: null }), fromFacts: true });
  });

  it("already compared is said, under its own token or its row's", () => {
    expect(planArrival({ stored: stored(["acme"]), asked: "acme", askedName: "Acme", listRows: list, collided: never })).toMatchObject({ said: "already", name: "Acme" });
    const grouped = [row("pwc-us", { scope: ["pwc-us", "pwc-uk"], name: "PwC", group: true })];
    const p = planArrival({ stored: [{ token: "pwc-us", name: "PwC", scope: ["pwc-us", "pwc-uk"] }], asked: "pwc-uk", askedName: "PwC UK", listRows: grouped, collided: never });
    expect(p).toMatchObject({ said: "already", name: "PwC" });
    expect(p.rows).toHaveLength(1);
  });

  it("already compared is said even when the address carries no name (review L4)", () => {
    const p = planArrival({ stored: [{ token: "smallco", name: "Small Co", scope: ["smallco"] }], asked: "smallco", askedName: "smallco", listRows: list, collided: never });
    expect(p).toMatchObject({ said: "already", name: "Small Co" });
  });

  it("says nothing for a board with no name from data", () => {
    expect(planArrival({ stored: [], asked: "x~wd5", askedName: "x~wd5", listRows: [], collided: never })).toMatchObject({ said: null, rows: [] });
    expect(planArrival({ stored: [], asked: "", askedName: "", listRows: list, collided: never }).said).toBeNull();
  });
});

describe("a retried read is still reading (r12 review L6)", () => {
  it("a board asked again after a failure is pending, though it is still in failedTokens", () => {
    const r = row("acme");
    const failed = new Set(["acme"]);
    expect(compareSubjectPending(r, undefined, { unavailable: false, failedTokens: failed, asking: new Set() }, false)).toBe(false);
    expect(compareSubjectPending(r, undefined, { unavailable: false, failedTokens: failed, asking: new Set(["acme"]) }, false)).toBe(true);
    // Never in field mode, never for a shared board name, never once the reader is missing.
    expect(compareSubjectPending(r, undefined, { unavailable: false, failedTokens: new Set(), asking: new Set(["acme"]) }, true)).toBe(false);
    expect(compareSubjectPending(row("dup", { collided: true }), undefined, { unavailable: false, failedTokens: new Set(), asking: new Set(["dup"]) }, false)).toBe(false);
    expect(compareSubjectPending(r, undefined, { unavailable: true, failedTokens: new Set(), asking: new Set(["acme"]) }, false)).toBe(false);
  });

  it("the facts reader says which boards it is asking, through a retry", async () => {
    let answer: (v: unknown) => void = () => {};
    rpc.mockResolvedValue({ data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } });
    const { result, rerender } = renderHook(({ k }) => useDirectoryFacts(["acme"], true, k), { initialProps: { k: 0 } });
    expect(result.current.asking.has("acme")).toBe(true);
    await waitFor(() => expect(result.current.failedTokens.has("acme")).toBe(true), SLOW);
    expect(result.current.asking.has("acme")).toBe(false);
    rpc.mockImplementation(() => new Promise((res) => { answer = res; }));
    rerender({ k: 1 });
    await waitFor(() => expect(result.current.asking.has("acme")).toBe(true));
    // Still listed as failed until the retry answers: that is why "asking" exists.
    expect(result.current.failedTokens.has("acme")).toBe(true);
    await act(async () => { answer({ data: [] }); });
    await waitFor(() => expect(result.current.asking.has("acme")).toBe(false));
    expect(result.current.failedTokens.has("acme")).toBe(false);
  });
});

const LIST = { companies: [{ token: "acme", name: "Acme", open: 120 }, { token: "bolt", name: "Bolt", open: 80 }, { token: "cora", name: "Cora", open: 60 }, { token: "dart", name: "Dart", open: 40 }], companiesOpenCount: 4, refreshedAt: minsAgo(20) };
const fact = (tok: string, extra: Record<string, unknown> = {}) => ({
  company_token: tok, company: tok, field_open_n: null, read_n: 40, remote_n: 10, hybrid_n: 0, onsite_n: 30, pay_n: 30,
  agency: false, top_category: "engineering", top_category_n: 25, countries: [{ country: "US", n: 30 }], read_at: minsAgo(1),
  fields: [{ category: "engineering", n: 25 }], open_n: null, open_at: null, ...extra,
});
const openDialog = async () => {
  fireEvent.click(document.querySelector("[data-compare-open]")!);
  await waitFor(() => expect(document.querySelector("[data-compare-table]")).not.toBeNull());
};

describe("the page", () => {
  it("has its status region before the list answers (r12 review L5)", () => {
    invoke.mockReturnValue(new Promise(() => {}));
    render(<MemoryRouter initialEntries={["/companies"]}><Companies /></MemoryRouter>);
    const region = document.querySelector("[data-compare-said]");
    expect(region).not.toBeNull();
    expect(region!.getAttribute("role")).toBe("status");
  });

  it("keeps an arrival the full comparison refused, says so, and offers it once a place frees", async () => {
    window.sessionStorage.setItem(COMPARE_STORE_KEY, JSON.stringify([{ token: "acme", name: "Acme", scope: ["acme"] }, { token: "bolt", name: "Bolt", scope: ["bolt"] }, { token: "cora", name: "Cora", scope: ["cora"] }]));
    rpc.mockImplementation(async (fn: string, args?: Record<string, unknown>) => (fn === "get_company_directory_facts" ? { data: ((args?.p_tokens as string[]) ?? []).map((t) => fact(t)) } : { data: [] }));
    invoke.mockResolvedValue({ data: LIST, error: null });
    render(<MemoryRouter initialEntries={["/companies?compare=dart&name=Dart"]}><Companies /></MemoryRouter>);
    await waitFor(() => expect(document.querySelector('[data-compare-chip="cora"]')).not.toBeNull(), SLOW);
    expect(document.querySelector("[data-compare-said]")!.textContent).toBe("You can compare up to 3 companies. Dart is kept: add it once you remove one.");
    // Full: nothing offered yet.
    expect(document.querySelector("[data-compare-kept]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remove Bolt from the comparison" }));
    await waitFor(() => expect(document.querySelector('[data-compare-kept="dart"]')).not.toBeNull());
    expect(screen.getByRole("button", { name: "Don't add Dart" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add Dart" }));
    await waitFor(() => expect(document.querySelector('[data-compare-chip="dart"]')).not.toBeNull());
    expect(document.querySelector("[data-compare-kept]")).toBeNull();
    expect(document.querySelector("[data-compare-said]")!.textContent).toBe("Dart added to the comparison");
  });

  it("Clear empties the comparison and the company kept for it (review L2)", async () => {
    window.sessionStorage.setItem(COMPARE_STORE_KEY, JSON.stringify([{ token: "acme", name: "Acme", scope: ["acme"] }, { token: "bolt", name: "Bolt", scope: ["bolt"] }, { token: "cora", name: "Cora", scope: ["cora"] }]));
    rpc.mockImplementation(async (fn: string, args?: Record<string, unknown>) => (fn === "get_company_directory_facts" ? { data: ((args?.p_tokens as string[]) ?? []).map((t) => fact(t)) } : { data: [] }));
    invoke.mockResolvedValue({ data: LIST, error: null });
    render(<MemoryRouter initialEntries={["/companies?compare=dart&name=Dart"]}><Companies /></MemoryRouter>);
    await waitFor(() => expect(document.querySelector('[data-compare-chip="cora"]')).not.toBeNull(), SLOW);
    fireEvent.click(document.querySelector("[data-compare-clear]")!);
    await waitFor(() => expect(document.querySelector("[data-compare-tray]")).toBeNull());
  });

  it("says an arrival already compared", async () => {
    window.sessionStorage.setItem(COMPARE_STORE_KEY, JSON.stringify([{ token: "acme", name: "Acme", scope: ["acme"] }]));
    rpc.mockImplementation(async (fn: string, args?: Record<string, unknown>) => (fn === "get_company_directory_facts" ? { data: ((args?.p_tokens as string[]) ?? []).map((t) => fact(t)) } : { data: [] }));
    invoke.mockResolvedValue({ data: LIST, error: null });
    render(<MemoryRouter initialEntries={["/companies?compare=acme&name=Acme"]}><Companies /></MemoryRouter>);
    await waitFor(() => expect(document.querySelector("[data-compare-said]")!.textContent).toBe("Acme is already in the comparison"), SLOW);
    expect(document.querySelectorAll("[data-compare-chip]")).toHaveLength(1);
  });

  it("a failed facts read reaches the tray as blank cells, not cells still reading (r12 review L7)", async () => {
    window.sessionStorage.setItem(COMPARE_STORE_KEY, JSON.stringify([{ token: "acme", name: "Acme", scope: ["acme"] }, { token: "bolt", name: "Bolt", scope: ["bolt"] }]));
    rpc.mockImplementation(async (fn: string) => (fn === "get_company_directory_facts" ? { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } } : { data: [] }));
    invoke.mockResolvedValue({ data: LIST, error: null });
    render(<MemoryRouter initialEntries={["/companies"]}><Companies /></MemoryRouter>);
    await waitFor(() => expect(document.querySelector('[data-compare-chip="bolt"]')).not.toBeNull(), SLOW);
    await openDialog();
    // While the first ask and its quiet second ask are out, the cells read.
    expect(document.querySelector("[data-compare-pending]")).not.toBeNull();
    // Both asks failed: no cell says it is still reading, the table is not busy, and the list's counts stand.
    await waitFor(() => expect(document.querySelector("[data-compare-pending]")).toBeNull(), SLOW);
    expect(document.querySelector("[data-compare-table]")!.hasAttribute("aria-busy")).toBe(false);
    expect(document.querySelector('[data-compare-row="remote"]')).toBeNull();
    expect((document.querySelectorAll('[data-compare-row="open"] [data-compare-cell]')[0] as HTMLElement).textContent).toMatch(/^120/);
  });
});

describe("each filter on is named (round 13 UI)", () => {
  const F = (o: Partial<BoardFacts> = {}): BoardFacts => ({
    token: "x", company: null, fieldOpen: null, read: 40, remote: 0, hybrid: 0, onsite: 40, pay: 0, agency: false,
    topField: "engineering", topFieldN: 25, countries: [], fields: [], readAt: minsAgo(2), openN: null, openAt: null,
    places: [], newestAt: null, posted7d: null, posted7dCapped: false, payRange: null, entry: null, trend: null, ...o,
  });
  const view = (t: string, f: Partial<BoardFacts>): RowView => ({ row: row(t), facts: F(f), growth: null });

  it("lists every filter on, in the toolbar's order, each with the filters left without it", () => {
    const on = activeFilters({ ...NO_FILTERS, query: " ac ", country: "US", modes: ["hybrid", "remote"], pay: true, entry: true, growing: true });
    expect(on.map((a) => a.key)).toEqual(["query", "country", "remote", "hybrid", "pay", "entry", "growing"]);
    expect(on.find((a) => a.key === "remote")!.without.modes).toEqual(["hybrid"]);
    expect(activeFilters(NO_FILTERS)).toEqual([]);
  });

  it("counts what each removal brings back over the same rows and rules", () => {
    const views = [view("acme", { remote: 5 }), view("bolt", { pay: 30 }), view("cora", { remote: 4, pay: 1 })];
    const on = activeFilters({ ...NO_FILTERS, modes: ["remote"], pay: true });
    expect(matchesWithout(views, on.find((a) => a.key === "remote")!)).toBe(1);
    expect(matchesWithout(views, on.find((a) => a.key === "pay")!)).toBe(2);
  });

  it("shows chips under the toolbar that each take one filter off, and an empty list says what each removal brings back", async () => {
    rpc.mockImplementation(async (fn: string, args?: Record<string, unknown>) => (fn === "get_company_directory_facts"
      ? { data: ((args?.p_tokens as string[]) ?? []).map((t) => fact(t, t === "acme" ? { remote_n: 10, pay_n: 0 } : { remote_n: 0, pay_n: 30 })) }
      : { data: [] }));
    invoke.mockResolvedValue({ data: LIST, error: null });
    render(<MemoryRouter initialEntries={["/companies"]}><Companies /></MemoryRouter>);
    await waitFor(() => expect(screen.queryByLabelText("Have remote roles")).not.toBeNull(), SLOW);
    expect(document.querySelector("[data-directory-active-filters]")).toBeNull();
    fireEvent.click(screen.getByLabelText("Have remote roles"));
    await waitFor(() => expect(document.querySelector('[data-filter-chip="remote"]')).not.toBeNull());
    expect(document.querySelector('[data-filter-chip="remote"]')!.textContent).toBe("Have remote roles");
    // One filter: no "Clear all" beside a single chip.
    expect(document.querySelector("[data-filter-clear-all]")).toBeNull();
    fireEvent.click(screen.getByLabelText("State pay on most roles"));
    await waitFor(() => expect(document.querySelector("[data-directory-empty]")).not.toBeNull());
    expect(document.querySelector("[data-filter-clear-all]")).not.toBeNull();
    // Without remote: the three paying boards; without pay: Acme.
    expect(document.querySelector('[data-no-match-without="remote"]')!.textContent).toBe("Without “Have remote roles”: 3 match");
    expect(document.querySelector('[data-no-match-without="pay"]')!.textContent).toBe("Without “State pay on most roles”: 1 match");
    fireEvent.click(document.querySelector('[data-no-match-without="pay"]')!);
    await waitFor(() => expect(document.querySelector("[data-directory-empty]")).toBeNull());
    // The pressed button left with the empty card: focus goes to the chip still on, not the body (review M1).
    await waitFor(() => expect(document.activeElement?.getAttribute("aria-label")).toBe("Remove filter: Have remote roles"));
    expect((screen.getByLabelText("State pay on most roles") as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Remove filter: Have remote roles" }));
    await waitFor(() => expect(document.querySelector("[data-directory-active-filters]")).toBeNull());
    expect((screen.getByLabelText("Have remote roles") as HTMLInputElement).checked).toBe(false);
  });
});
