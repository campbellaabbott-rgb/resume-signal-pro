// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 7: ONE EMPTY READ OF A DESCRIPTION IS NOT "NO DESCRIPTION".
 *
 * Walked 2026-12-23: Check fit on a DaVita nurse posting (Workday) said the
 * board had no description and asked the reader to open the posting, copy it
 * and paste it back. Seconds later the board's own job pane showed the full
 * description: the board reads it from the employer's site, that read fails
 * now and then (three of fourteen Workday postings answered nothing, then
 * answered on a later ask), and the board remembered "none" for the session.
 * Now the panel asks again while it shows the paste box and scores the
 * description the moment it comes back. And a reader who does go and copy it
 * comes back to a focused box: one paste scores it.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => { const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q; q.maybeSingle = async () => ({ data: null }); return q; } },
}));

import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";
import { FIT_DESC_RETRY_MS, type FitOutcome } from "@/components/jobs/fit/fit-check";

const RESUME = "Registered nurse, BSN. Dialysis, patient care, patient education, IV therapy, BLS, ACLS. ".repeat(3).trim();
const JD = "As a DaVita RN you deliver dialysis treatments, monitor patient status, educate patients and support patient care. ".repeat(3);
const NONE: FitOutcome = { kind: "unscored", reason: "no_description" };
const SCORED: FitOutcome = { kind: "score", pct: 24, matched: ["dialysis", "patient care"], missing: ["epic"] };

beforeEach(() => { sessionStorage.clear(); localStorage.clear(); vi.useFakeTimers({ shouldAdvanceTime: true }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const open = (description: (fresh?: boolean) => Promise<string | null>, scorePasted = vi.fn(async () => SCORED)) => {
  render(
    <FitCheckPanel job={{ id: "workday:davita~wd1~DKC_External:R0490261-1", title: "Nurse", company: "DaVita" }} onClose={vi.fn()} phone={false}
      findResume={vi.fn(async () => RESUME)} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)}
      postingUrl="https://davita.wd1.myworkdayjobs.com/DKC_External/job/R0490261-1" description={description}
      score={vi.fn(async () => NONE) as never} scorePasted={scorePasted as never} />,
  );
  return scorePasted;
};
const past = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

it("a description that comes back on a later ask is scored with no paste", async () => {
  let asks = 0;
  const description = vi.fn(async (fresh?: boolean) => (fresh && ++asks >= 2 ? JD : null));
  const scorePasted = open(description);
  // Said while it asks again (round 9), not "paste it".
  await screen.findByText("Still getting this job's description…");
  await past(FIT_DESC_RETRY_MS[0] + 50);
  expect(scorePasted, "scored on an ask that found nothing").not.toHaveBeenCalled();
  await past(FIT_DESC_RETRY_MS[1] - FIT_DESC_RETRY_MS[0] + 50);
  expect(description).toHaveBeenCalledWith(true);
  expect(scorePasted).toHaveBeenCalledWith(expect.objectContaining({ text: JD.trim(), resumeText: RESUME }));
  expect((await screen.findByText("Strong match")).getAttribute("data-fit-tier")).toBe("strong");
  expect(document.querySelector("[data-fit-paste-description]"), "the paste box outlived the answer").toBeNull();
});

it("a reader already typing in the box is left alone", async () => {
  const scorePasted = open(vi.fn(async (fresh?: boolean) => (fresh ? JD : null)));
  const box = (await screen.findByPlaceholderText("Paste the job description here")) as HTMLTextAreaElement;
  fireEvent.change(box, { target: { value: "As a DaVita RN" } });
  await past(FIT_DESC_RETRY_MS[2] + 50);
  expect(scorePasted).not.toHaveBeenCalled();
  expect(box.value).toBe("As a DaVita RN");
});

it("a posting with truly none stops asking after the last try", async () => {
  const description = vi.fn(async (_fresh?: boolean): Promise<string | null> => null);
  open(description);
  await screen.findByText("Still getting this job's description…");
  await past(FIT_DESC_RETRY_MS[2] + 5_000);
  expect(description.mock.calls.filter((c) => c[0] === true)).toHaveLength(FIT_DESC_RETRY_MS.length);
  // Only now is the reader asked to paste it (round 9).
  expect(await screen.findByText(/doesn't share this job's full description/)).toBeTruthy();
});

it("back from the employer's page, the paste box has focus", async () => {
  open(vi.fn(async () => null));
  const link = await screen.findByRole("link", { name: /Open the posting/ });
  link.addEventListener("click", (e) => e.preventDefault());
  fireEvent.click(link);
  (document.activeElement as HTMLElement | null)?.blur?.();
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  expect(document.activeElement).toBe(screen.getByPlaceholderText("Paste the job description here"));
});

it("the board asks past its cached 'none' when the panel asks again", () => {
  const src = readFileSync(resolve(__dirname, "../../pages/Jobs.tsx"), "utf8");
  expect(src).toMatch(/fitCheckDescription = async \(job: BoardJob, fresh = false\)/);
  expect(src).toMatch(/typeof cached === "string" && \(cached \|\| !fresh\)/);
  expect(src).toMatch(/description=\{fitCheckJob \? \(fresh\?: boolean\) => fitCheckDescription\(fitCheckJob, fresh === true\)/);
});

it("the words no longer blame the board, in all nine locales", () => {
  for (const l of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
    const fc = JSON.parse(readFileSync(resolve(__dirname, `../../i18n/locales/${l}.json`), "utf8")).fitCheck;
    expect(fc.unscoredNoDescription, l).not.toMatch(/doesn't give us|gibt uns .* nicht|no nos da|ne nous donne pas|नहीं देता|geeft ons .* niet|não nos dá|Hindi ibinibigay/);
    expect(fc.unscoredNoDescription.length, `${l}: shorter than before`).toBeLessThan(140);
  }
});
