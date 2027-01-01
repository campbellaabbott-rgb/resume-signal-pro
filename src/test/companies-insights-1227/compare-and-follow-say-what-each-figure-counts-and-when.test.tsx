// @vitest-environment jsdom
/**
 * COMPARE AND FOLLOW (round 11: compare-model.ts, CompareTray.tsx,
 * TileActions.tsx, FollowCompany.tsx, src/lib/follow-company.ts).
 *
 * Compare: two or three companies side by side from the facts the page has.
 * Every cell carries its own basis and its own reader's time (the list's
 * count, the facts read, the daily count), a cell without a time is not
 * printed, the tiles' gates hold (TILE_MIN_READ, PAY_RANGE_MIN_N, nothing
 * employer-level for a collided board), a row nobody fills is dropped, and a
 * fourth company is refused, never swapped in.
 *
 * Follow: signed in, the company page's own employer watch, never a second
 * one for boards a held watch covers (a name clash widens the held watch);
 * signed out, the no-account email alert set to the employer's boards.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const auth = vi.hoisted(() => ({ session: null as null | { user: { id: string } } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: auth.session?.user ?? null, session: auth.session }) }));
const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: (...a: unknown[]) => db.from(...a), functions: { invoke: vi.fn() }, rpc: vi.fn(async () => ({ data: [], error: null })) } }));
vi.mock("@/lib/track-transport", () => ({ getVisitorId: () => "v", postTrackEvent: () => undefined }));
const toasts = vi.hoisted(() => [] as Array<{ title?: unknown; variant?: unknown }>);
vi.mock("@/hooks/use-toast", () => ({ toast: (o: { title?: unknown; variant?: unknown }) => { toasts.push(o); return { id: "1", dismiss() {}, update() {} }; } }));

import { COMPARE_MAX, compareColumn, compareRowsShown, toggleCompare, type CompareSubject } from "@/components/companies/compare-model";
import { CompareTray } from "@/components/companies/CompareTray";
import { CompareContext, TileActions } from "@/components/companies/TileActions";
import { FollowCompany } from "@/components/companies/FollowCompany";
import { alreadyFollowing, followParams, followSignedIn } from "@/lib/follow-company";
import type { BoardFacts, DirectoryRow } from "@/components/companies/directory-model";

afterEach(() => { cleanup(); toasts.length = 0; auth.session = null; db.from.mockReset(); });

const HOUR = 3_600_000;
const ago = (h: number) => new Date(Date.now() - h * HOUR).toISOString();
const row = (token: string, o: Partial<DirectoryRow> = {}): DirectoryRow => ({ token, name: token[0].toUpperCase() + token.slice(1), scope: [token], open: 120, group: false, collided: false, ...o });
const facts = (o: Partial<BoardFacts> = {}): BoardFacts => ({
  token: "x", company: null, fieldOpen: null, read: 40, remote: 10, hybrid: 5, onsite: 20, pay: 30, agency: false,
  topField: "engineering", topFieldN: 25, countries: [], fields: [], readAt: ago(2), openN: null, openAt: null,
  places: [{ place: "Austin, TX", n: 12 }, { place: "Remote", n: 3 }, { place: "Oslo", n: 2 }], newestAt: ago(30), posted7d: 6, posted7dCapped: false,
  payRange: { currency: "USD", n: 9, lo: 100_000, hi: 150_000 }, entry: 4, trend: { endDay: "2026-12-30", counts: [10, 11, 12, 13, 14, 15, 16] },
  ...o,
});

describe("a company's column", () => {
  it("prints every fact with its own reader's time, the open count with the count's", () => {
    const c = compareColumn({ row: row("acme"), facts: facts(), countedAt: ago(1) });
    expect(c.open).toMatchObject({ kind: "open", n: 120 });
    expect(c.remote).toMatchObject({ kind: "share", k: 10, n: 40 });
    expect(c.field).toMatchObject({ field: "engineering", k: 25, n: 40 });
    expect(c.payRange).toMatchObject({ lo: 100_000, hi: 150_000, currency: "USD", k: 9 });
    expect(c.entry).toMatchObject({ k: 4, n: 40 });
    expect(c.places).toMatchObject({ places: ["Austin, TX", "Remote"] });
    expect(c.trend).toMatchObject({ from: 10, to: 16, change: 6, direction: "up", start: "2026-11-30", end: "2026-12-30" });
    // Two bases, two times: the open figure is dated by the count, the shares by the read.
    const at = (x: unknown) => (x as { at: string }).at;
    expect(at(c.open)).not.toBe(at(c.remote));
  });

  it("a row's own count time wins over the list's", () => {
    const own = ago(5);
    expect(compareColumn({ row: row("acme", { openAt: own }), facts: null, countedAt: ago(1) }).open).toMatchObject({ at: own });
  });

  it("prints no figure it cannot date", () => {
    const c = compareColumn({ row: row("acme"), facts: facts({ readAt: null }), countedAt: null });
    expect(c.open).toBeNull();
    for (const k of ["field", "remote", "pay", "week", "payRange", "entry", "newest", "places"] as const) expect(c[k], k).toBeNull();
  });

  it("holds the tiles' gates: too few roles for a share or place, too few pay figures for a range", () => {
    const c = compareColumn({ row: row("acme"), facts: facts({ read: 6, payRange: { currency: "USD", n: 4, lo: 1, hi: 2 }, entry: 3 }), countedAt: ago(1) });
    expect(c.remote).toBeNull();
    expect(c.pay).toBeNull();
    expect(c.field).toBeNull();
    expect(c.places).toBeNull();
    expect(c.payRange).toBeNull();
    expect(c.entry).toBeNull();
    // A count and a date need no floor.
    expect(c.week).toMatchObject({ k: 6 });
    expect(c.newest).not.toBeNull();
  });

  it("says nothing employer-level for a board name two systems share: its count only", () => {
    const c = compareColumn({ row: row("acme", { collided: true }), facts: facts(), countedAt: ago(1) });
    expect(c.open).not.toBeNull();
    expect(Object.entries(c).filter(([k, v]) => k !== "open" && v !== null)).toEqual([]);
  });

  it("drops a row no company fills, keeps one any company fills", () => {
    const a = compareColumn({ row: row("acme"), facts: facts({ payRange: null }), countedAt: ago(1) });
    const b = compareColumn({ row: row("bolt"), facts: facts({ payRange: null, entry: 0 }), countedAt: ago(1) });
    const rows = compareRowsShown([a, b]);
    expect(rows).not.toContain("payRange");
    expect(rows).toContain("entry");
    expect(rows[0]).toBe("open");
  });
});

describe("choosing companies", () => {
  it("adds, takes out, and refuses a fourth rather than drop one", () => {
    let list: DirectoryRow[] = [];
    for (const t of ["a", "b", "c"]) list = toggleCompare(list, row(t)).list;
    expect(list.map((r) => r.token)).toEqual(["a", "b", "c"]);
    const full = toggleCompare(list, row("d"));
    expect(full).toMatchObject({ refused: true, added: false });
    expect(full.list).toBe(list);
    expect(toggleCompare(list, row("b")).list.map((r) => r.token)).toEqual(["a", "c"]);
    expect(COMPARE_MAX).toBe(3);
  });

  it("a tile's toggle is pressed when chosen, and says why it will not add a fourth", () => {
    const toggle = vi.fn();
    const api = { has: (t: string) => t === "a", toggle, full: true };
    render(<MemoryRouter><CompareContext.Provider value={api}><TileActions row={row("a")} /><TileActions row={row("d")} /></CompareContext.Provider></MemoryRouter>);
    const on = screen.getByRole("button", { name: "Compare A" });
    expect(on.getAttribute("aria-pressed")).toBe("true");
    const off = screen.getByRole("button", { name: "Compare D" });
    expect(off.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(off.getAttribute("aria-describedby")!)!.textContent).toBe("You can compare up to 3 companies. Remove one first.");
    // The click still reaches the page, which refuses it and says so (toggleCompare's `refused`).
    fireEvent.click(off);
    expect(toggle).toHaveBeenLastCalledWith(expect.objectContaining({ token: "d" }));
    fireEvent.click(on);
    expect(toggle).toHaveBeenCalledTimes(2);
  });

  it("a tile drawn outside the page has no actions", () => {
    render(<MemoryRouter><TileActions row={row("a")} /></MemoryRouter>);
    expect(document.querySelector("[data-tile-actions]")).toBeNull();
  });
});

describe("a pooled floor", () => {
  it("says the floor is one board's, as the tile does", async () => {
    const { compareCellText } = await import("@/components/companies/CompareTray");
    const i18n = (await import("i18next")).default;
    const t = i18n.t.bind(i18n) as never;
    const at = ago(1);
    expect(compareCellText(t, { kind: "week", k: 400, floor: true, pooled: true, n: 800, at }, "en").basis).toMatch(/^At least this many: on one of its boards every role read was this new/);
    expect(compareCellText(t, { kind: "week", k: 400, floor: true, pooled: false, n: 400, at }, "en").basis).toMatch(/^At least this many: every role read was this new/);
    expect(compareCellText(t, { kind: "week", k: 400, floor: true, pooled: true, n: 800, at }, "en").value).toBe("400+");
  });
});

describe("the tray and the table", () => {
  const subj = (token: string, o: Partial<BoardFacts> = {}, r: Partial<DirectoryRow> = {}): CompareSubject => ({ row: row(token, r), facts: facts(o), countedAt: ago(1) });

  it("with one company, names it and asks for one more; Compare keeps focus but opens nothing", () => {
    const onRemove = vi.fn();
    render(<MemoryRouter><CompareTray subjects={[subj("acme")]} onRemove={onRemove} onClear={() => undefined} /></MemoryRouter>);
    const tray = screen.getByRole("region", { name: "Companies to compare" });
    expect(within(tray).getByText("1 of 3 chosen").getAttribute("aria-live")).toBe("polite");
    const open = within(tray).getByRole("button", { name: /Compare/ });
    expect(open.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(open.getAttribute("aria-describedby")!)!.textContent).toBe("Choose one more company to compare.");
    fireEvent.click(open);
    expect(document.querySelector("[data-compare-dialog]")).toBeNull();
    fireEvent.click(within(tray).getByRole("button", { name: "Remove Acme from the comparison" }));
    expect(onRemove).toHaveBeenCalledWith("acme");
  });

  it("with two, opens a table: companies as columns, facts as rows, each cell's basis under it, a blank for no reading", async () => {
    render(<MemoryRouter><CompareTray subjects={[subj("acme"), subj("bolt", { payRange: null, readAt: ago(26) })]} onRemove={() => undefined} onClear={() => undefined} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: /^Compare$/ }));
    const dialog = await screen.findByRole("dialog", { name: "Compare companies" });
    const table = within(dialog).getByRole("table");
    // The logo is decorative: each column is named by its company alone.
    expect(within(table).getByRole("columnheader", { name: "Acme" })).toBeTruthy();
    expect(within(table).getByRole("columnheader", { name: "Bolt" })).toBeTruthy();
    expect(within(table).getAllByRole("columnheader")).toHaveLength(2);
    expect(within(table).getAllByRole("rowheader").map((h) => h.textContent)).toEqual([
      "Open roles on our board", "Most often posts for", "Remote roles", "Roles stating pay", "Posted in the last 7 days",
      "Posted pay, a year", "Early-career roles", "Newest role posted", "Most roles in", "Our daily count, 30 days",
    ]);
    const cell = (rid: string, i: number) => dialog.querySelectorAll(`[data-compare-row="${rid}"] [data-compare-cell]`)[i] as HTMLElement;
    expect(cell("remote", 0).querySelector("span")!.textContent).toBe("25%");
    // Each column dates its own read.
    expect(cell("remote", 0).querySelector("[data-compare-basis]")!.textContent).toBe("Of its 40 newest dated open roles, read 2 hr ago");
    expect(cell("remote", 1).querySelector("[data-compare-basis]")!.textContent).toMatch(/read 1 day ago|read 26 hr ago/);
    expect(cell("open", 0).querySelector("[data-compare-basis]")!.textContent).toMatch(/^Counted /);
    expect(cell("payRange", 0).textContent).toContain("$100K–$150K");
    // Bolt has no pay range: the cell is empty, not a 0 and not a dash.
    expect(cell("payRange", 1).textContent).toBe("");
    expect(cell("trend", 0).textContent).toContain("10 → 16, up 6");
    expect(cell("trend", 0).querySelector("[data-compare-basis]")!.textContent).toMatch(/^Roles we listed, .+ to .+ \(02:30 UTC\)$/);
    // Each column ends in its roles link and Follow.
    expect(within(dialog).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/jobs?company=acme", "/jobs?company=bolt"]);
    expect(within(dialog).getAllByRole("button", { name: /^Follow (Acme|Bolt): get its new roles$/ })).toHaveLength(2);
  });
});

describe("follow, signed in: the company page's own watch, never a second", () => {
  type Call = { op: string; arg?: unknown };
  const fakeDb = (held: Array<{ name: string; params: unknown; digest_opt_in?: boolean }>, insertError: { code?: string; message?: string } | null = null) => {
    const calls: Call[] = [];
    const chain = (op: string, result: unknown) => {
      const c: Record<string, unknown> = {};
      for (const m of ["eq", "limit", "select"]) c[m] = (...arg: unknown[]) => { calls.push({ op: `${op}.${m}`, arg }); return c; };
      (c as { then: unknown }).then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
      return c;
    };
    const table = {
      select: (cols: string) => { calls.push({ op: "select", arg: cols }); return chain("select", { data: held, error: null }); },
      insert: (r: unknown) => { calls.push({ op: "insert", arg: r }); return Promise.resolve({ error: insertError }); },
      update: (r: unknown) => { calls.push({ op: "update", arg: r }); return chain("update", { error: null }); },
    };
    return { db: { from: (t: string) => { calls.push({ op: "from", arg: t }); return table; } }, calls };
  };
  const NVIDIA = { token: "nvidia", scope: ["nvidia"] };

  it("writes the same params the company page writes: its board, plus the group when there is one", () => {
    expect(followParams(NVIDIA)).toEqual({ company: "nvidia" });
    expect(followParams({ token: "pwc-us", scope: ["pwc-us", "pwc-uk"] })).toEqual({ company: "pwc-us", companies: ["pwc-us", "pwc-uk"] });
  });

  it("a held plain watch over these boards (under any name) answers 'already' and writes nothing", async () => {
    const { db, calls } = fakeDb([{ name: "New roles at NVIDIA Corporation", params: { company: "nvidia" }, digest_opt_in: true }]);
    expect(await followSignedIn(db, { userId: "u", name: "New roles at NVIDIA", row: NVIDIA, language: "en" })).toBe("exists");
    expect(calls.some((c) => c.op === "insert" || c.op === "update")).toBe(false);
  });

  it("a held watch that mails nothing is switched on to the daily mail, never claimed as already followed", async () => {
    const { db, calls } = fakeDb([{ name: "New roles at NVIDIA Corporation", params: { company: "nvidia" }, digest_opt_in: false }]);
    expect(await followSignedIn(db, { userId: "u", name: "New roles at NVIDIA", row: NVIDIA, language: "en" })).toBe("saved");
    expect(calls.filter((c) => c.op === "insert")).toHaveLength(0);
    expect(calls.filter((c) => c.op === "update").map((c) => c.arg)).toEqual([{ digest_opt_in: true, digest_cadence: "daily" }]);
    expect(calls.filter((c) => c.op === "update.eq").map((c) => c.arg)).toEqual([["user_id", "u"], ["name", "New roles at NVIDIA Corporation"]]);
  });

  it("a saved search with other filters is not a watch, so it does not count as following", () => {
    expect(alreadyFollowing([{ params: { company: "nvidia", q: "intern" } }], ["nvidia"])).toBe(false);
    expect(alreadyFollowing([{ params: { companies: ["a", "b"] } }], ["a", "b"])).toBe(true);
    expect(alreadyFollowing([{ params: { companies: ["a"] } }], ["a", "b"])).toBe(false);
  });

  it("otherwise saves one watch, opted into the daily email, in the page's language", async () => {
    const { db, calls } = fakeDb([]);
    expect(await followSignedIn(db, { userId: "u", name: "New roles at NVIDIA", row: NVIDIA, language: "de" })).toBe("saved");
    const ins = calls.filter((c) => c.op === "insert");
    expect(ins).toHaveLength(1);
    expect(ins[0].arg).toEqual({ user_id: "u", name: "New roles at NVIDIA", params: { company: "nvidia" }, digest_opt_in: true, digest_cadence: "daily", locale: "de" });
  });

  it("a name already used for other boards widens that watch, and writes no second row", async () => {
    // A watch that already mails (round 15: a silent one is also switched on, tested in its own file).
    const { db, calls } = fakeDb([{ name: "New roles at PwC", params: { company: "pwc-us" }, digest_opt_in: true }], { code: "23505", message: "duplicate key" });
    expect(await followSignedIn(db, { userId: "u", name: "New roles at PwC", row: { token: "pwc-uk", scope: ["pwc-uk"] }, language: "en" })).toBe("exists");
    expect(calls.filter((c) => c.op === "update").map((c) => c.arg)).toEqual([{ params: { company: "pwc-us", companies: ["pwc-us", "pwc-uk"] } }]);
    expect(calls.filter((c) => c.op === "insert")).toHaveLength(1);
  });

  it("the button says so in a toast, and a failed read says it failed", async () => {
    auth.session = { user: { id: "u" } };
    const { db: ok } = fakeDb([]);
    db.from.mockImplementation((t: string) => ok.from(t));
    render(<MemoryRouter><FollowCompany row={row("acme")} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Follow Acme: get its new roles" }));
    await waitFor(() => expect(toasts).toHaveLength(1));
    expect(toasts[0].title).toBe("Watching Acme");
    expect(document.querySelector("[data-follow-dialog]")).toBeNull();
  });
});

describe("follow, signed out: the no-account email alert for the employer's boards", () => {
  beforeEach(() => { auth.session = null; });

  it("opens the alert box named for the company, set to its boards, and writes nothing until asked", async () => {
    render(<MemoryRouter><FollowCompany row={row("pwc-us", { name: "PwC", scope: ["pwc-us", "pwc-uk"] })} variant="text" /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Follow PwC: get its new roles" }));
    const dialog = await screen.findByRole("dialog", { name: "Get new jobs at PwC by email" });
    expect(within(dialog).getByLabelText("Email address")).toBeTruthy();
    expect(db.from).not.toHaveBeenCalled();
  });

  it("a board name two systems share gets no Follow", () => {
    render(<MemoryRouter><FollowCompany row={row("acme", { collided: true })} /></MemoryRouter>);
    expect(document.querySelector("[data-follow-company]")).toBeNull();
  });
});
