// @vitest-environment node
/**
 * THE DIRECTORY MODEL SAYS ONLY WHAT ITS READERS ANSWERED
 * (src/components/companies/directory-model.ts).
 *
 * A board with nothing read carries no share (null, never 0); a group's facts
 * are summed only when every board of it answered; "grew" is said only when
 * the growth row carries both counts and both dates; the filters and sorts
 * read those facts and nothing else; the at-a-glance figures each count
 * over the boards that could answer them; and a row's links carry the scope
 * its figure was counted over.
 */
import { describe, expect, it } from "vitest";
import {
  DIRECTORY_FIELDS, INSIGHT_MIN_READ, NO_FILTERS, countryOptions, glanceOf, insightRows, readFactsRow, readGrowthRow, openCountTokens, resolveKnown, sumCounts, distinctViews, isMost, rolesHref, rowMatches, sortRows, sumFacts,
  type BoardFacts, type DirectoryRow, type RowView, type TileCount,
} from "@/components/companies/directory-model";
import { BOARD_CATEGORY_LABELS } from "@/lib/board-category-labels";

const NOW = "2026-12-27T12:00:00Z";
const raw = (o: Record<string, unknown>) => ({
  company_token: "acme", company: "Acme", field_open_n: null, read_n: 10, remote_n: 3, hybrid_n: 2, onsite_n: 1, pay_n: 6,
  agency: false, top_category: "engineering", top_category_n: 3, countries: [{ country: "US", n: 7 }, { country: "gb", n: 2 }], read_at: NOW, ...o,
});
const facts = (o: Record<string, unknown> = {}) => readFactsRow(raw(o))!;
const row = (token: string, o: Partial<DirectoryRow> = {}): DirectoryRow => ({ token, name: token, scope: [token], open: 10, group: false, collided: false, ...o });
const view = (token: string, f: BoardFacts | null, g: RowView["growth"] = null, o: Partial<DirectoryRow> = {}): RowView => ({ row: row(token, o), facts: f, growth: g });
const grew = (rate: number) => readGrowthRow({ company_token: "x", verdict: "grew", rate, baseline_day: "2026-12-20", latest_day: "2026-12-27", baseline_served: 20, latest_served: 30 });

describe("reading a facts row", () => {
  it("keeps every count the reader sent, uppercases countries, and keeps the read stamp", () => {
    expect(facts()).toEqual({
      token: "acme", company: "Acme", fieldOpen: null, read: 10, remote: 3, hybrid: 2, onsite: 1, pay: 6, agency: false,
      topField: "engineering", topFieldN: 3, countries: [{ country: "US", n: 7 }, { country: "GB", n: 2 }], readAt: NOW,
      fields: [], openN: null, openAt: null,
      places: [], newestAt: null, posted7d: null, posted7dCapped: false, payRange: null,
      // No entry_n in the row (a reader from before round 8): no count, never 0.
      entry: null,
      // No trend_day / trend_n (a reader from before round 9): no trend.
      trend: null,
    });
  });

  it("a board with nothing read has no share at all: null, never 0", () => {
    const f = facts({ read_n: 0, remote_n: 0, pay_n: 0, top_category: "engineering", countries: [{ country: "US", n: 1 }] });
    expect(f.remote).toBeNull();
    expect(f.pay).toBeNull();
    expect(f.topField).toBeNull();
    expect(f.countries).toEqual([]);
  });

  it("drops a field the board does not serve and a malformed country", () => {
    const f = facts({ top_category: "other", countries: [{ country: "United States", n: 3 }, { country: "DE", n: 0 }] });
    expect(f.topField).toBeNull();
    expect(f.countries).toEqual([]);
    expect(readFactsRow({ company: "no token" })).toBeNull();
  });

  it("the field list is the board's own, every slug with a name", () => {
    for (const f of DIRECTORY_FIELDS) expect(BOARD_CATEGORY_LABELS[f], f).toBeTruthy();
    expect(DIRECTORY_FIELDS.length).toBe(Object.keys(BOARD_CATEGORY_LABELS).length - 1);
  });
});

describe("a group's facts", () => {
  it("sum only when every board answered", () => {
    const a = facts({ company_token: "a", read_n: 10, remote_n: 3, pay_n: 6 });
    const b = facts({ company_token: "b", read_n: 5, remote_n: 1, hybrid_n: 0, onsite_n: 4, pay_n: 5, top_category: "sales", top_category_n: 5, countries: [{ country: "DE", n: 5 }] });
    const s = sumFacts([a, b])!;
    expect([s.read, s.remote, s.hybrid, s.onsite, s.pay]).toEqual([15, 4, 2, 5, 11]);
    expect(s.topField).toBe("sales");
    expect(s.countries).toEqual([{ country: "US", n: 7 }, { country: "DE", n: 5 }, { country: "GB", n: 2 }]);
    expect(sumFacts([a, undefined])).toBeNull();
  });
});

describe("growth", () => {
  it("'grew' is said only with both counts and both dates", () => {
    expect(grew(0.5)?.verdict).toBe("grew");
    expect(readGrowthRow({ company_token: "x", verdict: "grew", rate: 0.5, baseline_day: null, latest_day: "2026-12-27", baseline_served: 1, latest_served: 2 })?.verdict).toBe("unknown");
    expect(readGrowthRow({ company_token: "x", verdict: "shrank" })?.verdict).toBe("unknown");
  });
});

describe("filters and sorts read the facts and nothing else", () => {
  const remote = view("remote", facts({ company_token: "remote", remote_n: 5, pay_n: 1 }));
  const office = view("office", facts({ company_token: "office", remote_n: 0, hybrid_n: 0, pay_n: 9, countries: [{ country: "DE", n: 6 }, { country: "US", n: 4 }] }), grew(0.4));
  const unread = view("unread", null);

  it("a fact filter never matches a board whose fact was not read", () => {
    const f = { ...NO_FILTERS, modes: ["remote" as const] };
    expect([remote, office, unread].filter((v) => rowMatches(v, f)).map((v) => v.row.token)).toEqual(["remote"]);
    expect([remote, office, unread].filter((v) => rowMatches(v, { ...NO_FILTERS, pay: true })).map((v) => v.row.token)).toEqual(["office"]);
    expect([remote, office, unread].filter((v) => rowMatches(v, { ...NO_FILTERS, country: "DE" })).map((v) => v.row.token)).toEqual(["office"]);
    expect([remote, office, unread].filter((v) => rowMatches(v, { ...NO_FILTERS, growing: true })).map((v) => v.row.token)).toEqual(["office"]);
  });

  it("a name search folds case and accents", () => {
    const n = view("nestle", null, null, { name: "Nestlé" });
    expect(rowMatches(n, { ...NO_FILTERS, query: "NESTLE" })).toBe(true);
    expect(rowMatches(n, { ...NO_FILTERS, query: "acme" })).toBe(false);
  });

  it("a row with no figure for the sort sinks, in list order", () => {
    expect(sortRows([unread, office, remote], "remote").map((v) => v.row.token)).toEqual(["remote", "office", "unread"]);
    expect(sortRows([unread, remote, office], "growth").map((v) => v.row.token)).toEqual(["office", "unread", "remote"]);
  });

  it("the location filter offers the countries the facts named, most boards first", () => {
    expect(countryOptions([remote, office, unread])).toEqual(["US", "DE", "GB"]);
  });
});

describe("at a glance", () => {
  it("each figure counts over the boards that could answer it", () => {
    const g = glanceOf([
      view("a", facts({ company_token: "a", remote_n: 1, pay_n: 6 }), grew(0.3)),
      view("b", facts({ company_token: "b", remote_n: 0, pay_n: 4, top_category: "sales" }), readGrowthRow({ company_token: "b", verdict: "no-growth" })),
      view("c", facts({ company_token: "c", read_n: 0 }), readGrowthRow({ company_token: "c", verdict: "unknown" })),
      view("d", facts({ company_token: "d" }), null, { collided: true }),
    ]);
    expect(g).toEqual({ measured: 2, remote: 1, payMost: 1, grew: 1, growthKnown: 2, topField: { field: "engineering", boards: 1 }, readAt: NOW });
  });
});

describe("links", () => {
  it("carry the scope the figure was counted over, and the field in field mode", () => {
    expect(rolesHref(["pwc-us", "pwc-uk"])).toBe("/jobs?company=pwc-us%2Cpwc-uk");
    expect(rolesHref(["acme"], { field: "sales" })).toBe("/jobs?company=acme&category=sales");
    expect(rolesHref(["cvshealth~wd1~CVS_Health_Careers"])).toBe("/jobs?company=cvshealth~wd1~CVS_Health_Careers");
  });
});

describe("the fields and the open count a row carries", () => {
  it("keeps up to three known fields, never 'other', and the open count only with its date", () => {
    const f = facts({ fields: [{ category: "engineering", n: 5 }, { category: "other", n: 4 }, { category: "sales", n: 2 }, { category: "design", n: 1 }, { category: "legal", n: 1 }], open_n: 120, open_at: NOW });
    expect(f.fields).toEqual([{ field: "engineering", n: 5 }, { field: "sales", n: 2 }, { field: "design", n: 1 }]);
    expect([f.openN, f.openAt]).toEqual([120, NOW]);
    expect(facts({ open_n: 120, open_at: null }).openN).toBeNull();
    expect(facts({ open_n: null, open_at: NOW }).openAt).toBeNull();
  });

  it("a group sums its open counts only when every board has one", () => {
    const a = facts({ company_token: "a", open_n: 10, open_at: "2026-12-27T10:00:00Z" });
    const b = facts({ company_token: "b", open_n: 5, open_at: "2026-12-27T09:00:00Z" });
    expect(sumFacts([a, b])).toMatchObject({ openN: 15, openAt: "2026-12-27T09:00:00Z" });
    expect(sumFacts([a, facts({ company_token: "c" })])?.openN).toBeNull();
  });
});

describe("the well-known tiles", () => {
  const entries = [
    { name: "Listed", tier: 1 as const, tokens: ["listed"] },
    { name: "Counted", tier: 1 as const, tokens: ["c1", "c2"] },
    { name: "Zero", tier: 1 as const, tokens: ["zero"] },
    { name: "Nothing", tier: 2 as const, tokens: ["nothing"] },
    { name: "Waiting", tier: 2 as const, tokens: ["waiting"] },
  ];
  const byTok: Record<string, TileCount | null | undefined> = {
    listed: { open: 99, at: NOW },
    c1: { open: 7, at: NOW },
    c2: { open: 3, at: "2026-12-27T11:00:00Z" },
    zero: { open: 0, at: NOW },
    nothing: null,
  };
  const factsFor = (toks: string[]) => sumCounts(toks.map((t) => byTok[t]));
  const opts = { scopeMax: 12, collided: () => false };

  it("keeps the editorial order: the list's own row, a summed open count, skips a 0 and an uncounted entry, holds one still loading", () => {
    const out = resolveKnown(entries, [row("listed", { open: 50 })], factsFor, opts);
    expect(out.map((k) => [k.name, k.loading, k.row?.open ?? null])).toEqual([
      ["Listed", false, 50],
      ["Counted", false, 10],
      ["Waiting", true, null],
    ]);
    // A sum is dated by its oldest count.
    expect(out[1].row).toMatchObject({ token: "c1", scope: ["c1", "c2"], group: true, openAt: "2026-12-27T11:00:00Z" });
  });

  it("an entry the list counts 0 is skipped; with no reader able to count, only the list's own rows remain", () => {
    expect(resolveKnown(entries, [row("listed", { open: 0 })], factsFor, opts).map((k) => k.name)).toEqual(["Counted", "Waiting"]);
    expect(resolveKnown(entries, [row("listed", { open: 50 })], () => null, opts).map((k) => k.name)).toEqual(["Listed"]);
  });

  it("a group is summed only when every board was counted", () => {
    expect(sumCounts([{ open: 2, at: NOW }, undefined])).toBeUndefined();
    expect(sumCounts([{ open: 2, at: NOW }, null])).toBeNull();
    expect(sumCounts([])).toBeNull();
  });

  it("a list row whose scope adds a sub-site the entry leaves out is not the entry's figure", () => {
    const out = resolveKnown(entries.slice(1, 2), [row("c1", { scope: ["c1", "c2", "c1-referral"], open: 99, group: true })], factsFor, opts);
    expect(out[0].row).toMatchObject({ scope: ["c1", "c2"], open: 10 });
    expect(out[0].tokens).toEqual(["c1", "c2"]);
  });

  it("asks the open count only for the entries the list does not count as one exact row", () => {
    expect(openCountTokens(entries, [row("listed", { open: 50 })], 12)).toEqual(["c1", "c2", "zero", "nothing", "waiting"]);
  });
});

describe("the insight lists", () => {
  it("rank a share only over enough roles read, and growth only for a single board that grew", () => {
    const big = (tok: string, remote: number) => view(tok, facts({ company_token: tok, read_n: INSIGHT_MIN_READ, remote_n: remote }));
    const vs = [big("a", 5), big("b", 15), view("small", facts({ read_n: 5, remote_n: 5 })), big("none", 0), view("g", null, grew(0.3)), view("grp", null, grew(0.9), { group: true })];
    expect(insightRows(vs, "remote").map((r) => r.view.row.token)).toEqual(["b", "a"]);
    expect(insightRows(vs, "growing").map((r) => [r.view.row.token, r.value])).toEqual([["g", 0.3]]);
  });
});

describe("the A to Z sort", () => {
  it("orders by name, folded, ignoring a leading symbol", () => {
    const vs = [view("b", null, null, { name: "beta" }), view("a", null, null, { name: "_Alpha" }), view("c", null, null, { name: "Ćeta" })];
    expect(sortRows(vs, "name").map((v) => v.row.name)).toEqual(["_Alpha", "beta", "Ćeta"]);
  });
});

describe("a share the page acts on needs TILE_MIN_READ roles read", () => {
  // Nine roles read, all remote and all stating pay: no share to act on.
  const thin = view("thin", facts({ company_token: "thin", read_n: 9, remote_n: 9, hybrid_n: 0, onsite_n: 0, pay_n: 9 }));
  const solid = view("solid", facts({ company_token: "solid", read_n: 10, remote_n: 2, pay_n: 6 }));

  it("the remote and pay sorts rank a thin read below every read that counts", () => {
    expect(sortRows([thin, solid], "remote").map((v) => v.row.token)).toEqual(["solid", "thin"]);
    expect(sortRows([thin, solid], "pay").map((v) => v.row.token)).toEqual(["solid", "thin"]);
  });

  it("the pay filter does not match a thin read, and the glance does not count it", () => {
    expect([thin, solid].filter((v) => rowMatches(v, { ...NO_FILTERS, pay: true })).map((v) => v.row.token)).toEqual(["solid"]);
    expect(glanceOf([thin, solid]).payMost).toBe(1);
  });
});

describe("a group's capped week", () => {
  it("is marked as pooled, so its basis can say the floor holds on one board", () => {
    const a = facts({ company_token: "a", posted_7d_n: 400, posted_7d_capped: true });
    const b = facts({ company_token: "b", posted_7d_n: 3, posted_7d_capped: false });
    const g = sumFacts([a, b])!;
    expect(g.posted7dCapped).toBe(true);
    expect(g.pooled).toBe(true);
    expect(a.pooled).toBeFalsy();
  });
});

describe("'most' is more than half, everywhere", () => {
  it("half is not most; the pay filter and the glance agree", () => {
    expect(isMost(5, 10)).toBe(false);
    expect(isMost(6, 10)).toBe(true);
    const half = view("h", facts({ company_token: "h", pay_n: 5 }));
    const most = view("m", facts({ company_token: "m", pay_n: 6 }));
    expect([half, most].filter((v) => rowMatches(v, { ...NO_FILTERS, pay: true })).map((v) => v.row.token)).toEqual(["m"]);
    expect(glanceOf([half, most]).payMost).toBe(1);
  });
});

describe("the tile's insight reads", () => {
  it("keeps places, the newest date, the week's count and a posted-pay range only when whole", () => {
    const f = facts({
      places: [{ place: "New York, NY", n: 3 }, { place: "", n: 2 }, { place: "Austin, TX", n: 0 }],
      newest_at: NOW, posted_7d_n: 4, posted_7d_capped: false,
      pay_currency: "USD", pay_range_n: 6, pay_mid_min: 110000, pay_mid_max: 140000,
    });
    expect(f.places).toEqual([{ place: "New York, NY", n: 3 }]);
    expect(f).toMatchObject({ newestAt: NOW, posted7d: 4, posted7dCapped: false, payRange: { currency: "USD", n: 6, lo: 110000, hi: 140000 } });
    expect(facts({ pay_currency: "usd", pay_range_n: 6, pay_mid_min: 1, pay_mid_max: 2 }).payRange).toBeNull();
    expect(facts({ pay_currency: "USD", pay_range_n: 6, pay_mid_min: 200, pay_mid_max: 100 }).payRange).toBeNull();
    expect(facts({ read_n: 0, newest_at: NOW, posted_7d_n: 4 })).toMatchObject({ newestAt: null, posted7d: null });
  });

  it("a group merges places, keeps the newest date, sums the week, and states no pay range", () => {
    const a = facts({ company_token: "a", places: [{ place: "NYC", n: 3 }], newest_at: "2026-12-26T00:00:00Z", posted_7d_n: 2, pay_currency: "USD", pay_range_n: 9, pay_mid_min: 1, pay_mid_max: 2 });
    const b = facts({ company_token: "b", places: [{ place: "NYC", n: 1 }, { place: "LA", n: 2 }], newest_at: NOW, posted_7d_n: 5, posted_7d_capped: true });
    const g = sumFacts([a, b])!;
    expect(g.places).toEqual([{ place: "NYC", n: 4 }, { place: "LA", n: 2 }]);
    expect(g).toMatchObject({ newestAt: NOW, posted7d: 7, posted7dCapped: true, payRange: null });
  });
});

describe("distinct views", () => {
  it("keeps each board once, by token or by any board of a group", () => {
    const vs = [view("a", null), view("b", null, null, { scope: ["b", "a2"] }), view("a", null), view("a2", null), view("c", null)];
    expect(distinctViews(vs).map((v) => v.row.token)).toEqual(["a", "b", "c"]);
  });
});
