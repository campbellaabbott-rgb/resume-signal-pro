/**
 * JOBS FOR YOU READS AGAIN WHEN THE INDUSTRY CHANGES (acct 2026-12-22).
 *
 * The card keeps its matches for 30 minutes so a reload does not spend the
 * fit allowance again. The key was the résumé alone, so after the person
 * changed the scan's industry the old field's jobs stayed on the card for
 * half an hour. The key is the résumé and the industry now: the same pair
 * reads from the tab's store, a new industry asks the board again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const h = vi.hoisted(() => ({ calls: [] as Array<string | null> }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({}), rpc: async () => ({ data: [] }) } }));
vi.mock("@/lib/resume-matches", async (orig) => {
  const real = await orig<typeof import("@/lib/resume-matches")>();
  return {
    ...real,
    findResumeMatches: vi.fn(async (_text: string, industry: string | null) => {
      h.calls.push(industry);
      return { matches: [], retrieval: { by: "industry" }, search: null, boardTotal: 0, fitFailed: 0, fitLimit: null };
    }),
  };
});

import { JobsForYouCard, jobsForYouCacheKey } from "@/components/account/JobsForYouCard";

const RESUME = "Registered nurse with six years of ICU experience in Chicago hospitals, charge nurse, BLS and ACLS certified, Epic charting.";
const settle = async () => { await act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); }); };
const card = (industry: string | null) => (
  <MemoryRouter><JobsForYouCard userId="u1" resumeText={RESUME} industry={industry} trackedJobIds={new Set()} /></MemoryRouter>
);

beforeEach(() => { sessionStorage.clear(); h.calls = []; });
afterEach(cleanup);

describe("the card's 30-minute store", () => {
  it("is keyed on the résumé and the industry", () => {
    expect(jobsForYouCacheKey(RESUME, "Healthcare")).not.toBe(jobsForYouCacheKey(RESUME, "Hospitality"));
    expect(jobsForYouCacheKey(RESUME, "Healthcare")).toBe(jobsForYouCacheKey(RESUME, " healthcare "));
    expect(jobsForYouCacheKey(RESUME, null)).not.toBe(jobsForYouCacheKey(RESUME, "Healthcare"));
  });

  it("the same résumé and industry read from the store; a new industry asks the board again", async () => {
    const v = render(card("Healthcare"));
    await settle();
    expect(h.calls).toEqual(["Healthcare"]);
    cleanup();
    render(card("Healthcare"));
    await settle();
    expect(h.calls, "a reload with nothing changed spent the allowance again").toEqual(["Healthcare"]);
    cleanup();
    void v;
    render(card("Hospitality"));
    await settle();
    expect(h.calls, "the old field's jobs were served after the industry changed").toEqual(["Healthcare", "Hospitality"]);
  });
});
