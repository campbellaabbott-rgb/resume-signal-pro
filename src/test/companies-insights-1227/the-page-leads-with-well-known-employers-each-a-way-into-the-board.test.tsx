// @vitest-environment jsdom
/**
 * /COMPANIES LEADS WITH WELL-KNOWN EMPLOYERS, EACH A WAY INTO THE BOARD
 * (feat/1227-companies-insights, owner direction 2026-12-27).
 *
 * Rendered from fixtures: the search box comes first, then the editorial
 * tiles in the list's order (tier 1 first), each with "See N open roles"
 * into /jobs scoped to that employer and field chips scoped to employer AND
 * field, every link tagged for the click counter. A tile's count comes from
 * the list's own count when the list carries the employer, else from the
 * facts reader's facet count with its own date; an entry counted 0, or that
 * no reader can count, is skipped. The tiles leave the directory below them,
 * and a search finds a tile the list does not carry.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";

const invoke = vi.fn();
const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    rpc: (...a: unknown[]) => rpc(...a),
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));
// A small editorial list, so the fixture decides every tile.
vi.mock("@/components/companies/well-known", () => ({
  WELL_KNOWN: [
    { name: "NVIDIA", tier: 1, tokens: ["nvidia"] },
    { name: "OpenAI", tier: 1, tokens: ["openai"] },
    { name: "Ghost Corp", tier: 1, tokens: ["ghost"] },
    { name: "Unread Co", tier: 1, tokens: ["unread"] },
    { name: "Stripe", tier: 2, tokens: ["stripe"] },
  ],
}));

import Companies from "@/pages/Companies";

const SLOW = { timeout: 4000 } as const;
const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const REPLY = {
  companies: [
    { token: "nvidia", name: "NVIDIA", open: 717 },
    { token: "acme", name: "Acme", open: 120 },
  ],
  companiesOpenCount: 2,
  refreshedAt: minsAgo(20),
};
const fact = (tok: string, extra: Record<string, unknown>) => ({
  company_token: tok, company: tok, field_open_n: null, read_n: 40, remote_n: 10, hybrid_n: 5, onsite_n: 20, pay_n: 30,
  agency: false, top_category: "engineering", top_category_n: 25, countries: [{ country: "US", n: 30 }], read_at: minsAgo(1),
  fields: [{ category: "engineering", n: 25 }, { category: "data_ai", n: 10 }, { category: "sales", n: 2 }],
  open_n: null, open_at: null, ...extra,
});
const FACTS: Record<string, unknown> = {
  nvidia: fact("nvidia", { open_n: 717, open_at: minsAgo(20) }),
  openai: fact("openai", { open_n: 229, open_at: minsAgo(30) }),
  ghost: fact("ghost", { open_n: 0, open_at: minsAgo(20), read_n: 0 }),
  stripe: fact("stripe", { open_n: 143, open_at: minsAgo(20), remote_n: 30 }),
  acme: fact("acme", {}),
  // unread: no row at all.
};

function mount() {
  rpc.mockImplementation(async (fn: string, args?: Record<string, unknown>) => {
    if (fn === "get_company_directory_facts") return { data: ((args?.p_tokens as string[]) ?? []).map((t) => FACTS[t]).filter(Boolean) };
    if (fn === "get_company_growth") return { data: [] };
    return { data: [] };
  });
  invoke.mockResolvedValue({ data: REPLY, error: null });
  return render(<MemoryRouter><Companies /></MemoryRouter>);
}
const tile = (tok: string) => document.querySelector(`[data-known-tile="${tok}"]`) as HTMLElement | null;
const tiles = () => Array.from(document.querySelectorAll("[data-known-tile]")).map((e) => e.getAttribute("data-known-tile"));

beforeEach(() => { invoke.mockReset(); rpc.mockReset(); clearBoardBudgetRefusal(); });
afterEach(() => { cleanup(); clearBoardBudgetRefusal(); });

describe("the top of the page", () => {
  it("the search comes before the tiles, and the section names no partnership", async () => {
    mount();
    await waitFor(() => expect(tile("openai")).not.toBeNull(), SLOW);
    const search = document.querySelector("[data-directory-search]")!;
    const known = document.querySelector("[data-directory-known]")!;
    expect(search.compareDocumentPosition(known) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Well-known employers hiring now" })).toBeTruthy();
    expect(screen.getByLabelText("Search a company")).toBeTruthy();
  });

  it("tiles keep the editorial order, skip a 0 and an employer nothing counted", async () => {
    mount();
    await waitFor(() => expect(tile("stripe")).not.toBeNull(), SLOW);
    expect(tiles()).toEqual(["nvidia", "openai", "stripe"]);
    expect(document.querySelector("[data-known-loading]")).toBeNull();
  });
});

describe("a tile is a way into the board", () => {
  it("prints the list's own count where the list carries the employer, else the facet count with its date", async () => {
    mount();
    await waitFor(() => expect(tile("openai")?.querySelector("[data-directory-roles]") ?? null).not.toBeNull(), SLOW);
    expect(tile("nvidia")!.querySelector("[data-directory-roles]")?.textContent).toBe("See 717 open roles");
    const o = tile("openai")!;
    expect(o.querySelector("[data-directory-roles]")?.textContent).toBe("See 229 open roles");
    expect(o.textContent).toMatch(/Counted .+ ago/);
  });

  it("links into /jobs scoped to the employer, chips to employer and field, every link tagged", async () => {
    mount();
    await waitFor(() => expect(tile("openai")?.querySelector("[data-directory-chip]") ?? null).not.toBeNull(), SLOW);
    const o = tile("openai")!;
    const roles = o.querySelector("[data-directory-roles]")!;
    expect(roles.getAttribute("href")).toBe("/jobs?company=openai");
    expect(roles.getAttribute("data-company-click")).toBe("openai");
    expect(roles.getAttribute("data-company-click-kind")).toBe("roles");
    expect(roles.getAttribute("data-company-click-section")).toBe("known");
    const chips = Array.from(o.querySelectorAll("[data-directory-chip]"));
    // Two chips on a tile; the field never 'other'.
    expect(chips.map((c) => c.textContent)).toEqual(["Engineering & IT", "Data & AI"]);
    expect(chips[0].getAttribute("href")).toBe("/jobs?company=openai&category=engineering");
    expect(chips[0].getAttribute("aria-label")).toBe("Search Engineering & IT roles at OpenAI");
    expect(chips[0].getAttribute("data-company-click-kind")).toBe("field");
    expect(o.querySelector("[data-known-hook]")?.textContent).toBe("Mostly Engineering & IT · 25% remote · pay stated on most roles");
  });
});

describe("below the tiles", () => {
  it("the directory leaves out the employers the tiles stand for", async () => {
    mount();
    await waitFor(() => expect(document.querySelector('[data-directory-card="acme"]')).not.toBeNull(), SLOW);
    expect(document.querySelector('[data-directory-card="nvidia"]')).toBeNull();
    const acme = document.querySelector('[data-directory-card="acme"] [data-directory-roles]')!;
    expect(acme.getAttribute("data-company-click-section")).toBe("all");
  });

  it("insight lists rank the employers read so far, each line a link into the board", async () => {
    mount();
    await waitFor(() => expect(document.querySelector('[data-directory-insight="remote"]')).not.toBeNull(), SLOW);
    const remote = document.querySelector('[data-directory-insight="remote"]')!;
    const names = Array.from(remote.querySelectorAll("a")).map((a) => a.textContent);
    expect(names[0]).toBe("Stripe");
    expect(remote.querySelector("a")!.getAttribute("href")).toBe("/jobs?company=stripe");
    expect(remote.querySelector("a")!.getAttribute("data-company-click-section")).toBe("insight");
    expect(document.querySelector("[data-directory-insights-basis]")?.textContent).toBe("Among the employers read so far, each share from at least 20 of its newest dated open roles.");
  });

  it("a search finds a tile's employer the list does not carry, and hides the tiles", async () => {
    mount();
    await waitFor(() => expect(tile("stripe")).not.toBeNull(), SLOW);
    fireEvent.change(screen.getByLabelText("Search a company"), { target: { value: "strip" } });
    await waitFor(() => expect(document.querySelector('[data-directory-card="stripe"]')).not.toBeNull(), SLOW);
    expect(document.querySelector("[data-directory-known]")).toBeNull();
    expect(document.querySelector('[data-directory-card="acme"]')).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Companies matching “strip”" })).toBeTruthy();
    expect(document.querySelector('[data-directory-card="stripe"] [data-directory-roles]')?.textContent).toBe("See 143 open roles");
  });
});
