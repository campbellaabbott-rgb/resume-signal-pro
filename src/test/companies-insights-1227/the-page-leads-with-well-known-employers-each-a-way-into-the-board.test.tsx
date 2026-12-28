// @vitest-environment jsdom
/**
 * /COMPANIES LEADS WITH WELL-KNOWN EMPLOYERS, EACH A WAY INTO THE BOARD
 * (feat/1227-companies-insights, owner direction 2026-12-27).
 *
 * Rendered from fixtures: the search box comes first, then the editorial
 * tiles in the list's order (tier 1 first), each with its open roles as a big figure and a "See open roles"
 * into /jobs scoped to that employer and field chips scoped to employer AND
 * field, every link tagged for the click counter. A tile's count comes from
 * the list's own count when the list carries the employer, else from the
 * facts reader's open count (asked only for those tiles) with its own date; an entry counted 0, or that
 * no reader can count, is skipped. The tiles leave the directory below them,
 * and a search finds a tile the list does not carry.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { clearBoardBudgetRefusal } from "@/lib/board-budget";
import { resetDirectoryReaders } from "@/components/companies/use-directory-facts";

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
  KNOWN_CATEGORIES: ["ai", "tech", "finance", "health", "retail", "consumer", "industry", "government"],
  WELL_KNOWN: [
    { name: "NVIDIA", category: "tech", tier: 1, tokens: ["nvidia"] },
    { name: "OpenAI", category: "ai", tier: 1, tokens: ["openai"] },
    { name: "Ghost Corp", category: "tech", tier: 1, tokens: ["ghost"] },
    { name: "Unread Co", category: "tech", tier: 1, tokens: ["unread"] },
    { name: "Stripe", category: "finance", tier: 2, tokens: ["stripe"] },
    // Ten more, so the twelve tile slots fill and two entries are spares:
    // E9 is promoted into the slot Ghost and Unread left (and the list
    // carries it), E10 stays a spare (and the list carries it too).
    ...Array.from({ length: 10 }, (_, i) => ({ name: `E${i + 1}`, category: "health", tier: 2, tokens: [`e${i + 1}`] })),
  ],
}));

import Companies from "@/pages/Companies";

const SLOW = { timeout: 4000 } as const;
const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const REPLY = {
  companies: [
    { token: "nvidia", name: "NVIDIA", open: 717 },
    { token: "acme", name: "Acme", open: 120 },
    { token: "e9", name: "E9", open: 50 },
    { token: "e10", name: "E10", open: 40 },
  ],
  companiesOpenCount: 4,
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
  openai: fact("openai", {
    open_n: 229, open_at: minsAgo(30),
    places: [{ place: "San Francisco, CA", n: 20 }, { place: "New York, NY", n: 8 }, { place: "London", n: 3 }],
    newest_at: minsAgo(120), posted_7d_n: 6, posted_7d_capped: false,
    pay_currency: "USD", pay_range_n: 12, pay_mid_min: 190000, pay_mid_max: 310000,
  }),
  ghost: fact("ghost", { open_n: 0, open_at: minsAgo(20), read_n: 0 }),
  stripe: fact("stripe", { open_n: 143, open_at: minsAgo(20), remote_n: 30 }),
  acme: fact("acme", {}),
  ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`e${i + 1}`, fact(`e${i + 1}`, { open_n: 10 + i, open_at: minsAgo(20) })])),
  // unread: no row at all.
};

// The lifecycle reader's live counts, for a board the facts reader could not count.
const HEALTH: Record<string, number> = { openai: 228, stripe: 142 };

function mount(opts: { failOnce?: string; failAlways?: string; factsMissing?: boolean } = {}) {
  let failed = false;
  rpc.mockImplementation(async (fn: string, args?: Record<string, unknown>) => {
    if (fn === "get_company_directory_facts") {
      const asked = (args?.p_tokens as string[]) ?? [];
      if (opts.factsMissing) return { data: null, error: { code: "PGRST202", message: "not found" } };
      if (opts.failOnce && !failed && asked.includes(opts.failOnce)) { failed = true; return { data: null, error: { code: "57014", message: "timeout" } }; }
      if (opts.failAlways && asked.includes(opts.failAlways)) return { data: null, error: { code: "57014", message: "timeout" } };
      return { data: asked.map((t) => FACTS[t]).filter(Boolean) };
    }
    if (fn === "get_company_growth") return { data: [] };
    if (fn === "get_company_hiring_health") return { data: ((args?.p_tokens as string[]) ?? []).filter((t) => HEALTH[t] !== undefined).map((t) => ({ company_token: t, open_roles: HEALTH[t] })) };
    return { data: [] };
  });
  invoke.mockResolvedValue({ data: REPLY, error: null });
  return render(<MemoryRouter><Companies /></MemoryRouter>);
}
const tile = (tok: string) => document.querySelector(`[data-known-tile="${tok}"]`) as HTMLElement | null;
const tiles = () => Array.from(document.querySelectorAll("[data-known-tile]")).map((e) => e.getAttribute("data-known-tile"));

beforeEach(() => { invoke.mockReset(); rpc.mockReset(); clearBoardBudgetRefusal(); resetDirectoryReaders(); });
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
    await waitFor(() => expect(tile("e9")).not.toBeNull(), SLOW);
    expect(tiles()).toEqual(["nvidia", "openai", "stripe", "e1", "e2", "e3", "e4", "e5", "e6", "e7", "e8", "e9"]);
    expect(document.querySelector("[data-known-loading]")).toBeNull();
  });
});

describe("the sector rail", () => {
  it("narrows the tiles to one sector, says which is pressed, and All brings every tile back", async () => {
    mount();
    await waitFor(() => expect(tile("e9")).not.toBeNull(), SLOW);
    const rail = document.querySelector("[data-known-rail]")!;
    expect(rail.getAttribute("role")).toBe("group");
    expect(rail.getAttribute("aria-label")).toBe("Show well-known employers in");
    const btn = (c: string) => rail.querySelector(`[data-known-category="${c}"]`) as HTMLButtonElement;
    expect(btn("all").getAttribute("aria-pressed")).toBe("true");
    expect(btn("ai").textContent).toBe("AI");
    fireEvent.click(btn("ai"));
    await waitFor(() => expect(tiles()).toEqual(["openai"]), SLOW);
    expect(btn("ai").getAttribute("aria-pressed")).toBe("true");
    expect(btn("all").getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(btn("finance"));
    await waitFor(() => expect(tiles()).toEqual(["stripe"]), SLOW);
    fireEvent.click(btn("all"));
    await waitFor(() => expect(tiles()).toEqual(["nvidia", "openai", "stripe", "e1", "e2", "e3", "e4", "e5", "e6", "e7", "e8", "e9"]), SLOW);
  });

  it("a tile says what it hires for: its field once read, its sector before", async () => {
    mount();
    await waitFor(() => expect(tile("openai")?.querySelector("[data-known-hook]")?.textContent).toBe("Mostly Engineering & IT"), SLOW);
    cleanup(); resetDirectoryReaders();
    // No facts reader: E9 (counted by the list) says its sector instead.
    mount({ factsMissing: true });
    await waitFor(() => expect(tile("e9")?.querySelector("[data-known-hook]")?.textContent).toBe("Health"), SLOW);
  });

  it("the heading's figure is its one accent, and the count is live-dotted", async () => {
    mount();
    await waitFor(() => expect(document.querySelector("[data-directory-counted]")).not.toBeNull(), SLOW);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.querySelectorAll(".text-gradient")).toHaveLength(1);
    expect(h1.textContent).toContain(h1.querySelector(".text-gradient")!.textContent!);
    expect(document.querySelector("[data-directory-counted]")!.parentElement!.querySelector(".live-dot")).not.toBeNull();
    expect(document.querySelector("[data-directory-search-card]")!.className).toContain("surface-featured");
  });
});

describe("the directory below the tiles", () => {
  it("says what it is in one line, with how we count one tap away", async () => {
    mount();
    await waitFor(() => expect(document.querySelector("[data-directory-list-line]")).not.toBeNull(), SLOW);
    expect(document.querySelector("[data-directory-list-line] span")!.textContent).toBe("The largest boards we carry, each read from its own hiring system: mostly employers', with staffing agencies and USAJOBS labelled.");
    const how = document.querySelector("[data-directory-how]") as HTMLButtonElement;
    expect(how.textContent).toBe("How we count");
    expect(document.body.textContent).not.toContain("USAJOBS is the federal government's listing site");
    fireEvent.click(how);
    await waitFor(() => expect(document.querySelector("[data-directory-how-content]")?.textContent).toContain("USAJOBS is the federal government's listing site"), SLOW);
  });

  it("switches between cards and a table of the same companies", async () => {
    mount();
    await waitFor(() => expect(document.querySelector('[data-directory-card="acme"]')).not.toBeNull(), SLOW);
    const opt = (v: string) => document.querySelector(`[data-directory-view-option="${v}"]`) as HTMLButtonElement;
    expect(document.querySelector("[data-directory-view]")!.getAttribute("aria-label")).toBe("View");
    expect(opt("cards").getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector("[data-directory-toolbar] [data-directory-view]")).not.toBeNull();
    fireEvent.click(opt("table"));
    await waitFor(() => expect(document.querySelector("[data-directory-table]")).not.toBeNull(), SLOW);
    expect(opt("table").getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector('[data-table-row="acme"]')).not.toBeNull();
    expect(document.querySelector("[data-directory-list]")).toBeNull();
    fireEvent.click(opt("cards"));
    await waitFor(() => expect(document.querySelector('[data-directory-card="acme"]')).not.toBeNull(), SLOW);
  });

  it("a card leads with the big figure like a tile, its link quiet", async () => {
    mount();
    await waitFor(() => expect(document.querySelector('[data-directory-card="acme"] [data-directory-open]')).not.toBeNull(), SLOW);
    const c = document.querySelector('[data-directory-card="acme"]')!;
    expect(c.querySelector("[data-directory-open]")!.textContent).toBe("120 open roles");
    expect(c.querySelector("[data-directory-roles]")!.textContent).toBe("See open roles");
    expect(c.querySelector("[data-directory-roles]")!.getAttribute("aria-label")).toBe("See 120 open roles at Acme");
    expect(c.querySelector("[data-directory-roles]")!.className).not.toContain("bg-primary");
  });
});

describe("a tile is a way into the board", () => {
  it("prints the list's own count where the list carries the employer, else the reader's open count with its date", async () => {
    mount();
    await waitFor(() => expect(tile("openai")?.querySelector("[data-directory-roles]") ?? null).not.toBeNull(), SLOW);
    expect(tile("nvidia")!.querySelector("[data-known-open]")?.textContent).toBe("717 open roles");
    expect(tile("nvidia")!.querySelector("[data-directory-roles]")?.textContent).toBe("See open roles");
    const o = tile("openai")!;
    expect(o.querySelector("[data-known-open]")?.textContent).toBe("229 open roles");
    expect(o.querySelector("[data-directory-roles]")?.textContent).toBe("See open roles");
    expect(o.querySelector("[data-directory-roles]")?.getAttribute("aria-label")).toBe("See 229 open roles at OpenAI");
    expect(o.textContent).toMatch(/Counted .+ ago/);
    // The counted time sits on the roles link's own line, at the tile's foot,
    // so a tile without it keeps its figure level with its row-mates.
    // A tile the list counted carries the list's count time.
    expect(tile("nvidia")!.querySelector("[data-known-counted]")?.textContent).toBe("Counted 20 min ago");
    const counted = o.querySelector("[data-known-counted]")!;
    expect(counted.className).toContain("whitespace-nowrap");
    expect(counted.className).not.toContain("truncate");
    expect(o.querySelector("[data-directory-roles]")!.className).toContain("whitespace-nowrap");
    expect(counted.parentElement).toBe(o.querySelector("[data-directory-roles]")!.parentElement);
    expect(o.querySelector("[data-known-hook]")!.compareDocumentPosition(o.querySelector("[data-known-open]")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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
    expect(o.querySelector("[data-known-hook]")?.textContent).toBe("Mostly Engineering & IT");
  });

  it("states what its open roles say, each figure with its basis", async () => {
    mount();
    await waitFor(() => expect(tile("openai")?.querySelector("[data-tile-insights]") ?? null).not.toBeNull(), SLOW);
    const o = tile("openai")!;
    const stat = (k: string) => o.querySelector(`[data-tile-stat="${k}"]`);
    // What the figure shows is the button's text; its basis is the button's description.
    const shown = (el: Element | null) => el?.querySelector("button")?.textContent;
    expect(shown(stat("remote"))).toBe("25% remote");
    expect(shown(stat("pay"))).toBe("75% state pay");
    expect(shown(stat("week"))).toBe("6 posted in 7 days");
    const basisOf = (el: Element | null) => {
      const b = el?.querySelector("button");
      return document.getElementById(b?.getAttribute("aria-describedby") ?? "")?.textContent;
    };
    expect(basisOf(stat("remote"))).toBe("Share of its 40 newest dated open roles whose work mode is remote, read 1 min ago.");
    expect(shown(o.querySelector('[data-tile-line="places"]'))).toBe("Most roles in San Francisco, CA · New York, NY");
    expect(shown(o.querySelector('[data-tile-line="pay"]'))).toBe("Posted pay $190K–$310K a year");
    expect(basisOf(o.querySelector('[data-tile-line="pay"]'))).toBe("The median stated annual minimum and the median stated annual maximum of 12 roles stating pay in USD, among its 40 newest dated open roles, read 1 min ago. Not an offer and not a typical salary.");
    expect(shown(o.querySelector('[data-tile-line="newest"]'))).toBe("Newest role posted 2 hr ago");
  });

  it("a tile whose reader stated less prints less, never a 0", async () => {
    mount();
    await waitFor(() => expect(tile("stripe")?.querySelector("[data-tile-insights]") ?? null).not.toBeNull(), SLOW);
    const st = tile("stripe")!;
    expect(st.querySelector('[data-tile-stat="week"]')).toBeNull();
    expect(st.querySelector('[data-tile-line="pay"]')).toBeNull();
    expect(st.querySelector('[data-tile-line="newest"]')).toBeNull();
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

  it("a search waits for the typing to pause, and one letter is no search", async () => {
    mount();
    await waitFor(() => expect(tile("stripe")).not.toBeNull(), SLOW);
    const box = screen.getByLabelText("Search a company");
    fireEvent.change(box, { target: { value: "s" } });
    await new Promise((r) => setTimeout(r, 400));
    expect(tile("stripe")).not.toBeNull();
    expect(screen.queryByRole("heading", { level: 2, name: /Companies matching/ })).toBeNull();
    fireEvent.change(box, { target: { value: "st" } });
    // Not yet: the page hears the query only after the pause.
    expect(screen.queryByRole("heading", { level: 2, name: /Companies matching/ })).toBeNull();
    await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: "Companies matching “st”" })).toBeTruthy(), SLOW);
  });

  it("a search finds a tile's employer the list does not carry, and hides the tiles", async () => {
    mount();
    await waitFor(() => expect(tile("stripe")).not.toBeNull(), SLOW);
    fireEvent.change(screen.getByLabelText("Search a company"), { target: { value: "strip" } });
    await waitFor(() => expect(document.querySelector('[data-directory-card="stripe"]')).not.toBeNull(), SLOW);
    expect(document.querySelector("[data-directory-known]")).toBeNull();
    expect(document.querySelector('[data-directory-card="acme"]')).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Companies matching “strip”" })).toBeTruthy();
    expect(document.querySelector('[data-directory-card="stripe"] [data-directory-open]')?.textContent).toBe("143 open roles");
  });
});

describe("where a tile leads", () => {
  it("the name (stretched over the whole tile) opens the company page at the board's own token; the button opens its roles", async () => {
    mount();
    await waitFor(() => expect(tile("openai")).not.toBeNull(), SLOW);
    const o = tile("openai")!;
    const name = o.querySelector("[data-known-profile]")!;
    expect(name.getAttribute("href")).toBe("/jobs/company/openai");
    expect(name.className).toContain("after:inset-0");
    expect(o.querySelector("[data-directory-roles]")!.getAttribute("href")).toBe("/jobs?company=openai");
    // Every other target sits above the stretched link.
    expect(o.querySelector("[data-directory-roles]")!.parentElement!.className).toContain("z-10");
    expect(o.querySelector("[data-tile-insights]")?.className ?? "z-10").toContain("z-10");
  });
});

describe("each board is counted once", () => {
  it("no token appears twice in any list, a promoted spare leaves the directory, a spare left out stays in it", async () => {
    mount();
    await waitFor(() => expect(document.querySelector('[data-directory-card="e10"]')).not.toBeNull(), SLOW);
    await waitFor(() => expect(tile("e9")).not.toBeNull(), SLOW);
    const cards = Array.from(document.querySelectorAll("[data-directory-card]")).map((e) => e.getAttribute("data-directory-card"));
    expect(new Set([...tiles(), ...cards]).size).toBe(tiles().length + cards.length);
    expect(cards).not.toContain("e9");
    expect(cards).toContain("e10");
    for (const list of Array.from(document.querySelectorAll("[data-directory-insight]"))) {
      const names = Array.from(list.querySelectorAll("a")).map((a) => a.getAttribute("data-company-click"));
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it("the glance counts each board once: twelve tiles and the two cards", async () => {
    mount();
    await waitFor(() => expect(document.querySelector('[data-directory-card="e10"] [data-directory-facts]')).not.toBeNull(), SLOW);
    await waitFor(() => expect(document.querySelector("[data-directory-glance-basis]")?.textContent).toContain("Across the 14 boards"), SLOW);
    const stats = Array.from(document.querySelectorAll("[data-directory-glance] [data-stat]")).map((x) => x.textContent);
    expect(stats.slice(0, 2)).toEqual(["14 of 14have remote roles", "14 of 14state pay on most of their roles"]);
  });
});

describe("a read that failed", () => {
  it("is asked once more by itself, and the second answer counts the tile", async () => {
    mount({ failOnce: "openai" });
    await waitFor(() => expect(tile("openai")?.querySelector("[data-known-open]")?.textContent).toBe("229 open roles"), SLOW);
    const asks = rpc.mock.calls.filter((c) => c[0] === "get_company_directory_facts" && (c[1].p_tokens as string[]).includes("openai"));
    expect(asks).toHaveLength(2);
    expect(document.body.textContent).not.toMatch(/couldn.t load|Try again/);
  });

  it("failing twice, counts the tile with the lifecycle reader instead, and says nothing to the visitor", async () => {
    mount({ failAlways: "openai" });
    await waitFor(() => expect(tile("openai")?.querySelector("[data-known-open]")?.textContent).toBe("228 open roles"), SLOW);
    expect(document.body.textContent).not.toMatch(/couldn.t load|Try again/);
  });

  it("before the facts reader is deployed, every tile the list misses still gets its count", async () => {
    mount({ factsMissing: true });
    await waitFor(() => expect(tile("stripe")).not.toBeNull(), SLOW);
    expect(tiles().slice(0, 3)).toEqual(["nvidia", "openai", "stripe"]);
    expect(tile("stripe")!.querySelector("[data-known-open]")?.textContent).toBe("142 open roles");
    // E9 and E10 are in the list; E1..E8 have no count anywhere, so no tile.
    expect(tiles()).toEqual(["nvidia", "openai", "stripe", "e9", "e10"]);
    // No tile prints a fact, so the basis promises none.
    const basis = document.querySelector("[data-directory-known-basis]")!.textContent!;
    expect(basis).toContain("Open-role counts are the board's last count.");
    expect(basis).not.toContain("remote share");
    expect(rpc.mock.calls.filter((c) => c[0] === "get_company_hiring_health").every((c) => !(c[1].p_tokens as string[]).includes("nvidia"))).toBe(true);
  });
});
