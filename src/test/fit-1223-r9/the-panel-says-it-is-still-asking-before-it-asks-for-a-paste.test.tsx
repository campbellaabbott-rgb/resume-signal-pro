// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 9: NO FLIP ON A LATE DESCRIPTION.
 *
 * Walked 2026-12-23: on a posting whose description the board's first read
 * missed, the panel said "We couldn't get this job's description… paste it
 * below", and ~8 s later round 7's later ask scored it: the screen sent the
 * reader off to copy and paste, then changed under them. Now, while the later
 * asks run, it says "Still getting this job's description…" (the paste box
 * still there, "Open the posting" quieter), and the "couldn't get… paste it"
 * wording comes only once the last ask came back empty.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => { const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q; q.maybeSingle = async () => ({ data: null }); return q; } },
}));

import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";
import { FIT_DESC_RETRY_MS, type FitOutcome } from "@/components/jobs/fit/fit-check";

const RESUME = "Registered nurse, BSN. Dialysis, patient care, patient education, IV therapy, BLS, ACLS. ".repeat(3).trim();
const JD = "As a DaVita RN you deliver dialysis treatments, monitor patient status, educate patients and support patient care. ".repeat(3);
const NONE: FitOutcome = { kind: "unscored", reason: "no_description" };
const SCORED: FitOutcome = { kind: "score", pct: 24, matched: ["dialysis"], missing: ["epic"] };

beforeEach(() => { sessionStorage.clear(); localStorage.clear(); vi.useFakeTimers({ shouldAdvanceTime: true }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
const past = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

const open = (description?: (fresh?: boolean) => Promise<string | null>) => render(
  <FitCheckPanel job={{ id: "workday:davita~wd1~DKC_External:R0490261-1", title: "Nurse", company: "DaVita" }} onClose={vi.fn()} phone={false}
    findResume={vi.fn(async () => RESUME)} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)}
    postingUrl="https://davita.wd1.myworkdayjobs.com/DKC_External/job/R0490261-1" description={description}
    score={vi.fn(async () => NONE) as never} scorePasted={vi.fn(async () => SCORED) as never} />,
);

it("while the later asks run it says it is still getting it, not 'paste it'", async () => {
  let asks = 0;
  open(vi.fn(async (fresh?: boolean) => (fresh && ++asks >= 2 ? JD : null)));
  expect(await screen.findByText("Still getting this job's description…")).toBeTruthy();
  expect(screen.queryByText(/doesn't share this job's full description/), "told to paste while still asking").toBeNull();
  // The paste box is still there, and Open the posting is the quieter button.
  expect(screen.getByPlaceholderText("Paste the job description here")).toBeTruthy();
  expect(screen.getByRole("link", { name: /Open the posting/ }).className).toMatch(/border/);
  await past(FIT_DESC_RETRY_MS[0] + 50);
  expect(screen.queryByText(/doesn't share this job's full description/), "flipped to 'paste it' between asks").toBeNull();
  await past(FIT_DESC_RETRY_MS[1] - FIT_DESC_RETRY_MS[0] + 50);
  expect(await screen.findByText("Strong match")).toBeTruthy();
  expect(screen.queryByText(/doesn't share this job's full description/)).toBeNull();
});

// Since round 11 the last words name the employer's site: "… doesn't share this job's full description".
it("only after the last ask comes back empty does it say 'couldn't get… paste it'", async () => {
  open(vi.fn(async () => null));
  await screen.findByText("Still getting this job's description…");
  await past(FIT_DESC_RETRY_MS[FIT_DESC_RETRY_MS.length - 2] + 50);
  expect(screen.queryByText(/doesn't share this job's full description/)).toBeNull();
  await past(FIT_DESC_RETRY_MS[FIT_DESC_RETRY_MS.length - 1] + 50);
  expect(await screen.findByText(/doesn't share this job's full description/)).toBeTruthy();
  expect(screen.queryByText("Still getting this job's description…")).toBeNull();
});

it("with nothing to ask again, it says 'paste it' at once", async () => {
  open(undefined);
  expect(await screen.findByText(/doesn't share this job's full description/)).toBeTruthy();
});

it("the words are in all nine locales", () => {
  for (const l of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
    const fc = JSON.parse(readFileSync(resolve(__dirname, `../../i18n/locales/${l}.json`), "utf8")).fitCheck;
    expect(typeof fc.stillAsking === "string" && fc.stillAsking.endsWith("…"), l).toBe(true);
  }
});
