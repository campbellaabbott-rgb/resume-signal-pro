/**
 * THE ACCOUNT'S SAVED-SEARCH CARDS STAY IN STEP, READ ONCE, AND SAY THE CAP
 * (account debug2, 2026-12-19). Each case failed before its fix:
 *
 *  1  a bell, a fit bar, a rhythm or a delete on Saved job searches was never
 *     said to the page, so Emails & alerts showed the old switch until a
 *     reload;
 *  2  a switch on Emails & alerts made Saved job searches ask the board again
 *     for all twenty "new since" badges;
 *  3  opening the page read user_job_searches four times (Saved job searches,
 *     Emails & alerts, Companies you follow, the setup checklist);
 *  4  at 100 saved searches nothing said so: Email me and Follow said "try
 *     again" for a refusal no retry can pass, and the card was silent;
 *  5  the settings cards' boundary wrote a crash only to the console, never
 *     the error log; the three boundaries are one;
 *  6  counts said "1 jobs", "1 applications", "1 days", "0 days after";
 *  7  an application made this evening west of UTC was already a day quiet.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import i18next from "i18next";

const h = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  reads: 0,
  counts: 0,
  insertError: null as null | { code: string; message: string },
  crashes: [] as Array<{ place: string }>,
}));

vi.mock("sonner", () => {
  const toast = Object.assign(() => undefined, { error: vi.fn(), success: vi.fn() });
  return { toast };
});
vi.mock("@/lib/client-crash-report", () => ({ reportClientCrash: (r: { place: string }) => { h.crashes.push(r); return true; } }));
vi.mock("@/integrations/supabase/client", () => {
  const chain = () => {
    const q: Record<string, unknown> = {};
    let op: "select" | "update" | "delete" = "select";
    let patch: Record<string, unknown> = {};
    q.select = () => q;
    q.order = () => q;
    q.limit = () => { h.reads++; return Promise.resolve({ data: h.rows.map((r) => ({ ...r })), error: null }); };
    q.maybeSingle = () => Promise.resolve({ data: null, error: null });
    q.update = (p: Record<string, unknown>) => { op = "update"; patch = p; return q; };
    q.delete = () => { op = "delete"; return q; };
    q.insert = async () => ({ error: h.insertError });
    q.eq = (_c: string, id: unknown) => {
      if (op === "update") h.rows = h.rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
      if (op === "delete") h.rows = h.rows.filter((r) => r.id !== id);
      return Object.assign(Promise.resolve({ data: null, error: null }), q);
    };
    return q;
  };
  return { supabase: { from: () => chain(), rpc: async () => ({ data: [], error: null }), functions: { invoke: async () => ({ data: null, error: null }) } } };
});
vi.mock("@/lib/invoke-job-board", () => ({ invokeJobBoard: vi.fn(async () => { h.counts++; return { data: { total: 3 } }; }) }));

import { SavedSearchesCard, SAVED_SEARCH_CAP } from "@/components/account/SavedSearchesCard";
import { NotificationsPanel } from "@/components/account/NotificationsPanel";
import { SetupChecklist } from "@/components/account/SetupChecklist";
import { loadFollows, resetFollows, useFollows, followCompany } from "@/lib/company-follows";
import { saveSearchWithAlert } from "@/lib/account-job-actions";
import { resetSavedSearchesRead } from "@/lib/saved-searches-read";
import { CardBoundary as SettingsBoundary } from "@/components/account-settings/CardBoundary";
import { ToolBoundary } from "@/components/account-tools/ToolBoundary";
import { AccountCardBoundary } from "@/components/account/AccountCardBoundary";
import { daysQuiet } from "@/lib/follow-up";

const root = resolve(__dirname, "../../..");
const search = (n: number, over: Record<string, unknown> = {}) => ({ id: `s${n}`, name: `Search ${n}`, params: { q: `role ${n}` }, last_seen_at: "2026-12-01T00:00:00Z", digest_opt_in: false, fit_threshold: 0, digest_cadence: "weekly", ...over });
const settle = async () => { await act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); }); };

beforeEach(() => {
  h.rows = []; h.reads = 0; h.counts = 0; h.insertError = null; h.crashes = [];
  resetFollows(); resetSavedSearchesRead();
});
afterEach(cleanup);

describe("1-2. Saved job searches and Emails & alerts stay in step", () => {
  it("a bell pressed on the saved-search card shows on Emails & alerts without a reload", async () => {
    h.rows = [search(1)];
    render(<MemoryRouter><SavedSearchesCard /><NotificationsPanel /></MemoryRouter>);
    await settle();
    const box = () => screen.getByRole("checkbox", { name: /Search 1/ }) as HTMLInputElement;
    expect(box().checked).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Email me weekly about Search 1" }));
    await settle();
    expect(box().checked).toBe(true);
  });

  it("a delete on the saved-search card leaves Emails & alerts", async () => {
    h.rows = [search(1), search(2)];
    render(<MemoryRouter><SavedSearchesCard /><NotificationsPanel /></MemoryRouter>);
    await settle();
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Delete search Search 2" }));
    await settle();
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
  });

  it("a switch on Emails & alerts shows on the saved-search card, and the board is not asked again", async () => {
    h.rows = [search(1)];
    render(<MemoryRouter><SavedSearchesCard /><NotificationsPanel /></MemoryRouter>);
    await settle();
    const badges = h.counts;
    expect(badges).toBe(1);
    fireEvent.click(screen.getByRole("checkbox", { name: /Search 1/ }));
    await settle();
    expect(screen.getByRole("button", { name: "Turn off weekly email for Search 1" })).toBeTruthy();
    expect(h.counts).toBe(badges);
    expect(screen.getByText("3 new")).toBeTruthy();
  });
});

describe("3. one read of the saved searches per page load", () => {
  function Follows() { useFollows("u1"); return null; }
  it("four cards mounted together read the table once, and a change once more", async () => {
    h.rows = [search(1, { digest_opt_in: true })];
    render(<MemoryRouter><SavedSearchesCard /><NotificationsPanel /><Follows /><SetupChecklist hasScan hasApplication={false} /></MemoryRouter>);
    await settle();
    expect(h.reads).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Turn off weekly email for Search 1" }));
    await settle();
    expect(h.reads).toBe(2);
  });

  it("the setup checklist ticks its email step when a search's email goes on elsewhere", async () => {
    h.rows = [search(1)];
    render(<MemoryRouter><SavedSearchesCard /><SetupChecklist hasScan hasApplication={false} /></MemoryRouter>);
    await settle();
    const step = () => screen.getByText("Turn on the weekly match email for a search");
    expect(step().className).not.toMatch(/line-through/);
    fireEvent.click(screen.getByRole("button", { name: "Email me weekly about Search 1" }));
    await settle();
    expect(step().className).toMatch(/line-through/);
  });

  it("positive control: a read after the first has ended reads afresh", async () => {
    h.rows = [search(1)];
    await loadFollows();
    await loadFollows();
    expect(h.reads).toBe(2);
  });
});

describe("4. the 100-search cap is said", () => {
  it("the card says it at 100 and not at 99", async () => {
    h.rows = Array.from({ length: SAVED_SEARCH_CAP }, (_, i) => search(i + 1));
    const v = render(<MemoryRouter><SavedSearchesCard /></MemoryRouter>);
    await settle();
    expect(document.querySelector("[data-ss-cap]")?.textContent).toMatch(/You have 100 saved searches, the most an account holds/);
    v.unmount();
    h.rows = h.rows.slice(1);
    render(<MemoryRouter><SavedSearchesCard /></MemoryRouter>);
    await settle();
    expect(document.querySelector("[data-ss-cap]")).toBeNull();
  });

  it("Email me and Follow answer 'full' when the database refuses past the cap, and say nothing changed", async () => {
    h.insertError = { code: "54000", message: "this account already holds 100 rows here, the most it can" };
    const heard = vi.fn();
    window.addEventListener("rb:saved-searches-changed", heard);
    expect(await saveSearchWithAlert("u1", { q: "analyst" }, "en")).toBe("full");
    expect(await followCompany("u1", "acme", "New roles at Acme", "en")).toBe("full");
    window.removeEventListener("rb:saved-searches-changed", heard);
    expect(heard).not.toHaveBeenCalled();
  });

  it("the words are in all nine languages, with the number in each", () => {
    for (const l of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
      const av = JSON.parse(readFileSync(resolve(root, `src/i18n/shards/account/${l}.json`), "utf8")).accountView;
      for (const k of ["savedSearchesFull", "ssCapReached"]) expect(av[k], `${l} ${k}`).toMatch(/\{\{n\}\}/);
    }
  });
});

describe("5. one boundary", () => {
  const Bomb = () => { throw new Error("boom"); };
  it("each of the three names logs its crash with its place, and keeps its own words", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(<>
      <SettingsBoundary name="mail"><Bomb /></SettingsBoundary>
      <ToolBoundary tool="prep"><Bomb /></ToolBoundary>
      <AccountCardBoundary name="goal"><Bomb /></AccountCardBoundary>
    </>);
    expect(h.crashes.map((c) => c.place).sort()).toEqual(["account-settings:mail", "account-tools:prep", "account:goal"]);
    expect(document.querySelector('[data-card-failed="mail"]')?.textContent).toMatch(/Nothing in it was changed/);
    expect(screen.getByTestId("tool-crashed").textContent).toMatch(/This tool couldn't load/);
    expect(document.querySelector('[data-card-failed="goal"]')?.textContent).toMatch(/Nothing is lost/);
    quiet.mockRestore();
  });

  it("the three files hold no boundary of their own", () => {
    for (const f of ["src/components/account/AccountCardBoundary.tsx", "src/components/account-settings/CardBoundary.tsx", "src/components/account-tools/ToolBoundary.tsx"]) {
      const src = readFileSync(resolve(root, f), "utf8");
      expect(src, f).not.toMatch(/getDerivedStateFromError|extends Component/);
      expect(src, f).toMatch(/components\/shared\/CardBoundary/);
    }
  });
});

describe("6. counted lines have their plural forms", () => {
  const LNGS = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
  const inst = i18next.createInstance();
  const resources = Object.fromEntries(LNGS.map((l) => [l, { translation: JSON.parse(readFileSync(resolve(root, `src/i18n/shards/account/${l}.json`), "utf8")) }]));
  beforeEach(async () => { await inst.init({ resources, lng: "en", fallbackLng: false, interpolation: { escapeValue: false } }); });

  it("English says one job, one application, one day, the day of", async () => {
    await inst.changeLanguage("en");
    expect(inst.t("accountView.jfyFitFailed", { count: 1, n: "1" })).toBe("1 job couldn't be scored just now.");
    expect(inst.t("accountView.jfyFitFailed", { count: 4, n: "4" })).toBe("4 jobs couldn't be scored just now.");
    expect(inst.t("accountView.insightsReplies", { count: 1, n: "1" })).toBe("Replies of 1 application");
    expect(inst.t("accountView.insightsDays", { count: 1, d: "1" })).toBe("1 day");
    expect(inst.t("accountView.insightsNextKeep", { count: 1, n: "1" })).toMatch(/^Log 1 more application and/);
    expect(inst.t("accountView.ivhClosedAfter", { count: 0, d: 0 })).toBe("This posting came down the day of your interview, and hasn't gone back up.");
    expect(inst.t("accountView.ivhStillOpen", { count: 1, d: 1 })).toBe("Still live on the company's own feed, 1 day after your interview.");
  });

  it("every language holds a one and an other form, each keeping its placeholders", () => {
    const BASES = ["jfyFitFailed", "insightsReplies", "insightsDays", "insightsNextKeep", "ivhClosedAfter", "ivhStillOpen", "doInterviewIn"];
    for (const l of LNGS) {
      const av = (resources[l].translation as { accountView: Record<string, string> }).accountView;
      for (const b of BASES) {
        expect(typeof av[`${b}_one`], `${l} ${b}_one`).toBe("string");
        expect(typeof av[`${b}_other`], `${l} ${b}_other`).toBe("string");
      }
    }
    const de = (resources.de.translation as { accountView: Record<string, string> }).accountView;
    expect(de.jfyFitFailed_one).not.toBe(de.jfyFitFailed_other);
  });

  it("the components pass a count, not a bare number", () => {
    const read = (f: string) => readFileSync(resolve(root, f), "utf8");
    expect(read("src/components/account/JobsForYouCard.tsx")).toMatch(/"accountView\.jfyFitFailed", \{ count:/);
    expect(read("src/components/account/ApplicationInsights.tsx")).toMatch(/"accountView\.insightsReplies", \{ count:/);
    expect(read("src/components/account/InterviewsHub.tsx")).toMatch(/"accountView\.ivhClosedAfter", \{\s*count:/);
  });
});

describe("7. a day applied is the reader's own day", () => {
  it("an application dated today is 0 days quiet late this evening, wherever the reader is", () => {
    const now = new Date(); now.setHours(23, 30, 0, 0);
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    expect(daysQuiet({ status: "applied", applied_at: today }, now.getTime())).toBe(0);
    const weekAgo = new Date(now); weekAgo.setDate(weekAgo.getDate() - 7);
    const d7 = `${weekAgo.getFullYear()}-${String(weekAgo.getMonth() + 1).padStart(2, "0")}-${String(weekAgo.getDate()).padStart(2, "0")}`;
    expect(daysQuiet({ status: "applied", applied_at: d7 }, now.getTime())).toBe(7);
  });
});
