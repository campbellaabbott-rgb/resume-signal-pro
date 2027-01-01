/**
 * COMPANIES ROUND 14 (2026-12-31): THE COMPANY PAGE'S HEADER, AND WHAT IT SENDS.
 *
 * WHAT WAS WRONG.
 *  1. The header drew the "Actively hiring" chip and nothing else: a board we
 *     read and saw no rise on, and a board we could not read, looked the same
 *     as a page that never asked. The verdict has three states
 *     (activelyHiringVerdict); the header now says the other two as facts with
 *     their reason, and never "not hiring".
 *  2. The answer line flipped its basis while the page loaded: the list
 *     answered first and, with this board's read stamp waiting on the hiring
 *     record (feedReadStatable), printed "counted just now", then "read 39 min
 *     ago" once the record arrived. A loading page also printed the fill
 *     curve's "counted" figure and then swapped it for the list's "read" one.
 *     Each state now has one basis: nothing while it is still being learned.
 *  3. (r11 review M2) A company page's Watch wrote a second watch when the
 *     directory's Follow already mailed the same boards under another name:
 *     two daily emails for one employer.
 *  4. (r11 review M3) A signed-out alert on a company page covered the page's
 *     one board, not the employer's boards the page counts and /companies
 *     follows.
 *  5. (r13 review L3) A company kept for later in the comparison was lost on a
 *     visit to a company page: it lived in page state only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { setLanderManifestForTests } from "@/lib/seo/lander-manifest";
import { buildLanderModel, chooseOpenRoles, headerHiringState, type LanderInput } from "@/lib/company/lander-model";
import { CompanyHeader } from "@/components/jobs/company/CompanyHeader";
import {
  COMPARE_KEPT_STORE_KEY, planArrival, readStoredKept, writeStoredKept,
} from "@/components/companies/compare-model";
import type { DirectoryRow } from "@/components/companies/directory-model";

type Call = { table: string; op: string; args: unknown[]; filters: Array<[string, unknown]> };
const invoke = vi.fn();
const calls: Call[] = [];
const toasts: Array<{ title?: string }> = [];
/** Every watch the signed-in reader already holds (the list the page reads). */
let heldList: Array<{ name: string; params: unknown; digest_opt_in: boolean }> = [];
/** The rpc answers, by function name; a function may hand back a promise the test releases. */
let rpcAnswer: (fn: string) => Promise<{ data: unknown; error: unknown }> = async () => ({ data: [], error: null });
const alertParams: unknown[] = [];

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    from: (table: string) => stubTable(table),
    rpc: (fn: string) => rpcAnswer(fn),
  },
}));
const SIGNED_IN = { user: { id: "u1" }, session: { user: { id: "u1" }, access_token: "t" } };
const SIGNED_OUT = { user: null, session: null };
let auth: typeof SIGNED_IN | typeof SIGNED_OUT = SIGNED_IN;
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/hooks/use-toast", () => ({
  toast: (t: { title?: string }) => { toasts.push(t); return { id: "1", dismiss() {}, update() {} }; },
  useToast: () => ({ toast: () => ({}), dismiss() {}, toasts: [] }),
}));
vi.mock("@/components/jobs/JobAlertSignup", async (orig) => {
  const real = await orig<typeof import("@/components/jobs/JobAlertSignup")>();
  return { ...real, JobAlertSignup: (p: { params: unknown }) => { alertParams.push(p.params); return null; } };
});
function stubTable(table: string) {
  const c: Call = { table, op: "select", args: [], filters: [] };
  const th: Record<string, unknown> = {};
  for (const k of ["select", "order", "not", "in", "gte", "lte", "is"]) th[k] = () => th;
  for (const op of ["insert", "update", "upsert", "delete"]) th[op] = (...args: unknown[]) => { c.op = op; c.args = args; calls.push(c); return th; };
  th.eq = (col: string, v: unknown) => { c.filters.push([col, v]); return th; };
  th.limit = async () => ({ data: table === "user_job_searches" ? heldList : [], error: null });
  th.maybeSingle = async () => ({ data: null, error: null });
  th.single = async () => ({ data: null });
  th.then = (ok: (v: unknown) => void, bad?: (e: unknown) => void) => Promise.resolve({ data: [], error: null }).then(ok, bad);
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
let readAt = minsAgo(39);
const row = (token: string, n: number) => ({
  id: `workday:${token}:${n}`, source: "workday", token, company: "Acme", title: `Analyst ${n}`, location: "New York, NY, USA", country: "US",
  salary: null, salaryMinAnnual: null, salaryMaxAnnual: null, salaryPeriod: null, salaryCurrency: null,
  workMode: "onsite", employmentType: "full_time", experienceBand: "mid", minYears: 3, category: "finance", department: null, agency: false,
  postedAt: readAt, lastSeen: readAt, recheckedAt: readAt, applyUrl: `https://apply.example/${token}/${n}`, remote: false,
});

function mountEmployersPage(pool = true) {
  if (pool) setLanderManifestForTests(POOL);
  const path = `/jobs/company/${A}`;
  window.history.replaceState({}, "", path);
  return render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/jobs/company/:companyToken" element={<Jobs />} /></Routes></MemoryRouter>);
}
const searchWrites = (op: string) => calls.filter((c) => c.table === "user_job_searches" && c.op === op);

beforeEach(() => {
  try { sessionStorage.clear(); localStorage.clear(); } catch { /* blocked */ }
  calls.length = 0; toasts.length = 0; heldList = []; alertParams.length = 0; auth = SIGNED_IN;
  readAt = minsAgo(39);
  rpcAnswer = async () => ({ data: [], error: null });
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
afterEach(() => { cleanup(); setLanderManifestForTests(null); });

// ── 1. THREE STATES ─────────────────────────────────────────────────────────

const input = (o: Partial<LanderInput> = {}): LanderInput => ({
  token: "acme", storedName: "Acme", bakedName: null, cachedName: null,
  listTotal: 40, listFloor: false, feedTotal: 40, feedFloor: false, feedAsOf: minsAgo(30),
  boardReadAt: minsAgo(46), source: "greenhouse", agency: false, collision: null, isUsajobs: false,
  loading: false, error: false, budgetRefusal: false, gated: { verdict: "no-pattern", withheld: null },
  verdict: "negative", growth: "no-growth", layoffRows: 0, visitorFilters: [], ...o,
});
function header(model: ReturnType<typeof buildLanderModel>, hiringState: Parameters<typeof CompanyHeader>[0]["hiringState"]) {
  return render(createElement(MemoryRouter, null, createElement(CompanyHeader, { model, token: "acme", system: null, boardReadAt: minsAgo(46), hiringState, onWatch: () => {} })));
}

describe("the header's hiring state is one of three, and the two that are not a yes are facts with a reason", () => {
  it("the state is held until both readers settled, and a yes is the chip's alone", () => {
    expect(headerHiringState({ settled: false, actively: "negative", growth: "no-growth" })).toBeNull();
    expect(headerHiringState({ settled: true, actively: "positive", growth: "grew" })).toBeNull();
    expect(headerHiringState({ settled: true, actively: "negative", growth: "no-growth" })).toEqual({ kind: "negative" });
    // Unknown names the half that could not be read: growth first, else the takedown record.
    expect(headerHiringState({ settled: true, actively: "unknown", growth: "unknown" })).toEqual({ kind: "unknown", half: "growth" });
    expect(headerHiringState({ settled: true, actively: "unknown", growth: "no-growth" })).toEqual({ kind: "unknown", half: "closes" });
  });

  it("a read board with no rise says so with the bar, and never 'not hiring'", () => {
    const { container } = header(buildLanderModel(input()), { kind: "negative", bars: { minNet: 4, minRatePct: 25, days: 7 } });
    const el = container.querySelector("[data-hiring-state='negative']");
    expect(el, "the no-growth state drew nothing").not.toBeNull();
    expect(el!.textContent).toMatch(/4\+ more roles/);
    expect(container.textContent ?? "").not.toMatch(/not hiring/i);
    expect(container.querySelector("[data-employer-chip]")).toBeNull();
  });

  it("an unread board says what we could not read, as our gap", () => {
    const { container } = header(buildLanderModel(input({ verdict: "unknown", growth: "unknown" })), { kind: "unknown", reason: "we have tracked this board for fewer than 21 days" });
    const el = container.querySelector("[data-hiring-state='unknown']");
    expect(el).not.toBeNull();
    expect(el!.textContent).toMatch(/No hiring reading yet: we have tracked this board for fewer than 21 days\. A gap in our record/);
  });

  it("an unread takedown record (growth read, no rise) says the header's own reason", () => {
    const { container } = header(buildLanderModel(input({ verdict: "unknown", growth: "no-growth" })), { kind: "unknown", reason: null });
    expect(container.querySelector("[data-hiring-state='unknown']")!.textContent).toMatch(/cannot yet read a pattern of its roles coming down/);
  });

  it("a yes is the chip, and the chip and a state line never both draw", () => {
    const { container } = header(buildLanderModel(input({ verdict: "positive", growth: "grew" })), { kind: "negative", bars: { minNet: 4, minRatePct: 25, days: 7 } });
    expect(container.querySelector("[data-employer-chip]")).not.toBeNull();
    expect(container.querySelector("[data-hiring-state]")).toBeNull();
  });

  it("no state line on an agency board, a zero page or a page with no figure yet", () => {
    for (const m of [
      buildLanderModel(input({ agency: true })),
      buildLanderModel(input({ listTotal: 0, feedTotal: 0 })),
      buildLanderModel(input({ loading: true, feedTotal: null })),
    ]) {
      const { container } = header(m, { kind: "negative", bars: { minNet: 4, minRatePct: 25, days: 7 } });
      expect(container.querySelector("[data-hiring-state]"), m.variant).toBeNull();
      cleanup();
    }
  });

  it("on the page: every reader answered nothing, so the header says the reading is ours to finish", async () => {
    const { container } = mountEmployersPage();
    await waitFor(() => expect(container.querySelector("[data-hiring-state]")).not.toBeNull(), SLOW);
    const el = container.querySelector("[data-hiring-state]")!;
    expect(el.getAttribute("data-hiring-state")).toBe("unknown");
    expect(el.textContent).toMatch(/the read has not finished, or did not answer/);
    expect(container.querySelector("header")!.textContent ?? "").not.toMatch(/not hiring/i);
  });
});

// ── 2. ONE BASIS PER STATE ──────────────────────────────────────────────────

describe("the answer line never flips its basis while the page loads", () => {
  it("while the board's read stamp is still being learned, the list's figure waits rather than say 'counted'", () => {
    const base = { boardReadAt: null, listAnsweredAt: minsAgo(0) };
    expect(chooseOpenRoles(input({ ...base, boardReadSettled: false }))).toBeNull();
    // A figure the visitor already saw on this token stands in, with its own basis.
    const last = { value: 40, floor: false, asOf: minsAgo(40), basis: "read" as const };
    expect(chooseOpenRoles(input({ ...base, boardReadSettled: false, lastUnfiltered: last }))).toEqual(last);
    // Settled with no stamp: "counted" when the list answered, the one basis it has.
    expect(chooseOpenRoles(input({ ...base, boardReadSettled: true }))).toMatchObject({ basis: "counted" });
    // A board read stamp in hand needs no wait.
    expect(chooseOpenRoles(input({ boardReadAt: minsAgo(46), boardReadSettled: false }))).toMatchObject({ basis: "read" });
  });

  it("a first load with no filter shows no figure, not the fill curve's 'counted' one it would swap out", () => {
    expect(chooseOpenRoles(input({ loading: true }))).toBeNull();
    // A visitor filter or a failed list are states of their own: the board-level count stays theirs.
    expect(chooseOpenRoles(input({ loading: true, visitorFilters: ["country"] }))).toMatchObject({ basis: "counted", value: 40 });
    expect(chooseOpenRoles(input({ listTotal: null }))).toMatchObject({ basis: "counted", value: 40 });
  });

  it("on the page: the list answers before the record, and the line never says 'counted'", async () => {
    let release: (v: { data: unknown; error: unknown }) => void = () => {};
    const curve = new Promise<{ data: unknown; error: unknown }>((r) => { release = r; });
    rpcAnswer = (fn) => fn === "get_company_fill_curve" ? curve : Promise.resolve({ data: [], error: null });
    const { container } = mountEmployersPage();
    await waitFor(() => expect(screen.getAllByText(/Analyst 1/).length).toBeGreaterThan(0), SLOW);
    const line = () => container.querySelector("[data-company-answer]")?.textContent ?? "";
    expect(line(), "the list's figure was dated by its answer while the read stamp was on its way").not.toMatch(/counted/);
    // The line's place is held meanwhile (review M1), in the header and above the list.
    expect(container.querySelector("[data-company-answer-reserve]"), "the header line's place was not held").not.toBeNull();
    expect(container.querySelector("[data-company-results-reserve]"), "the results line would pop in and push the list down").not.toBeNull();
    release({ data: [{ company_token: A, open_roles: 12, observability_bucket: "full_read", feed_state: "ok", tracking_days: 40 }], error: null });
    await waitFor(() => expect(line()).toMatch(/read 39 min ago/), SLOW);
    expect(line()).not.toMatch(/counted/);
  });
});

describe("the answer line's date is the figure's basis, muted and never broken inside", () => {
  it("the sentence reads the same, and its basis is one unbreakable span", () => {
    const { container } = header(buildLanderModel(input({ boardReadAt: null, listAnsweredAt: minsAgo(0) })), null);
    const line = container.querySelector("[data-company-answer]")!;
    expect(line.textContent).toBe("40 roles dated in the last 30 days · counted just now");
    const basis = line.querySelector("[data-company-answer-basis]")!;
    expect(basis.textContent).toBe("· counted just now");
    expect(basis.className).toMatch(/whitespace-nowrap/);
    // A phone gives it its own line, so the separator shows from sm up only.
    expect(basis.className).toMatch(/\bblock\b.*\bsm:inline\b/);
    expect(basis.querySelector(".hidden.sm\\:inline")?.textContent).toBe("· ");
  });

  it("a zero page's answer has no basis to split", () => {
    const { container } = header(buildLanderModel(input({ listTotal: 0, feedTotal: 0 })), null);
    expect(container.querySelector("[data-company-answer-basis]")).toBeNull();
  });
});

describe("a hiring record that never answers does not blank the figure (review M2)", () => {
  it("after the rail's wait the list's figure prints, dated by its answer", async () => {
    rpcAnswer = (fn) => fn === "get_company_fill_curve" ? new Promise(() => {}) : Promise.resolve({ data: [], error: null });
    const { container } = mountEmployersPage();
    await waitFor(() => expect(screen.getAllByText(/Analyst 1/).length).toBeGreaterThan(0), SLOW);
    await waitFor(() => expect(container.querySelector("[data-company-answer]")?.textContent ?? "").toMatch(/roles dated in the last 30 days · counted/), SLOW);
    expect(container.querySelector("[data-company-results]")).not.toBeNull();
  });
});

// ── 3/4. ONE WATCH PER EMPLOYER; THE ALERT COVERS ITS BOARDS ────────────────

describe("a Watch on a company page that /companies already follows", () => {
  it("writes no second watch when a mailing watch under another name covers the boards", async () => {
    heldList = [{ name: "New roles at ACME", params: { company: A, companies: [A, B, C] }, digest_opt_in: true }];
    mountEmployersPage();
    fireEvent.click(await screen.findByRole("button", { name: /^Watch/ }, SLOW));
    await waitFor(() => expect(toasts.length).toBeGreaterThan(0), SLOW);
    expect(searchWrites("insert"), "a second daily email for one employer").toEqual([]);
    expect(toasts.at(-1)!.title).toMatch(/already watching/);
  });

  it("control: a silent watch over the boards (no mail) does not stop the click", async () => {
    heldList = [{ name: "New roles at ACME", params: { company: A, companies: [A, B, C] }, digest_opt_in: false }];
    mountEmployersPage();
    fireEvent.click(await screen.findByRole("button", { name: /^Watch/ }, SLOW));
    await waitFor(() => expect(toasts.length).toBeGreaterThan(0), SLOW);
    // Round 15: the silent watch itself is switched on (no second row), as /companies' Follow does.
    expect(searchWrites("insert")).toHaveLength(0);
    expect(searchWrites("update")).toHaveLength(1);
    expect(toasts.at(-1)!.title).toMatch(/^Watching/);
  });
});

describe("a signed-out alert on a company page", () => {
  it("covers every board the page counts, the same scope /companies follows", async () => {
    auth = SIGNED_OUT;
    mountEmployersPage();
    await waitFor(() => expect(screen.getAllByText(/Analyst 1/).length).toBeGreaterThan(0), SLOW);
    await waitFor(() => {
      const last = alertParams.at(-1) as { companies?: string[] } | undefined;
      expect([...(last?.companies ?? [])].sort()).toEqual([A, B, C].sort());
    }, SLOW);
  });
});

// ── 5. THE KEPT COMPANY OUTLIVES A VISIT ───────────────────────────────────

const dirRow = (token: string, name: string): DirectoryRow => ({ token, name, scope: [token], open: 10, group: false, collided: false });

describe("a company kept for later in the comparison survives a visit to a company page", () => {
  const store = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); }, m };
  };

  it("is written for this tab and read back; nothing kept clears it", () => {
    const s = store();
    writeStoredKept(s, dirRow("acme", "Acme"));
    expect(readStoredKept(s)).toEqual({ token: "acme", name: "Acme", scope: ["acme"] });
    writeStoredKept(s, null);
    expect(s.m.has(COMPARE_KEPT_STORE_KEY)).toBe(false);
    s.setItem(COMPARE_KEPT_STORE_KEY, "{not json");
    expect(readStoredKept(s)).toBeNull();
  });

  it("the arrival plan offers it again, unless it is compared already or a new arrival is kept instead", () => {
    const listRows = [dirRow("a", "A"), dirRow("b", "B"), dirRow("c", "C"), dirRow("d", "D")];
    const stored = [{ token: "a", name: "A", scope: ["a"] }, { token: "b", name: "B", scope: ["b"] }, { token: "c", name: "C", scope: ["c"] }];
    const kept = { token: "d", name: "D", scope: ["d"] };
    const back = planArrival({ stored, asked: "", askedName: "", listRows, collided: () => false, storedKept: kept });
    expect(back.kept?.row.token).toBe("d");
    expect(back.said, "coming back says nothing new").toBeNull();
    // Already in the comparison: nothing waits.
    const inIt = planArrival({ stored: [...stored.slice(0, 2), kept], asked: "", askedName: "", listRows, collided: () => false, storedKept: kept });
    expect(inIt.kept).toBeNull();
    // A new arrival refused by the full comparison is the one kept now.
    const e = { token: "e", name: "E", scope: ["e"] };
    const newer = planArrival({ stored, asked: "e", askedName: "E", listRows: [...listRows, dirRow("e", "E")], collided: () => false, storedKept: kept });
    expect(newer.said).toBe("kept");
    expect(newer.kept?.row.token).toBe(e.token);
  });
});
