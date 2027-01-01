/**
 * TWO DEAD ENDS IN THE MAIL SIGN-UPS (full debug D5; accounts-tools audit M25
 * and M9).
 *
 * M25. The market pulse confirm page drew its button only while ready or
 * confirming. One failed press (a dropped connection, a busy minute) left
 * "Try the link again shortly" and nothing to press: the reader had to find
 * the mail again. The button now stays after an error, and a second press
 * confirms.
 *
 * M9. A sign-up for an alert the address already gets is answered "check
 * your inbox" like any other (the answer must not tell a stranger who gets
 * which alert), and no mail is sent, so the reader waited for a mail that
 * never came. The sent state now says, to everyone, that an alert already on
 * sends nothing new and keeps coming. The function's answer is unchanged.
 */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));

import MarketPulseConfirm from "../../pages/MarketPulseConfirm";
import { JobAlertSignup } from "../../components/jobs/JobAlertSignup";

const TOKEN = "cd".repeat(32);

afterEach(() => { cleanup(); invoke.mockReset(); window.history.replaceState(null, "", "/"); });

it("M25: after a failed confirm the button is still there, and pressing it again confirms", async () => {
  window.history.replaceState(null, "", `/market-pulse/confirm#t=${TOKEN}`);
  invoke.mockResolvedValueOnce({ data: null, error: { context: { status: 503 } } });
  render(<HelmetProvider><MemoryRouter><MarketPulseConfirm /></MemoryRouter></HelmetProvider>);
  fireEvent.click(await screen.findByRole("button", { name: /yes, send me the pulse/i }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/could not confirm right now/i);
  const again = screen.getByRole("button", { name: /yes, send me the pulse/i });
  expect(again).not.toBeDisabled();
  invoke.mockResolvedValueOnce({ data: { success: true, confirmed: true }, error: null });
  fireEvent.click(again);
  expect(await screen.findByText(/you're subscribed/i)).toBeInTheDocument();
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(invoke).toHaveBeenLastCalledWith("send-market-pulse", { body: expect.objectContaining({ action: "confirm", token: TOKEN }) });
  expect(screen.queryByRole("button", { name: /yes, send me the pulse/i })).toBeNull();
});

it("M25: a link that is spent or expired still shows no button (a new one comes from the next scan)", async () => {
  window.history.replaceState(null, "", `/market-pulse/confirm#t=${TOKEN}`);
  invoke.mockResolvedValueOnce({ data: null, error: { context: { status: 410 } } });
  render(<HelmetProvider><MemoryRouter><MarketPulseConfirm /></MemoryRouter></HelmetProvider>);
  fireEvent.click(await screen.findByRole("button", { name: /yes, send me the pulse/i }));
  expect(await screen.findByText(/expired or was already used/i)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /yes, send me the pulse/i })).toBeNull();
});

it("M9: the sent state says an alert already on sends nothing new, whatever the address", async () => {
  invoke.mockResolvedValue({ data: { ok: true, check: "inbox" }, error: null });
  render(<MemoryRouter><JobAlertSignup params={{ q: "nurse" }} label="nurse jobs" page="/jobs" /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "ana@example.com" } });
  fireEvent.click(screen.getByRole("button", { name: /email me new jobs/i }));
  const status = await screen.findByRole("status");
  expect(status).toHaveTextContent(/check your inbox/i);
  expect(status).toHaveTextContent(/already gets this alert, no new email is sent/i);
});

it("M9: the line is in all nine languages' job-alerts strings", () => {
  for (const l of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
    const d = JSON.parse(readFileSync(resolve(__dirname, `../../i18n/shards/job-alerts/${l}.json`), "utf8"));
    expect(typeof d.jobAlerts.alreadyOn, l).toBe("string");
    expect(d.jobAlerts.alreadyOn.length, l).toBeGreaterThan(30);
  }
});
