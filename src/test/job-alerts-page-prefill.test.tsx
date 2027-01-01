/**
 * A LINK CAN FILL THE JOB ALERTS FORM IN (owner, 2026-12-14: "make sure ...
 * people can install job boards and get job alerts super easy").
 *
 * Held here:
 *   - /job-alerts?q=&location=&remote=1&field= opens with the search filled
 *     in and the cursor in the address box, so the reader types one thing;
 *   - a field alone is enough to sign up (the alert watches the board's
 *     field), and it can be cleared back to any field;
 *   - nothing in the address is trusted: an unknown field is dropped, text is
 *     trimmed and cut at 80;
 *   - the job board widget carries a "Get these jobs by email" line that opens
 *     this page with its own search, tagged with the host site.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";

const invoked: Array<{ fn: string; body: Record<string, unknown> }> = [];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: async (fn: string, o: { body: Record<string, unknown> }) => { invoked.push({ fn, body: o.body }); return { data: { ok: true, check: "inbox" }, error: null }; } } },
}));
vi.mock("@/lib/track-transport", () => ({ postTrackEvent: () => {}, getVisitorId: () => "00000000-0000-4000-8000-000000000000" }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));

import JobAlertsPage, { alertPrefill, rolesAlertParams, rolesBoardPath } from "@/pages/JobAlertsPage";
import { DEFAULT_WIDGET, widgetAlertsHref } from "@/lib/job-widget";

const mountAt = (path: string) => render(<HelmetProvider><MemoryRouter initialEntries={[path]}><JobAlertsPage /></MemoryRouter></HelmetProvider>);
afterEach(() => { cleanup(); invoked.length = 0; });

describe("reading a filled-in address", () => {
  it("takes the role, place, remote and a field of the board's own", () => {
    expect(alertPrefill("?q=registered%20nurse&location=Austin%2C%20TX&remote=1&field=healthcare"))
      .toEqual({ role: "registered nurse", place: "Austin, TX", remote: true, field: "healthcare" });
    expect(alertPrefill("?role=welder&mode=remote&category=operations"))
      .toEqual({ role: "welder", place: "", remote: true, field: "operations" });
  });
  it("trusts nothing: an unknown field is dropped, control characters and long text are cut", () => {
    const p = alertPrefill(`?q=${encodeURIComponent("  nurse\u0000\n  aide ")}&field=astronaut&location=${"x".repeat(200)}`);
    expect(p.role).toBe("nurse aide");
    expect(p.field).toBeNull();
    expect(p.place).toHaveLength(80);
    expect(alertPrefill("")).toEqual({ role: "", place: "", remote: false, field: null });
  });
  it("a field travels as the alert's category and on to the board link", () => {
    expect(rolesAlertParams("", "", false, "healthcare")).toEqual({ category: "healthcare" });
    expect(rolesBoardPath({ category: "healthcare", workMode: "remote" })).toBe("/jobs?category=healthcare&mode=remote");
  });
});

describe("the page opened from a link", () => {
  it("is filled in, with the cursor in the address box, and sends that search", async () => {
    mountAt("/job-alerts?q=registered+nurse&location=Austin%2C+TX");
    expect((screen.getByLabelText("Role you want") as HTMLInputElement).value).toBe("registered nurse");
    expect((screen.getByLabelText("Place (optional)") as HTMLInputElement).value).toBe("Austin, TX");
    expect(document.activeElement).toBe(screen.getByLabelText("Email address"));
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "me@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me new jobs" }));
    await waitFor(() => expect(invoked).toHaveLength(1));
    expect(invoked[0].body).toEqual(expect.objectContaining({ params: { q: "registered nurse", location: "Austin, TX" }, label: "“registered nurse” jobs in Austin, TX" }));
  });

  it("signs up for a whole field with no role, labelled by the field", async () => {
    mountAt("/job-alerts?field=healthcare&remote=1");
    expect((screen.getByLabelText("Remote jobs only") as HTMLInputElement).checked).toBe(true);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "me@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me new jobs" }));
    await waitFor(() => expect(invoked).toHaveLength(1));
    expect(invoked[0].body.params).toEqual({ category: "healthcare", workMode: "remote" });
    expect(String(invoked[0].body.label)).toMatch(/Healthcare/);
  });

  it("can drop the field, and then asks for a role again", () => {
    mountAt("/job-alerts?field=healthcare");
    fireEvent.click(screen.getByRole("button", { name: "Any field" }));
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "me@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me new jobs" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Enter the role you want/);
    expect(invoked).toHaveLength(0);
  });

  it("with nothing in the address, starts empty and leaves the cursor alone", () => {
    mountAt("/job-alerts");
    expect((screen.getByLabelText("Role you want") as HTMLInputElement).value).toBe("");
    expect(document.activeElement).not.toBe(screen.getByLabelText("Email address"));
  });
});

describe("the widget's email line", () => {
  it("opens this page with the widget's own search, tagged with the host site", () => {
    const u = new URL(widgetAlertsHref({ ...DEFAULT_WIDGET, q: "nurse", location: "Austin, TX", field: "healthcare", remote: true }, "clinic.example"));
    expect(u.origin + u.pathname).toBe("https://resumebooster.work/job-alerts");
    expect(alertPrefill(u.search)).toEqual({ role: "nurse", place: "Austin, TX", remote: true, field: "healthcare" });
    expect(u.searchParams.get("utm_source")).toBe("clinic.example");
    expect(u.searchParams.get("utm_medium")).toBe("widget");
    expect(new URL(widgetAlertsHref(DEFAULT_WIDGET, "")).search).toBe("?utm_source=widget&utm_medium=widget&utm_campaign=job_board_widget");
  });
});
