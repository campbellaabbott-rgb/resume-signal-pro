// @vitest-environment jsdom
/**
 * A POSTING WITH NO DESCRIPTION SAYS SO PLAINLY (Check fit round 11).
 *
 * About 10 of 478 measured Workday listings never carry a description (two of
 * the twenty Workday postings read for this round's corpus, Circle K's and
 * Boyd's, answered an empty one: fixtures/live-postings-2026-12-26.json).
 * Check fit there said "We couldn't get this job's description", which reads
 * like our fault and like something that might fix itself. It now says the
 * employer's site doesn't share it, names the employer, and gives the two
 * ways on: paste the posting, or apply there (the Open the posting link is
 * the apply link).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => { const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q; q.maybeSingle = async () => ({ data: null }); return q; } },
}));

import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";
import type { FitOutcome } from "@/components/jobs/fit/fit-check";

const RESUME = "Customer service representative. Point of sale, cash handling, inventory, merchandising, customer satisfaction. ".repeat(3).trim();
const NONE: FitOutcome = { kind: "unscored", reason: "no_description" };
const LIVE = JSON.parse(readFileSync(resolve(__dirname, "fixtures/live-postings-2026-12-26.json"), "utf8")).postings as { id: string; description: string }[];
const CIRCLE_K = "workday:circlek~wd3~CircleKStoreJobs:R645685-1";
const URL = "https://circlek.wd3.myworkdayjobs.com/CircleKStoreJobs/job/R645685-1";

beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
afterEach(() => { cleanup(); });

it("the corpus holds the case: a Workday posting the board reads with no description", () => {
  expect(LIVE.find((p) => p.id === CIRCLE_K)?.description).toBe("");
});

it("names the employer's site, offers the paste box and the apply link, and no error", async () => {
  const score = vi.fn(async () => NONE);
  render(
    <FitCheckPanel job={{ id: CIRCLE_K, title: "Customer Service Representative", company: "Circle K" }} onClose={vi.fn()} phone
      findResume={vi.fn(async () => RESUME)} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)}
      postingUrl={URL} noDescription score={score as never} />,
  );
  expect(await screen.findByText("Circle K's site doesn't share this job's full description. Paste it from the posting to score it, or apply there.")).toBeTruthy();
  // The board already knew: no call that could only say so.
  expect(score).not.toHaveBeenCalled();
  expect(screen.getByRole("link", { name: /Open the posting/ }).getAttribute("href")).toBe(URL);
  expect(screen.getByPlaceholderText("Paste the job description here")).toBeTruthy();
  expect(document.querySelector("[data-fit-failed]")).toBeNull();
  expect(screen.queryByText(/couldn't|try again/i)).toBeNull();
});

it("in all nine languages, naming the employer, short enough for a phone", () => {
  for (const l of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
    const s = JSON.parse(readFileSync(resolve(__dirname, `../../i18n/shards/listing/${l}.json`), "utf8")).listing;
    expect(s.fitNoDescriptionSite, l).toContain("{{company}}");
    expect(s.fitNoDescriptionSite.length, l).toBeLessThan(140);
    expect(typeof s.fitTheEmployer, l).toBe("string");
    if (l !== "en" && l !== "en-GB") expect(s.fitNoDescriptionSite, l).not.toMatch(/doesn't share/);
  }
  const de = JSON.parse(readFileSync(resolve(__dirname, "../../i18n/shards/listing/de.json"), "utf8")).listing.fitNoDescriptionSite;
  expect(de, "German says Sie").toMatch(/\bSie\b/);
});
