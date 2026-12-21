/**
 * THE PREP SHEET NAMES THE DAY THE PERSON PICKED (debug 2026-12-20).
 * interview_at is a picked day stored at midnight UTC. The sheet printed it as
 * an instant: in New York an interview on 23 December read "Dec 22, 7:00 PM",
 * a wrong day and a time nobody set, on the sheet and in its copied text.
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: async () => ({ data: [], error: null }), functions: { invoke: async () => ({ data: null, error: null }) } },
}));
vi.mock("@/lib/client-crash-report", () => ({ reportClientCrash: vi.fn() }));

import { InterviewPrepPanel, type PrepRow } from "@/components/account-tools/InterviewPrepPanel";
import type { TrackerIntel } from "@/components/account/TrackerRowIntel";

const tz = process.env.TZ;
beforeEach(() => { process.env.TZ = "America/New_York"; });
afterEach(() => { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; cleanup(); });

const app: PrepRow = {
  id: "a1", company: "Acme", role: "Analyst", status: "interviewing", job_id: null, interview_at: "2026-12-23T00:00:00+00:00",
  job_posting: "Requirements:\n- 5+ years of experience writing SQL against large warehouses\n- Experience building dashboards in Tableau",
};
const intel = { curveOf: () => undefined, growthOf: () => undefined, layoffOf: () => undefined, verdict: () => "unknown" } as unknown as TrackerIntel;

it("an interview on the 23rd reads the 23rd west of UTC, with no invented time", async () => {
  render(<InterviewPrepPanel app={app} resumeText={null} intel={intel} />);
  fireEvent.click(screen.getByText("Prepare for this interview"));
  const line = await screen.findByText(/^Interview: /);
  expect(line.textContent).toMatch(/\b23\b/);
  expect(line.textContent).not.toMatch(/\b22\b|\d:\d\d/);
});
