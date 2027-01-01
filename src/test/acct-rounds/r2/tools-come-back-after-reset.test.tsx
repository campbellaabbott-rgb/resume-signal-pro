/**
 * YOUR MARKET AND KNOW YOUR NUMBER COME BACK WHEN THE ALLOWANCE RESETS, AND
 * YOUR MARKET'S "ADD THIS IF IT'S TRUE" CAN BE ACTED ON (acct round 2, T11 +
 * T12). Each case failed before the fix:
 *  T11 "It resets 14:05" stayed with no Try again after 14:05 until a reload;
 *  T12 the missing terms had no action; a sample with no terms and no pay
 *      left an empty anchor where the card was; the empty card promised
 *      "who is hiring", which the card no longer shows.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const h = vi.hoisted(() => ({ market: null as null | (() => Promise<unknown>), pay: null as null | (() => Promise<unknown>) }));
vi.mock("sonner", () => ({ toast: Object.assign(() => undefined, { error: () => undefined, success: () => undefined }) }));
vi.mock("@/lib/market-sample", async (orig) => {
  const real = await orig<typeof import("@/lib/market-sample")>();
  return { ...real, fetchMarket: () => h.market!() };
});
vi.mock("@/lib/negotiation", async (orig) => {
  const real = await orig<typeof import("@/lib/negotiation")>();
  return { ...real, fetchRolePay: () => h.pay!() };
});

import { YourMarketCard } from "@/components/account-tools/YourMarketCard";
import { NegotiationPanel } from "@/components/account-tools/NegotiationPanel";
import { MarketError } from "@/lib/market-sample";

const RESUME = "Data analyst with SQL, Python and Tableau. ".repeat(6);
const flush = async () => { await act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); }); };
const summary = (over: Record<string, unknown> = {}) => ({
  retrieval: { by: "resume", role: "Data Analyst", place: null }, search: { q: "Data Analyst" }, at: "2026-12-24T10:00:00Z",
  sampled: 12, live: { n: 12, atLeast: false }, employers: [], payStated: 0, pay: null, modeStated: 0, modes: null, modeFiltered: false,
  terms: { read: 12, top: [{ term: "SQL", postings: 9, inResume: true }, { term: "dbt", postings: 6, inResume: false }, { term: "Looker", postings: 5, inResume: false }] },
  termsUnavailable: null, ...over,
});

beforeEach(() => { sessionStorage.clear(); vi.useFakeTimers({ shouldAdvanceTime: true }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("T11: the reset time passing brings Try again back", () => {
  it("Your market", async () => {
    h.market = async () => { throw new MarketError("budget", new Date(Date.now() + 60_000).toISOString()); };
    render(<MemoryRouter><YourMarketCard resumeText={RESUME} industry={null} /></MemoryRouter>);
    await flush();
    expect(screen.getByText(/It resets/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    await act(async () => { vi.advanceTimersByTime(61_000); });
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("Know your number", async () => {
    h.pay = async () => { throw new MarketError("budget", new Date(Date.now() + 60_000).toISOString()); };
    const app = { id: "a1", status: "offer", role: "Data Analyst", company: "Acme", location: "Austin, TX", job_posting: null } as never;
    render(<MemoryRouter><NegotiationPanel app={app} userId="u1" resumeText={RESUME} defaultOpen /></MemoryRouter>);
    await flush();
    expect(screen.getByText(/It resets/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    await act(async () => { vi.advanceTimersByTime(61_000); });
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});

describe("T12: Your market", () => {
  it("hands the terms the résumé lacks to the builder", async () => {
    h.market = async () => summary();
    render(<MemoryRouter initialEntries={["/account"]}><Routes>
      <Route path="/account" element={<YourMarketCard resumeText={RESUME} industry={null} />} />
      <Route path="/builder" element={<p>builder page</p>} />
    </Routes></MemoryRouter>);
    await flush();
    fireEvent.click(screen.getByRole("button", { name: /Work these into my résumé/ }));
    expect(screen.getByText("builder page")).toBeTruthy();
    const fixes = JSON.parse(sessionStorage.getItem("rb_scan_fixes")!);
    expect(fixes.keywords).toEqual(["dbt", "Looker"]);
    expect(sessionStorage.getItem("rb_resume_text")).toBe(RESUME.trim());
  });

  it("no button when the résumé already names every term", async () => {
    h.market = async () => summary({ terms: { read: 12, top: [{ term: "SQL", postings: 9, inResume: true }] } });
    render(<MemoryRouter><YourMarketCard resumeText={RESUME} industry={null} /></MemoryRouter>);
    await flush();
    expect(screen.queryByRole("button", { name: /Work these into my résumé/ })).toBeNull();
  });

  it("a sample with no terms and no pay keeps the card and says why", async () => {
    h.market = async () => summary({ terms: { read: 12, top: [] } });
    render(<MemoryRouter><YourMarketCard resumeText={RESUME} industry={null} /></MemoryRouter>);
    await flush();
    const card = screen.getByTestId("your-market");
    expect(card.textContent).toMatch(/Your market/);
    expect(card.querySelector('[data-mkt="nothing"]')!.textContent).toMatch(/We read 12 postings/);
  });

  it("the no-résumé line promises nothing the card does not show, in all nine languages", () => {
    for (const l of ["en", "en-GB", "es", "fr", "de", "pt", "nl", "hi", "tl"]) {
      const s = JSON.parse(readFileSync(resolve(__dirname, `../../../i18n/shards/account-tools/${l}.json`), "utf8")).accountTools.mktNoResume as string;
      expect(s, l).not.toMatch(/who is hiring|quién contrata|qui recrute|wer .* einstellt|quem está contratando|wie er .* aanneemt|कौन भर्ती|sino ang nagha-hire/i);
    }
  });
});
