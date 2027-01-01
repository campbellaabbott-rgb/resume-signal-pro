// @vitest-environment jsdom
/**
 * ROUND 12: THE PROFILE PAGE AND THE TABLE LEAD INTO COMPARE, AND A CELL
 * STILL BEING READ SAYS SO (compare-model.ts, CompareTray.tsx,
 * DirectoryTable.tsx, TileActions.tsx, Companies.tsx, CompanyHeader.tsx,
 * CompanyLander.tsx).
 *
 * - A compared company whose facts are in flight shows a loading bar and
 *   "Still reading", the table is aria-busy, and its rows are kept; a failed
 *   read stays a blank cell (round 11 review L2).
 * - A company brought from its own page (?compare=) that the list does not
 *   carry is asked for its facts and its open count, and its open figure is
 *   the facts reader's own, with that reader's time.
 * - The comparison is kept for the tab (sessionStorage) and an empty first
 *   render never erases it; the address loses ?compare= on arrival.
 * - The directory's table view carries the same Compare toggle as the cards.
 * - An employer's own page links to the comparison beside Watch; a zero
 *   page and a generic board label do not.
 * - The profile rail's settling place shows a skeleton, not a blank.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";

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

import {
  COMPARE_STORE_KEY, compareColumn, compareHref, compareRowsShown, readStoredCompare, seedCompare, writeStoredCompare,
  type CompareSubject,
} from "@/components/companies/compare-model";
import { CompareTray } from "@/components/companies/CompareTray";
import { CompareContext, type CompareApi } from "@/components/companies/TileActions";
import { DirectoryTable } from "@/components/companies/DirectoryTable";
import type { BoardFacts, DirectoryRow } from "@/components/companies/directory-model";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";
import { resetDirectoryReaders } from "@/components/companies/use-directory-facts";
import { buildLanderModel, type LanderInput } from "@/lib/company/lander-model";
import { CompanyHeader } from "@/components/jobs/company/CompanyHeader";
import { CompanyLanderRail } from "@/components/jobs/company/CompanyLander";
import Companies from "@/pages/Companies";

const SLOW = { timeout: 4000 } as const;
const HOUR = 3_600_000;
const ago = (h: number) => new Date(Date.now() - h * HOUR).toISOString();
const row = (token: string, o: Partial<DirectoryRow> = {}): DirectoryRow => ({ token, name: token[0].toUpperCase() + token.slice(1), scope: [token], open: 120, group: false, collided: false, ...o });
const facts = (o: Partial<BoardFacts> = {}): BoardFacts => ({
  token: "x", company: null, fieldOpen: null, read: 40, remote: 10, hybrid: 5, onsite: 20, pay: 30, agency: false,
  topField: "engineering", topFieldN: 25, countries: [], fields: [], readAt: ago(2), openN: null, openAt: null,
  places: [{ place: "Austin, TX", n: 12 }], newestAt: ago(30), posted7d: 6, posted7dCapped: false,
  payRange: null, entry: null, trend: null,
  ...o,
});

beforeEach(() => { window.sessionStorage.clear(); invoke.mockReset(); rpc.mockReset(); clearBoardBudgetRefusal(); resetDirectoryReaders(); });
afterEach(() => { cleanup(); window.sessionStorage.clear(); clearBoardBudgetRefusal(); });

const openDialog = async () => {
  fireEvent.click(document.querySelector("[data-compare-open]")!);
  await waitFor(() => expect(document.querySelector("[data-compare-table]")).not.toBeNull());
};
const cellOf = (rid: string, i: number) => document.querySelectorAll(`[data-compare-row="${rid}"] [data-compare-cell]`)[i] as HTMLElement;

describe("a cell still being read", () => {
  it("shows a bar and 'Still reading', keeps its rows, and marks the table busy; a failed read stays blank", async () => {
    const subjects: CompareSubject[] = [
      { row: row("acme"), facts: facts({ remote: 10 }), countedAt: ago(1) },
      { row: row("bolt"), facts: undefined, countedAt: ago(1), pending: true },
      { row: row("cora"), facts: undefined, countedAt: ago(1), pending: false },
    ];
    render(<MemoryRouter><CompareTray subjects={subjects} onRemove={() => {}} onClear={() => {}} /></MemoryRouter>);
    await openDialog();
    expect(document.querySelector("[data-compare-table]")!.getAttribute("aria-busy")).toBe("true");
    const bolt = cellOf("remote", 1);
    expect(bolt.hasAttribute("data-compare-pending")).toBe(true);
    expect(bolt.textContent).toBe("Still reading");
    // Failed or never read: the blank keeps its one meaning.
    const cora = cellOf("remote", 2);
    expect(cora.hasAttribute("data-compare-pending")).toBe(false);
    expect(cora.textContent).toBe("");
    // A row only the pending company might fill is kept while it reads.
    expect(document.querySelector(`[data-compare-row="payRange"]`)).not.toBeNull();
    // The list's own count is never waited on.
    expect(cellOf("open", 1).hasAttribute("data-compare-pending")).toBe(false);
  });

  it("is not busy once every column answered, and a row nobody fills is dropped again", () => {
    const cols = [compareColumn({ row: row("acme"), facts: facts({ payRange: null }), countedAt: ago(1) })];
    expect(compareRowsShown(cols, [{ row: row("acme"), pending: false }])).not.toContain("payRange");
    expect(compareRowsShown([compareColumn({ row: row("bolt"), facts: undefined, countedAt: ago(1) })], [{ row: row("bolt"), pending: true }])).toContain("payRange");
    // A board name two systems share waits for no employer-level fact.
    expect(compareRowsShown([compareColumn({ row: row("dup", { collided: true }), facts: undefined, countedAt: ago(1) })], [{ row: row("dup", { collided: true }), pending: true }])).toEqual(["open"]);
  });
});

describe("a company the list does not carry", () => {
  it("takes its open figure from the facts reader's own count and time, only when it came from its page", () => {
    const at = ago(3);
    const f = facts({ openN: 33, openAt: at });
    expect(compareColumn({ row: row("small", { open: null }), facts: f, countedAt: ago(1), openFromFacts: true }).open).toEqual({ kind: "open", n: 33, at });
    // A list row whose figure the page withheld (a cut group) stays withheld.
    expect(compareColumn({ row: row("small", { open: null }), facts: f, countedAt: ago(1) }).open).toBeNull();
    // An undated count is not printed.
    expect(compareColumn({ row: row("small", { open: null }), facts: facts({ openN: 33, openAt: null }), countedAt: ago(1), openFromFacts: true }).open).toBeNull();
  });
});

describe("the comparison kept for the tab", () => {
  it("round-trips tokens, names and scopes, and reads garbage as nothing", () => {
    writeStoredCompare(window.sessionStorage, [row("acme", { scope: ["acme", "acme-eu"] }), row("bolt")]);
    expect(readStoredCompare(window.sessionStorage)).toEqual([
      { token: "acme", name: "Acme", scope: ["acme", "acme-eu"] },
      { token: "bolt", name: "Bolt", scope: ["bolt"] },
    ]);
    writeStoredCompare(window.sessionStorage, []);
    expect(window.sessionStorage.getItem(COMPARE_STORE_KEY)).toBeNull();
    window.sessionStorage.setItem(COMPARE_STORE_KEY, "{not json");
    expect(readStoredCompare(window.sessionStorage)).toEqual([]);
    window.sessionStorage.setItem(COMPARE_STORE_KEY, JSON.stringify([{ token: "a", name: "" }, { token: "b", name: "B" }, { token: "b", name: "B" }, 7]));
    expect(readStoredCompare(window.sessionStorage)).toEqual([{ token: "b", name: "B", scope: ["b"] }]);
  });

  it("seeds each company to the list's own row by any board in its scope, else a row counted by the facts reader", () => {
    const list = [row("acme", { scope: ["acme", "acme-eu"], name: "Acme Inc" })];
    const out = seedCompare(
      [{ token: "acme-eu", name: "Acme EU", scope: ["acme-eu"] }, { token: "small", name: "Small Co", scope: ["small"] }, { token: "acme", name: "Acme", scope: ["acme"] }, { token: "d", name: "D", scope: ["d"] }, { token: "e", name: "E", scope: ["e"] }],
      list,
      (tok) => tok === "e",
    );
    expect(out.rows.map((r) => [r.token, r.name, r.open])).toEqual([["acme", "Acme Inc", 120], ["small", "Small Co", null], ["d", "D", null]]);
    expect([...out.fromFacts]).toEqual(["small", "d"]);
  });

  it("a board past a group's cut scope is still the group's row, never a second row with one board's count (review M1)", () => {
    const cut = Array.from({ length: 12 }, (_, i) => `g${i + 1}`);
    const list = [row("g1", { scope: cut, name: "Big Group", open: null, group: true })];
    const groupOf = (tok: string) => (/^g\d+$/.test(tok) ? "g1" : null);
    const out = seedCompare([{ token: "g14", name: "Big Group", scope: ["g14"] }], list, () => false, groupOf);
    expect(out.rows.map((r) => r.token)).toEqual(["g1"]);
    expect(out.fromFacts.size).toBe(0);
  });

  it("never names a board the list does not carry by its own address (review L2)", () => {
    expect(seedCompare([{ token: "acme~wd5~Ext", name: "acme~wd5~Ext", scope: ["acme~wd5~Ext"] }], [], () => false).rows).toEqual([]);
  });
});

describe("compare from the directory's table view", () => {
  it("each company row carries the Compare toggle, pressed when chosen", () => {
    const toggle = vi.fn();
    const api: CompareApi = { has: (tok) => tok === "bolt", toggle, full: false };
    render(
      <MemoryRouter>
        <CompareContext.Provider value={api}>
          <DirectoryTable rows={[{ row: row("acme"), facts: null }, { row: row("bolt"), facts: null }]} pageSort="open" factsReady={false} />
        </CompareContext.Provider>
      </MemoryRouter>,
    );
    const btn = (tok: string) => document.querySelector(`[data-table-row="${tok}"] [data-table-cell="compare"] [data-compare-toggle="${tok}"]`) as HTMLButtonElement;
    // Its own column, so the row header stays the company's name alone (review L3).
    expect(document.querySelector('[data-table-col="compare"]')!.textContent).toBe("Compare");
    expect(document.querySelector('[data-table-row="acme"] th [data-compare-toggle]')).toBeNull();
    expect(btn("acme").getAttribute("aria-pressed")).toBe("false");
    expect(btn("bolt").getAttribute("aria-pressed")).toBe("true");
    expect(btn("acme").getAttribute("aria-label")).toBe("Compare Acme");
    fireEvent.click(btn("acme"));
    expect(toggle).toHaveBeenCalledWith(expect.objectContaining({ token: "acme" }));
  });
});

const input = (o: Partial<LanderInput> = {}): LanderInput => ({
  token: "stripe", storedName: "Stripe", bakedName: null, cachedName: null,
  listTotal: 137, listFloor: false, feedTotal: 137, feedFloor: false, feedAsOf: null,
  boardReadAt: ago(1), source: "greenhouse", agency: false, collision: null, isUsajobs: false,
  loading: false, error: false, budgetRefusal: false, gated: { verdict: "closes", withheld: null },
  verdict: "positive", growth: "grew", layoffRows: 0, visitorFilters: [], ...o,
});

describe("an employer's own page", () => {
  it("links to the comparison with this company in it, named for a screen reader", () => {
    render(<MemoryRouter><CompanyHeader model={buildLanderModel(input())} token="stripe" system="Greenhouse" boardReadAt={ago(1)} onWatch={() => {}} /></MemoryRouter>);
    const link = screen.getByRole("link", { name: "Compare Stripe with other companies" });
    expect(link.getAttribute("href")).toBe(compareHref("stripe", "Stripe"));
    expect(link.getAttribute("href")).toBe("/companies?compare=stripe&name=Stripe");
  });

  it("offers no comparison on a zero page", () => {
    const m = buildLanderModel(input({ listTotal: 0, feedTotal: 0 }));
    expect(m.variant).toBe("zero");
    render(<MemoryRouter><CompanyHeader model={m} token="stripe" system="Greenhouse" boardReadAt={ago(1)} onWatch={() => {}} /></MemoryRouter>);
    expect(document.querySelector("[data-company-compare]")).toBeNull();
  });

  it("the rail's settling place shows a skeleton and one line for a screen reader", () => {
    const m = buildLanderModel(input());
    render(
      <MemoryRouter>
        <div data-company-rail="settling">
          <CompanyLanderRail model={m} token="stripe" record={null} layoffRows={[]} profile={{ intel: { intel: null, loading: true, readAt: null }, perks: null, financials: null, lca: null, similar: [] }} />
        </div>
      </MemoryRouter>,
    );
    const sk = document.querySelector("[data-company-rail-skeleton]")!;
    expect(sk).not.toBeNull();
    expect(sk.textContent).toBe("Loading what we know about this employer");
    expect(sk.className).toContain("[[data-company-rail=settling]_&]:block");
    expect(sk.className.split(" ")).toContain("hidden");
  });
});

describe("/companies?compare=", () => {
  const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
  let where = "";
  function Probe() { where = useLocation().search; return null; }
  const fact = (tok: string, extra: Record<string, unknown>) => ({
    company_token: tok, company: tok, field_open_n: null, read_n: 40, remote_n: 10, hybrid_n: 5, onsite_n: 20, pay_n: 30,
    agency: false, top_category: "engineering", top_category_n: 25, countries: [{ country: "US", n: 30 }], read_at: minsAgo(1),
    fields: [{ category: "engineering", n: 25 }], open_n: null, open_at: null, ...extra,
  });

  it("adds the company from its own page, asks its facts and its count, keeps the tab's comparison, and drops the parameter", async () => {
    window.sessionStorage.setItem(COMPARE_STORE_KEY, JSON.stringify([{ token: "acme", name: "Acme", scope: ["acme"] }]));
    rpc.mockImplementation(async (fn: string, args?: Record<string, unknown>) => {
      if (fn === "get_company_directory_facts") {
        const asked = (args?.p_tokens as string[]) ?? [];
        const open = (args?.p_open_for as string[] | null) ?? [];
        return { data: asked.map((t) => fact(t, t === "smallco" && open.includes("smallco") ? { open_n: 33, open_at: minsAgo(4) } : {})) };
      }
      return { data: [] };
    });
    invoke.mockResolvedValue({ data: { companies: [{ token: "acme", name: "Acme", open: 120 }], companiesOpenCount: 1, refreshedAt: minsAgo(20) }, error: null });
    render(<MemoryRouter initialEntries={["/companies?compare=smallco&name=Small%20Co"]}><Companies /><Probe /></MemoryRouter>);
    await waitFor(() => expect(document.querySelector('[data-compare-chip="smallco"]')).not.toBeNull(), SLOW);
    expect(document.querySelector('[data-compare-chip="acme"]')).not.toBeNull();
    expect(document.querySelector("[data-compare-said]")!.textContent).toBe("Small Co added to the comparison");
    await waitFor(() => expect(where).toBe(""), SLOW);
    const factsCalls = rpc.mock.calls.filter(([fn]) => fn === "get_company_directory_facts");
    expect(factsCalls.some(([, a]) => ((a as { p_tokens: string[] }).p_tokens).includes("smallco") && ((a as { p_open_for: string[] | null }).p_open_for ?? []).includes("smallco"))).toBe(true);
    expect(readStoredCompare(window.sessionStorage).map((x) => x.token)).toEqual(["acme", "smallco"]);
    await openDialog();
    await waitFor(() => expect(cellOf("open", 1).textContent).toMatch(/^33/), SLOW);
  });
});
