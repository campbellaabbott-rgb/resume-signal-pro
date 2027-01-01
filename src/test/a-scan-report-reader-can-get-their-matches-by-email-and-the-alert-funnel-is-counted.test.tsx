/**
 * A SCAN-REPORT READER CAN GET THEIR MATCHES BY EMAIL, AND THE ALERT FUNNEL IS
 * COUNTED (owner, 2026-12-06: "we need to have a really good plg motion").
 *
 * 1. The free scan report shows the openings that match the résumé just read
 *    (LiveMatches). A signed-out reader there now gets the job-alert box for
 *    the SAME search: the occupation the résumé names when the card searched
 *    by it, else the field. Signed-in readers, and readers whose sign-in has
 *    not settled, see no box. The résumé text is never sent with the alert.
 * 2. Each step of the box (shown, submit, sent, failed) and the confirm page's
 *    confirmation is a job_board view the event writer already admits, so the
 *    funnel is counted with no function deploy.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { admits } from "../../supabase/functions/track-ab-event/allowlist";

const invoke = vi.fn();
const board = vi.fn();
const tracked: Array<{ testName: string; variant: string; eventType: string }> = [];
let auth: { session: unknown; loading: boolean } = { session: null, loading: false };

vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));
vi.mock("@/lib/invoke-job-board", () => ({ invokeJobBoard: (...a: unknown[]) => board(...a) }));
vi.mock("@/lib/track-transport", () => ({
  getVisitorId: () => "visitor-0001",
  postTrackEvent: (b: { testName: string; variant: string; eventType: string }) => { tracked.push(b); },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));

import { LiveMatches } from "@/components/LiveMatches";
import { JobAlertSignup, jobAlertVariant, type JobAlertStep, type JobAlertSurface } from "@/components/jobs/JobAlertSignup";

const RESUME = "Licensed pharmacist with eight years of retail and hospital pharmacy experience. ".repeat(4);
const JOB = { id: "j1", company: "Acme Health", title: "Staff Pharmacist", location: "Austin, TX", applyUrl: "https://example.com/j1" };

function fakeBackend(role: string) {
  invoke.mockImplementation(async (fn: string, opts: { body: Record<string, unknown> }) => {
    if (fn === "job-fit" && opts.body.action === "fit-terms") return { data: { terms: role ? [role] : [] }, error: null };
    if (fn === "job-fit") return { data: { scores: { j1: { score: 80 } } }, error: null };
    if (fn === "job-alerts") return { data: { ok: true }, error: null };
    return { data: null, error: null };
  });
  board.mockResolvedValue({ data: { jobs: [JOB], total: 1200 }, error: null });
}

beforeEach(() => { tracked.length = 0; invoke.mockReset(); board.mockReset(); auth = { session: null, loading: false }; });
afterEach(cleanup);

const renderMatches = () => render(<MemoryRouter><LiveMatches resumeText={RESUME} industry="healthcare" /></MemoryRouter>);
const alertBox = () => document.querySelector("[data-job-alert-signup]");

describe("1. the scan report offers its matches by email", () => {
  it("a signed-out reader gets the box for the occupation the résumé names, and the alert carries that search alone", async () => {
    fakeBackend("Pharmacist");
    renderMatches();
    await waitFor(() => expect(alertBox()).not.toBeNull());
    expect(alertBox()!.textContent).toContain("“Pharmacist” jobs");
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "reader@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /Email me new jobs/ }));
    await waitFor(() => expect(invoke.mock.calls.some(([fn]) => fn === "job-alerts")).toBe(true));
    const [, { body }] = invoke.mock.calls.find(([fn]) => fn === "job-alerts")!;
    expect(body.action).toBe("subscribe");
    expect(body.params).toEqual({ q: "Pharmacist" });
    expect(JSON.stringify(body)).not.toContain("hospital pharmacy");
  });

  it("when the résumé names no occupation, the alert watches the field, not a title the résumé never named", async () => {
    fakeBackend("");
    renderMatches();
    await waitFor(() => expect(alertBox()).not.toBeNull());
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "reader@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /Email me new jobs/ }));
    await waitFor(() => expect(invoke.mock.calls.some(([fn]) => fn === "job-alerts")).toBe(true));
    const [, { body }] = invoke.mock.calls.find(([fn]) => fn === "job-alerts")!;
    expect(body.params.q).toBeUndefined();
    expect(typeof body.params.category).toBe("string");
  });

  it("a signed-in reader, or one whose sign-in has not settled, sees no box", async () => {
    for (const a of [{ session: { user: { id: "u" } }, loading: false }, { session: null, loading: true }]) {
      auth = a;
      fakeBackend("Pharmacist");
      renderMatches();
      await waitFor(() => expect(screen.getByText(/Open your ranked board/)).toBeTruthy());
      await new Promise((r) => setTimeout(r, 50));
      expect(alertBox()).toBeNull();
      cleanup();
    }
  });
});

describe("2. the alert funnel is counted", () => {
  it("shown, submit and sent are sent as job_board views named for the box's surface", async () => {
    invoke.mockResolvedValue({ data: { ok: true }, error: null });
    render(<MemoryRouter><JobAlertSignup params={{ q: "nurse" }} label="nurse jobs" page="/jobs" surface="scan" /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "reader@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /Email me new jobs/ }));
    await waitFor(() => expect(tracked.map((e) => e.variant)).toContain("alert_sent_scan"));
    expect(tracked.map((e) => e.variant)).toEqual(["alert_shown_scan", "alert_submit_scan", "alert_sent_scan"]);
    expect(JSON.stringify(tracked)).not.toContain("reader@example.com");
  });

  it("a refused sign-up is counted as failed", async () => {
    invoke.mockResolvedValue({ data: null, error: { context: { status: 500 } } });
    render(<MemoryRouter><JobAlertSignup params={{ q: "nurse" }} label="nurse jobs" page="/jobs" /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "reader@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /Email me new jobs/ }));
    await waitFor(() => expect(tracked.map((e) => e.variant)).toContain("alert_failed_board"));
  });

  it("every variant the funnel can send is one the event writer already admits", () => {
    const steps: JobAlertStep[] = ["shown", "submit", "sent", "failed", "confirmed"];
    const surfaces: JobAlertSurface[] = ["board", "scan"];
    for (const step of steps) for (const surface of surfaces) {
      expect(admits("job_board", jobAlertVariant(step, surface), "view"), jobAlertVariant(step, surface)).toBe(true);
    }
    expect(admits("job_board", "Alert Shown", "view")).toBe(false); // teeth: the writer's pattern is real
  });

  it("the confirm page counts a confirmation only once the function said confirmed", () => {
    const src = readFileSync("src/pages/JobAlertConfirm.tsx", "utf8");
    expect(src).toMatch(/setState\("done"\);\s*trackJobAlert\("confirmed"\);/);
  });
});
