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
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: vi.fn() }, from: vi.fn() } }));
vi.mock("@/config/auth-providers", () => ({ GOOGLE_SIGN_IN_LIVE: true }));

import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";
import { stashFitReturn, takeFitReturn, type FitOutcome } from "@/components/jobs/fit/fit-check";

const RESUME = "Jordan Rivera, RN. Registered nurse, BSN. Telemetry, cardiac monitoring, medication administration, Epic EHR. ".repeat(2).trim();
const JOB = { id: "greenhouse:acme:1", title: "Staff Nurse", company: "Acme" };
const SCORED: FitOutcome = { kind: "score", pct: 24, matched: ["telemetry"], missing: ["acls"] };
const page = readFileSync(resolve(__dirname, "../../pages/JobPosting.tsx"), "utf8");

beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
afterEach(() => cleanup());

describe("the posting page's panel", () => {
  it("keeps the résumé on the device, then offers Google with the answer to come back to", async () => {
    const onGoogle = vi.fn();
    render(<MemoryRouter><FitCheckPanel job={JOB} onClose={vi.fn()} phone={false} findResume={async () => RESUME} onResumeAdded={vi.fn()}
      onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)} score={vi.fn(async () => SCORED)} onGoogle={onGoogle} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "Keep it for next time" }));
    fireEvent.click(await screen.findByRole("button", { name: "Sign in with Google to keep it on every device" }));
    expect(onGoogle).toHaveBeenCalledWith(JOB, SCORED);
  });

  it("passes onGoogle: the answer rides the sign-in and the return is this posting", () => {
    expect(page).toMatch(/onGoogle=\{\(_j, outcome\) => \{[\s\S]*?stashFitReturn\(shown\.id, outcome\);\s*void signInWithGoogle\(path, \{ termsShown: true \}\);/);
    expect(page).toContain("const { session, signInWithGoogle } = useAuth();");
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
