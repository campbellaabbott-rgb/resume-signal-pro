/**
 * THE SAVED-SEARCH HEADLINE NEVER COUNTS A JOB TWICE (acct 2026-12-22).
 *
 * The Today headline summed each search's new-job count: a nurse job that
 * matched "nurse" and "remote healthcare" was two new jobs. With news on more
 * than one search the headline now gives no total; each search's own badge
 * keeps its count. With news on one search the total is that search's count,
 * exact, as before.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const h = vi.hoisted(() => ({ rows: [] as Array<Record<string, unknown>>, totals: {} as Record<string, number> }));
vi.mock("@/integrations/supabase/client", () => {
  const chain = (table: string) => {
    const q: Record<string, unknown> = {};
    q.select = () => q; q.order = () => q;
    q.limit = () => Promise.resolve({ data: table === "user_job_searches" ? h.rows : [], error: null });
    q.eq = () => Promise.resolve({ data: null, error: null });
    q.update = () => q;
    return q;
  };
  return { supabase: { from: chain } };
});
vi.mock("@/lib/invoke-job-board", () => ({
  invokeJobBoard: vi.fn(async ({ body }: { body: Record<string, unknown> }) => ({ data: { total: h.totals[String(body.q)] ?? 0 } })),
}));

import { SavedSearchNews } from "@/components/account/SavedSearchNews";

const search = (id: string) => ({ id, name: `${id} jobs`, params: { q: id }, last_seen_at: "2026-12-01T00:00:00Z", digest_opt_in: false, fit_threshold: 0, digest_cadence: "weekly" });
const settle = async () => { await act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); }); };
const headline = () => document.querySelector("[data-new-headline]");
const badges = () => [...document.querySelectorAll("[data-search-news-row]")].map((b) => b.textContent);

beforeEach(() => { h.rows = ["nurse", "remote healthcare"].map(search); h.totals = {}; });
afterEach(cleanup);

describe("the headline", () => {
  it("with news on two searches, says there are new jobs and gives no total; the badges keep their counts", async () => {
    h.totals = { nurse: 5, "remote healthcare": 4 };
    render(<MemoryRouter><SavedSearchNews /></MemoryRouter>);
    await settle();
    expect(headline()!.getAttribute("data-new-headline")).toBe("several");
    expect(headline()!.textContent).toBe("New jobs for your saved searches since your last visit");
    expect(headline()!.textContent).not.toMatch(/\d/);
    expect(badges()).toEqual(["nurse jobs 5 new View →", "remote healthcare jobs 4 new View →"]);
  });

  it("with news on one search, keeps that search's exact total", async () => {
    h.totals = { nurse: 5 };
    render(<MemoryRouter><SavedSearchNews /></MemoryRouter>);
    await settle();
    expect(headline()!.getAttribute("data-new-headline")).toBe("exact");
    expect(headline()!.textContent).toBe("5 new jobs match your saved searches since your last visit");
  });

  it("the no-total headline is in all nine languages, with no count in it", () => {
    for (const l of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
      const s = JSON.parse(readFileSync(resolve(__dirname, `../../i18n/locales/${l}.json`), "utf8")).accountPage.ssNewHeadlineMany;
      expect(typeof s, l).toBe("string");
      expect(s, l).not.toMatch(/\{\{/);
    }
  });
});
