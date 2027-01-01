// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 6: A REFUSED CHECK FIT IS SAID AT ONCE, AND STOPS NOTHING ELSE.
 *
 * Read 2026-12-23: after one Check fit was refused for the hour, every later
 * Check fit showed "Scoring your résumé against this posting…" and spent a
 * call that could only be refused again; and the refusal set the board's own
 * hold, so the board stopped ranking for an hour although its row (job-fit
 * counts the reader's click apart since this round) was not spent. Now the
 * panel remembers the refusal in this tab for a few minutes and says it at
 * once; the board's ranking carries on.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: vi.fn(async () => ({ data: null, error: null })) }, from: () => { const q: Record<string, unknown> = {}; q.select = () => q; q.eq = () => q; q.maybeSingle = async () => ({ data: null }); return q; } },
}));

import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";
import { CLICK_LIMIT_HOLD_MS, clickLimitHeld, type FitOutcome } from "@/components/jobs/fit/fit-check";

const RESUME = "Maintenance technician with HVAC, plumbing, electrical and preventive maintenance. ".repeat(3).trim();
beforeEach(() => { sessionStorage.clear(); localStorage.clear(); });
afterEach(() => cleanup());

const open = (id: string, score: (...a: unknown[]) => Promise<FitOutcome>) => render(
  <FitCheckPanel job={{ id, title: "Maintenance Technician", company: "JLL" }} onClose={vi.fn()} phone={false}
    findResume={vi.fn(async () => RESUME)} onResumeAdded={vi.fn()} onTailor={vi.fn()} signedIn={false} onFullReport={vi.fn(async () => true)}
    score={score as never} />,
);

it("the next Check fit after a refusal says so without asking the scorer", async () => {
  const refuse = vi.fn(async (): Promise<FitOutcome> => ({ kind: "limited", window: "1h" }));
  open("a", refuse);
  await screen.findByText(/used this hour's free fit checks/);
  expect(refuse).toHaveBeenCalledTimes(1);
  cleanup();
  const score = vi.fn(async (): Promise<FitOutcome> => ({ kind: "score", pct: 30, matched: ["hvac"], missing: [] }));
  open("b", score);
  await screen.findByText(/used this hour's free fit checks/);
  expect(score, "a call that can only be refused was spent").not.toHaveBeenCalled();
  expect(screen.queryByText(/Scoring your résumé/)).toBeNull();
});

it("the hold ends, and the next Check fit asks again", async () => {
  const refuse = vi.fn(async (): Promise<FitOutcome> => ({ kind: "limited", window: "1h" }));
  open("a", refuse);
  await screen.findByText(/used this hour's free fit checks/);
  expect(clickLimitHeld(Date.now() + CLICK_LIMIT_HOLD_MS + 1)).toBeNull();
  cleanup();
  const score = vi.fn(async (): Promise<FitOutcome> => ({ kind: "score", pct: 30, matched: ["hvac"], missing: [] }));
  open("b", score);
  await screen.findByText("Strong match");
  expect(score).toHaveBeenCalledTimes(1);
});

it("a refused Check fit no longer stops the board's ranking", () => {
  const jobs = readFileSync(resolve(__dirname, "../../pages/Jobs.tsx"), "utf8");
  const scored = jobs.slice(jobs.indexOf("const fitCheckScored = "), jobs.indexOf("const fitCheckResumeAdded = "));
  expect(scored.length).toBeGreaterThan(100);
  expect(scored, "a click's refusal set the board's hourly hold").not.toMatch(/setFitLimited\(/);
});
