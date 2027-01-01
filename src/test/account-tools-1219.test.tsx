/**
 * THE ACCOUNT TOOLS ON /account: YOUR MARKET AND INTERVIEW PREP (2026-12-19).
 *
 * Mounted with the board and the scorers faked:
 *  - Your market asks for a résumé without one and reads nothing; shows its
 *    loading, error-with-retry and empty states; prints the count, the
 *    sample size and date, employers, stated pay, the mode split and the
 *    terms with their marks; says "too few" instead of a figure; says the fit
 *    allowance is spent; and a second mount in the tab reads nothing again.
 *  - Interview prep renders only for "interviewing"; without a saved posting
 *    it asks for one; open, it quotes the résumé line for what it evidences,
 *    marks what it does not, prints the employer's facts from the page's own
 *    tracker reads (no read of its own), asks five questions, copies the
 *    sheet, and asks application-fit once per row and résumé for the tab.
 *  - The strings: nine bundles with one key set, translated, placeholders
 *    kept, en-GB says CV, no leaf another bundle defines, no AI product
 *    named, every t() key present, served through the shard merge; and both
 *    components use design tokens only.
 */
import { activelyHiringVerdict, gatedVerdict, growthVerdict } from "@/pages/Jobs";
import type { FillCurve as BoardFillCurve } from "@/lib/board-job";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { codeOf } from "./helpers/strip-comments";
import { LOCALE_FILES, readLocale } from "./helpers/locale-strings";

const h = vi.hoisted(() => ({
  noTerms: false,
  invokes: [] as Array<{ fn: string; body: Record<string, unknown> }>,
  board: [] as Array<Record<string, unknown>>,
  rpcs: [] as string[],
  listRes: {} as Record<string, unknown>,
  boardDown: false,
  fitStatus: 200,
  appFit: { matched: ["sql", "power bi"], missing: ["tableau", "dbt"] } as { matched: string[]; missing: string[] } | null,
  toasts: { success: [] as string[], error: [] as string[] },
  terms: ["Data Analyst"] as string[],
  placeSearch: { kind: "near", label: "Austin, TX", filter: { location: "Austin", country: "US" }, wider: null } as unknown,
  listMode: "ok" as "ok" | "hang" | "budget" | "manual",
  resetAt: null as string | null,
  listPending: [] as Array<(res: Record<string, unknown>) => void>,
  appFitMode: "ok" as "ok" | "429" | "hang" | "manual",
  fitPending: [] as Array<(fit: { matched: string[]; missing: string[] }) => void>,
}));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn((m: string) => { h.toasts.success.push(m); }),
    error: vi.fn((m: string) => { h.toasts.error.push(m); }),
  }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: vi.fn(async (fn: string) => { h.rpcs.push(fn); return { data: [], error: null }; }),
    functions: {
      invoke: vi.fn(async (fn: string, { body }: { body: Record<string, unknown> }) => {
        h.invokes.push({ fn, body });
        if (fn === "job-fit" && body.action === "fit-terms") {
          return { data: { terms: h.terms, placeSearch: h.placeSearch }, error: null };
        }
        if (fn === "job-fit" && body.action === "fit-batch") {
          if (h.fitStatus !== 200) return { data: null, error: { context: { status: h.fitStatus } } };
          const ids = body.ids as string[];
          return {
            data: {
              fits: Object.fromEntries(ids.map((id) => [id, 12])),
              matched: h.noTerms ? {} : Object.fromEntries(ids.map((id) => [id, ["sql"]])),
              missing: h.noTerms ? {} : Object.fromEntries(ids.map((id) => [id, ["tableau"]])),
            },
            error: null,
          };
        }
        if (fn === "application-fit" && h.appFitMode === "hang") return new Promise(() => {});
        if (fn === "application-fit" && h.appFitMode === "429") return { data: null, error: { context: { status: 429 } } };
        if (fn === "application-fit" && h.appFitMode === "manual") {
          return new Promise((res) => { h.fitPending.push((fit) => res({ data: { success: true, data: { pct: 1, ...fit } }, error: null })); });
        }
        if (fn === "application-fit") return h.appFit ? { data: { success: true, data: { pct: 40, ...h.appFit } }, error: null } : { data: null, error: new Error("busy") };
        return { data: null, error: null };
      }),
    },
  },
}));

vi.mock("@/lib/client-crash-report", () => ({ reportClientCrash: vi.fn() }));

vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: vi.fn(async ({ body }: { body: Record<string, unknown> }) => {
    h.board.push(body);
    if (h.boardDown) return { data: null, error: new Error("down") };
    if (h.listMode === "hang") return new Promise(() => {});
    if (h.listMode === "budget") {
      const body429 = { error: "board_budget", code: "address", limit: 200, resetAt: h.resetAt };
      return { data: null, error: { context: { status: 429, clone: () => ({ json: async () => body429 }), json: async () => body429 } } };
    }
    if (h.listMode === "manual") return new Promise((res) => { h.listPending.push((r) => res({ data: r, error: null })); });
    return { data: h.listRes, error: null };
  }),
}));

import i18n from "@/i18n";
import { YourMarketCard } from "@/components/account-tools/YourMarketCard";
import { InterviewPrepPanel, type PrepRow } from "@/components/account-tools/InterviewPrepPanel";
import type { TrackerIntel } from "@/components/account/TrackerRowIntel";
import { ToolBoundary } from "@/components/account-tools/ToolBoundary";
import { readMarketCache } from "@/components/account-tools/YourMarketCard";

const RESUME = `Jane Doe
Austin, TX
Senior Data Analyst, Acme Freight (2019–2025)
- Wrote SQL against a 4 TB Snowflake warehouse to report weekly freight margins
- Built Power BI dashboards used by 40 operations managers
- Presented findings to non-technical stakeholders every month
Skills: SQL, Power BI, Excel`;

const POSTING = `Requirements:
- 5+ years of experience writing SQL against large warehouses
- Experience building dashboards in Tableau or Power BI
- Strong written communication with non-technical stakeholders
Nice to have
- Experience with dbt
Pay: $85,000 - $105,000 per year`;

const raw = (i: number, extra: Record<string, unknown> = {}) => ({
  id: `greenhouse:co${i % 3}:${i}`, company: ["Acme", "Beta", "Gamma"][i % 3], title: "Data Analyst",
  workMode: null, salaryMinAnnual: null, salaryMaxAnnual: null, salaryCurrency: null, ...extra,
});
const fullSample = () => ({
  jobs: Array.from({ length: 30 }, (_, i) => raw(i, i < 8 ? {
    workMode: i < 4 ? "remote" : i < 6 ? "hybrid" : "onsite", salaryMinAnnual: 70000 + i * 2000, salaryMaxAnnual: 90000 + i * 2000, salaryCurrency: "USD",
  } : {})),
  total: 412,
});

beforeEach(() => {
  h.noTerms = false; h.invokes = []; h.board = []; h.rpcs = []; h.boardDown = false; h.fitStatus = 200;
  h.appFit = { matched: ["sql", "power bi"], missing: ["tableau", "dbt"] };
  h.toasts = { success: [], error: [] };
  h.listRes = fullSample();
  h.terms = ["Data Analyst"];
  h.placeSearch = { kind: "near", label: "Austin, TX", filter: { location: "Austin", country: "US" }, wider: null };
  h.listMode = "ok"; h.resetAt = null; h.listPending = [];
  h.appFitMode = "ok"; h.fitPending = [];
  sessionStorage.clear();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const sampleOf = () => document.querySelector('[data-mkt="sample"]')?.textContent ?? "";
const sampled = (n: number) => waitFor(() => expect(sampleOf()).toMatch(new RegExp(`sample of ${n} postings`)));
const mountMarket = (resumeText: string | null = RESUME) => render(<MemoryRouter><YourMarketCard resumeText={resumeText} industry="technology" /></MemoryRouter>);

describe("Your market", () => {
  it("asks for a résumé without one and reads nothing", () => {
    mountMarket(null);
    // "who is hiring" was cut from the card, so the line no longer promises it (acct round 2, T12).
    expect(screen.getByText(/Add your résumé to see what postings for your role ask for/)).toBeTruthy();
    expect(h.invokes).toEqual([]);
    expect(h.board).toEqual([]);
  });

  it("says it is reading, then prints what the sample states, with its size and date", async () => {
    mountMarket();
    expect(screen.getByText("Reading live postings for your résumé…")).toBeTruthy();
    await sampled(30);
    expect(h.board).toEqual([{ action: "list", limit: 50, q: "Data Analyst", location: "Austin", country: "US" }]);
    expect(screen.getByText("Data Analyst postings near Austin, TX")).toBeTruthy();
    expect(document.querySelector('[data-mkt="sample"]')?.textContent).toMatch(/^From a sample of 30 postings, read .+\.$/);
    const pay = document.querySelector('[data-mkt="pay"]')!;
    expect(pay.textContent).toMatch(/Most fall between \$\d+(\.\d)?K and \$\d+(\.\d)?K a year\./);
    expect(pay.textContent).toMatch(/From the 8 of 30 postings that state pay in USD\./);
    const terms = document.querySelectorAll('[data-mkt="terms"] li');
    expect([...terms].map((li) => [li.querySelector("span span")?.textContent, li.getAttribute("data-in-resume")])).toEqual([["sql", "yes"], ["tableau", "no"]]);
    expect(terms[0].textContent).toMatch(/On your résumé/);
    expect(terms[1].textContent).toMatch(/Add this if it's true/);
    expect(terms[1].textContent).toMatch(/30 of 30/);
    expect(screen.getByText("See them on the board").getAttribute("href")).toMatch(/^\/jobs/);
  });

  it("gives the count instead of a figure from too few rows", async () => {
    h.listRes = { jobs: Array.from({ length: 12 }, (_, i) => raw(i, i < 3 ? { workMode: "remote", salaryMinAnnual: 80000, salaryCurrency: "USD" } : {})), total: 12 };
    mountMarket();
    await sampled(12);
    expect(screen.getByText("Only 3 of 12 postings state pay: too few to give a range.")).toBeTruthy();
  });

  it("says none states pay when none does", async () => {
    h.listRes = { jobs: Array.from({ length: 6 }, (_, i) => raw(i)), total: 6 };
    mountMarket();
    await screen.findByText("None of these postings states pay.");
  });

  it("too little posting text: the terms are left out and the pay stays", async () => {
    h.noTerms = true;
    mountMarket();
    await sampled(30);
    expect(document.querySelector('[data-mkt="terms"]')).toBeNull();
    expect(document.body.textContent).not.toMatch(/What these postings ask for|Too few of these postings/);
    expect(document.querySelector('[data-mkt="pay"]')!.textContent).toMatch(/Most fall between/);
  });

  // The card stays and says why (acct round 2, T12): an empty anchor left a #your-market link on nothing.
  it("no terms and no pay figure: the card stays and says how many postings were read", async () => {
    h.noTerms = true;
    h.listRes = { jobs: Array.from({ length: 6 }, (_, i) => raw(i)), total: 6 };
    mountMarket();
    await waitFor(() => expect(document.querySelector('[data-mkt="nothing"]')).not.toBeNull());
    expect(document.querySelector('[data-mkt="nothing"]')!.textContent).toMatch(/We read 6 postings/);
    expect(document.getElementById("your-market")!.textContent).toMatch(/Your market/);
  });

  it("says the fit allowance is spent rather than dropping the card", async () => {
    h.fitStatus = 429;
    mountMarket();
    await screen.findByText(/matched a lot of jobs to your résumé this hour/);
    expect(sampleOf()).toMatch(/sample of 30 postings/);
  });

  it("says the board did not answer, and Try again asks again", async () => {
    h.boardDown = true;
    mountMarket();
    await screen.findByText("The job board didn't answer just now.");
    h.boardDown = false;
    fireEvent.click(screen.getByText("Try again"));
    await sampled(30);
    expect(h.board).toHaveLength(2);
  });

  it("says when nothing is live", async () => {
    h.listRes = { jobs: [], total: 0 };
    mountMarket();
    await screen.findByText(/No live postings for this search right now/);
  });

  it("keeps the sample for the tab: a second mount reads nothing", async () => {
    const first = mountMarket();
    await sampled(30);
    first.unmount();
    const before = { invokes: h.invokes.length, board: h.board.length };
    mountMarket();
    expect(sampleOf()).toMatch(/sample of 30 postings/);
    expect(h.invokes.length).toBe(before.invokes);
    expect(h.board.length).toBe(before.board);
  });
});

const intel = (over: Partial<TrackerIntel> = {}): TrackerIntel & { asked: string[] } => {
  const asked: string[] = [];
  return {
    asked,
    curveOf: (tok) => { asked.push(`curve:${tok}`); return undefined; },
    growthOf: (tok) => { asked.push(`growth:${tok}`); return { verdict: "growing" }; },
    layoffOf: (tok) => { asked.push(`layoff:${tok}`); return null; },
    verdict: (curve, growth) => activelyHiringVerdict(gatedVerdict((curve ?? undefined) as BoardFillCurve | undefined), growthVerdict(growth ?? null)),
    ...over,
  };
};
const app = (over: Partial<PrepRow> = {}): PrepRow => ({
  id: "app-1", company: "Acme Freight", role: "Data Analyst", status: "interviewing",
  job_id: "greenhouse:acmefreight:77", job_posting: POSTING, interview_at: "2026-12-22T15:00:00Z", ...over,
});
const mountPrep = (props: Partial<Parameters<typeof InterviewPrepPanel>[0]> = {}) =>
  render(<InterviewPrepPanel app={app()} resumeText={RESUME} intel={intel()} {...props} />);

describe("Interview prep", () => {
  it("renders nothing for a row not at interviewing", () => {
    const { container } = mountPrep({ app: app({ status: "applied" }) });
    expect(container.innerHTML).toBe("");
    expect(h.invokes).toEqual([]);
  });

  it("is closed until asked and reads nothing before", () => {
    mountPrep();
    expect(screen.getByText("Prepare for this interview").closest("button")?.getAttribute("aria-expanded")).toBe("false");
    expect(h.invokes).toEqual([]);
  });

  it("asks for the posting when the row has none", () => {
    mountPrep({ app: app({ job_posting: null }) });
    fireEvent.click(screen.getByText("Prepare for this interview"));
    expect(screen.getByText(/Save the job posting on this application/)).toBeTruthy();
    expect(h.invokes).toEqual([]);
  });

  it("quotes the résumé for what it shows, marks what it does not, and asks five questions", async () => {
    const it = intel();
    mountPrep({ intel: it });
    fireEvent.click(screen.getByText("Prepare for this interview"));
    await screen.findByText("What they require");
    expect(screen.getByText("Interview prep: Data Analyst at Acme Freight")).toBeTruthy();
    const must = [...document.querySelectorAll('[data-prep="must"] li')];
    expect(must).toHaveLength(3);
    expect(must[0].getAttribute("data-evidenced")).toBe("yes");
    expect(must[0].querySelector("q")?.textContent).toBe("Wrote SQL against a 4 TB Snowflake warehouse to report weekly freight margins");
    expect(must[1].textContent).toMatch(/Not named on your résumé: tableau/);
    const nice = [...document.querySelectorAll('[data-prep="nice"] li')];
    expect(nice[0].getAttribute("data-evidenced")).toBe("no");
    expect(nice[0].textContent).toMatch(/Not on your résumé yet/);
    expect(document.querySelectorAll('[data-prep="questions"] li')).toHaveLength(5);
    expect(screen.getByText(/Tell me about a time you worked with sql\./)).toBeTruthy();
    expect(screen.getByText("Why Acme Freight, and why this role now?")).toBeTruthy();
    // The employer's facts come from the page's reads, and only those.
    expect(document.querySelector('[data-prep-signal="hiring"]')).toBeNull();
    expect(it.asked).toEqual(expect.arrayContaining(["curve:acmefreight", "growth:acmefreight", "layoff:acmefreight"]));
    expect(h.rpcs).toEqual([]);
    expect(document.querySelector('[data-prep-signal="pay"]')?.textContent).toMatch(/Pay stated in the posting: /);
    // application-fit for the posting, and fit-terms (unmetered) for the résumé's years.
    expect(h.invokes.map((i) => i.fn).sort()).toEqual(["application-fit", "job-fit"]);
    expect(h.invokes.find((i) => i.fn === "application-fit")?.body).toMatchObject({ jobId: "greenhouse:acmefreight:77" });
    expect(h.invokes.find((i) => i.fn === "job-fit")?.body).toMatchObject({ action: "fit-terms" });
  });

  it("prints Actively hiring when the board's verdict is positive", async () => {
    const curve = { fills_90d: 30, takedowns_90d: 30, open_now: 40, opened_7d: 9, sample_ok: true } as unknown;
    mountPrep({ intel: intel({ curveOf: () => curve as never, growthOf: () => ({ verdict: "growing" }) }) });
    fireEvent.click(screen.getByText("Prepare for this interview"));
    await screen.findByText("What they require");
    // Whether this fake curve passes the board's gate is the board's decision; the
    // panel prints exactly what rowIntel says, nothing else.
    const { rowIntel } = await import("@/lib/tracker-intel");
    const expected = rowIntel(app(), () => curve as never, () => ({ verdict: "growing" }), intel().verdict).activelyHiring;
    expect(!!document.querySelector('[data-prep-signal="hiring"]')).toBe(expected);
    expect(!!document.querySelector('[data-prep-signal="none"]')).toBe(!expected);
  });

  it("works when application-fit does not answer", async () => {
    h.appFit = null;
    mountPrep();
    fireEvent.click(screen.getByText("Prepare for this interview"));
    await screen.findByText("What they require");
    expect(document.querySelectorAll('[data-prep="must"] li')).toHaveLength(3);
  });

  it("asks application-fit once per row and résumé for the tab", async () => {
    const first = mountPrep();
    fireEvent.click(screen.getByText("Prepare for this interview"));
    await screen.findByText("What they require");
    first.unmount();
    mountPrep();
    fireEvent.click(screen.getByText("Prepare for this interview"));
    await screen.findByText("What they require");
    expect(h.invokes.filter((i) => i.fn === "application-fit")).toHaveLength(1);
  });

  it("copies the prep sheet as plain text, and says so when the browser cannot", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    mountPrep();
    fireEvent.click(screen.getByText("Prepare for this interview"));
    await screen.findByText("What they require");
    await act(async () => { fireEvent.click(screen.getByText("Copy prep sheet")); });
    const text = (writeText.mock.calls[0] as unknown as [string])[0];
    expect(text.split("\n")[0]).toBe("Interview prep: Data Analyst at Acme Freight");
    expect(text).toMatch(/- 5\+ years of experience writing SQL against large warehouses\n {2}Your résumé: "Wrote SQL/);
    expect(text).toMatch(/\n5\. Why Acme Freight, and why this role now\?$/);
    expect(h.toasts.success).toEqual(["Prep sheet copied."]);
    Object.assign(navigator, { clipboard: { writeText: vi.fn(async () => { throw new Error("denied"); }) } });
    await act(async () => { fireEvent.click(screen.getByText("Copy prep sheet")); });
    expect(h.toasts.error).toEqual(["Couldn't copy. Select the text and copy it."]);
  });

  it("speaks German once German is loaded", async () => {
    await act(async () => { await i18n.changeLanguage("de"); });
    await waitFor(() => expect(i18n.getResource("de", "translation", "accountTools.mktTitle")).toBe("Ihr Markt"));
    mountPrep();
    expect(screen.getByText("Auf dieses Vorstellungsgespräch vorbereiten")).toBeTruthy();
    await act(async () => { await i18n.changeLanguage("en"); });
  });
});

// ── Works whenever someone uses it (owner, 2026-12-19) ────────────────────
// One test per failure mode per tool. The modes, numbered as the owner's bar:
// (1) a throw stays in the tool, (2) timeout / allowance / retry, (3) no double
// submit, (4) a refused write, (5) thin or missing data, (6) late answers.
function Thrower({ when }: { when: { throwNow: boolean } }) {
  if (when.throwNow) throw new Error("boom");
  return <p>tool body</p>;
}

describe("Your market, whenever it is used", () => {
  it("(1) a throw inside shows its own couldn't-load line, and the page around it stays", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<MemoryRouter><p>rest of the page</p><YourMarketCard resumeText={{} as never} industry={null} /></MemoryRouter>);
    expect(screen.getByTestId("tool-crashed").textContent).toMatch(/This tool couldn't load\.Try again/);
    expect(screen.getByText("rest of the page")).toBeTruthy();
  });

  it("(2) a board that does not answer in 15 s shows the slow state with Try again", async () => {
    vi.useFakeTimers();
    try {
      h.listMode = "hang";
      mountMarket();
      await act(async () => { await vi.advanceTimersByTimeAsync(14_000); });
      expect(screen.getByText("Reading live postings for your résumé…")).toBeTruthy();
      await act(async () => { await vi.advanceTimersByTimeAsync(1_500); });
      expect(screen.getByText("The job board is slow to answer right now.")).toBeTruthy();
      expect(screen.getByText("Try again")).toBeTruthy();
    } finally { vi.useRealTimers(); }
  });

  it("(2) a spent board allowance says when it resets, offers no retry before then, and is not asked again", async () => {
    h.listMode = "budget";
    h.resetAt = new Date(Date.now() + 3_600_000).toISOString();
    mountMarket();
    await screen.findByText(/You've used the job board's reading allowance for now\. It resets .+\./);
    expect(screen.queryByText("Try again")).toBeNull();
    await new Promise((r) => setTimeout(r, 50));
    expect(h.board).toHaveLength(1);
  });

  it("(2) a spent fit allowance says when it comes back and is not asked again", async () => {
    h.fitStatus = 429;
    mountMarket();
    await screen.findByText(/will show again within the hour\./);
    expect(h.invokes.filter((i) => i.body.action === "fit-batch")).toHaveLength(1);
  });

  it("(3) Try again pressed twice asks the board once", async () => {
    h.boardDown = true;
    mountMarket();
    const btn = await screen.findByText("Try again");
    h.boardDown = false;
    fireEvent.click(btn);
    fireEvent.click(btn);
    await sampled(30);
    expect(h.board).toHaveLength(2);
  });

  it("(4) a browser that refuses to keep the sample still shows it", async () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("QuotaExceeded"); });
    try {
      mountMarket();
      await sampled(30);
    } finally { spy.mockRestore(); }
  });

  it("(5) a résumé with no readable title, place or field says so and reads no board", async () => {
    h.terms = []; h.placeSearch = null;
    render(<MemoryRouter><YourMarketCard resumeText={RESUME} industry={null} /></MemoryRouter>);
    await screen.findByText(/We couldn't read a job title or a field from your résumé/);
    expect(h.board).toEqual([]);
  });

  it("(5) a sample stating no pay, with rows missing every optional field, says so", async () => {
    h.listRes = { jobs: Array.from({ length: 9 }, (_, i) => ({ id: `greenhouse:x:${i}` })), total: null };
    mountMarket();
    await screen.findByText("None of these postings states pay.");
    expect(sampleOf()).toMatch(/9 postings/);
  });

  it("(6) an answer for the résumé before is dropped when the résumé changes", async () => {
    h.listMode = "manual";
    const view = render(<MemoryRouter><YourMarketCard resumeText={RESUME} industry={null} /></MemoryRouter>);
    await waitFor(() => expect(h.listPending).toHaveLength(1));
    view.rerender(<MemoryRouter><YourMarketCard resumeText={`${RESUME}\nTableau certified`} industry={null} /></MemoryRouter>);
    await waitFor(() => expect(h.listPending).toHaveLength(2));
    await act(async () => { h.listPending[1]({ jobs: Array.from({ length: 7 }, (_, i) => raw(i)), total: 7 }); });
    await sampled(7);
    await act(async () => { h.listPending[0]({ jobs: Array.from({ length: 9 }, (_, i) => raw(i)), total: 999 }); });
    expect(sampleOf()).toMatch(/sample of 7 postings/);
  });

  it("(6) an answer after the card is gone is dropped, and not kept for the tab", async () => {
    h.listMode = "manual";
    const view = mountMarket();
    await waitFor(() => expect(h.listPending).toHaveLength(1));
    view.unmount();
    await act(async () => { h.listPending[0]({ jobs: [raw(1)], total: 5 }); });
    expect(readMarketCache(RESUME)).toBeNull();
  });
});

describe("Interview prep, whenever it is used", () => {
  it("(1) a throw inside shows its own couldn't-load line, and Try again mounts it afresh", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<><p>tracker row</p><InterviewPrepPanel app={null as never} resumeText={RESUME} intel={intel()} /></>);
    expect(screen.getByTestId("tool-crashed")).toBeTruthy();
    expect(screen.getByText("tracker row")).toBeTruthy();
    // The boundary's Try again re-mounts what it holds.
    cleanup();
    const when = { throwNow: true };
    render(<ToolBoundary tool="t"><Thrower when={when} /></ToolBoundary>);
    when.throwNow = false;
    fireEvent.click(screen.getByText("Try again"));
    expect(screen.getByText("tool body")).toBeTruthy();
  });

  it("(2) a fit check that does not answer in 15 s still builds the sheet and offers Try again", async () => {
    vi.useFakeTimers();
    try {
      h.appFitMode = "hang";
      mountPrep();
      fireEvent.click(screen.getByText("Prepare for this interview"));
      expect(screen.getByText("Reading the posting…")).toBeTruthy();
      await act(async () => { await vi.advanceTimersByTimeAsync(15_500); });
      expect(screen.getByText("What they require")).toBeTruthy();
      expect(document.querySelector('[data-prep-fit="timeout"]')?.textContent).toMatch(/matched by their own words\. Try again$/);
    } finally { vi.useRealTimers(); }
  });

  it("(2) a spent fit-check allowance says when it comes back and is not asked again", async () => {
    h.appFitMode = "429";
    mountPrep();
    fireEvent.click(screen.getByText("Prepare for this interview"));
    await screen.findByText(/Full matching comes back within the hour\./);
    expect(document.querySelector('[data-prep-fit="limit"] button')).toBeNull();
    await new Promise((r) => setTimeout(r, 50));
    expect(h.invokes.filter((i) => i.fn === "application-fit")).toHaveLength(1);
  });

  it("(3) Copy pressed twice copies once", async () => {
    let finish: () => void = () => {};
    const writeText = vi.fn(() => new Promise<void>((r) => { finish = r; }));
    Object.assign(navigator, { clipboard: { writeText } });
    mountPrep();
    fireEvent.click(screen.getByText("Prepare for this interview"));
    await screen.findByText("What they require");
    const btn = screen.getByText("Copy prep sheet").closest("button")!;
    fireEvent.click(btn);
    fireEvent.click(btn);
    await act(async () => { finish(); });
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  it("(4) a browser that refuses to keep the fit answer still builds the sheet", async () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("QuotaExceeded"); });
    try {
      mountPrep();
      fireEvent.click(screen.getByText("Prepare for this interview"));
      await screen.findByText("What they require");
    } finally { spy.mockRestore(); }
  });

  it("(5) a row with no role, date or board id, and no résumé, still renders a sheet", async () => {
    mountPrep({ app: app({ role: null, interview_at: null, job_id: null }), resumeText: null });
    fireEvent.click(screen.getByText("Prepare for this interview"));
    await screen.findByText("What they require");
    expect(screen.getByText("Interview prep: Acme Freight")).toBeTruthy();
    expect(screen.getByText(/Add your résumé to see which of these requirements/)).toBeTruthy();
    expect(screen.getByText("We have no hiring record for this employer yet.")).toBeTruthy();
    expect(h.invokes).toEqual([]);
  });

  it("(5) a posting with no readable requirements says so, and a why-us-only list is not shown (ease audit 2026-12-19)", async () => {
    mountPrep({ app: app({ job_posting: "Join our friendly team! We love what we do and so will you. ".repeat(3) }) });
    fireEvent.click(screen.getByText("Prepare for this interview"));
    await screen.findByText(/doesn't list its requirements in a way we can read\. Read the posting itself/);
    expect(screen.queryByText("Why Acme Freight, and why this role now?")).toBeNull();
    expect(document.querySelector('[data-prep="questions"]')).toBeNull();
  });

  it("(6) an answer for the résumé before is dropped when the résumé changes", async () => {
    h.appFitMode = "manual";
    const view = mountPrep();
    fireEvent.click(screen.getByText("Prepare for this interview"));
    await waitFor(() => expect(h.fitPending).toHaveLength(1));
    const next = `${RESUME}\nUsed dbt daily for modelling`;
    view.rerender(<InterviewPrepPanel app={app()} resumeText={next} intel={intel()} />);
    await waitFor(() => expect(h.fitPending).toHaveLength(2));
    await act(async () => { h.fitPending[0]({ matched: [], missing: ["sql", "power bi", "dbt"] }); });
    await act(async () => { h.fitPending[1]({ matched: ["sql", "power bi", "dbt"], missing: [] }); });
    const nice = document.querySelector('[data-prep="nice"] li')!;
    expect(nice.getAttribute("data-evidenced")).toBe("yes");
    const kept = Object.keys(sessionStorage).filter((k) => k.startsWith("rb:prep-fit:"));
    expect(kept).toHaveLength(1);
  });

  it("(6) an answer after the panel is gone is dropped, and not kept for the tab", async () => {
    h.appFitMode = "manual";
    const view = mountPrep();
    fireEvent.click(screen.getByText("Prepare for this interview"));
    await waitFor(() => expect(h.fitPending).toHaveLength(1));
    view.unmount();
    await act(async () => { h.fitPending[0]({ matched: ["sql"], missing: [] }); });
    expect(Object.keys(sessionStorage).filter((k) => k.startsWith("rb:prep-fit:"))).toEqual([]);
  });
});

// ── The strings ────────────────────────────────────────────────────────────
const root = resolve(__dirname, "../..");
const DIR = resolve(root, "src/i18n/shards/account-tools");
const LNGS = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const bundleOf = (lng: string) => JSON.parse(readFileSync(resolve(DIR, `${lng}.json`), "utf8")) as { accountTools: Record<string, string> };
const FILES = ["src/components/account-tools/YourMarketCard.tsx", "src/components/account-tools/InterviewPrepPanel.tsx", "src/components/account-tools/ToolBoundary.tsx"];
const keysOf = (file: string) =>
  [...new Set([...codeOf(readFileSync(resolve(root, file), "utf8")).matchAll(/\bt\(\s*["']([A-Za-z0-9_.-]+)["']/g)].map((m) => m[1]))];
const placeholders = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("the account tools' strings", () => {
  it("ship nine bundles under accountTools with one key set", () => {
    expect(readdirSync(DIR).sort()).toEqual(LNGS.map((l) => `${l}.json`).sort());
    const en = Object.keys(bundleOf("en").accountTools).sort();
    for (const l of LNGS) {
      const b = bundleOf(l);
      expect(Object.keys(b), l).toEqual(["accountTools"]);
      // A counted line's _many form is es/fr/pt's own third plural (CLDR); every other key is shared.
      expect(Object.keys(b.accountTools).filter((k) => !(["es", "fr", "pt"].includes(l) && k.endsWith("_many"))).sort(), l).toEqual(en);
    }
  });

  it("every t() key the components ask for is one of ours", () => {
    const en = bundleOf("en").accountTools;
    const keys = FILES.flatMap(keysOf);
    expect(keys.length).toBeGreaterThan(40);
    for (const k of keys) {
      expect(k.startsWith("accountTools."), k).toBe(true);
      const leaf = k.slice("accountTools.".length);
      // A counted line ({ count }) lives as its plural leaves.
      expect(typeof (en[leaf] ?? en[`${leaf}_other`]), k).toBe("string");
    }
  });

  it("define no leaf the main locales or the account shard define", () => {
    const ours = Object.keys(bundleOf("en").accountTools);
    for (const lng of LNGS) {
      const main = (JSON.parse(readFileSync(resolve(root, `src/i18n/locales/${lng}.json`), "utf8")).accountView ?? {}) as Record<string, unknown>;
      const account = (JSON.parse(readFileSync(resolve(root, `src/i18n/shards/account/${lng}.json`), "utf8")).accountView ?? {}) as Record<string, unknown>;
      for (const k of ours) {
        expect(main[k], `${lng} main ${k}`).toBeUndefined();
        expect(account[k], `${lng} account shard ${k}`).toBeUndefined();
      }
    }
  });

  it.each(["de", "es", "fr", "hi", "nl", "pt", "tl"])("%s is translated and keeps every placeholder", (lng) => {
    const en = bundleOf("en").accountTools;
    const tr = bundleOf(lng).accountTools;
    const same = Object.keys(en).filter((k) => tr[k] === en[k]);
    expect(same.length, `${lng} copies English: ${same.join(", ")}`).toBeLessThanOrEqual(4);
    for (const k of Object.keys(en)) expect(placeholders(tr[k]), `${lng} ${k}`).toEqual(placeholders(en[k]));
  });

  it("en-GB says CV where en says résumé, and is otherwise English", () => {
    const en = bundleOf("en").accountTools;
    const gb = bundleOf("en-GB").accountTools;
    for (const k of Object.keys(en)) {
      expect(gb[k], k).not.toMatch(/résumé/i);
      expect(gb[k], k).toBe(en[k].replace(/résumé/g, "CV"));
    }
  });

  it("name no AI product", () => {
    for (const l of LNGS) for (const [k, v] of Object.entries(bundleOf(l).accountTools)) {
      expect(v, `${l} ${k}`).not.toMatch(/\b(?:GPT|ChatGPT|Claude|Gemini|Copilot|Perplexity|Llama|Mistral|AI|KI|IA)\b/);
    }
  });

  it("ride in the English bundle and every language's shards", async () => {
    const { enTranslation } = await import("@/i18n");
    expect((enTranslation.accountTools as Record<string, string>).mktTitle).toBe("Your market");
    for (const lf of LOCALE_FILES) {
      const lng = lf.replace(/\.json$/, "");
      expect((readLocale(lf).accountTools as Record<string, string>).mktTitle, lf).toBe(bundleOf(lng).accountTools.mktTitle);
    }
  });
});

// ── Design tokens only (the rules of src/test/design-no-raw-palette.test.ts) ──
const COLORS = "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const UTIL = "text|bg|border|ring|ring-offset|from|via|to|fill|stroke|outline|divide|placeholder|shadow|decoration|accent|caret";
const RULES: Array<[string, RegExp]> = [
  ["raw palette colour", new RegExp(`(?<![\\w-])(?:[a-z-]+:)*(?:${UTIL})-(?:${COLORS})-\\d{2,3}(?:\\/\\d{1,3})?(?![\\w-])`, "g")],
  ["raw white or black", new RegExp(`(?<![\\w-])(?:[a-z-]+:)*(?:${UTIL})-(?:white|black)(?:\\/\\d{1,3})?(?![\\w-])`, "g")],
  ["hex colour in a class", /\[#[0-9a-fA-F]{3,8}\]|className="[^"]*#[0-9a-fA-F]{3,8}\b/g],
  ["pixel font size", /(?<![\w-])(?:[a-z-]+:)*text-\[\d+(?:\.\d+)?(?:px|rem|em)\]/g],
  ["text contrast from opacity", /(?<![\w-])(?:[a-z-]+:)*text-[a-z]+(?:-[a-z]+)*\/\d{1,3}(?![\w-])/g],
  ["opacity on content", /(?<![\w-])(?!(?:disabled|peer-disabled|data-\[disabled\]|aria-disabled|group-disabled):)(?:[a-z-]+:)*opacity-(?!0(?![\d])|100(?![\d]))\d{1,3}(?![\w-])/g],
];

describe("the account tools use design tokens only", () => {
  it.each(FILES)("%s", (file) => {
    const code = codeOf(readFileSync(resolve(root, file), "utf8"));
    const found = RULES.flatMap(([name, re]) => [...code.matchAll(re)].map((m) => `${name}: ${m[0]}`));
    expect(found).toEqual([]);
  });
});
