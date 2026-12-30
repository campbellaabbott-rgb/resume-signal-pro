// @vitest-environment jsdom
/**
 * THE DIRECTORY TABLE COMPARES WHAT EACH READER ANSWERED
 * (src/components/companies/DirectoryTable.tsx).
 *
 * One row per company: open roles (a link into its roles on the board), the
 * remote share and the share stating pay among its newest dated open roles
 * (only from TILE_MIN_READ roles read), and how many were posted in the last
 * week ("N+" when every role read was). Each header is a button that sorts,
 * with aria-sort saying the order; a figure nobody answered prints a dash
 * and sorts last either way.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { DirectoryTable, type TableRow } from "@/components/companies/DirectoryTable";
import type { BoardFacts, DirectoryRow, DirectorySort } from "@/components/companies/directory-model";

afterEach(cleanup);

const row = (token: string, name: string, open: number | null): DirectoryRow => ({ token, name, scope: [token], open, group: false, collided: false } as DirectoryRow);
const facts = (read: number, remote: number, pay: number, week: number | null, capped = false): BoardFacts =>
  ({ read, remote, hybrid: 0, onsite: 0, pay, posted7d: week, posted7dCapped: capped } as unknown as BoardFacts);

const ROWS: TableRow[] = [
  { row: row("acme", "Acme", 500), facts: facts(40, 10, 30, 6) },
  { row: row("bolt", "Bolt", 120), facts: facts(400, 300, 40, 400, true) },
  { row: row("cora", "Cora", 900), facts: facts(5, 5, 5, 2) },
  { row: row("dune", "Dune", null), facts: null },
];

// The page's Sort is "growth" here, a column the table does not have, so no header starts sorted.
const mount = (o: { pageSort?: DirectorySort; factsReady?: boolean } = {}) =>
  render(<MemoryRouter><DirectoryTable rows={ROWS} pageSort={o.pageSort ?? "growth"} factsReady={o.factsReady ?? true} /></MemoryRouter>);
const order = () => Array.from(document.querySelectorAll("[data-table-row]")).map((r) => r.getAttribute("data-table-row"));
const cell = (tok: string, col: string) => document.querySelector(`[data-table-row="${tok}"] [data-table-cell="${col}"]`)!.textContent;
const header = (col: string) => document.querySelector(`[data-table-col="${col}"]`)!;

describe("the directory table", () => {
  it("names its columns and keeps the page's order until a column is pressed", () => {
    mount();
    expect(Array.from(document.querySelectorAll("thead th")).map((th) => th.querySelector("button")!.childNodes[0].textContent))
      .toEqual(["Company", "Open roles", "Remote", "Pay stated", "New in 7 days"]);
    expect(order()).toEqual(["acme", "bolt", "cora", "dune"]);
    for (const c of ["name", "open", "remote", "pay", "week"]) expect(header(c).getAttribute("aria-sort")).toBe("none");
    const region = document.querySelector("[data-directory-table]")!;
    expect(region.getAttribute("role")).toBe("region");
    expect(region.getAttribute("tabindex")).toBe("0");
  });

  it("prints each share only from enough roles read, the week floor when capped, and a dash for no answer", () => {
    mount();
    expect(cell("acme", "remote")).toBe("25%");
    expect(cell("acme", "pay")).toBe("75%");
    expect(cell("acme", "week")).toBe("6");
    expect(cell("bolt", "week")).toBe("400+");
    // Five roles read: too few for a share.
    expect(cell("cora", "remote")).toBe("—");
    expect(cell("dune", "open")).toBe("—");
    const link = document.querySelector('[data-table-row="acme"] [data-table-cell="open"] a')!;
    expect(link.getAttribute("href")).toBe("/jobs?company=acme");
    expect(link.getAttribute("aria-label")).toBe("See 500 open roles at Acme");
  });

  it("sorts by a pressed column, again to reverse, unanswered last either way", () => {
    mount();
    fireEvent.click(header("open").querySelector("button")!);
    expect(order()).toEqual(["cora", "acme", "bolt", "dune"]);
    expect(header("open").getAttribute("aria-sort")).toBe("descending");
    fireEvent.click(header("open").querySelector("button")!);
    expect(order()).toEqual(["bolt", "acme", "cora", "dune"]);
    expect(header("open").getAttribute("aria-sort")).toBe("ascending");
    fireEvent.click(header("remote").querySelector("button")!);
    expect(order()).toEqual(["bolt", "acme", "cora", "dune"]);
    expect(header("open").getAttribute("aria-sort")).toBe("none");
    fireEvent.click(header("name").querySelector("button")!);
    expect(order()).toEqual(["acme", "bolt", "cora", "dune"]);
    expect(header("name").getAttribute("aria-sort")).toBe("ascending");
  });

  it("every sort control is a native button with a name, so a keyboard reaches and works it", () => {
    mount();
    const buttons = Array.from(document.querySelectorAll("thead button"));
    expect(buttons).toHaveLength(5);
    for (const b of buttons) {
      expect(b.getAttribute("type")).toBe("button");
      expect(b.textContent).toMatch(/Sort by /);
    }
  });

  it("without facts it leaves out the share and week columns instead of printing three columns of dashes", () => {
    mount({ factsReady: false });
    expect(Array.from(document.querySelectorAll("thead th")).map((th) => th.getAttribute("data-table-col"))).toEqual(["name", "open"]);
    expect(document.querySelector("[data-table-cell=\"remote\"]")).toBeNull();
  });

  it("names the page's own sort on its column, and a column sort gives way when the page's Sort changes", () => {
    const { rerender } = mount({ pageSort: "open" });
    expect(header("open").getAttribute("aria-sort")).toBe("descending");
    fireEvent.click(header("name").querySelector("button")!);
    expect(header("name").getAttribute("aria-sort")).toBe("ascending");
    expect(header("open").getAttribute("aria-sort")).toBe("none");
    rerender(<MemoryRouter><DirectoryTable rows={ROWS} pageSort="name" factsReady /></MemoryRouter>);
    // Back to the page's order (the rows as handed in) and the page's column.
    expect(order()).toEqual(["acme", "bolt", "cora", "dune"]);
    expect(header("name").getAttribute("aria-sort")).toBe("ascending");
    fireEvent.click(header("open").querySelector("button")!);
    expect(order()).toEqual(["cora", "acme", "bolt", "dune"]);
    rerender(<MemoryRouter><DirectoryTable rows={ROWS.slice(0, 3)} pageSort="name" factsReady /></MemoryRouter>);
    expect(order()).toEqual(["acme", "bolt", "cora"]);
  });
});
