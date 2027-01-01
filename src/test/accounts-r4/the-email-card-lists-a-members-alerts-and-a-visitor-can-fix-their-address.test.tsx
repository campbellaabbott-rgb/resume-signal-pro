/**
 * ACCOUNTS ROUND 4, THE PAGE: A MEMBER SEES AND MANAGES THEIR EMAIL ALERTS,
 * AND A SIGNED-OUT VISITOR CAN FIX A MISTYPED ADDRESS.
 *
 * Signed in (EmailPreferencesCard + EmailAlertsList): the alerts under a proven
 * address are listed with the filters each carries; pending ones say so and
 * offer no rhythm; pause, rhythm, rename and stop (with Undo) work and a
 * refused change puts the row back; 404 takes the row away, 409 hides the
 * controls; a failed read says so with Try again; no alerts says so; fifty
 * says the list is the newest fifty; an unproven address lists none; an older
 * server (no jobAlerts) shows nothing new; a stop waiting for its Undo goes
 * out as the tab closes.
 * Signed out (JobAlertSignup, audit L7): "sent" names the address and
 * "Wrong address?" brings the box back with it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const h = vi.hoisted(() => ({
  calls: [] as Array<Record<string, unknown>>,
  answer: (_b: Record<string, unknown>): { data: unknown; error: unknown } => ({ data: { alert: null }, error: null }),
  toasts: [] as Array<{ msg: string; action?: { label: string; onClick: () => void } }>,
  errors: [] as string[],
  fetches: [] as Array<{ url: string; init: RequestInit }>,
  dismissed: [] as unknown[],
}));
vi.mock("sonner", () => ({
  toast: Object.assign((msg: string, o?: { action?: { label: string; onClick: () => void } }) => { h.toasts.push({ msg, action: o?.action }); return h.toasts.length; }, {
    error: (m: string) => { h.errors.push(m); }, success: () => undefined, dismiss: (id: unknown) => { h.dismissed.push(id); },
  }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: async (_fn: string, o: { body: Record<string, unknown> }) => { h.calls.push(o.body); return h.answer(o.body); } } },
}));
vi.mock("@/lib/track-transport", () => ({ getVisitorId: () => "v", postTrackEvent: () => undefined }));

import { EmailAlertsList, ALERT_UNDO_MS, ALERTS_LISTED, type JobAlertRow } from "@/components/account/EmailAlertsList";
import { EmailPreferencesCard } from "@/components/account/ConnectedAIsCard";
import { JobAlertSignup } from "@/components/jobs/JobAlertSignup";
import { setLeaveToken } from "@/lib/leave-write";

const alert = (n: number, extra: Partial<JobAlertRow> = {}): JobAlertRow => ({
  id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, "0")}`, label: `Alert ${n}`, params: { q: `role ${n}`, country: "US" },
  state: "confirmed", createdAt: "2026-12-10T00:00:00Z", confirmedAt: "2026-12-10T01:00:00Z", lastSentAt: "2026-12-29T15:23:00Z",
  pausedUntil: null, cadence: "daily", ...extra,
});
const flush = async () => { await act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); }); };
const refusal = (status: number, code?: string) => ({ data: null, error: { message: "x", context: new Response(JSON.stringify({ code }), { status }) } });
const list = (alerts: JobAlertRow[] | null, controls = true, failed = false, onRetry?: () => void) =>
  render(<MemoryRouter><EmailAlertsList alerts={alerts} controls={controls} failed={failed} onRetry={onRetry} /></MemoryRouter>);
const rowOf = (a: JobAlertRow) => document.querySelector(`[data-alert-row="${a.id}"]`) as HTMLElement;

beforeEach(() => {
  h.calls = []; h.toasts = []; h.errors = []; h.fetches = []; h.dismissed = [];
  h.answer = (b) => ({ data: { alert: null, stopped: b.op === "stop" }, error: null });
  vi.stubEnv("VITE_SUPABASE_URL", "https://proj.supabase.co");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "pk");
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => { h.fetches.push({ url, init }); return new Response("{}", { status: 200 }); }));
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); setLeaveToken(null); });

describe("a member's email alerts", () => {
  it("lists each with its filters; a pending one says it waits and offers no rhythm or pause", async () => {
    const a = alert(1), p = alert(2, { state: "pending", confirmedAt: null, lastSentAt: null });
    list([a, p]);
    expect(within(screen.getByRole("list", { name: "Filters of Alert 1" })).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Words: role 1", "Country: US"]);
    expect(within(rowOf(a)).getByText("Last emailed", { exact: false })).toBeTruthy();
    expect(within(rowOf(p)).getByText("Waiting for you to confirm it from the email we sent")).toBeTruthy();
    expect(rowOf(p).querySelector("[data-alert-cadence]")).toBeNull();
    expect(rowOf(p).querySelector("[data-alert-pause]")).toBeNull();
    expect(screen.getByRole("heading", { name: "Email alerts made with your address" })).toBeTruthy();
  });

  it("pauses, resumes and sets weekly through account-settings, and takes the server's row", async () => {
    const a = alert(1);
    const until = new Date(Date.now() + 7 * 86_400_000).toISOString();
    h.answer = (b) => ({ data: { alert: { ...a, pausedUntil: b.op === "pause" ? until : null, cadence: b.op === "cadence" ? b.cadence : "daily" } }, error: null });
    list([a]);
    // The length alone does nothing (an arrow key on a closed select, review M2); the button pauses.
    fireEvent.change(screen.getByLabelText("How long to pause email for Alert 1"), { target: { value: "14" } });
    await flush();
    expect(h.calls).toEqual([]);
    fireEvent.change(screen.getByLabelText("How long to pause email for Alert 1"), { target: { value: "7" } });
    fireEvent.click(screen.getByLabelText("Pause email for the alert Alert 1"));
    await flush();
    expect(h.calls.at(-1)).toEqual({ action: "job_alert", id: a.id, op: "pause", days: 7 });
    expect(within(rowOf(a)).getByText(/^Email paused until /)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Resume the alert Alert 1"));
    await flush();
    expect(h.calls.at(-1)).toMatchObject({ op: "resume" });
    fireEvent.change(screen.getByLabelText("How often the alert Alert 1 emails you"), { target: { value: "weekly" } });
    await flush();
    expect(h.calls.at(-1)).toEqual({ action: "job_alert", id: a.id, op: "cadence", cadence: "weekly" });
    expect((screen.getByLabelText("How often the alert Alert 1 emails you") as HTMLSelectElement).value).toBe("weekly");
  });

  it("a refused change puts the row back and says so; 404 takes it away; 409 hides pause and rhythm", async () => {
    const a = alert(1), b = alert(2);
    list([a, b]);
    h.answer = () => refusal(503);
    fireEvent.change(screen.getByLabelText("How often the alert Alert 1 emails you"), { target: { value: "weekly" } });
    await flush();
    expect((screen.getByLabelText("How often the alert Alert 1 emails you") as HTMLSelectElement).value).toBe("daily");
    expect(h.errors.at(-1)).toMatch(/Couldn't change that alert/);
    h.answer = () => refusal(404);
    fireEvent.click(screen.getByLabelText("Pause email for the alert Alert 2"));
    await flush();
    expect(rowOf(b)).toBeNull();
    h.answer = () => refusal(409, "not_ready");
    fireEvent.click(screen.getByLabelText("Pause email for the alert Alert 1"));
    await flush();
    expect(document.querySelector("[data-alert-pause]")).toBeNull();
    expect(document.querySelector("[data-alert-cadence]")).toBeNull();
    expect(h.errors.at(-1)).toMatch(/aren't switched on yet/);
  });

  it("renames in place; an empty name is refused before any call", async () => {
    const a = alert(1);
    list([a]);
    fireEvent.click(screen.getByLabelText("Rename the alert Alert 1"));
    const box = screen.getByLabelText("New name for the alert Alert 1");
    fireEvent.change(box, { target: { value: " " } });
    fireEvent.submit(box.closest("form")!);
    expect(screen.getByRole("alert").textContent).toBe("Give the alert a name.");
    expect(h.calls).toEqual([]);
    fireEvent.change(box, { target: { value: "Night shifts" } });
    fireEvent.submit(box.closest("form")!);
    await flush();
    expect(h.calls.at(-1)).toEqual({ action: "job_alert", id: a.id, op: "rename", label: "Night shifts" });
    expect(screen.getByText("Night shifts")).toBeTruthy();
  });

  it("a stop waits for its Undo: Undo sends nothing, the timer sends one stop", async () => {
    const a = alert(1), b = alert(2);
    list([a, b]);
    fireEvent.click(screen.getByLabelText("Stop the alert Alert 1"));
    expect(rowOf(a)).toBeNull();
    act(() => { h.toasts.at(-1)!.action!.onClick(); });
    expect(rowOf(a)).not.toBeNull();
    await act(async () => { vi.advanceTimersByTime(ALERT_UNDO_MS + 100); });
    expect(h.calls).toEqual([]);
    fireEvent.click(screen.getByLabelText("Stop the alert Alert 2"));
    await act(async () => { vi.advanceTimersByTime(ALERT_UNDO_MS + 100); });
    await flush();
    expect(h.calls).toEqual([{ action: "job_alert", id: b.id, op: "stop" }]);
    expect(rowOf(b)).toBeNull();
  });

  it("a refused stop brings the row back and says the mail's link also stops it", async () => {
    const a = alert(1);
    h.answer = () => refusal(503);
    list([a]);
    fireEvent.click(screen.getByLabelText("Stop the alert Alert 1"));
    await act(async () => { vi.advanceTimersByTime(ALERT_UNDO_MS + 100); });
    await flush();
    expect(rowOf(a)).not.toBeNull();
    expect(h.errors.at(-1)).toMatch(/Couldn't stop that alert/);
  });

  it("a stop waiting for its Undo goes out on pagehide as a keepalive POST with the member's token", async () => {
    setLeaveToken("member-token");
    const a = alert(1);
    list([a]);
    fireEvent.click(screen.getByLabelText("Stop the alert Alert 1"));
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    expect(h.fetches).toHaveLength(1);
    expect(h.fetches[0].url).toBe("https://proj.supabase.co/functions/v1/account-settings");
    expect(h.fetches[0].init).toMatchObject({ method: "POST", keepalive: true });
    expect(JSON.parse(String(h.fetches[0].init.body))).toEqual({ action: "job_alert", id: a.id, op: "stop" });
    await act(async () => { vi.advanceTimersByTime(ALERT_UNDO_MS + 100); });
    expect(h.calls).toEqual([]);
  });

  it("a stop sent early (the list unmounts) dismisses its Undo; one sent by its timer leaves the toast to close itself", async () => {
    const a = alert(1), b = alert(2);
    const { unmount } = list([a, b]);
    fireEvent.click(screen.getByLabelText("Stop the alert Alert 2"));
    await act(async () => { vi.advanceTimersByTime(ALERT_UNDO_MS + 100); });
    await flush();
    expect(h.dismissed).toEqual([]);
    fireEvent.click(screen.getByLabelText("Stop the alert Alert 1"));
    const id = h.toasts.length;
    unmount();
    await flush();
    expect(h.dismissed).toEqual([id]);
    expect(h.calls.filter((c) => c.op === "stop").map((c) => c.id)).toEqual([b.id, a.id]);
  });

  it("a read that started before a stop landed does not bring the stopped row back (review L6)", async () => {
    const a = alert(1), b = alert(2);
    const { rerender } = list([a, b]);
    fireEvent.click(screen.getByLabelText("Stop the alert Alert 1"));
    await act(async () => { vi.advanceTimersByTime(ALERT_UNDO_MS + 100); });
    await flush();
    rerender(<MemoryRouter><EmailAlertsList alerts={[a, b]} controls failed={false} /></MemoryRouter>);
    expect(rowOf(a)).toBeNull();
    expect(rowOf(b)).not.toBeNull();
  });

  it("a rhythm change in flight keeps the rename form open and Save waits (review L5)", async () => {
    const a = alert(1);
    let release: (v: { data: unknown; error: unknown }) => void = () => undefined;
    h.answer = () => new Promise((r) => { release = r; }) as unknown as { data: unknown; error: unknown };
    list([a]);
    fireEvent.click(screen.getByLabelText("Rename the alert Alert 1"));
    fireEvent.change(screen.getByLabelText("How often the alert Alert 1 emails you"), { target: { value: "weekly" } });
    const box = screen.getByLabelText("New name for the alert Alert 1");
    fireEvent.change(box, { target: { value: "Nights" } });
    fireEvent.submit(box.closest("form")!);
    expect(screen.getByLabelText("New name for the alert Alert 1")).toBeTruthy();
    expect(h.calls).toHaveLength(1);
    await act(async () => { release({ data: { alert: { ...a, cadence: "weekly" } }, error: null }); });
    await flush();
    h.answer = (bd) => ({ data: { alert: { ...a, cadence: "weekly", label: String(bd.label) } }, error: null });
    fireEvent.submit(screen.getByLabelText("New name for the alert Alert 1").closest("form")!);
    await flush();
    expect(h.calls.at(-1)).toEqual({ action: "job_alert", id: a.id, op: "rename", label: "Nights" });
    expect(screen.getByText("Nights")).toBeTruthy();
  });

  it("empty, failed (with Try again) and fifty alerts each say what they are", async () => {
    list([]);
    expect(document.querySelector("[data-alerts-empty]")?.textContent).toMatch(/No email alerts are on for your address/);
    cleanup();
    const retry = vi.fn();
    list(null, true, true, retry);
    expect(screen.getByRole("alert").textContent).toMatch(/couldn't read your email alerts/);
    fireEvent.click(screen.getByText("Try again"));
    expect(retry).toHaveBeenCalledTimes(1);
    cleanup();
    list(Array.from({ length: ALERTS_LISTED }, (_, i) => alert(i + 1)));
    expect(document.querySelectorAll("[data-alert-row]").length).toBe(50);
    expect(document.querySelector("[data-alerts-capped]")?.textContent).toMatch(/50 newest alerts/);
  });
});

describe("the email card around them", () => {
  const card = (extra: Record<string, unknown>) => render(<MemoryRouter><EmailPreferencesCard mail={{ marketPulse: [] }} busy={false} onPulseOff={() => undefined} {...extra as { mailboxProven: boolean }} /></MemoryRouter>);

  it("a proven address shows its alerts; an unproven one shows none; an older server adds nothing", () => {
    card({ mailboxProven: true, alerts: { jobAlerts: [alert(1)], jobAlertsFailed: false, jobAlertControls: true } });
    expect(document.querySelector("[data-alerts-list]")).not.toBeNull();
    cleanup();
    card({ mailboxProven: false, alerts: { jobAlerts: null, jobAlertsFailed: false, jobAlertControls: false } });
    expect(document.querySelector("[data-alerts-list], [data-alerts-empty], [data-alerts-failed]")).toBeNull();
    expect(document.querySelector("[data-mail-unproven]")).not.toBeNull();
    cleanup();
    card({ mailboxProven: true, alerts: { jobAlerts: undefined } });
    expect(document.querySelector("[data-alerts-list], [data-alerts-empty], [data-alerts-failed]")).toBeNull();
  });

  it("controls off (no 20261230130000): rename and stop only", () => {
    card({ mailboxProven: true, alerts: { jobAlerts: [alert(1)], jobAlertsFailed: false, jobAlertControls: false } });
    expect(document.querySelector("[data-alert-cadence], [data-alert-pause]")).toBeNull();
    expect(screen.getByLabelText("Rename the alert Alert 1")).toBeTruthy();
    expect(screen.getByLabelText("Stop the alert Alert 1")).toBeTruthy();
  });
});

describe("signed out: the sent state names the address and can be corrected (L7)", () => {
  it("says where it went, and Wrong address? brings the box back holding it", async () => {
    h.answer = () => ({ data: { ok: true, check: "inbox" }, error: null });
    render(<MemoryRouter><JobAlertSignup params={{ q: "nurse" }} label="nurse jobs" page="/jobs" countShown={false} /></MemoryRouter>);
    const box = screen.getByLabelText("Email address") as HTMLInputElement;
    fireEvent.change(box, { target: { value: "me@gmial.com" } });
    fireEvent.submit(box.closest("form")!);
    await flush();
    expect(screen.getByRole("status").textContent).toMatch(/Check your inbox/);
    expect(document.querySelector("[data-alert-sent-to]")?.textContent).toMatch(/Sent to me@gmial\.com\./);
    fireEvent.click(screen.getByText("Wrong address?"));
    expect((screen.getByLabelText("Email address") as HTMLInputElement).value).toBe("me@gmial.com");
    expect(h.calls).toEqual([expect.objectContaining({ action: "subscribe", email: "me@gmial.com" })]);
  });
});
