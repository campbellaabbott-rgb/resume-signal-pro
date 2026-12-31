/**
 * COMPANIES ROUND 15 (2026-12-31).
 *
 * WHAT WAS WRONG.
 *  1. (r14, noticed) A company page's Watch, on a reader who already held a
 *     watch over the same boards that sends no email (saved before the digest
 *     flag existed), answered "already watching" and left it silent, or wrote
 *     a second row beside it. /companies' Follow switches such a watch on and
 *     says so; the company page now does the same, under either name.
 *  2. (follow-company.ts) /companies' Follow, on a name clash with a silent
 *     watch over other boards, widened it and answered "already following":
 *     still no email.
 *  3. (r14 review L6) A board instance reused for another company printed the
 *     previous company's "settled" state for a frame: the settled flags and
 *     the rail's wait were reset in an effect, after the first paint.
 *  4. The company page's Pay section waited for a "pay stated on k of n" the
 *     page never had. It now reads it from the directory's facts reader (the
 *     newest dated open roles, the same reading /companies' tiles print),
 *     with the posted pay range, each with its count and read time.
 *  5. (r14 review L8) No page-level test of /companies' kept-company store.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { setLanderManifestForTests } from "@/lib/seo/lander-manifest";
import { followSignedIn } from "@/lib/follow-company";
import { useRailSettled, useSettledFor, RAIL_SETTLE_MAX_MS } from "@/components/jobs/company/CompanyLander";
import { PaySummary, payFacts, payStatedFromFacts } from "@/components/jobs/company/PaySummary";
import type { BoardFacts } from "@/components/companies/directory-model";
import { resetDirectoryReaders } from "@/components/companies/use-directory-facts";

type Call = { table: string; op: string; args: unknown[]; filters: Array<[string, unknown]> };
const invoke = vi.fn();
const calls: Call[] = [];
const toasts: Array<{ title?: string; description?: string }> = [];
let heldList: Array<{ name: string; params: unknown; digest_opt_in: boolean }> = [];
/** What an insert into user_job_searches answers. */
let insertError: { code?: string; message?: string } | null = null;
/** What a read of one row by name answers. */
let rowByName: { params: unknown; digest_opt_in?: boolean } | null = null;
let rpcAnswer: (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> = async () => ({ data: [], error: null });

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: (table: string) => stubTable(table),
    rpc: (fn: string, args?: Record<string, unknown>) => rpcAnswer(fn, args),
  },
}));
const SIGNED_IN = { user: { id: "u1" }, session: { user: { id: "u1" }, access_token: "t" } };
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => SIGNED_IN }));
vi.mock("@/hooks/use-toast", () => ({
  toast: (t: { title?: string; description?: string }) => { toasts.push(t); return { id: "1", dismiss() {}, update() {} }; },
  useToast: () => ({ toast: () => ({}), dismiss() {}, toasts: [] }),
}));
function stubTable(table: string) {
  const c: Call = { table, op: "select", args: [], filters: [] };
  const th: Record<string, unknown> = {};
  for (const k of ["select", "order", "not", "in", "gte", "lte", "is"]) th[k] = () => th;
  for (const op of ["insert", "update", "upsert", "delete"]) th[op] = (...args: unknown[]) => { c.op = op; c.args = args; calls.push(c); return th; };
  th.eq = (col: string, v: unknown) => { c.filters.push([col, v]); return th; };
  th.limit = async () => ({ data: table === "user_job_searches" ? heldList : [], error: null });
  th.maybeSingle = async () => ({ data: table === "user_job_searches" ? rowByName : null, error: null });
  th.single = async () => ({ data: null });
  th.then = (ok: (v: unknown) => void, bad?: (e: unknown) => void) =>
    Promise.resolve(table === "user_job_searches" && c.op === "insert" ? { data: null, error: insertError } : { data: [], error: null }).then(ok, bad);
  return th;
}
import Jobs from "../../pages/Jobs";

vi.setConfig({ testTimeout: 30_000 });
const SLOW = { timeout: 15_000 } as const;
const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const A = "acme~wd1~ext";
const B = "acme~wd1~campus";
const C = "acme~wd1~careers_alt";
const POOL = { [A]: `/jobs/company/${A}`, [B]: `/jobs/company/${A}`, [C]: `/jobs/company/${A}` };
const readAt = minsAgo(39);
const row = (token: string, n: number) => ({
  id: `workday:${token}:${n}`, source: "workday", token, company: "Acme", title: `Analyst ${n}`, location: "New York, NY, USA", country: "US",
  salary: null, salaryMinAnnual: null, salaryMaxAnnual: null, salaryPeriod: null, salaryCurrency: null,
  workMode: "onsite", employmentType: "full_time", experienceBand: "mid", minYears: 3, category: "finance", department: null, agency: false,
  postedAt: readAt, lastSeen: readAt, recheckedAt: readAt, applyUrl: `https://apply.example/${token}/${n}`, remote: false,
});
function mountEmployersPage(pool = true) {
  // A settled manifest either way: the pay reading waits for it (review L6).
  setLanderManifestForTests(pool ? POOL : {});
  const path = `/jobs/company/${A}`;
  window.history.replaceState({}, "", path);
  return render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/jobs/company/:companyToken" element={<Jobs />} /></Routes></MemoryRouter>);
}
const searchWrites = (op: string) => calls.filter((c) => c.table === "user_job_searches" && c.op === op);
const watchButton = () => screen.findByRole("button", { name: /^Watch/ }, SLOW);

beforeEach(() => {
  try { sessionStorage.clear(); localStorage.clear(); } catch { /* blocked */ }
  calls.length = 0; toasts.length = 0; heldList = []; insertError = null; rowByName = null;
  rpcAnswer = async () => ({ data: [], error: null });
  resetDirectoryReaders();
  invoke.mockReset();
  invoke.mockImplementation(async (fn: string, o: { body?: Record<string, unknown> } | undefined) => {
    const b = o?.body ?? {};
    if (fn !== "job-board" || b.action !== "list") return { data: {} };
    if (b.facetCounts) return { data: { categories: {} } };
    const cs = Array.isArray(b.companies) ? (b.companies as string[]) : [String(b.company ?? A)];
    if (b.countOnly) return { data: { total: cs.length * 4 } };
    const jobs = cs.flatMap((t) => [row(t, 1), row(t, 2), row(t, 3), row(t, 4)]);
    return { data: { jobs, total: jobs.length, totalAllCompanies: jobs.length, companies: [], companiesCount: cs.length, categories: {}, failedSources: [], failedCount: 0, refreshedAt: null, hasMore: false, unknownCompanies: [] } };
  });
});
afterEach(() => { cleanup(); setLanderManifestForTests(null); vi.useRealTimers(); });

// ── 1. A SILENT WATCH ON A COMPANY PAGE IS SWITCHED ON ─────────────────────

describe("a Watch on a company page over a watch that sends no email", () => {
  it("under another name: switches that watch on, writes no second row, and says it is watching", async () => {
    heldList = [{ name: "New roles at ACME", params: { company: A, companies: [A, B, C] }, digest_opt_in: false }];
    mountEmployersPage();
    fireEvent.click(await watchButton());
    await waitFor(() => expect(toasts.length).toBeGreaterThan(0), SLOW);
    expect(searchWrites("insert"), "a second row beside the silent one").toEqual([]);
    const up = searchWrites("update");
    expect(up).toHaveLength(1);
    expect(up[0].args[0]).toEqual({ digest_opt_in: true, digest_cadence: "daily" });
    expect(up[0].filters).toEqual([["user_id", "u1"], ["name", "New roles at ACME"]]);
    expect(toasts.at(-1)!.title).toMatch(/^Watching/);
    expect(toasts.at(-1)!.description ?? "").toMatch(/email you/);
  });

  it("under the same name over fewer boards: widens it and switches it on, never 'already watching'", async () => {
    heldList = [{ name: "New roles at Acme", params: { company: A }, digest_opt_in: false }];
    insertError = { code: "23505", message: "duplicate key value" };
    rowByName = { params: { company: A }, digest_opt_in: false };
    mountEmployersPage();
    fireEvent.click(await watchButton());
    await waitFor(() => expect(toasts.length).toBeGreaterThan(0), SLOW);
    const up = searchWrites("update");
    expect(up).toHaveLength(1);
    expect(up[0].args[0]).toMatchObject({ digest_opt_in: true, digest_cadence: "daily", params: { company: A, companies: expect.arrayContaining([A, B, C]) } });
    expect(toasts.at(-1)!.title).toMatch(/^Watching/);
    expect(toasts.at(-1)!.title).not.toMatch(/already/);
  });

  it("under the same name, already mailing: widens it and says already watching, the mail flag untouched", async () => {
    insertError = { code: "23505", message: "duplicate key value" };
    rowByName = { params: { company: A }, digest_opt_in: true };
    mountEmployersPage();
    fireEvent.click(await watchButton());
    await waitFor(() => expect(toasts.length).toBeGreaterThan(0), SLOW);
    const up = searchWrites("update");
    expect(up).toHaveLength(1);
    expect(up[0].args[0]).toEqual({ params: { company: A, companies: expect.arrayContaining([A, B, C]) } });
    expect(toasts.at(-1)!.title).toMatch(/already watching/);
  });

  it("control: a mailing watch under another name still answers already watching and writes nothing", async () => {
    heldList = [{ name: "New roles at ACME", params: { company: A, companies: [A, B, C] }, digest_opt_in: true }];
    mountEmployersPage();
    fireEvent.click(await watchButton());
    await waitFor(() => expect(toasts.length).toBeGreaterThan(0), SLOW);
    expect(searchWrites("insert")).toEqual([]);
    expect(searchWrites("update")).toEqual([]);
    expect(toasts.at(-1)!.title).toMatch(/already watching/);
  });
});

// ── 2. /companies' FOLLOW ON A SAME-NAME SILENT WATCH ───────────────────────

describe("/companies' Follow on a name clash with a silent watch over other boards", () => {
  const fakeDb = (held: Array<{ name: string; params: unknown; digest_opt_in?: boolean }>) => {
    const ops: Array<{ op: string; arg?: unknown }> = [];
    const chain = (result: unknown) => {
      const c: Record<string, unknown> = {};
      for (const m of ["eq", "limit", "select"]) c[m] = () => c;
      (c as { then: unknown }).then = (res: (v: unknown) => unknown) => Promise.resolve(result).then(res);
      return c;
    };
    const table = {
      select: () => chain({ data: held, error: null }),
      insert: (r: unknown) => { ops.push({ op: "insert", arg: r }); return Promise.resolve({ error: { code: "23505", message: "duplicate key" } }); },
      update: (r: unknown) => { ops.push({ op: "update", arg: r }); return chain({ error: null }); },
    };
    return { db: { from: () => table }, ops };
  };

  it("widens it AND switches its email on, and says saved", async () => {
    const { db, ops } = fakeDb([{ name: "New roles at PwC", params: { company: "pwc-us" }, digest_opt_in: false }]);
    expect(await followSignedIn(db, { userId: "u", name: "New roles at PwC", row: { token: "pwc-uk", scope: ["pwc-uk"] }, language: "en" })).toBe("saved");
    expect(ops.filter((o) => o.op === "update").map((o) => o.arg)).toEqual([
      { params: { company: "pwc-us", companies: ["pwc-us", "pwc-uk"] }, digest_opt_in: true, digest_cadence: "daily" },
    ]);
  });

  it("a mailing one is only widened, and stays 'already following'", async () => {
    const { db, ops } = fakeDb([{ name: "New roles at PwC", params: { company: "pwc-us" }, digest_opt_in: true }]);
    expect(await followSignedIn(db, { userId: "u", name: "New roles at PwC", row: { token: "pwc-uk", scope: ["pwc-uk"] }, language: "en" })).toBe("exists");
    expect(ops.filter((o) => o.op === "update").map((o) => o.arg)).toEqual([{ params: { company: "pwc-us", companies: ["pwc-us", "pwc-uk"] } }]);
  });
});

// ── 3. A NEW COMPANY STARTS UNSETTLED, FROM ITS FIRST RENDER ─────────────────

describe("a board instance reused for another company never shows the last one's settled state (r14 review L6)", () => {
  it("useSettledFor: settled only for the key it was settled for, from the first render of a new key", () => {
    const seen: boolean[] = [];
    const { result, rerender } = renderHook(({ k }) => { const r = useSettledFor(k); seen.push(r[0]); return r; }, { initialProps: { k: "acme" } });
    expect(result.current[0]).toBe(false);
    act(() => result.current[1]("acme"));
    expect(result.current[0]).toBe(true);
    seen.length = 0;
    rerender({ k: "bolt" });
    expect(seen, "a render of the new company that read the old one's state").toEqual(seen.map(() => false));
    act(() => result.current[1]("acme")); // a late answer for the company left behind
    expect(result.current[0]).toBe(false);
    act(() => result.current[1]("bolt"));
    expect(result.current[0]).toBe(true);
    // Review L4: back to the first company before the second answered starts unsettled too.
    act(() => result.current[1](null));
    seen.length = 0;
    rerender({ k: "acme" });
    expect(seen.every((v) => v === false)).toBe(true);
  });

  it("useRailSettled: a timed-out wait for one company is not the next one's", () => {
    vi.useFakeTimers();
    const seen: boolean[] = [];
    const { result, rerender } = renderHook(({ s, k }) => { const v = useRailSettled(s, k); seen.push(v); return v; }, { initialProps: { s: false, k: "acme" } });
    act(() => { vi.advanceTimersByTime(RAIL_SETTLE_MAX_MS + 1); });
    expect(result.current).toBe(true);
    seen.length = 0;
    rerender({ s: false, k: "bolt" });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((v) => v === false), "the new company's first render read the old company's timeout").toBe(true);
    act(() => { vi.advanceTimersByTime(RAIL_SETTLE_MAX_MS + 1); });
    expect(result.current).toBe(true);
    // Review L4: back to the first company at once: its old timeout is not its new wait's.
    rerender({ s: false, k: "acme" });
    seen.length = 0;
    rerender({ s: false, k: "bolt" });
    rerender({ s: false, k: "acme" });
    expect(seen.every((v) => v === false), "an old timeout came back with its company").toBe(true);
  });
});

// ── 4. PAY, READ FROM THE NEWEST DATED ROLES ────────────────────────────────

const F = (o: Partial<BoardFacts> = {}): BoardFacts => ({
  token: "anthropic", company: "Anthropic", fieldOpen: null, read: 217, remote: 10, hybrid: 0, onsite: 200, pay: 194, agency: false,
  topField: "engineering", topFieldN: 80, countries: [], fields: [], readAt: minsAgo(3), openN: null, openAt: null,
  places: [], newestAt: null, posted7d: null, posted7dCapped: false, payRange: { currency: "USD", n: 173, lo: 270000, hi: 325000 }, entry: null, trend: null, ...o,
});
const factsRow = (tok: string, extra: Record<string, unknown> = {}) => ({
  company_token: tok, company: "Acme", field_open_n: null, read_n: 40, remote_n: 0, hybrid_n: 0, onsite_n: 40, pay_n: 30,
  agency: false, top_category: "finance", top_category_n: 25, countries: [{ country: "US", n: 40 }], read_at: minsAgo(2),
  fields: [{ category: "finance", n: 25 }], open_n: null, open_at: null, places: [], newest_at: null, posted_7d_n: null, posted_7d_capped: false,
  pay_currency: "USD", pay_range_n: 28, pay_mid_min: 90000, pay_mid_max: 140000, entry_n: null, trend_day: null, trend_n: null, ...extra,
});

describe("the company page's pay, from the newest dated roles", () => {
  it("states pay on k of the n read, with the posted range over its own count", () => {
    expect(payStatedFromFacts(F())).toMatchObject({ k: 194, n: 217, range: { currency: "USD", n: 173, lo: 270000, hi: 325000 } });
    // Zero is a reading and is said; too few roles read, a missing count or an unread board say nothing.
    expect(payStatedFromFacts(F({ pay: 0, payRange: null }))).toMatchObject({ k: 0, n: 217, range: null });
    expect(payStatedFromFacts(F({ read: 9, pay: 9 }))).toBeNull();
    expect(payStatedFromFacts(F({ pay: null }))).toBeNull();
    expect(payStatedFromFacts(null)).toBeNull();
    // Review L2: a reading with no read time is not printed (every figure carries its time).
    expect(payStatedFromFacts(F({ readAt: null }))).toBeNull();
    // A range over fewer than five roles, or a broken one, is not printed; the share still is.
    expect(payStatedFromFacts(F({ payRange: { currency: "USD", n: 4, lo: 1, hi: 2 } }))!.range).toBeNull();
    expect(payStatedFromFacts(F({ payRange: { currency: "USD", n: 50, lo: 300000, hi: 200000 } }))!.range).toBeNull();
  });

  it("one pay figure: the posted range replaces the intel reader's typical bottom when both exist", () => {
    const intel = { median_usd_floor: 250000, usd_n: 150 } as never;
    const both = payFacts(intel, minsAgo(10), payStatedFromFacts(F()));
    expect(both!.range).not.toBeNull();
    expect(both!.floor).toBeNull();
    const floorOnly = payFacts(intel, minsAgo(10), payStatedFromFacts(F({ payRange: null })));
    expect(floorOnly!.floor).not.toBeNull();
  });

  it("the figure never says 0% beside a role that states pay, nor 100% beside one that does not (review L3)", () => {
    const one = render(createElement(PaySummary, { facts: payFacts(null, null, payStatedFromFacts(F({ read: 400, pay: 1, payRange: null }))) }));
    expect(one.container.querySelector("[data-pay-share-value]")!.textContent).toBe("1%");
    cleanup();
    const most = render(createElement(PaySummary, { facts: payFacts(null, null, payStatedFromFacts(F({ read: 400, pay: 399, payRange: null }))) }));
    expect(most.container.querySelector("[data-pay-share-value]")!.textContent).toBe("99%");
    expect(((most.container.querySelector("[data-pay-meter]") as HTMLElement).firstElementChild as HTMLElement).style.width).toBe("99%");
  });

  it("draws the share as a figure and a meter, the sentence with its count and time, and the range with its basis", () => {
    const { container } = render(createElement(PaySummary, { facts: payFacts(null, null, payStatedFromFacts(F())) }));
    expect(container.querySelector("[data-pay-share-value]")!.textContent).toBe("89%");
    const meter = container.querySelector("[data-pay-meter]") as HTMLElement;
    expect(meter.getAttribute("aria-hidden")).toBe("true");
    expect((meter.firstElementChild as HTMLElement).style.width).toBe("89%");
    expect(container.querySelector("[data-pay-stated]")!.textContent).toMatch(/^Pay stated on 194 of its 217 newest dated open roles, read 3 min\S* ago\.$/);
    expect(container.querySelector("[data-pay-range]")!.textContent).toMatch(/Posted pay \$270K–\$325K a year/);
    expect(container.querySelector("[data-pay-range]")!.textContent).toMatch(/of 173 roles stating pay in USD, among its 217 newest dated open roles/);
    expect(container.querySelector("[data-pay-floor]")).toBeNull();
  });

  it("on the page: the employer's own board says how many of its newest roles state pay, and its range", async () => {
    rpcAnswer = async (fn, args) => (fn === "get_company_directory_facts"
      ? { data: ((args?.p_tokens as string[]) ?? []).map((t) => factsRow(t)), error: null }
      : { data: [], error: null });
    const { container } = mountEmployersPage(false);
    await waitFor(() => expect(container.querySelector("[data-pay-stated]")).not.toBeNull(), SLOW);
    expect(container.querySelector("[data-pay-stated]")!.textContent).toMatch(/^Pay stated on 30 of its 40 newest dated open roles/);
    expect(container.querySelector("[data-pay-range]")!.textContent).toMatch(/Posted pay \$90K–\$140K a year/);
  });

  it("on an employer's several boards: the share adds up, and no range is drawn (medians do not add)", async () => {
    rpcAnswer = async (fn, args) => (fn === "get_company_directory_facts"
      ? { data: ((args?.p_tokens as string[]) ?? []).map((t) => factsRow(t)), error: null }
      : { data: [], error: null });
    const { container } = mountEmployersPage(true);
    await waitFor(() => expect(container.querySelector("[data-pay-stated]")).not.toBeNull(), SLOW);
    expect(container.querySelector("[data-pay-stated]")!.textContent).toMatch(/^Pay stated on 90 of the 120 newest dated open roles across its 3 boards/);
    expect(container.querySelector("[data-pay-range]")).toBeNull();
  });
});
