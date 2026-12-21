/**
 * YOUR MARKET READS THE PLACE JOBS FOR YOU READS (debug 2026-12-20). For a
 * Columbus résumé it said "near Ohio" and sampled the whole state, beside a
 * card saying "near Columbus, OH". City first, the state when the city is
 * thin (and it says so), remote in the country when the state is thin too.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const h = vi.hoisted(() => ({ board: [] as Array<Record<string, unknown>>, totals: {} as Record<string, number | "budget" | "down"> }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: {
      invoke: async (_fn: string, { body }: { body: Record<string, unknown> }) => (body.action === "fit-terms"
        ? { data: {
          terms: ["Registered Nurse"], years: 5,
          place: { city: "Columbus", state: "OH", country: "US" },
          placeSearch: { kind: "near", label: "Ohio", filter: { location: "Ohio", country: "US" }, wider: { label: "United States", filter: { country: "US", workMode: "remote" } } },
        }, error: null }
        : { data: { fits: {} }, error: null }),
    },
  },
}));
vi.mock("@/lib/client-crash-report", () => ({ reportClientCrash: vi.fn() }));
vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: async ({ body }: { body: Record<string, unknown> }) => {
    h.board.push(body);
    if (body.action !== "list") return { data: { live: {} }, error: null };
    const where = body.workMode === "remote" ? "remote" : String(body.location);
    const total = h.totals[where] ?? 0;
    if (total === "down") return { data: null, error: new Error("down") };
    if (total === "budget") { const b = { error: "board_budget", code: "address", limit: 200, resetAt: null }; return { data: null, error: { context: { status: 429, clone: () => ({ json: async () => b }), json: async () => b } } }; }
    return { data: { total, jobs: Array.from({ length: Math.min(total, 50) }, (_, i) => ({ id: `greenhouse:co:${i}`, company: "Co", title: "Registered Nurse", salaryMinAnnual: 70000, salaryMaxAnnual: 90000, salaryCurrency: "USD" })) }, error: null };
  },
}));

import { fetchMarket } from "@/lib/market-sample";
import { findResumeMatches } from "@/lib/resume-matches";
import { YourMarketCard } from "@/components/account-tools/YourMarketCard";

const RESUME = "Registered nurse in Columbus, Ohio with five years of acute care on a medical-surgical floor. ".repeat(3);
const places = () => h.board.map((b) => (b.workMode === "remote" ? "remote" : b.location));
beforeEach(() => { h.board = []; h.totals = {}; sessionStorage.clear(); });
afterEach(cleanup);

it("samples the city, and names it", async () => {
  h.totals = { "Columbus, OH": 40, Ohio: 900 };
  render(<MemoryRouter><YourMarketCard resumeText={RESUME} industry={null} /></MemoryRouter>);
  expect(await screen.findByText("Registered Nurse postings near Columbus, OH")).toBeTruthy();
  expect(places()).toEqual(["Columbus, OH"]);
});

it("a thin city widens to its state and says so", async () => {
  h.totals = { "Columbus, OH": 3, Ohio: 900 };
  render(<MemoryRouter><YourMarketCard resumeText={RESUME} industry={null} /></MemoryRouter>);
  expect(await screen.findByText("Few Registered Nurse postings in Columbus, OH right now, so these are from all of Ohio")).toBeTruthy();
});

it("a city read that failed is not called thin, and a spent allowance is not asked again", async () => {
  h.totals = { "Columbus, OH": "down", Ohio: 900 };
  expect((await fetchMarket(RESUME, null)).retrieval).toEqual({ by: "resume", role: "Registered Nurse", place: { kind: "near", label: "Ohio" } });
  h.board = []; h.totals = { "Columbus, OH": "budget", Ohio: 900 };
  await expect(fetchMarket(RESUME, null)).rejects.toMatchObject({ kind: "budget" });
  expect(places()).toEqual(["Columbus, OH"]);
});

it.each([[40, 900, 5000], [3, 900, 5000], [3, 4, 5000], [3, 4, 0]])("agrees with Jobs for you: city %i, state %i, remote %i", async (city, state, remote) => {
  h.totals = { "Columbus, OH": city, Ohio: state, remote };
  const market = await fetchMarket(RESUME, null);
  const jobs = await findResumeMatches(RESUME, null);
  expect(market.retrieval).toEqual(jobs.retrieval);
  expect(market.search).toEqual(jobs.search);
});
