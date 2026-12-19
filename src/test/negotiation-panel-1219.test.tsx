/**
 * KNOW YOUR NUMBER ON A TRACKER ROW, WHENEVER IT IS USED (account tools, 2026-12-19).
 *
 * Owner, 2026-12-19: "make sure all of these tools work anytime someone uses
 * them". Mounted with the board and fit-terms faked, one test per mode:
 *  (1) a throw inside stays inside its ToolBoundary;
 *  (2) a read that takes 15 s shows the slow state with Try again; a spent
 *      allowance says when it resets and is never asked again by itself;
 *  (3) Try again and Copy pressed twice act once;
 *  (4) a write the browser refuses puts the box back and says so;
 *  (5) thin data (no title, no place, no stated pay, too few, mixed
 *      currencies, hourly-only figures) renders a sensible state;
 *  (6) an answer after the row changed, or after unmount, is dropped.
 * And the happy path: the range, the posting placed, the offer placed, the
 * ask and the note; the offer kept under the user and the row; only Offer
 * and Interviewing rows; nine languages; design tokens only.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { codeOf } from "./helpers/strip-comments";

const h = vi.hoisted(() => ({
  invokes: [] as Array<{ fn: string; body: Record<string, unknown> }>,
  board: [] as Array<Record<string, unknown>>,
  listRes: {} as Record<string, unknown>,
  listMode: "ok" as "ok" | "hang" | "budget" | "down" | "manual",
  resetAt: null as string | null,
  listPending: [] as Array<(res: Record<string, unknown>) => void>,
  placeSearch: { kind: "near", label: "Austin, TX", filter: { location: "Austin", country: "US" }, wider: null } as unknown,
  toasts: { success: [] as string[], error: [] as string[] },
}));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn((m: string) => { h.toasts.success.push(m); }),
    error: vi.fn((m: string) => { h.toasts.error.push(m); }),
  }),
}));
vi.mock("@/lib/client-crash-report", () => ({ reportClientCrash: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: vi.fn(async () => ({ data: [], error: null })),
    functions: {
      invoke: vi.fn(async (fn: string, { body }: { body: Record<string, unknown> }) => {
        h.invokes.push({ fn, body });
        if (fn === "job-fit" && body.action === "fit-terms") return { data: { terms: ["Data Analyst"], placeSearch: h.placeSearch }, error: null };
        return { data: null, error: null };
      }),
    },
  },
}));
vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: vi.fn(async ({ body }: { body: Record<string, unknown> }) => {
    h.board.push(body);
    if (h.listMode === "down") return { data: null, error: new Error("down") };
    if (h.listMode === "hang") return new Promise(() => {});
    if (h.listMode === "budget") {
      const b = { error: "board_budget", code: "address", limit: 200, resetAt: h.resetAt };
      return { data: null, error: { context: { status: 429, clone: () => ({ json: async () => b }), json: async () => b } } };
    }
    if (h.listMode === "manual") return new Promise((res) => { h.listPending.push((r) => res({ data: r, error: null })); });
    return { data: h.listRes, error: null };
  }),
}));

import i18n from "@/i18n";
import { NegotiationPanel, type NegotiationRow } from "@/components/account-tools/NegotiationPanel";
import { offerKey } from "@/lib/negotiation";

const RESUME = `Jane Doe
Austin, TX
Senior Data Analyst, Acme Freight (2019–2025)
- Wrote SQL against a 4 TB Snowflake warehouse to report weekly freight margins
- Built Power BI dashboards used by 40 operations managers
Skills: SQL, Power BI, Excel`;
const POSTING = `Requirements:
- 5+ years of experience writing SQL against large warehouses
- Experience building dashboards in Tableau or Power BI
Pay: $85,000 - $105,000 per year`;

const raw = (i: number, extra: Record<string, unknown> = {}) => ({
  id: `greenhouse:co${i % 3}:${i}`, company: ["Acme", "Beta", "Gamma"][i % 3], title: "Data Analyst",
  workMode: null, salaryMinAnnual: null, salaryMaxAnnual: null, salaryCurrency: null, ...extra,
});
/** 30 rows, 10 stating USD pay: midpoints 80k..116k step 4k (quartiles 89k, 107k; median 98k). */
const sample = () => ({
  jobs: Array.from({ length: 30 }, (_, i) => raw(i, i < 10 ? { salaryMinAnnual: 70000 + i * 4000, salaryMaxAnnual: 90000 + i * 4000, salaryCurrency: "USD" } : {})),
  total: 30,
});

const APP: NegotiationRow = { id: "row-1", company: "Acme Freight", role: "Data Analyst", status: "offer", job_posting: POSTING, location: "Austin, TX" };
const mount = (app: Partial<NegotiationRow> = {}, resumeText: string | null = RESUME, userId = "user-1") =>
  render(<NegotiationPanel app={{ ...APP, ...app }} userId={userId} resumeText={resumeText} defaultOpen />);

beforeEach(() => {
  h.invokes = []; h.board = []; h.listRes = sample(); h.listMode = "ok"; h.resetAt = null; h.listPending = [];
  h.placeSearch = { kind: "near", label: "Austin, TX", filter: { location: "Austin", country: "US" }, wider: null };
  h.toasts = { success: [], error: [] };
  sessionStorage.clear();
  localStorage.clear();
});
afterEach(async () => { cleanup(); vi.restoreAllMocks(); if (i18n.language !== "en") await i18n.changeLanguage("en"); });

const typeOffer = (v: string) => fireEvent.change(document.querySelector('[data-neg-input="amount"]')!, { target: { value: v } });

describe("Know your number", () => {
  it("renders only for Offer and Interviewing rows, closed until asked, reading nothing before", () => {
    render(<NegotiationPanel app={{ ...APP, status: "applied" }} userId="u" resumeText={RESUME} />);
    expect(screen.queryByTestId("negotiation")).toBeNull();
    cleanup();
    render(<NegotiationPanel app={APP} userId="u" resumeText={RESUME} />);
    expect(screen.getByText("Know your number")).toBeTruthy();
    expect(h.board).toEqual([]);
  });

  it("prints the range the postings state, the posting placed in it, and the honest limit", async () => {
    mount();
    await screen.findByText("The middle half state $89,000 to $107,000 a year.");
    expect(h.board).toEqual([{ action: "list", limit: 50, q: "Data Analyst", location: "Austin, TX" }]);
    expect(screen.getByText("Data Analyst postings in Austin, TX")).toBeTruthy();
    expect(screen.getByText("Median: $98,000 a year. Lowest to highest: $70,000 to $126,000.")).toBeTruthy();
    expect(document.querySelector('[data-neg="basis"]')?.textContent).toMatch(/^From the 10 of 30 postings that state pay in USD, read .+\.$/);
    expect(screen.getByText("Stated pay in public postings, not what people were paid.")).toBeTruthy();
    expect(screen.getByText("This posting states $85,000 - $105,000 per year.")).toBeTruthy();
    expect(document.querySelector("[data-neg-posting-place]")?.getAttribute("data-neg-posting-place")).toBe("lower");
    expect(document.querySelector('[data-neg-mark="posting"]')).toBeTruthy();
  });

  it("places the typed offer, asks a rounded figure, and drafts a note to copy", async () => {
    mount();
    await screen.findByText("The middle half state $89,000 to $107,000 a year.");
    typeOffer("90,000");
    expect(document.querySelector("[data-neg-offer-place]")?.getAttribute("data-neg-offer-place")).toBe("middle");
    expect(document.querySelector('[data-neg-mark="offer"]')).toBeTruthy();
    // Under the median: ask for the median... but the posting's own top ($105,000) is higher.
    expect(screen.getByText("A figure to ask for: $105,000 a year.")).toBeTruthy();
    expect(document.querySelector("[data-neg-ask]")?.getAttribute("data-neg-ask")).toBe("posting");
    const note = (document.querySelector('[data-neg-input="note"]') as HTMLTextAreaElement).value;
    expect(note).toContain("Thank you for the offer for the Data Analyst role at Acme Freight.");
    expect(note).toContain("Of 10 public postings for Data Analyst roles in Austin, TX that state pay, the middle half state between $89,000 and $107,000 a year.");
    expect(note).toContain("The posting for this role stated $85,000 - $105,000 per year.");
    expect(note).toContain("I'd like to ask for a base of $105,000 a year.");
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    await act(async () => { fireEvent.click(screen.getByText("Copy note")); });
    expect(writeText).toHaveBeenCalledWith(note);
    expect(h.toasts.success).toEqual(["Counter-offer note copied."]);
  });

  it("keeps the edited note, and Start again rebuilds it", async () => {
    mount();
    await screen.findByText("The middle half state $89,000 to $107,000 a year.");
    typeOffer("100000");
    const ta = () => document.querySelector('[data-neg-input="note"]') as HTMLTextAreaElement;
    fireEvent.change(ta(), { target: { value: "My own words" } });
    typeOffer("101000");
    expect(ta().value).toBe("My own words");
    fireEvent.click(screen.getByText("Start the note again"));
    expect(ta().value).toContain("$110,000");
  });

  it("keeps the offer in this browser under the user and the row only", async () => {
    const view = mount();
    await screen.findByText("The middle half state $89,000 to $107,000 a year.");
    typeOffer("90000");
    fireEvent.click(screen.getByText("Keep in this browser"));
    expect(screen.getByText("Kept in this browser only. It isn't sent anywhere.")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem(offerKey("user-1", "row-1"))!)).toMatchObject({ amount: "90000", currency: "USD", period: "year" });
    view.unmount();
    mount();
    expect((document.querySelector('[data-neg-input="amount"]') as HTMLInputElement).value).toBe("90000");
    cleanup();
    mount({ id: "row-2" });
    expect((document.querySelector('[data-neg-input="amount"]') as HTMLInputElement).value).toBe("");
    cleanup();
    mount({}, RESUME, "user-2");
    expect((document.querySelector('[data-neg-input="amount"]') as HTMLInputElement).value).toBe("");
    expect(h.invokes.filter((i) => i.fn !== "job-fit")).toEqual([]);
  });

  it("an Interviewing row is a preview: the range, and no offer box", async () => {
    mount({ status: "interviewing" });
    await screen.findByText("The middle half state $89,000 to $107,000 a year.");
    expect(document.querySelector('[data-neg="offer"]')).toBeNull();
    expect(screen.getByText("When an offer comes, set this application to Offer to type it in and draft a counter-offer note.")).toBeTruthy();
  });

  it("annualises an hourly or monthly offer and says how", async () => {
    mount();
    await screen.findByText("The middle half state $89,000 to $107,000 a year.");
    typeOffer("45");
    fireEvent.change(document.querySelector('[data-neg-input="period"]')!, { target: { value: "hour" } });
    expect(screen.getByText("$93,600 a year, counted at 40 hours a week for 52 weeks.")).toBeTruthy();
    expect(screen.getByText(/A figure to ask for: \$5\d(\.\d+)? an hour\./)).toBeTruthy();
    typeOffer("7000");
    fireEvent.change(document.querySelector('[data-neg-input="period"]')!, { target: { value: "month" } });
    expect(screen.getByText(/^\$84,000 a year, counted as 12 monthly payments\./)).toBeTruthy();
  });

  it("speaks German once German is loaded, and the note is German too", async () => {
    await i18n.changeLanguage("de");
    mount();
    await screen.findByText(/Die mittlere Hälfte nennt/);
    typeOffer("88000");
    const note = (document.querySelector('[data-neg-input="note"]') as HTMLTextAreaElement).value;
    expect(note).toMatch(/^Guten Tag,/);
    expect(note).toContain("Bevor ich zusage");
  });
});

describe("Know your number, whenever it is used", () => {
  it("(1) a throw inside shows its own couldn't-load line, and the page around it stays", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<><p>rest of the page</p><NegotiationPanel app={{ ...APP, role: {} as never }} userId="u" resumeText={RESUME} defaultOpen /></>);
    expect(screen.getByTestId("tool-crashed").textContent).toMatch(/This tool couldn't load\.Try again/);
    expect(screen.getByText("rest of the page")).toBeTruthy();
  });

  it("(2) a board that does not answer in 15 s shows the slow state with Try again", async () => {
    vi.useFakeTimers();
    try {
      h.listMode = "hang";
      mount();
      await act(async () => { await vi.advanceTimersByTimeAsync(14_000); });
      expect(screen.getByText("Reading what postings for this role state…")).toBeTruthy();
      await act(async () => { await vi.advanceTimersByTimeAsync(1_500); });
      expect(screen.getByText("The job board is slow to answer right now.")).toBeTruthy();
      expect(screen.getByText("Try again")).toBeTruthy();
    } finally { vi.useRealTimers(); }
  });

  it("(2) a spent board allowance says when it resets, offers no retry before then, and is not asked again", async () => {
    h.listMode = "budget";
    h.resetAt = new Date(Date.now() + 3_600_000).toISOString();
    mount();
    await screen.findByText(/You've used the job board's reading allowance for now\. It resets .+\./);
    expect(screen.queryByText("Try again")).toBeNull();
    await new Promise((r) => setTimeout(r, 50));
    expect(h.board).toHaveLength(1);
    // The posting's own pay and the offer box still work.
    expect(screen.getByText("This posting states $85,000 - $105,000 per year.")).toBeTruthy();
    typeOffer("90000");
    expect(screen.getByText("A figure to ask for: $105,000 a year.")).toBeTruthy();
  });

  it("(3) Try again pressed twice asks the board once", async () => {
    h.listMode = "down";
    mount();
    const btn = await screen.findByText("Try again");
    h.listMode = "ok";
    fireEvent.click(btn);
    fireEvent.click(btn);
    await screen.findByText("The middle half state $89,000 to $107,000 a year.");
    expect(h.board).toHaveLength(2);
  });

  it("(3) Copy pressed twice copies once", async () => {
    mount();
    await screen.findByText("The middle half state $89,000 to $107,000 a year.");
    typeOffer("90000");
    let release!: () => void;
    const writeText = vi.fn(() => new Promise<void>((r) => { release = r; }));
    Object.assign(navigator, { clipboard: { writeText } });
    const btn = screen.getByText("Copy note");
    fireEvent.click(btn);
    fireEvent.click(btn);
    await act(async () => { release(); });
    expect(writeText).toHaveBeenCalledTimes(1);
  });

  it("(4) a write the browser refuses puts the box back to what was kept, and says so", async () => {
    mount();
    await screen.findByText("The middle half state $89,000 to $107,000 a year.");
    typeOffer("90000");
    fireEvent.click(screen.getByText("Keep in this browser"));
    typeOffer("95000");
    const spy = vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new Error("QuotaExceeded"); });
    try {
      fireEvent.click(screen.getByText("Keep in this browser"));
    } finally { spy.mockRestore(); }
    expect(screen.getByRole("alert").textContent).toBe("This browser wouldn't keep it, so the box is back to what was kept before.");
    expect((document.querySelector('[data-neg-input="amount"]') as HTMLInputElement).value).toBe("90000");
    expect(JSON.parse(localStorage.getItem(offerKey("user-1", "row-1"))!).amount).toBe("90000");
  });

  it("(4) a browser that refuses to keep the sample still shows it", async () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("QuotaExceeded"); });
    try {
      mount();
      await screen.findByText("The middle half state $89,000 to $107,000 a year.");
    } finally { spy.mockRestore(); }
  });

  it("(5) no title: says so and reads nothing", () => {
    mount({ role: "  " });
    expect(screen.getByText("Add the job title to this application to compare its pay with other postings.")).toBeTruthy();
    expect(h.board).toEqual([]);
    expect(h.invokes).toEqual([]);
  });

  it("(5) no place on the row: the résumé's place, else everywhere, and says which", async () => {
    mount({ location: null });
    await screen.findByText("Data Analyst postings near Austin, TX, the place on your résumé");
    expect(h.board[0]).toEqual({ action: "list", limit: 50, q: "Data Analyst", location: "Austin", country: "US" });
    cleanup();
    h.placeSearch = null;
    sessionStorage.clear();
    mount({ location: "" }, null);
    await screen.findByText("Data Analyst postings anywhere: this application names no place and none was read from your résumé.");
    expect(h.board[1]).toEqual({ action: "list", limit: 50, q: "Data Analyst" });
  });

  it("(5) no stated pay anywhere, no posting: says so, and suggests no figure", async () => {
    h.listRes = { jobs: Array.from({ length: 12 }, (_, i) => raw(i)) };
    mount({ job_posting: null });
    await screen.findByText("None of the 12 postings for this role and place states a yearly figure.");
    expect(screen.getByText("Save the job posting on this application to see the pay it states.")).toBeTruthy();
    typeOffer("80000");
    expect(screen.queryByText(/A figure to ask for/)).toBeNull();
    expect(screen.getByText(/no figure is suggested/)).toBeTruthy();
    expect((document.querySelector('[data-neg-input="note"]') as HTMLTextAreaElement).value).toMatch(/is there room to improve the base pay\?/);
  });

  it("(5) too few, mixed currencies and hourly-only figures are counted and left out", async () => {
    h.listRes = {
      jobs: [
        ...Array.from({ length: 3 }, (_, i) => raw(i, { salaryMinAnnual: 60000, salaryMaxAnnual: 70000, salaryCurrency: "USD" })),
        raw(3, { salaryMinAnnual: 50000, salaryMaxAnnual: 55000, salaryCurrency: "CAD" }),
        raw(4, { salary: "$22 - $25 an hour" }),
        raw(5, { salary: "$300 a day" }),
        raw(6),
      ],
    };
    mount({ job_posting: "A posting with no stated pay at all, but long enough to read through." });
    await screen.findByText("Only 3 of 7 postings state pay in one currency: too few to give a range.");
    expect(screen.getByText("1 more state pay in another currency and are left out.")).toBeTruthy();
    expect(screen.getByText("2 state pay we can't put on a yearly scale, such as an hourly rate with no hours, and are left out.")).toBeTruthy();
    expect(screen.getByText("The posting saved on this application doesn't state pay.")).toBeTruthy();
  });

  it("(5) an offer in another currency, or not a number, is not placed", async () => {
    mount();
    await screen.findByText("The middle half state $89,000 to $107,000 a year.");
    typeOffer("lots");
    expect(screen.getByText("Type the base pay as a number, like 85000 or 85k.")).toBeTruthy();
    expect(document.querySelector('[data-neg="note"]')).toBeNull();
    typeOffer("80000");
    fireEvent.change(document.querySelector('[data-neg-input="currency"]')!, { target: { value: "EUR" } });
    expect(document.querySelector("[data-neg-offer-place]")?.getAttribute("data-neg-offer-place")).toBe("other-currency");
    expect((document.querySelector('[data-neg-input="note"]') as HTMLTextAreaElement).value).not.toContain("public postings");
  });

  it("(5) no live postings at all says so", async () => {
    h.listRes = { jobs: [] };
    mount();
    await screen.findByText("No live postings for this role and place right now, so there's no range to compare with.");
  });

  it("(6) an answer for the row before is dropped when the row's role changes", async () => {
    h.listMode = "manual";
    const view = mount();
    await waitFor(() => expect(h.listPending).toHaveLength(1));
    view.rerender(<NegotiationPanel app={{ ...APP, role: "Data Engineer" }} userId="user-1" resumeText={RESUME} defaultOpen />);
    await waitFor(() => expect(h.listPending).toHaveLength(2));
    await act(async () => { h.listPending[0](sample()); });
    expect(screen.getByText("Reading what postings for this role state…")).toBeTruthy();
    await act(async () => { h.listPending[1]({ jobs: [] }); });
    expect(screen.getByText("Data Engineer postings in Austin, TX")).toBeTruthy();
  });

  it("(6) an answer after the panel is gone is dropped, and not kept for the tab", async () => {
    h.listMode = "manual";
    const view = mount();
    await waitFor(() => expect(h.listPending).toHaveLength(1));
    view.unmount();
    await act(async () => { h.listPending[0](sample()); });
    expect(Object.keys(sessionStorage).filter((k) => k.startsWith("rb:role-pay:"))).toEqual([]);
  });

  it("keeps the sample for the tab: a second mount reads nothing again", async () => {
    const view = mount();
    await screen.findByText("The middle half state $89,000 to $107,000 a year.");
    view.unmount();
    mount();
    expect(screen.getByText("The middle half state $89,000 to $107,000 a year.")).toBeTruthy();
    expect(h.board).toHaveLength(1);
  });
});

// ── The strings ────────────────────────────────────────────────────────────
const root = resolve(__dirname, "../..");
const DIR = resolve(root, "src/i18n/shards/account-tools");
const LNGS = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const FILE = "src/components/account-tools/NegotiationPanel.tsx";
const neg = (lng: string) => Object.fromEntries(Object.entries((JSON.parse(readFileSync(resolve(DIR, `${lng}.json`), "utf8")) as { accountTools: Record<string, string> }).accountTools).filter(([k]) => k.startsWith("neg")));
const placeholders = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

describe("Know your number's strings", () => {
  it("every t() key the panel asks for is in all nine bundles, with one key set", () => {
    expect(readdirSync(DIR).sort()).toEqual(LNGS.map((l) => `${l}.json`).sort());
    const keys = [...new Set([...codeOf(readFileSync(resolve(root, FILE), "utf8")).matchAll(/\bt\(\s*["']([A-Za-z0-9_.-]+)["']/g)].map((m) => m[1]))];
    expect(keys.length).toBeGreaterThan(60);
    const en = neg("en");
    for (const k of keys) expect(typeof en[k.replace(/^accountTools\./, "")], k).toBe("string");
    for (const l of LNGS) expect(Object.keys(neg(l)).sort(), l).toEqual(Object.keys(en).sort());
  });

  it.each(["de", "es", "fr", "hi", "nl", "pt", "tl"])("%s is translated and keeps every placeholder", (lng) => {
    const en = neg("en");
    const tr = neg(lng);
    const same = Object.keys(en).filter((k) => tr[k] === en[k]);
    expect(same.length, `${lng} copies English: ${same.join(", ")}`).toBeLessThanOrEqual(3);
    for (const k of Object.keys(en)) expect(placeholders(tr[k]), `${lng} ${k}`).toEqual(placeholders(en[k]));
  });

  it("en-GB says CV where en says résumé, and is otherwise English", () => {
    const en = neg("en");
    const gb = neg("en-GB");
    expect(Object.values(en).some((v) => /résumé/.test(v))).toBe(true);
    for (const k of Object.keys(en)) expect(gb[k], k).toBe(en[k].replace(/résumé/g, "CV"));
  });

  it("name no AI product", () => {
    for (const l of LNGS) for (const [k, v] of Object.entries(neg(l))) {
      expect(v, `${l} ${k}`).not.toMatch(/\b(?:GPT|ChatGPT|Claude|Gemini|Copilot|Perplexity|Llama|Mistral|AI|KI|IA)\b/);
    }
  });

  it("the panel makes no AI call and sends nothing", () => {
    const code = codeOf(readFileSync(resolve(root, FILE), "utf8")) + codeOf(readFileSync(resolve(root, "src/lib/negotiation.ts"), "utf8"));
    expect(code).not.toMatch(/functions\.invoke|\.from\(|\.rpc\(|fetch\(|mailto:/);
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

describe("Know your number uses design tokens only", () => {
  it(FILE, () => {
    const code = codeOf(readFileSync(resolve(root, FILE), "utf8"));
    const found = RULES.flatMap(([name, re]) => [...code.matchAll(re)].map((m) => `${name}: ${m[0]}`));
    expect(found).toEqual([]);
  });
});
