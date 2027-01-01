// @vitest-environment jsdom
/**
 * EARLY-CAREER ROLES ARE OUR READING, AND ZERO SAYS NOTHING
 * (/companies round 8, feat/1230-companies-r8).
 *
 * get_company_directory_facts now answers entry_n: of the board's newest
 * dated open roles read, how many the board's experience classifier put in
 * the 'entry' band. The page:
 *   - reads it leniently (missing, malformed, or larger than the roles read
 *     is no count, never 0), and sums it over a group only when every board
 *     answered;
 *   - prints "Early-career: K of its N newest roles" only for K > 0 over at
 *     least TILE_MIN_READ roles, with its basis (our reading, can undercount)
 *     and a link to the same board's roles in the entry band;
 *   - offers the "Have early-career roles" filter, the early-career sort and
 *     the table column only once some board answered the count;
 *   - prints nothing for it while loading, when the reader failed, or for a
 *     board name two hiring systems share.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(async () => ({ data: [], error: null })) } }));

import {
  NO_FILTERS, TILE_MIN_READ, hasEntryRoles, readFactsRow, rolesHref, rowMatches, sortRows, sumFacts,
  type BoardFacts, type DirectoryRow, type RowView,
} from "@/components/companies/directory-model";
import { TileInsights } from "@/components/companies/TileInsights";
import { CompanyCard } from "@/components/companies/CompanyCard";
import { DirectoryControls } from "@/components/companies/DirectoryControls";
import { DirectoryTable } from "@/components/companies/DirectoryTable";

afterEach(() => cleanup());

const NOW = new Date(Date.now() - 60_000).toISOString();
const raw = (o: Record<string, unknown> = {}) => ({
  company_token: "acme", company: "Acme", field_open_n: null, read_n: 40, remote_n: 4, hybrid_n: 0, onsite_n: 30, pay_n: 10,
  agency: false, top_category: "engineering", top_category_n: 30, countries: [{ country: "US", n: 40 }], read_at: NOW, entry_n: 6, ...o,
});
const facts = (o: Record<string, unknown> = {}): BoardFacts => readFactsRow(raw(o))!;
const row = (o: Partial<DirectoryRow> = {}): DirectoryRow => ({ token: "acme", name: "Acme", scope: ["acme"], open: 40, group: false, collided: false, openAt: NOW, ...o } as DirectoryRow);
const view = (token: string, f: BoardFacts | null, o: Partial<DirectoryRow> = {}): RowView => ({ row: row({ token, name: token, scope: [token], ...o }), facts: f, growth: null });

describe("reading the count", () => {
  it("keeps a count the reader answered", () => {
    expect(facts().entry).toBe(6);
    expect(facts({ entry_n: 0 }).entry).toBe(0);
  });

  it("a missing, malformed or impossible count is no count, never 0", () => {
    expect(facts({ entry_n: undefined }).entry).toBeNull();
    expect(facts({ entry_n: "six" }).entry).toBeNull();
    expect(facts({ entry_n: -1 }).entry).toBeNull();
    expect(facts({ entry_n: 41 }).entry).toBeNull();
    expect(facts({ read_n: 0, entry_n: 0 }).entry).toBeNull();
  });

  it("a group sums it only when every board with roles read answered", () => {
    expect(sumFacts([facts({ company_token: "a", entry_n: 2 }), facts({ company_token: "b", entry_n: 5 })])!.entry).toBe(7);
    expect(sumFacts([facts({ company_token: "a", entry_n: 2 }), facts({ company_token: "b", entry_n: undefined })])!.entry).toBeNull();
    expect(sumFacts([facts({ company_token: "a", entry_n: 2 }), facts({ company_token: "b", read_n: 0 })])!.entry).toBe(2);
  });

  it("hasEntryRoles needs K > 0 over at least TILE_MIN_READ roles read", () => {
    expect(hasEntryRoles(facts())).toBe(true);
    expect(hasEntryRoles(facts({ entry_n: 0 }))).toBe(false);
    expect(hasEntryRoles(facts({ read_n: TILE_MIN_READ - 1, entry_n: 3 }))).toBe(false);
    expect(hasEntryRoles(facts({ entry_n: undefined }))).toBe(false);
    expect(hasEntryRoles(null)).toBe(false);
  });

  it("the link is the board's own experience filter, the band the reader counts", () => {
    expect(rolesHref(["a", "b"], { experience: "entry" })).toBe("/jobs?company=a%2Cb&experience=entry");
    expect(rolesHref(["a"])).toBe("/jobs?company=a");
  });
});

describe("the filter and the sort", () => {
  const some = view("some", facts({ entry_n: 4 }));
  const most = view("most", facts({ entry_n: 20 }));
  const none = view("none", facts({ entry_n: 0 }));
  const thin = view("thin", facts({ read_n: 5, entry_n: 5 }));
  const unknown = view("unknown", facts({ entry_n: undefined }));
  const unread = view("unread", null);
  const collided = view("collided", facts({ entry_n: 30 }), { collided: true });
  const all = [some, none, thin, unknown, unread, collided, most];

  it("keeps only companies with early-career roles read over enough roles", () => {
    expect(all.filter((v) => rowMatches(v, { ...NO_FILTERS, entry: true })).map((v) => v.row.token)).toEqual(["some", "most"]);
  });

  it("sorts by the share, and every row it cannot answer sinks in list order", () => {
    expect(sortRows(all, "entry").map((v) => v.row.token)).toEqual(["most", "some", "none", "thin", "unknown", "unread", "collided"]);
  });
});

describe("the tile line", () => {
  const link = { href: rolesHref(["acme"], { experience: "entry" }), company: "Acme", attrs: { "data-company-click": "acme" } };
  const line = () => document.querySelector('[data-tile-line="entry"]');

  it("says K of N, with its basis and a link to those roles", () => {
    render(<MemoryRouter><TileInsights facts={facts()} entryLink={link} /></MemoryRouter>);
    const btn = line()!.querySelector("button")!;
    expect(btn.textContent).toBe("Early-career: 6 of its 40 newest roles");
    const basis = document.getElementById(btn.getAttribute("aria-describedby") ?? "")?.textContent ?? "";
    expect(basis).toMatch(/^Roles we read as early-career among its 40 newest dated open roles, read /);
    expect(basis).toContain("at most 2 years");
    expect(basis).toContain("Our classification; a role that says none of these is not counted");
    expect(basis).toContain("or the level the employer's hiring system gives");
    expect(basis).toContain("can be more than counted here");
    const a = line()!.querySelector("a[data-tile-entry-link]")!;
    expect(a.getAttribute("href")).toBe("/jobs?company=acme&experience=entry");
    expect(a.getAttribute("aria-label")).toBeNull();
    expect(a.textContent).toBe("See them (early-career roles at Acme)");
    expect(a.className).toContain("coarse:min-h-11");
    expect(a.getAttribute("data-company-click")).toBe("acme");
  });

  it("without a link it is the line alone", () => {
    render(<MemoryRouter><TileInsights facts={facts()} /></MemoryRouter>);
    expect(line()?.querySelector("button")?.textContent).toBe("Early-career: 6 of its 40 newest roles");
    expect(document.querySelector("[data-tile-entry-link]")).toBeNull();
  });

  it.each([
    ["zero", { entry_n: 0 }],
    ["a missing count", { entry_n: undefined }],
    ["too few roles read", { read_n: 9, entry_n: 3, remote_n: 1, onsite_n: 5, pay_n: 2 }],
  ])("prints nothing for %s", (_, o) => {
    render(<MemoryRouter><TileInsights facts={facts(o)} entryLink={link} /></MemoryRouter>);
    expect(line()).toBeNull();
    expect(document.body.textContent).not.toMatch(/early-career/i);
  });
});

describe("a card's states", () => {
  it("loading: a skeleton, no early-career line", () => {
    render(<MemoryRouter><CompanyCard row={row()} facts={undefined} growth={null} layoff={null} /></MemoryRouter>);
    expect(document.querySelector("[data-directory-facts-loading]")).not.toBeNull();
    expect(document.querySelector('[data-tile-line="entry"]')).toBeNull();
  });

  it("the reader failed: nothing about it", () => {
    render(<MemoryRouter><CompanyCard row={row()} facts={undefined} factsUnavailable growth={null} layoff={null} /></MemoryRouter>);
    expect(document.querySelector("[data-directory-facts-loading]")).toBeNull();
    expect(document.body.textContent).not.toMatch(/early-career/i);
  });

  it("answered: the line links to the card's whole scope in the entry band", () => {
    render(<MemoryRouter><CompanyCard row={row({ scope: ["acme", "acme-eu"], group: true })} facts={facts()} growth={null} layoff={null} /></MemoryRouter>);
    expect(document.querySelector("[data-tile-entry-link]")?.getAttribute("href")).toBe("/jobs?company=acme%2Cacme-eu&experience=entry");
  });

  it("a board name two hiring systems share: nothing", () => {
    render(<MemoryRouter><CompanyCard row={row({ collided: true })} facts={facts()} growth={null} layoff={null} /></MemoryRouter>);
    expect(document.querySelector('[data-tile-line="entry"]')).toBeNull();
  });
});

describe("the controls and the table", () => {
  const controls = (entryReady: boolean, onFilters = vi.fn()) => render(
    <DirectoryControls filters={NO_FILTERS} onFilters={onFilters} field="" onField={() => {}} sort="open" onSort={() => {}} countries={[]} factsReady growthReady={false} entryReady={entryReady} />,
  );

  it("offer neither the filter nor the sort until a board answered the count", () => {
    controls(false);
    expect(document.body.textContent).not.toMatch(/early-career/i);
    expect(document.querySelector('option[value="entry"]')).toBeNull();
  });

  it("then offer both, and the filter toggles", () => {
    const onFilters = vi.fn();
    controls(true, onFilters);
    expect(document.querySelector('option[value="entry"]')?.textContent).toBe("Largest early-career share");
    const box = [...document.querySelectorAll("label")].find((l) => l.textContent === "Have early-career roles")!.querySelector("input")!;
    fireEvent.click(box);
    expect(onFilters).toHaveBeenCalledWith({ ...NO_FILTERS, entry: true });
  });

  it("the table's column is a share, a dash for zero or no answer, and absent until answered", () => {
    const rows = [
      { row: row({ token: "a", name: "A" }), facts: facts({ company_token: "a", entry_n: 10 }) },
      { row: row({ token: "b", name: "B" }), facts: facts({ company_token: "b", entry_n: 0 }) },
      { row: row({ token: "c", name: "C" }), facts: facts({ company_token: "c", entry_n: undefined }) },
    ];
    const { unmount } = render(<MemoryRouter><DirectoryTable rows={rows} pageSort="entry" factsReady entryReady /></MemoryRouter>);
    const cell = (t: string) => document.querySelector(`[data-table-row="${t}"] [data-table-cell="entry"]`)?.textContent;
    expect(cell("a")).toBe("25%");
    expect(cell("b")).toBe("—");
    expect(cell("c")).toBe("—");
    expect(document.querySelector('[data-table-col="entry"]')?.getAttribute("aria-sort")).toBe("descending");
    unmount();
    render(<MemoryRouter><DirectoryTable rows={rows} pageSort="open" factsReady /></MemoryRouter>);
    expect(document.querySelector('[data-table-col="entry"]')).toBeNull();
  });
});
