/**
 * THE POSTING PAGE OFFERS "KEEP IT FOR NEXT TIME" AND GOOGLE TOO (Check fit
 * round 3).
 *
 * The board's panel kept a résumé on the device and offered "Sign in with
 * Google to keep it on every device", coming back to the same answer. The
 * posting page (/jobs/posting/...), where search engines send people, had the
 * keep but no Google. Now it passes onGoogle: the answer rides the sign-in
 * (stashFitReturn), the return is the posting's own path, and when the reader
 * is back the tab's résumé becomes the account's matching résumé and the
 * panel reopens on the same answer.
 *
 * Check fit round 9 (2026-12-23) took the Google offer and its Terms line off
 * the answer (the first answer says no more than it must); the return path
 * below stays for an answer stashed before that.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: vi.fn() }, from: vi.fn() } }));

import { stashFitReturn, takeFitReturn, type FitOutcome } from "@/components/jobs/fit/fit-check";

const JOB = { id: "greenhouse:acme:1", title: "Staff Nurse", company: "Acme" };
const SCORED: FitOutcome = { kind: "score", pct: 24, matched: ["telemetry"], missing: ["acls"] };
const page = readFileSync(resolve(__dirname, "../../pages/JobPosting.tsx"), "utf8");

beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
afterEach(() => cleanup());

describe("the posting page's panel", () => {
  it("no Google offer under the answer since Check fit round 9: the page passes none", () => {
    expect(page).not.toContain("onGoogle=");
    expect(page).not.toContain("signInWithGoogle");
  });

  it("back signed in: the tab's résumé is saved to the account and the panel reopens on the same answer", () => {
    const back = page.slice(page.indexOf("BACK FROM \"SIGN IN WITH GOOGLE"), page.indexOf("if (legacyId) {"));
    expect(back).toContain("const back = takeFitReturn();");
    expect(back).toContain("if (!back || back.jobId !== id) return;");
    expect(back).toContain("const text = heldBoardResume();");
    expect(back).toContain("saveMatchingResume(session.user.id, text)");
    expect(back).toContain("setFitKnown(back.outcome);");
    expect(back).toContain("setFitOpen(true);");
    expect(page).toContain("known={fitKnown}");
    expect(page).toContain("userId={session?.user.id ?? null}");
  });

  it("the answer kept for the return is read once, for its posting", () => {
    stashFitReturn(JOB.id, SCORED);
    expect(takeFitReturn()).toMatchObject({ jobId: JOB.id, outcome: SCORED });
    expect(takeFitReturn()).toBeNull();
  });
});
