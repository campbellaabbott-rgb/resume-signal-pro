/**
 * YOUR MARKET, AS DATA (account tools, 2026-12-19).
 *
 * The summary prints only what the sampled rows state: pay from rows with a
 * stated figure in the majority currency (nothing under five), the work-mode
 * split from rows that state a mode (never the `remote` boolean), employers by
 * rows, requirement terms from fit-batch's own matched/missing lists. The
 * fetch makes one list call of at most 50 rows and scores them in twenties,
 * stops at a refused scorer and says why, and throws only when the board
 * itself does not answer.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  invokes: [] as Array<{ fn: string; body: Record<string, unknown> }>,
  board: [] as Array<Record<string, unknown>>,
  listRes: { jobs: [] as Array<Record<string, unknown>>, total: 120 as number | null } as Record<string, unknown>,
  boardDown: false,
  terms: ["Data Analyst"] as string[],
  place: { kind: "near", label: "Austin, TX", filter: { location: "Austin", country: "US" }, wider: null } as unknown,
  fitStatus: 200,
  fitFailAfter: Infinity,
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: {
      invoke: vi.fn(async (fn: string, { body }: { body: Record<string, unknown> }) => {
        h.invokes.push({ fn, body });
        if (fn === "job-fit" && body.action === "fit-terms") return { data: { terms: h.terms, placeSearch: h.place }, error: null };
        if (fn === "job-fit" && body.action === "fit-batch") {
          const n = h.invokes.filter((i) => i.body.action === "fit-batch").length;
          if (n > h.fitFailAfter) return { data: null, error: { context: { status: h.fitStatus } } };
          const ids = body.ids as string[];
          return {
            data: {
              fits: Object.fromEntries(ids.map((id) => [id, 10])),
              matched: Object.fromEntries(ids.map((id) => [id, ["sql"]])),
              missing: Object.fromEntries(ids.map((id, i) => [id, i % 2 ? ["tableau", "python"] : ["tableau"]])),
            },
            error: null,
          };
        }
        return { data: null, error: null };
      }),
    },
  },
}));

vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: vi.fn(async ({ body }: { body: Record<string, unknown> }) => {
    h.board.push(body);
    if (h.boardDown) return { data: null, error: new Error("down") };
    return { data: h.listRes, error: null };
  }),
}));

import {
  fetchMarket, liveCount, marketRowOf, modeSplit, statedPay, summarizeMarket, topEmployers, topTerms,
  MARKET_SAMPLE, READ_TIMEOUT_MS, ReadTimeout, withTimeout, type MarketRow,
} from "@/lib/market-sample";

const RESUME = "Data analyst with five years of SQL, dashboards and reporting at a logistics firm in Austin, Texas. ".repeat(3);
const mr = (i: number, extra: Partial<MarketRow> = {}): MarketRow => ({
  id: `greenhouse:acme:${i}`, company: "Acme", workMode: null, salaryMinAnnual: null, salaryMaxAnnual: null, salaryCurrency: null, ...extra,
});
const raw = (i: number, extra: Record<string, unknown> = {}) => ({
  id: `greenhouse:co${i % 4}:${i}`, company: `Co ${i % 4}`, title: "Data Analyst", remote: true, workMode: null,
  salaryMinAnnual: null, salaryMaxAnnual: null, salaryCurrency: null, ...extra,
});

beforeEach(() => {
  h.invokes = []; h.board = []; h.boardDown = false; h.terms = ["Data Analyst"]; h.fitStatus = 200; h.fitFailAfter = Infinity;
  h.place = { kind: "near", label: "Austin, TX", filter: { location: "Austin", country: "US" }, wider: null };
  h.listRes = { jobs: Array.from({ length: 50 }, (_, i) => raw(i)), total: 120 };
});

describe("a board row as the summary reads it", () => {
  it("keeps the stated fields and drops what is not a statement", () => {
    expect(marketRowOf({ id: "a:b:1", company: " Acme ", workMode: "hybrid", salaryMinAnnual: 50000, salaryMaxAnnual: 70000, salaryCurrency: "USD", remote: true }))
      .toEqual({ id: "a:b:1", company: "Acme", title: "", workMode: "hybrid", salaryMinAnnual: 50000, salaryMaxAnnual: 70000, salaryCurrency: "USD" });
    // `remote: true` is not a stated work mode; a bad currency is no currency; zero pay is no pay.
    expect(marketRowOf({ id: "a:b:2", workMode: "anywhere", remote: true, salaryMinAnnual: 0, salaryCurrency: "dollars" }))
      .toMatchObject({ workMode: null, salaryMinAnnual: null, salaryCurrency: null });
    expect(marketRowOf({ company: "No id" })).toBeNull();
  });
});

describe("employers", () => {
  it("counts rows per employer, case-insensitively, most first, ties by name, five at most", () => {
    const rows = [mr(1, { company: "Beta" }), mr(2, { company: "acme" }), mr(3, { company: "Acme" }), mr(4, { company: "Gamma" }),
      mr(5, { company: "Delta" }), mr(6, { company: "Eps" }), mr(7, { company: "Zeta" }), mr(8, { company: "" })];
    const top = topEmployers(rows);
    expect(top[0]).toEqual({ company: "acme", n: 2 });
    expect(top.map((e) => e.company)).toEqual(["acme", "Beta", "Delta", "Eps", "Gamma"]);
  });
});

describe("stated pay", () => {
  it("prints nothing but the count under five stating rows", () => {
    const rows = [1, 2, 3, 4].map((i) => mr(i, { salaryMinAnnual: 50000 + i * 1000, salaryCurrency: "USD" }));
    expect(statedPay(rows)).toEqual({ stated: 4, pay: null });
    expect(statedPay([mr(1)])).toEqual({ stated: 0, pay: null });
  });

  it("uses the currency most rows state, and only those rows", () => {
    const usd = [60, 70, 80, 90, 100].map((k, i) => mr(i, { salaryMinAnnual: k * 1000, salaryMaxAnnual: (k + 20) * 1000, salaryCurrency: "USD" }));
    const eur = [mr(10, { salaryMinAnnual: 1_000_000, salaryMaxAnnual: 2_000_000, salaryCurrency: "EUR" })];
    const out = statedPay([...usd, ...eur, mr(20)]);
    expect(out.stated).toBe(6);
    expect(out.pay).toEqual({ currency: "USD", stated: 5, low: 60000, high: 120000, midLow: 80000, midHigh: 100000 });
  });

  it("reads a row stating one end as that figure at both ends", () => {
    const rows = [1, 2, 3, 4, 5].map((i) => mr(i, { salaryMaxAnnual: i * 10000, salaryCurrency: "GBP" }));
    expect(statedPay(rows).pay).toMatchObject({ currency: "GBP", low: 10000, high: 50000, midLow: 20000, midHigh: 40000 });
  });
});

describe("the work-mode split", () => {
  it("counts only rows that state a mode, and nothing under five", () => {
    const four = ["remote", "hybrid", "onsite", "onsite"].map((m, i) => mr(i, { workMode: m as MarketRow["workMode"] }));
    expect(modeSplit([...four, mr(9)])).toEqual({ stated: 4, modes: null });
    expect(modeSplit([...four, mr(8, { workMode: "remote" }), mr(9)]).modes).toEqual({ stated: 5, remote: 2, hybrid: 1, onsite: 2 });
  });

  it("is not shown for a search filtered to remote", () => {
    const rows = [1, 2, 3, 4, 5].map((i) => mr(i, { workMode: "remote" }));
    const s = summarizeMarket({ rows, res: { total: 5 }, retrieval: { by: "industry" }, search: { q: "x", workMode: "remote" }, at: "2026-12-19T10:00:00Z", fit: [], fitUnavailable: null });
    expect(s.modeFiltered).toBe(true);
    expect(s.modes).toBeNull();
  });
});

describe("requirement terms", () => {
  it("counts postings per term, marks the ones the résumé names, most named first", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const out = topTerms([{
      matched: Object.fromEntries(ids.map((id) => [id, ["SQL"]])),
      missing: Object.fromEntries(ids.map((id, i) => [id, i < 3 ? ["tableau", "python"] : ["tableau"]])),
    }]);
    expect(out.read).toBe(5);
    expect(out.top).toEqual([
      { term: "sql", postings: 5, inResume: true },
      { term: "tableau", postings: 5, inResume: false },
      { term: "python", postings: 3, inResume: false },
    ]);
  });

  it("does not count one posting twice across batches, and ranks nothing under five readable postings", () => {
    const p = { matched: { a: ["sql"] }, missing: { b: ["python"] } };
    expect(topTerms([p, p])).toEqual({ read: 2, top: [] });
  });

  it("leaves out the searched title itself", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const out = topTerms([{ matched: Object.fromEntries(ids.map((id) => [id, ["data analyst", "sql"]])) }], 8, 5, "Data Analyst");
    expect(out.top.map((x) => x.term)).toEqual(["sql"]);
  });

  it("keeps eight at most", () => {
    const terms = Array.from({ length: 12 }, (_, i) => `term${String(i).padStart(2, "0")}`);
    const ids = ["a", "b", "c", "d", "e"];
    const out = topTerms([{ missing: Object.fromEntries(ids.map((id) => [id, terms])) }]);
    expect(out.top).toHaveLength(8);
  });
});

describe("the live count", () => {
  it("is the board's total, else its floor, else the sample", () => {
    expect(liveCount({ total: 812 }, 50)).toEqual({ n: 812, atLeast: false });
    expect(liveCount({ total: null, totalAtLeast: 300 }, 50)).toEqual({ n: 300, atLeast: true });
    expect(liveCount({ total: null, hasMore: true }, 50)).toEqual({ n: 50, atLeast: true });
    expect(liveCount({ total: null }, 7)).toEqual({ n: 7, atLeast: false });
    expect(liveCount(null, 0)).toBeNull();
  });
});

describe("fetching the sample", () => {
  it("reads the résumé's role and place, makes ONE list call of 50, and scores in twenties", async () => {
    h.listRes = {
      jobs: Array.from({ length: 50 }, (_, i) => raw(i, i < 10 ? { workMode: i % 2 ? "remote" : "hybrid", salaryMinAnnual: 60000 + i * 1000, salaryMaxAnnual: 80000 + i * 1000, salaryCurrency: "USD" } : {})),
      total: 120,
    };
    const s = await fetchMarket(RESUME, "technology", () => new Date("2026-12-19T12:00:00Z"));
    expect(h.board).toEqual([{ action: "list", limit: MARKET_SAMPLE, q: "Data Analyst", location: "Austin", country: "US" }]);
    const batches = h.invokes.filter((i) => i.body.action === "fit-batch").map((i) => (i.body.ids as string[]).length);
    expect(batches).toEqual([20, 20, 10]);
    expect(s.retrieval).toEqual({ by: "resume", role: "Data Analyst", place: { kind: "near", label: "Austin, TX" } });
    expect(s.at).toBe("2026-12-19T12:00:00.000Z");
    expect(s.sampled).toBe(50);
    expect(s.live).toEqual({ n: 120, atLeast: false });
    expect(s.employers).toHaveLength(4);
    expect(s.pay?.stated).toBe(10);
    expect(s.modes).toEqual({ stated: 10, remote: 5, hybrid: 5, onsite: 0 });
    expect(s.terms?.read).toBe(50);
    expect(s.terms?.top.map((x) => [x.term, x.inResume])).toEqual([["sql", true], ["tableau", false], ["python", false]]);
    expect(s.termsUnavailable).toBeNull();
  });

  it("keeps the title matches of a title search", async () => {
    h.listRes = { jobs: [raw(1), raw(2, { matchScope: "description" }), raw(3)], total: 3 };
    const s = await fetchMarket(RESUME, null);
    expect(s.sampled).toBe(2);
  });

  it("stops at the fit allowance and keeps what it read", async () => {
    h.fitFailAfter = 1; h.fitStatus = 429;
    const s = await fetchMarket(RESUME, null);
    expect(h.invokes.filter((i) => i.body.action === "fit-batch")).toHaveLength(2);
    expect(s.termsUnavailable).toBe("limit");
    expect(s.terms?.read).toBe(20);
  });

  it("says the terms are unavailable when the scorer refuses the first batch", async () => {
    h.fitFailAfter = 0; h.fitStatus = 503;
    const s = await fetchMarket(RESUME, null);
    expect(s.terms).toBeNull();
    expect(s.termsUnavailable).toBe("failed");
    expect(s.sampled).toBe(50);
  });

  it("falls back to the scan's field when no title can be read", async () => {
    h.terms = []; h.place = null;
    const s = await fetchMarket(RESUME, "healthcare");
    expect(s.retrieval).toEqual({ by: "industry" });
    expect(h.board).toHaveLength(1);
    expect(h.board[0].limit).toBe(MARKET_SAMPLE);
    expect(typeof h.board[0].q === "string" || typeof h.board[0].category === "string").toBe(true);
  });

  it("reads nothing from the board when there is neither a title nor a field", async () => {
    h.terms = []; h.place = null;
    const s = await fetchMarket(RESUME, null);
    expect(h.board).toEqual([]);
    expect(s.sampled).toBe(0);
    expect(s.search).toBeNull();
  });

  it("throws a MarketError when the board does not answer", async () => {
    h.boardDown = true;
    await expect(fetchMarket(RESUME, null)).rejects.toMatchObject({ name: "MarketError", kind: "failed" });
  });

  it("gives up on a read after 15 seconds", async () => {
    vi.useFakeTimers();
    try {
      const late = withTimeout(new Promise((r) => setTimeout(() => r("late"), 20_000)));
      const caught = late.catch((e) => e);
      await vi.advanceTimersByTimeAsync(READ_TIMEOUT_MS + 1);
      expect(await caught).toBeInstanceOf(ReadTimeout);
      expect(await withTimeout(Promise.resolve("on time"))).toBe("on time");
    } finally { vi.useRealTimers(); }
  });
});
