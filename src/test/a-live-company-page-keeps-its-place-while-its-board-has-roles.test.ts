/**
 * A LIVE COMPANY PAGE KEEPS ITS PLACE WHILE ITS BOARD HAS ROLES (SEO audit
 * 2026-12-06, upgrade 4).
 *
 * The D7 hold was relative only: a board indexable today stayed while it held
 * half the cut's open roles. On 2026-12-06 the cut stood at 273, so Cinemark
 * (116 roles), Tory Burch (125) and VITAS Healthcare (132), each indexable
 * since 2026-10-18, went to stubs with over a hundred live roles each. Now a
 * board indexable today also stays while it holds LANDER_KEEP_FLOOR open roles,
 * above the ceiling if it must, at most LANDER_KEEP_FLOOR_CAP of them. A board
 * that is not live today gains nothing from the floor.
 */
import { describe, expect, it } from "vitest";
import { LANDER_KEEP_FLOOR, LANDER_KEEP_FLOOR_CAP, selectLanders } from "../../scripts/prerender-pages.mjs";

const board = (token: string, open: number) => ({ token, name: token.toUpperCase(), open, count: open });
const openOf = (c: { open?: number }) => c.open ?? null;
const tokens = (rows: Array<{ token: string }>) => rows.map((r) => r.token);

// A ceiling of four: the cut falls at 400 open roles, half of it at 200.
const facet = [board("a", 900), board("b", 700), board("c", 500), board("d", 400), board("kept60", 60), board("kept30", 30), board("new60", 60)];

describe("a live company page keeps its place while its board has roles", () => {
  it("the floor is 50 open roles and the overflow is capped", () => {
    expect(LANDER_KEEP_FLOOR).toBe(50);
    expect(LANDER_KEEP_FLOOR_CAP).toBeGreaterThan(0);
  });

  it("a board indexable today with 60 roles survives a cut of 400; one with 30 does not; a new board with 60 gains nothing", () => {
    const chosen = tokens(selectLanders(facet, { openOf, max: 4, keep: new Set(["kept60", "kept30"]) }));
    expect(chosen).toEqual(["a", "b", "c", "d", "kept60"]);
  });

  it("it displaces no board above the cut, new or kept", () => {
    const chosen = tokens(selectLanders(facet, { openOf, max: 4, keep: new Set(["kept60"]) }));
    for (const t of ["a", "b", "c", "d"]) expect(chosen).toContain(t);
  });

  it("above the ceiling it holds at most the cap, the largest first", () => {
    const many = [board("a", 900), ...Array.from({ length: 5 }, (_, i) => board(`k${i}`, 100 - i))];
    const chosen = tokens(selectLanders(many, { openOf, max: 1, keepRatio: 0.99, keep: new Set(many.map((c) => c.token)), keepFloorCap: 2 }));
    expect(chosen).toEqual(["a", "k0", "k1"]);
  });

  it("with no list of today's pages, the plain top of the ceiling", () => {
    expect(tokens(selectLanders(facet, { openOf, max: 4 }))).toEqual(["a", "b", "c", "d"]);
  });
});
