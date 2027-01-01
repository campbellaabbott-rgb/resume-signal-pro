/**
 * A READER WHO CONFIRMS AN ALERT CAN ADD ANOTHER ROLE (2026-12-12, owner: free
 * job alerts for the roles people want). The confirm page links /job-alerts
 * once the alert is on, and again when the link was spent; its fallback copy
 * says alerts come on any day new roles appear, never weekly.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

let answer: { data: unknown; error: unknown } = { data: { confirmed: true, label: "“Nurse” jobs" }, error: null };
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: async () => answer } } }));
vi.mock("@/lib/track-transport", () => ({ postTrackEvent: () => {}, getVisitorId: () => "00000000-0000-4000-8000-000000000000" }));
vi.mock("@/lib/auth-fragment", () => ({
  stashedFragment: () => `#id=11111111-1111-4111-8111-111111111111&token=${"a".repeat(48)}`,
  takeStashed: () => null,
}));
vi.mock("@/lib/confirm-link", () => ({ forgetConfirmFragment: () => {} }));

import JobAlertConfirm from "@/pages/JobAlertConfirm";

afterEach(cleanup);

describe("the confirm page", () => {
  it("offers another role once the alert is on", async () => {
    answer = { data: { confirmed: true, label: "“Nurse” jobs" }, error: null };
    render(<MemoryRouter><JobAlertConfirm /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Turn on my alert" }));
    const link = await screen.findByRole("link", { name: "Add another role" });
    expect(link.getAttribute("href")).toBe("/job-alerts");
    expect(screen.getByRole("status").textContent).toContain("On any day new openings for “Nurse” jobs appear");
  });
  it("links the alerts page when the link was already used", async () => {
    answer = { data: null, error: { context: { status: 400 } } };
    render(<MemoryRouter><JobAlertConfirm /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Turn on my alert" }));
    await waitFor(() => expect(screen.getByRole("link", { name: "Job alerts" }).getAttribute("href")).toBe("/job-alerts"));
  });
  it("never says weekly", () => {
    expect(readFileSync("src/pages/JobAlertConfirm.tsx", "utf8")).not.toMatch(/once a week|weekly/i);
  });
});
