/**
 * A POSTING PAGE READER CAN GET JOBS LIKE IT BY EMAIL (owner, 2026-12-12: free
 * job alerts for the roles people want; "continue with our plg motion").
 *
 * Posting pages are where search engines send people. A live one carries the
 * job alert box set to its own role and place; a gone one links /job-alerts.
 * The role and place rules were measured on 480 live titles (2026-12-12); the
 * cases below are real titles and places from that read.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const invoked: Array<Record<string, unknown>> = [];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: async (_fn: string, o: { body: Record<string, unknown> }) => { invoked.push(o.body); return { data: { ok: true }, error: null }; } } },
}));
const posted: Array<Record<string, unknown>> = [];
vi.mock("@/lib/track-transport", () => ({ postTrackEvent: (e: Record<string, unknown>) => { posted.push(e); }, getVisitorId: () => "00000000-0000-4000-8000-000000000000" }));

import PostingAlert, { alertPlaceFrom, alertTitleFrom, postingAlertParams } from "@/components/jobs/listing/PostingAlert";

afterEach(() => { cleanup(); invoked.length = 0; posted.length = 0; });

describe("the role a posting names (real titles)", () => {
  it.each([
    ["Registered Nurse (RN), Per Diem Night Shift, Progressive Care Unit", "Rockville, MD", "Registered Nurse"],
    ["Occupational Therapist (OT), Day Shift, Inpatient Rehabilitation", "Rockville, MD", "Occupational Therapist"],
    ["Car Wash Attendant - Indianapolis, IN", "Indianapolis, IN", "Car Wash Attendant"],
    ["Analyst - Procurement", "India, Chennai", "Analyst Procurement"],
    ["Manager, Sales Development", "Addison, TX", "Manager Sales Development"],
    ["Nurse (RN, LPN)", "Chantilly, VA", "Nurse"],
    ["LAN Technician I, Day Shift, Information Technology", "8 Locations", "LAN Technician I"],
    ["Nurse Tech / Emergency Department", "Oklahoma City, OK", "Nurse Tech"],
    ["Cleared AWS Cybersecurity Engineer", "Herndon, VA", "Cleared AWS Cybersecurity Engineer"],
  ])("%s is %s", (title, loc, want) => {
    expect(alertTitleFrom(title, loc)).toBe(want);
  });
  it("a title with no words left names no role", () => {
    expect(alertTitleFrom("(REQ 123456)")).toBeNull();
    expect(alertTitleFrom("")).toBeNull();
  });
});

describe("the place it names (real places)", () => {
  it.each([
    ["Atlanta, GA, United States", "Atlanta, GA"],
    ["US, Indianapolis, IN", "Indianapolis, IN"],
    ["Bengaluru, KA, India", "Bengaluru, KA"],
    ["5 Locations", null],
    ["IND CHNN 32 A&B 3FL STE C-D", null],
    ["Store 2723884 North Charleston SC", null],
    ["06998 - Team Evergreen North CBO-Federal Way Business Office", null],
    ["Hyderabad", null],
    ["Taguig, National Capital Region (Manila), Philippines", null],
  ])("%s is %s", (loc, want) => {
    expect(alertPlaceFrom(loc)).toBe(want);
  });
  it("an employer-stated remote posting watches remote, not a place", () => {
    expect(postingAlertParams({ title: "Manager, Analytics", location: "Remote US", remote: true, workMode: "remote" })).toEqual({ q: "Manager Analytics", workMode: "remote" });
    expect(postingAlertParams({ title: "Driver", location: "Orlando, FL, United States", remote: false })).toEqual({ q: "Driver", location: "Orlando, FL" });
  });
});

describe("the box on a live posting", () => {
  it("signs up for the posting's role and place, labelled by them, and does not count itself shown", async () => {
    render(<MemoryRouter><PostingAlert job={{ title: "Registered Nurse (RN), Per Diem Night Shift", location: "Rockville, MD", remote: false }} page="/jobs/acme/rn/1" /></MemoryRouter>);
    expect(screen.getByRole("heading").textContent).toContain("“Registered Nurse” jobs in Rockville, MD");
    expect(posted).toHaveLength(0);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "me@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me new jobs" }));
    await waitFor(() => expect(invoked).toHaveLength(1));
    expect(invoked[0]).toEqual(expect.objectContaining({ action: "subscribe", params: { q: "Registered Nurse", location: "Rockville, MD" }, page: "/jobs/acme/rn/1" }));
    await waitFor(() => expect(posted.map((e) => e.variant)).toEqual(["alert_submit_posting", "alert_sent_posting"]));
  });
});

describe("a gone posting", () => {
  it("links the job alerts page instead", () => {
    render(<MemoryRouter><PostingAlert job={null} gone page="/jobs/acme/rn/1" /></MemoryRouter>);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/job-alerts");
  });
});

describe("the page", () => {
  const src = readFileSync("src/pages/JobPosting.tsx", "utf8");
  it("loads it lazily, on live postings with the posting and on gone ones with the link", () => {
    expect(src).toMatch(/const PostingAlert = lazy\(\(\) => import\("@\/components\/jobs\/listing\/PostingAlert"\)\);/);
    expect(src).toContain("<PostingAlert job={shown} page={path} />");
    expect(src).toContain("<PostingAlert job={null} gone page={path} />");
  });
});
