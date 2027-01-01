// @vitest-environment jsdom
/**
 * CATEGORY RAILS FOLLOW ONE STATED RULE, AND A SHORT RAIL IS NOT SHOWN
 * (round 10, owner 2026-12-30: "We need to add more startup and corporate jobs").
 *
 * The rules (category-rails.ts RAILS) over fixtures: who is in each rail, in
 * what order, what each tile links to, and that a rail with fewer than
 * RAIL_MIN members is not drawn. Then the component: a section named by its
 * heading, a list named by it and described by the rule, the rule behind a
 * real button, scroll buttons that are real buttons and do not move the page
 * on their own, a loading rail that draws placeholders and no link. Then the
 * page: the two featured rails (Tech companies hiring, Big employers hiring) come
 * before the well-known tiles, each tile a link into /jobs, and the rails
 * leave with a search. Then the real editorial list and the nine languages.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  BIG_OPEN_MIN, ENTRY_RAIL_MIN, RAILS, RAIL_ASK, RAIL_MAX, RAIL_MIN, REMOTE_MIN_READ, buildRails, railCandidates, railHref,
  type Rail, type RailInput,
} from "@/components/companies/category-rails";
import { CategoryRails, railRule, railTitle } from "@/components/companies/CategoryRails";
import type { BoardFacts, DirectoryRow, KnownTile } from "@/components/companies/directory-model";
import type { WellKnownEntry } from "@/components/companies/well-known";

const row = (token: string, open: number | null, extra: Partial<DirectoryRow> = {}): DirectoryRow => ({
  token, name: token.toUpperCase(), scope: [token], open, group: false, collided: false, ...extra,
});
const facts = (token: string, extra: Partial<BoardFacts> = {}): BoardFacts => ({
  token, company: token, fieldOpen: null, read: 40, remote: 5, hybrid: 0, onsite: 35, pay: 0, agency: false,
  topField: null, topFieldN: null, countries: [], fields: [], readAt: null, openN: null, openAt: null, places: [],
  newestAt: null, posted7d: null, posted7dCapped: false, payRange: null, entry: 0, trend: null, ...extra,
});
const entry = (name: string, extra: Partial<WellKnownEntry> = {}): WellKnownEntry => ({
  name, category: "tech", tier: 1, tokens: [name.toLowerCase()], ...extra,
});
const tileOf = (e: WellKnownEntry, open: number | null | "loading"): KnownTile =>
  open === "loading"
    ? { name: e.name, tier: e.tier, tokens: e.tokens, row: null, loading: true }
    : { name: e.name, tier: e.tier, tokens: e.tokens, row: row(e.tokens[0], open, { name: e.name }), loading: false };

function input(entries: WellKnownEntry[], opens: Record<string, number | null | "loading">, listRows: DirectoryRow[] = [], fx: Record<string, BoardFacts | null> = {}): RailInput {
  return {
    entries,
    tileFor: (e) => (e.name in opens ? tileOf(e, opens[e.name]) : undefined),
    listRows,
    factsFor: (scope) => (scope[0] in fx ? fx[scope[0]] : undefined),
  };
}
const rail = (rails: Rail[], id: string) => rails.find((r) => r.def.id === id);
const members = (rails: Rail[], id: string) => rail(rails, id)?.members.map((m) => m.row.token);

describe("the rules", () => {
  it("every rail has one rule, the two featured ones first", () => {
    expect(RAILS.map((r) => r.id)).toEqual(["startups", "big", "ai", "bigtech", "remote", "entry", "health", "finance", "retail", "government"]);
    expect(RAILS.filter((r) => r.featured).map((r) => r.id)).toEqual(["startups", "big"]);
    expect(new Set(RAILS.map((r) => r.id)).size).toBe(RAILS.length);
  });

  it("Tech companies hiring: only the entries marked by hand, in the list's order, skipping one counted 0 or not counted", () => {
    const es = [entry("Big", { tier: 1 }), entry("S1", { startup: true, category: "ai" }), entry("S2", { startup: true }), entry("S3", { startup: true }), entry("S4", { startup: true }), entry("S5", { startup: true })];
    const r = buildRails(input(es, { Big: 900, S1: 10, S2: 0, S3: 7, S4: 3 }));
    expect(members(r, "startups")).toEqual(["s1", "s3", "s4"]);
    expect(rail(r, "startups")!.members.every((m) => m.href === `/jobs?company=${m.row.token}`)).toBe(true);
    expect(rail(r, "startups")!.state).toBe("ready");
  });

  it("a rail with fewer than three members is not shown", () => {
    expect(RAIL_MIN).toBe(3);
    const es = [entry("S1", { startup: true }), entry("S2", { startup: true }), entry("S3", { startup: true })];
    expect(rail(buildRails(input(es, { S1: 10, S2: 4, S3: 0 })), "startups")).toBeUndefined();
    expect(rail(buildRails(input(es, { S1: 10, S2: 4 })), "startups")).toBeUndefined();
    expect(members(buildRails(input(es, { S1: 10, S2: 4, S3: 1 })), "startups")).toEqual(["s1", "s2", "s3"]);
  });

  it("while entries are still counted: loading only when enough are pending to make three, else hidden", () => {
    const es = [entry("S1", { startup: true }), entry("S2", { startup: true }), entry("S3", { startup: true })];
    const loading = rail(buildRails(input(es, { S1: 10, S2: "loading", S3: "loading" })), "startups")!;
    expect(loading.state).toBe("loading");
    expect(rail(buildRails(input(es, { S1: 10, S2: "loading", S3: 0 })), "startups")).toBeUndefined();
  });

  it("an editorial rail draws at most RAIL_MAX and asks about RAIL_ASK entries", () => {
    const es = Array.from({ length: 30 }, (_, i) => entry(`H${i}`, { category: "health" }));
    const r = buildRails(input(es, Object.fromEntries(es.map((e) => [e.name, 5]))));
    expect(members(r, "health")).toHaveLength(RAIL_MAX);
    expect(railCandidates(es)).toHaveLength(RAIL_ASK);
    // Entries the rails ask about: each editorial rail's first RAIL_ASK, once each, in list order.
    const mixed = [entry("A", { category: "ai", startup: true }), entry("T"), entry("F", { category: "finance" })];
    expect(railCandidates(mixed).map((e) => e.name)).toEqual(["A", "T", "F"]);
  });

  it("sector rails follow the hand-set sector; Big names in tech is tier-one Tech only", () => {
    const es = [entry("T1"), entry("T2"), entry("T3"), entry("T4", { tier: 2 }), entry("A1", { category: "ai" }), entry("A2", { category: "ai" }), entry("A3", { category: "ai" }), entry("G1", { category: "government" })];
    const r = buildRails(input(es, Object.fromEntries(es.map((e) => [e.name, 50]))));
    expect(members(r, "bigtech")).toEqual(["t1", "t2", "t3"]);
    expect(members(r, "ai")).toEqual(["a1", "a2", "a3"]);
    expect(rail(r, "government")).toBeUndefined();
  });

  it(`Big employers hiring: at least ${BIG_OPEN_MIN} open roles, largest first, employers only`, () => {
    const es = [entry("Known", { tokens: ["known"] }), entry("Grouped", { tokens: ["g1", "g2"] })];
    const list = [
      row("huge", 9000),                                   // read, not an agency
      row("agency", 8000),                                 // read: a staffing agency
      row("unread", 7000),                                 // no facts: not vouched, left out
      row("usajobs", 20000),                               // the federal listing site
      row("shared", 6000, { collided: true }),             // a name two systems share
      row("small", 999),                                   // under the line
      row("grp", 3000, { scope: ["g1", "g2"], group: true }), // vouched by a well-known entry's boards
    ];
    const fx = { huge: facts("huge"), agency: facts("agency", { agency: true }), usajobs: facts("usajobs"), shared: facts("shared"), small: facts("small") };
    const r = buildRails(input(es, { Known: 1500 }, list, fx));
    expect(members(r, "big")).toEqual(["huge", "grp", "known"]);
    expect(rail(r, "big")!.members[0].href).toBe("/jobs?company=huge");
    // Exactly the line is in; one under it is not.
    const edge = buildRails(input([], {}, [row("a", BIG_OPEN_MIN), row("b", BIG_OPEN_MIN), row("c", BIG_OPEN_MIN - 1), row("d", 5000)], { a: facts("a"), b: facts("b"), c: facts("c"), d: facts("d") }));
    expect(members(edge, "big")).toEqual(["d", "a", "b"]);
  });

  it("a list row keeps its own link (the list's scope rule); a well-known tile its scope", () => {
    const list = [row("a", 5000, { href: "/jobs?company=a%2Cb" }), row("c", 4000), row("d", 3000)];
    const r = buildRails(input([], {}, list, { a: facts("a"), c: facts("c"), d: facts("d") }));
    expect(rail(r, "big")!.members.map((m) => m.href)).toEqual(["/jobs?company=a%2Cb", "/jobs?company=c", "/jobs?company=d"]);
  });

  it(`Mostly remote roles: more than half of at least ${REMOTE_MIN_READ} read, largest share first, linked to the remote roles`, () => {
    const list = [row("r1", 100), row("r2", 100), row("r3", 100), row("half", 100), row("thin", 100), row("none", 100), row("r4", 100)];
    const fx = {
      r1: facts("r1", { read: 40, remote: 30 }),
      r2: facts("r2", { read: 40, remote: 38 }),
      r3: facts("r3", { read: 20, remote: 11 }),
      half: facts("half", { read: 40, remote: 20 }),          // exactly half: not "more than half"
      thin: facts("thin", { read: REMOTE_MIN_READ - 1, remote: 19 }),
      none: facts("none", { read: 40, remote: null }),
      r4: facts("r4", { read: 40, remote: 39, agency: true }), // an agency
    };
    const r = buildRails(input([], {}, list, fx));
    expect(members(r, "remote")).toEqual(["r2", "r1", "r3"]);
    const m = rail(r, "remote")!.members[0];
    expect(m.href).toBe("/jobs?company=r2&mode=remote");
    expect(m.note).toEqual({ kind: "remote", k: 38, n: 40 });
  });

  it(`Hiring early-career: at least ${ENTRY_RAIL_MIN} early-career roles read, most first, linked to the board's entry filter`, () => {
    const list = [row("e1", 100), row("e2", 100), row("e3", 100), row("few", 100), row("thin", 100), row("unk", 100)];
    const fx = {
      e1: facts("e1", { entry: 6 }), e2: facts("e2", { entry: 12 }), e3: facts("e3", { entry: ENTRY_RAIL_MIN }),
      few: facts("few", { entry: ENTRY_RAIL_MIN - 1 }), thin: facts("thin", { read: 9, entry: 9 }), unk: facts("unk", { entry: null }),
    };
    const r = buildRails(input([], {}, list, fx));
    expect(members(r, "entry")).toEqual(["e2", "e1", "e3"]);
    expect(rail(r, "entry")!.members[0].href).toBe("/jobs?company=e2&experience=entry");
  });

  it("Big employers holds its place while facts that could fill it are in flight, and is hidden once they answer short", () => {
    const list = [row("a", 5000), row("b", 4000), row("c", 3000)];
    const waiting = rail(buildRails({ ...input([], {}, list, { a: facts("a") }), factsPending: true }), "big")!;
    expect(waiting.state).toBe("loading");
    expect(waiting.members).toEqual([]);
    expect(rail(buildRails({ ...input([], {}, list, { a: facts("a") }), factsPending: false }), "big")).toBeUndefined();
    expect(rail(buildRails({ ...input([], {}, list, { a: facts("a"), b: facts("b", { agency: true }), c: null }), factsPending: true }), "big")).toBeUndefined();
  });

  it("the featured rails' entries are asked apart from the others", () => {
    const es = [entry("S", { startup: true, category: "consumer", tier: 2 }), entry("H", { category: "health" }), entry("T")];
    expect(railCandidates(es, true).map((e) => e.name)).toEqual(["S"]);
    expect(railCandidates(es, false).map((e) => e.name)).toEqual(["H", "T"]);
  });

  it("a list row is vouched by any one board of a well-known entry's scope", () => {
    const es = [entry("W", { tokens: ["w1", "w2"] })];
    const r = buildRails(input(es, {}, [row("w2", 5000), row("x", 4000), row("y", 3000)], { x: facts("x"), y: facts("y") }));
    expect(members(r, "big")).toEqual(["w2", "x", "y"]);
  });

  it("the fact rails say nothing while the facts are unread, failed or missing", () => {
    const list = [row("a", 100), row("b", 100), row("c", 100)];
    expect(rail(buildRails(input([], {}, list, {})), "remote")).toBeUndefined();
    expect(rail(buildRails(input([], {}, list, { a: null, b: null, c: null })), "remote")).toBeUndefined();
  });

  it("each board once: a list row a well-known tile already stands for is not counted twice", () => {
    const es = [entry("K", { tokens: ["k"] })];
    const r = buildRails(input(es, { K: 2000 }, [row("k", 2000), row("x", 3000), row("y", 4000)], { x: facts("x"), y: facts("y") }));
    expect(members(r, "big")).toEqual(["y", "x", "k"]);
  });

  it("railHref narrows exactly as the rule counts", () => {
    const r = row("a", 1, { scope: ["a", "b"] });
    expect(railHref(r, "roles")).toBe("/jobs?company=a%2Cb");
    expect(railHref(r, "remote")).toBe("/jobs?company=a%2Cb&mode=remote");
    expect(railHref(r, "entry")).toBe("/jobs?company=a%2Cb&experience=entry");
  });
});

// ---------------------------------------------------------------- the component
const tStub = ((k: string, d?: unknown, o?: Record<string, unknown>) => {
  const s = typeof d === "string" ? d : k;
  return s.replace(/\{\{(\w+)\}\}/g, (_, n) => String((typeof d === "object" ? (d as Record<string, unknown>) : o)?.[n] ?? ""));
}) as never;

const readyRail = (id: string, n = 4): Rail => ({
  def: RAILS.find((r) => r.id === id)!,
  state: "ready",
  members: Array.from({ length: n }, (_, i) => ({ row: row(`c${i}`, 100 + i, { name: `Company ${i}` }), href: `/jobs?company=c${i}`, note: null })),
});

describe("the rail on screen", () => {
  afterEach(cleanup);

  it("a section named by its heading, a list named by it and described by its rule", () => {
    render(<MemoryRouter><CategoryRails rails={[readyRail("startups")]} featured /></MemoryRouter>);
    const h = screen.getByRole("heading", { level: 2, name: "Tech companies hiring" });
    const list = screen.getByRole("list", { name: "Tech companies hiring" });
    expect(list.getAttribute("aria-labelledby")).toBe(h.id);
    const desc = document.getElementById(list.getAttribute("aria-describedby")!)!;
    expect(desc.textContent).toContain("privately held, venture-backed, founded in 2010 or later");
    expect(within(list).getAllByRole("listitem")).toHaveLength(4);
  });

  it("the rule opens from a real button, by click", async () => {
    render(<MemoryRouter><CategoryRails rails={[readyRail("big")]} featured /></MemoryRouter>);
    const btn = screen.getByRole("button", { name: "How “Big employers hiring” is chosen" });
    expect(btn.tagName).toBe("BUTTON");
    fireEvent.click(btn);
    await waitFor(() => expect(document.querySelector("[data-rail-rule]")?.textContent).toBe("Employers with at least 1,000 open roles on our board at the last count, largest first. Only employers we could check on this page: ones from our well-known list, or whose newest roles we read and none of them came through a staffing agency. The US federal jobs site (USAJOBS) is left out."));
  });

  it("each tile is one link into /jobs, its name led by the visible words", () => {
    render(<MemoryRouter><CategoryRails rails={[readyRail("startups", 3)]} featured /></MemoryRouter>);
    const links = within(screen.getByRole("list", { name: "Tech companies hiring" })).getAllByRole("link");
    expect(links).toHaveLength(3);
    expect(links[0].getAttribute("href")).toBe("/jobs?company=c0");
    expect(links[0].textContent).toMatch(/^See open roles \(Company 0\)/);
    expect(links[0].getAttribute("data-company-click-section")).toBe("rail");
    expect(links[0].getAttribute("data-company-rail")).toBe("startups");
    expect(document.querySelector('[data-rail-tile="c0"] [data-rail-open]')!.textContent).toBe("100 open roles");
  });

  it("scroll buttons are real buttons for the list, aria-disabled where there is nothing to scroll (focus kept), and move only on a press", () => {
    render(<MemoryRouter><CategoryRails rails={[readyRail("startups", 8)]} featured /></MemoryRouter>);
    const list = screen.getByRole("list", { name: "Tech companies hiring" });
    const back = screen.getByRole("button", { name: "Scroll “Tech companies hiring” back" }) as HTMLButtonElement;
    const fwd = screen.getByRole("button", { name: "Scroll “Tech companies hiring” forward" }) as HTMLButtonElement;
    expect(back.getAttribute("aria-controls")).toBe(list.id);
    expect(fwd.getAttribute("aria-controls")).toBe(list.id);
    // jsdom lays nothing out: nothing overflows, so both say so, yet stay focusable and do nothing.
    expect(back.getAttribute("aria-disabled")).toBe("true");
    expect(fwd.getAttribute("aria-disabled")).toBe("true");
    expect(back.disabled || fwd.disabled).toBe(false);
    fwd.focus();
    fireEvent.click(fwd);
    expect(document.activeElement).toBe(fwd);
    // Give the list an overflow and a scroll position, then measure.
    Object.defineProperty(list, "scrollWidth", { configurable: true, value: 2000 });
    Object.defineProperty(list, "clientWidth", { configurable: true, value: 500 });
    const scrollBy = vi.fn();
    (list as unknown as { scrollBy: unknown }).scrollBy = scrollBy;
    fireEvent.scroll(list);
    expect(fwd.getAttribute("aria-disabled")).toBe("false");
    expect(back.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(back);
    // A wheel or a key on the list does nothing of ours.
    fireEvent.wheel(list, { deltaY: 100 });
    fireEvent.keyDown(list, { key: "ArrowRight" });
    expect(scrollBy).not.toHaveBeenCalled();
    fireEvent.click(fwd);
    expect(scrollBy).toHaveBeenCalledTimes(1);
    expect(scrollBy.mock.calls[0][0].left).toBeGreaterThan(0);
  });

  it("a loading rail draws placeholders, says it is busy, and links nowhere", () => {
    render(<MemoryRouter><CategoryRails rails={[{ ...readyRail("startups", 1), state: "loading" }]} featured /></MemoryRouter>);
    const list = screen.getByRole("list", { name: "Tech companies hiring" });
    expect(list.getAttribute("aria-busy")).toBe("true");
    expect(list.querySelectorAll("[data-rail-loading]").length).toBeGreaterThan(0);
    expect(within(list).queryAllByRole("link")).toHaveLength(0);
  });

  it("the other rails sit under one heading, each its own h3; nothing is drawn with no rail", () => {
    const { unmount } = render(<MemoryRouter><CategoryRails rails={[readyRail("startups"), readyRail("health"), readyRail("remote")]} featured={false} /></MemoryRouter>);
    expect(screen.getByRole("heading", { level: 2, name: "Browse by kind of employer" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Health", "Mostly remote roles"]);
    expect(screen.queryByText("Tech companies hiring")).toBeNull();
    unmount();
    const { container } = render(<MemoryRouter><CategoryRails rails={[]} featured /></MemoryRouter>);
    expect(container.innerHTML).toBe("");
  });

  it("a fact rail's tile states its figure and links to what it counted", () => {
    const r: Rail = { def: RAILS.find((x) => x.id === "entry")!, state: "ready", members: [0, 1, 2].map((i) => ({ row: row(`e${i}`, 50, { name: `E${i}` }), href: `/jobs?company=e${i}&experience=entry`, note: { kind: "entry" as const, k: 7, n: 40 } })) };
    render(<MemoryRouter><CategoryRails rails={[r]} featured={false} /></MemoryRouter>);
    expect(document.querySelector('[data-rail-tile="e0"] [data-rail-note]')!.textContent).toBe("7 early-career roles of its 40 newest");
    const link = document.querySelector('[data-rail-tile="e0"] a')!;
    expect(link.textContent).toMatch(/^See early-career roles/);
    expect(link.getAttribute("href")).toBe("/jobs?company=e0&experience=entry");
    // Its link opens only the early-career roles, so the employer's whole count is not its figure.
    expect(document.querySelector('[data-rail-tile="e0"] [data-rail-open]')).toBeNull();
  });

  it("every rail has a title and a rule that names its numbers", () => {
    for (const def of RAILS) {
      expect(railTitle(tStub, def).trim(), def.id).not.toBe("");
      expect(railRule(tStub, def, "en").trim(), def.id).not.toBe("");
    }
    expect(railRule(tStub, RAILS.find((r) => r.id === "remote")!, "en")).toContain(`at least ${REMOTE_MIN_READ} roles read`);
    expect(railRule(tStub, RAILS.find((r) => r.id === "entry")!, "en")).toContain(`at least ${ENTRY_RAIL_MIN} early-career roles`);
    expect(railRule(tStub, RAILS.find((r) => r.id === "health")!, "en")).toContain("“Health”");
  });
});

// ---------------------------------------------------------------- the real editorial list and the languages
describe("the real list and the nine languages", () => {
  it("the real editorial list fills every editorial rail with at least three candidates, and leaves out the companies its startup rule excludes", async () => {
    const { WELL_KNOWN } = await vi.importActual<typeof import("@/components/companies/well-known")>("@/components/companies/well-known");
    for (const def of RAILS) if (def.kind === "editorial") expect(WELL_KNOWN.filter(def.pick).length, def.id).toBeGreaterThanOrEqual(RAIL_MIN);
    const startups = WELL_KNOWN.filter((e) => e.startup).map((e) => e.name);
    expect(startups.length).toBeGreaterThanOrEqual(10);
    // Left out by the rule's own terms on its day (well-known.ts): founded before 2010, listed, acquired or a subsidiary.
    for (const n of ["SpaceX", "Epic Games", "Waymo", "Zoox", "Scale AI", "Figma", "Chime", "Wise", "Brex", "Discord", "Robinhood"]) expect(startups, n).not.toContain(n);
  });

  it("every rail string is in all nine languages, and translated outside English", () => {
    const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
    const shard = (l: string) => (JSON.parse(readFileSync(resolve(__dirname, `../../i18n/shards/company/${l}.json`), "utf8")) as { companyProfile: { directory: Record<string, string> } }).companyProfile.directory;
    const en = shard("en");
    const keys = Object.keys(en).filter((k) => k.startsWith("rail"));
    expect(keys.length).toBeGreaterThanOrEqual(22);
    for (const l of LOCALES) {
      const s = shard(l);
      for (const k of keys) expect(s[k]?.trim(), `${l} ${k}`).toBeTruthy();
      // Every locale keeps English's placeholders (a plural _one may drop {{n}}).
      const ph = (x: string) => [...x.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();
      for (const k of keys) if (!k.endsWith("_one")) expect(ph(s[k] ?? ""), `${l} ${k}`).toEqual(ph(en[k] ?? en[k.replace(/_many$/, "_other")]));
      if (l !== "en" && l !== "en-GB") for (const k of ["railStartupsTitle", "railBigTitle", "railBigRule", "railStartupsRule", "railSeeRoles", "railScrollForward"]) expect(s[k], `${l} ${k}`).not.toBe(en[k]);
    }
  });
});

// ---------------------------------------------------------------- the page
const invoke = vi.fn();
const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) }, rpc: (...a: unknown[]) => rpc(...a) },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));
vi.mock("@/components/companies/well-known", () => ({
  KNOWN_CATEGORIES: ["ai", "tech", "finance", "health", "retail", "consumer", "industry", "government"],
  WELL_KNOWN: [
    { name: "Bigco", category: "retail", tier: 1, tokens: ["bigco"] },
    { name: "Megabank", category: "finance", tier: 1, tokens: ["megabank"] },
    { name: "Startup A", category: "ai", tier: 2, startup: true, tokens: ["sa"] },
    { name: "Startup B", category: "tech", tier: 2, startup: true, tokens: ["sb"] },
    { name: "Startup C", category: "finance", tier: 2, startup: true, tokens: ["sc"] },
    { name: "Startup Zero", category: "tech", tier: 2, startup: true, tokens: ["sz"] },
    // Fillers past the well-known tiles' reads (12 + 4 spare), then three government entries only the
    // non-featured rails ask about.
    ...Array.from({ length: 12 }, (_, i) => ({ name: `Filler ${i}`, category: "industry", tier: 2, tokens: [`f${i}`] })),
    { name: "Gov A", category: "government", tier: 2, tokens: ["ga"] },
    { name: "Gov B", category: "government", tier: 2, tokens: ["gb"] },
    { name: "Gov C", category: "government", tier: 2, tokens: ["gc"] },
  ],
}));

import { clearBoardBudgetRefusal } from "@/lib/board-budget";
import { resetDirectoryReaders } from "@/components/companies/use-directory-facts";
import Companies from "@/pages/Companies";

const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const REPLY = {
  companies: [
    { token: "bigco", name: "Bigco", open: 5200 },
    { token: "megabank", name: "Megabank", open: 3100 },
    { token: "staffco", name: "Staffco", open: 4000 },
    { token: "plainco", name: "Plainco", open: 1200 },
    { token: "tiny", name: "Tiny", open: 40 },
  ],
  companiesOpenCount: 5,
  refreshedAt: minsAgo(20),
};
const fx = (tok: string, extra: Record<string, unknown> = {}) => ({
  company_token: tok, company: tok, field_open_n: null, read_n: 40, remote_n: 2, hybrid_n: 0, onsite_n: 38, pay_n: 0,
  agency: false, top_category: "engineering", top_category_n: 25, countries: [], read_at: minsAgo(1), fields: [], open_n: null, open_at: null, ...extra,
});
const FX: Record<string, unknown> = {
  bigco: fx("bigco"), megabank: fx("megabank"), staffco: fx("staffco", { agency: true }), plainco: fx("plainco"), tiny: fx("tiny"),
  sa: fx("sa", { open_n: 120, open_at: minsAgo(5) }), sb: fx("sb", { open_n: 45, open_at: minsAgo(5) }), sc: fx("sc", { open_n: 30, open_at: minsAgo(5) }),
  sz: fx("sz", { open_n: 0, open_at: minsAgo(5), read_n: 0 }),
  ga: fx("ga", { open_n: 60, open_at: minsAgo(5) }), gb: fx("gb", { open_n: 50, open_at: minsAgo(5) }), gc: fx("gc", { open_n: 40, open_at: minsAgo(5) }),
};
const HEALTH: Record<string, number> = { sa: 119, sb: 44, sc: 29, sz: 0 };

function mount(opts: { factsMissing?: boolean } = {}) {
  rpc.mockImplementation(async (fn: string, args?: Record<string, unknown>) => {
    const asked = (args?.p_tokens as string[]) ?? [];
    if (fn === "get_company_directory_facts") {
      if (opts.factsMissing) return { data: null, error: { code: "PGRST202", message: "not found" } };
      return { data: asked.map((t) => FX[t]).filter(Boolean) };
    }
    if (fn === "get_company_hiring_health") return { data: asked.filter((t) => HEALTH[t] !== undefined).map((t) => ({ company_token: t, open_roles: HEALTH[t] })) };
    return { data: [] };
  });
  invoke.mockResolvedValue({ data: REPLY, error: null });
  return render(<MemoryRouter><Companies /></MemoryRouter>);
}
const railTokens = (id: string) => Array.from(document.querySelectorAll(`[data-category-rail="${id}"] [data-rail-tile]`)).map((e) => e.getAttribute("data-rail-tile"));
const SLOW = { timeout: 4000 } as const;

describe("the rails on /companies", () => {
  beforeEach(() => { invoke.mockReset(); rpc.mockReset(); clearBoardBudgetRefusal(); resetDirectoryReaders(); });
  afterEach(() => { cleanup(); clearBoardBudgetRefusal(); });

  it("Tech companies hiring and Big employers hiring lead, before the well-known tiles, each tile a /jobs search", async () => {
    mount();
    await waitFor(() => expect(railTokens("startups")).toEqual(["sa", "sb", "sc"]), SLOW);
    await waitFor(() => expect(railTokens("big")).toEqual(["bigco", "megabank", "plainco"]), SLOW);
    const startups = document.querySelector('[data-category-rail="startups"]')!;
    const known = document.querySelector("[data-directory-known]")!;
    expect(startups.compareDocumentPosition(known) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelector('[data-category-rail="big"]')!.compareDocumentPosition(known) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect((startups.querySelector('[data-rail-tile="sa"] a') as HTMLAnchorElement).getAttribute("href")).toBe("/jobs?company=sa");
    expect(startups.querySelector('[data-rail-tile="sa"] [data-rail-open]')!.textContent).toBe("120 open roles");
    // Staffco is a staffing agency; Tiny is under the line; Startup Zero has no open role.
    expect(document.body.querySelector('[data-category-rail="big"] [data-rail-tile="staffco"]')).toBeNull();
    expect(railTokens("startups")).not.toContain("sz");
    // Finance has Megabank and Startup C only: two are not a list.
    expect(document.querySelector('[data-category-rail="finance"]')).toBeNull();
  });

  it("with the facts reader missing, the startups still show from the other count, and an unread list row is no big employer", async () => {
    mount({ factsMissing: true });
    await waitFor(() => expect(railTokens("startups")).toEqual(["sa", "sb", "sc"]), SLOW);
    expect(document.querySelector('[data-category-rail="startups"] [data-rail-tile="sa"] [data-rail-open]')!.textContent).toBe("119 open roles");
    // Bigco and Megabank are well-known (vouched); Plainco was never read, so it is left out; two are not a list.
    expect(document.querySelector('[data-category-rail="big"]')).toBeNull();
    expect(document.querySelector('[data-category-rail="remote"]')).toBeNull();
  });

  it("the other rails' entries are read only once their place nears the screen", async () => {
    let fire: ((es: Array<{ isIntersecting: boolean }>) => void) | null = null;
    class IO { constructor(cb: (es: Array<{ isIntersecting: boolean }>) => void) { fire = cb; } observe() {} disconnect() {} }
    vi.stubGlobal("IntersectionObserver", IO);
    try {
      mount();
      await waitFor(() => expect(railTokens("startups")).toHaveLength(3), SLOW);
      const asked = () => rpc.mock.calls.filter((c) => c[0] === "get_company_directory_facts").flatMap((c) => (c[1]?.p_tokens as string[]) ?? []);
      expect(asked()).not.toContain("ga");
      expect(document.querySelector('[data-category-rails="more"]')).toBeNull();
      expect(document.querySelector("[data-rails-sentinel]")).not.toBeNull();
      fire!([{ isIntersecting: true }]);
      await waitFor(() => expect(railTokens("government")).toEqual(["ga", "gb", "gc"]), SLOW);
      expect(asked()).toEqual(expect.arrayContaining(["ga", "gb", "gc"]));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("a search hides the rails", async () => {
    mount();
    await waitFor(() => expect(railTokens("startups")).toHaveLength(3), SLOW);
    fireEvent.change(screen.getByLabelText("Search a company"), { target: { value: "Bigco" } });
    await waitFor(() => expect(document.querySelector("[data-category-rails]")).toBeNull(), SLOW);
  });
});
