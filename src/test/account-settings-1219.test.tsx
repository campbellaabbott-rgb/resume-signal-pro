/**
 * THE ACCOUNT'S SETTINGS CARDS WORK EVERY TIME SOMEONE USES THEM (owner,
 * 2026-12-19: "make sure all of these tools for the accounts work anytime
 * someone uses them"). One test per failure mode, per card:
 *
 *   boundary   a throw inside a card shows that card's own Try again, and
 *              Try again remounts it; the rest of the page is untouched
 *   timeout    a call that never answers is given up and says so, with a
 *              visible Try again (the timeout is shortened here; the real
 *              one is CALL_TIMEOUT_MS, 15 s, held below)
 *   429        a rate-limit answer has its own sentence and is not retried
 *   double     a second press while the first is in flight sends nothing
 *   revert     a refused write puts the control back and says so
 *   unmount    an answer after the card is gone changes nothing and says nothing
 *
 * Plus what the cards now say: every email listed with how it is stopped,
 * the delete card exact about what stays, Revoke asks first.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET } from "./helpers/mount-budget";

vi.setConfig(MOUNT_TEST_BUDGET);

const h = vi.hoisted(() => ({
  // user_job_searches and agent_mandates, as PostgREST answers them.
  read: null as null | (() => Promise<unknown>),
  rows: [] as Array<Record<string, unknown>>,
  mandate: null as null | Record<string, unknown>,
  writes: [] as Array<{ table: string; patch: Record<string, unknown> }>,
  write: null as null | (() => Promise<unknown>),
  invoke: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  auth: {
    signInWithPassword: vi.fn(),
    updateUser: vi.fn(),
    resetPasswordForEmail: vi.fn(),
    verifyOtp: vi.fn(),
  },
}));

vi.mock("@/lib/settings-call", async (orig) => {
  const real = await orig<typeof import("@/lib/settings-call")>();
  // The real rule with a short clock, so a call that never answers times out inside a test.
  return { ...real, withTimeout: <T,>(p: PromiseLike<T>) => real.withTimeout(p, 60) };
});
vi.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => h.toastError(...a), success: (...a: unknown[]) => h.toastSuccess(...a) } }));
vi.mock("@/integrations/supabase/client", () => {
  const chain = (table: string) => {
    const q: Record<string, unknown> = {};
    let patch: Record<string, unknown> | null = null;
    q.select = () => q;
    q.order = () => q;
    q.limit = () => (h.read ? h.read() : Promise.resolve({ data: h.rows, error: null }));
    q.maybeSingle = () => Promise.resolve({ data: h.mandate, error: null });
    q.update = (p: Record<string, unknown>) => { patch = p; return q; };
    q.eq = () => {
      if (patch) h.writes.push({ table, patch });
      return h.write ? h.write() : Promise.resolve({ data: null, error: null });
    };
    return q;
  };
  return {
    supabase: {
      from: (t: string) => chain(t),
      functions: { invoke: (...a: unknown[]) => h.invoke(...a) },
      rpc: async () => ({ data: null, error: null }),
      auth: {
        signInWithPassword: (...a: unknown[]) => h.auth.signInWithPassword(...a),
        updateUser: (...a: unknown[]) => h.auth.updateUser(...a),
        resetPasswordForEmail: (...a: unknown[]) => h.auth.resetPasswordForEmail(...a),
        verifyOtp: (...a: unknown[]) => h.auth.verifyOtp(...a),
        getSession: async () => ({ data: { session: null }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      },
    },
  };
});
vi.mock("@/config/eu-consumer", () => ({ EU_UK_SALES_ON: true, WITHDRAWAL_DAYS: 14, WITHDRAWAL_WAIVER_VERSION: "2026-10-09" }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u-1", email: "member@example.com" },
    session: { access_token: "t" },
    signOut: async () => undefined,
    signOutEverywhere: async () => undefined,
    ensureGuard: async () => ({ state: "done", proven: true }),
  }),
}));

import { NotificationsPanel, NOTIF_SEARCH_CAP, SAVED_SEARCHES_CHANGED } from "@/components/account/NotificationsPanel";
import { DataPrivacyCard } from "@/components/account/DataPrivacyCard";
import { AccountSettingsCards } from "@/components/account/ConnectedAIsCard";
import { SecurityCard } from "@/components/account/SecurityCard";
import { CardBoundary } from "@/components/account-settings/CardBoundary";
import { WithdrawalPanel } from "@/components/account/WithdrawalPanel";
import { CALL_TIMEOUT_MS, CallTimeout, failureOf, withTimeout } from "@/lib/settings-call";
import { SAVED_SEARCH_CAP } from "@/components/account/SavedSearchesCard";

const never = () => new Promise<never>(() => undefined);
const rateLimited = () => Promise.resolve({ data: null, error: { status: 429, message: "Too Many Requests" } });
const NURSE = { id: "n", name: "Nurse", digest_opt_in: false, digest_cadence: "weekly", fit_threshold: 0 };

beforeEach(() => {
  h.read = null;
  h.rows = [{ ...NURSE }];
  h.mandate = null;
  h.writes = [];
  h.write = null;
  h.invoke.mockReset();
  h.toastError.mockReset();
  h.toastSuccess.mockReset();
  for (const f of Object.values(h.auth)) f.mockReset();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ mailer_autoconfirm: true }), { status: 200 })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const page = (el: React.ReactElement) => render(<MemoryRouter>{el}</MemoryRouter>);

describe("the shared rule", () => {
  it("gives a call 15 seconds at most", () => {
    expect(CALL_TIMEOUT_MS).toBeLessThanOrEqual(15_000);
  });
  it("names a timeout, a rate limit, a network failure and a refusal apart", async () => {
    await expect(withTimeout(never(), 5)).rejects.toBeInstanceOf(CallTimeout);
    expect(failureOf(new CallTimeout())).toBe("timeout");
    expect(failureOf({ status: 429 })).toBe("rateLimited");
    expect(failureOf({ context: { status: 429 } })).toBe("rateLimited");
    expect(failureOf({ message: "Request rate limit reached" })).toBe("rateLimited");
    expect(failureOf(new TypeError("Failed to fetch"))).toBe("network");
    expect(failureOf({ name: "FunctionsFetchError", message: "x" })).toBe("network");
    expect(failureOf({ message: "permission denied" })).toBe("refused");
  });
});

describe("a card that throws", () => {
  function Bomb(): JSX.Element { throw new Error("boom"); }
  it("shows its own Try again and leaves the page standing; Try again remounts it", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let blow = true;
    function Maybe() { return blow ? <Bomb /> : <p>card is back</p>; }
    render(<div><p>rest of the page</p><CardBoundary name="x"><Maybe /></CardBoundary></div>);
    expect(document.querySelector('[data-card-failed="x"]')).not.toBeNull();
    expect(screen.getByText("rest of the page")).toBeTruthy();
    blow = false;
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(await screen.findByText("card is back")).toBeTruthy();
    quiet.mockRestore();
  });

  it("the emails panel's throw is caught by its own boundary", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    h.rows = [{ ...NURSE, name: { not: "text" } }];
    render(<div><p>rest of the page</p><NotificationsPanel /></div>);
    await waitFor(() => expect(document.querySelector('[data-card-failed="notifications"]')).not.toBeNull());
    expect(screen.getByText("rest of the page")).toBeTruthy();
    quiet.mockRestore();
  });
});

describe("Emails & alerts", () => {
  it("lists every email: the switches here, and every other mail with how it is stopped", async () => {
    h.mandate = { user_id: "u-1", active: true, email_opt_in: true };
    page(<NotificationsPanel />);
    await screen.findByLabelText("Weekly email for Nurse");
    expect(screen.getByText("Apply Agent morning shortlist email")).toBeTruthy();
    // The agent is switched off (APPLY_AGENT_ON false): the row says it is not sent.
    expect(document.querySelector("[data-notif-agent-off]")).not.toBeNull();
    const other = document.querySelector("[data-notif-other]")!;
    for (const row of ["pulse", "job-alerts", "scan-reports", "account"]) expect(other.querySelector(`[data-notif-other-row="${row}"]`), row).not.toBeNull();
    expect(other.querySelector('a[href="#mail"]')).not.toBeNull();
  });

  it("shows a search's fit bar, which is its fit alert", async () => {
    h.rows = [{ ...NURSE, digest_opt_in: true, fit_threshold: 20 }];
    page(<NotificationsPanel />);
    expect((await screen.findByText("Strong fit only")).getAttribute("href")).toBe("#searches");
  });

  it("an account with no saved search is told how to get one, not shown 0 of 0", async () => {
    h.rows = [];
    page(<NotificationsPanel />);
    await waitFor(() => expect(document.querySelector("[data-notif-empty]")).not.toBeNull());
    expect(document.querySelector("[data-notif-summary]")).toBeNull();
    expect(document.querySelector('[data-notif-empty] a[href="/jobs"]')).not.toBeNull();
  });

  it("reads as many searches as the saved-search card counts", () => {
    expect(NOTIF_SEARCH_CAP).toBe(SAVED_SEARCH_CAP);
  });

  it("timeout: a read that never answers says so, and Try again reads again", async () => {
    h.read = never;
    page(<NotificationsPanel />);
    await waitFor(() => expect(document.querySelector('[data-notif-failure="timeout"]')).not.toBeNull());
    expect(document.querySelector("[data-notif-summary]"), "no count is claimed").toBeNull();
    h.read = null;
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(await screen.findByLabelText("Weekly email for Nurse")).toBeTruthy();
  });

  it("429: a rate-limited read has its own sentence and is not retried by itself", async () => {
    let reads = 0;
    h.read = () => { reads++; return rateLimited(); };
    page(<NotificationsPanel />);
    await waitFor(() => expect(document.querySelector('[data-notif-failure="rateLimited"]')).not.toBeNull());
    expect(document.querySelector("[data-notif-failed]")!.textContent).toMatch(/Too many tries/);
    await new Promise((r) => setTimeout(r, 150));
    expect(reads).toBe(1);
  });

  it("revert: a refused switch goes back and says so", async () => {
    h.write = () => Promise.resolve({ data: null, error: { code: "42501", message: "permission denied" } });
    page(<NotificationsPanel />);
    const box = await screen.findByLabelText("Weekly email for Nurse") as HTMLInputElement;
    fireEvent.click(box);
    await waitFor(() => expect(h.toastError).toHaveBeenCalled());
    await waitFor(() => expect((screen.getByLabelText("Weekly email for Nurse") as HTMLInputElement).checked).toBe(false));
  });

  it("revert: a write that times out goes back and says it was not saved", async () => {
    h.write = never;
    page(<NotificationsPanel />);
    fireEvent.click(await screen.findByLabelText("Weekly email for Nurse"));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith(expect.stringMatching(/not saved.*too long/)));
    expect((screen.getByLabelText("Weekly email for Nurse") as HTMLInputElement).checked).toBe(false);
  });

  it("revert: the morning email's refused switch goes back and says so", async () => {
    h.mandate = { user_id: "u-1", active: true, email_opt_in: false };
    h.write = () => Promise.resolve({ data: null, error: { message: "permission denied" } });
    page(<NotificationsPanel />);
    const box = (await screen.findByText("Apply Agent morning shortlist email")).closest("label")!.querySelector("input")!;
    fireEvent.click(box);
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith(expect.stringMatching(/morning email/)));
    expect(box.checked).toBe(false);
  });

  it("double: a switch is held while its write is in flight, so a second press sends nothing", async () => {
    let finish: (v: unknown) => void = () => undefined;
    h.write = () => new Promise((r) => { finish = r; });
    page(<NotificationsPanel />);
    const box = await screen.findByLabelText("Weekly email for Nurse") as HTMLInputElement;
    fireEvent.click(box);
    expect(box.disabled).toBe(true);
    fireEvent.click(box);
    fireEvent.change(screen.getByLabelText("How often to email about Nurse"), { target: { value: "daily" } });
    expect(h.writes).toHaveLength(1);
    await act(async () => { finish({ data: null, error: null }); });
    await waitFor(() => expect(box.disabled).toBe(false));
  });

  it("re-reads when the saved-search card changes a row, and not for its own writes", async () => {
    let reads = 0;
    h.read = () => { reads++; return Promise.resolve({ data: h.rows, error: null }); };
    page(<NotificationsPanel />);
    await screen.findByLabelText("Weekly email for Nurse");
    expect(reads).toBe(1);
    fireEvent.click(screen.getByLabelText("Weekly email for Nurse"));
    await waitFor(() => expect(h.writes).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(reads, "its own write is not re-read").toBe(1);
    h.rows = [{ ...NURSE, digest_opt_in: true }];
    await act(async () => { window.dispatchEvent(new CustomEvent(SAVED_SEARCHES_CHANGED, { detail: { from: "saved-searches" } })); });
    await waitFor(() => expect(reads).toBe(2));
  });

  it("unmount: a write that fails after the card is gone says nothing", async () => {
    let fail: (v: unknown) => void = () => undefined;
    h.write = () => new Promise((r) => { fail = r; });
    const view = page(<NotificationsPanel />);
    fireEvent.click(await screen.findByLabelText("Weekly email for Nurse"));
    view.unmount();
    await act(async () => { fail({ data: null, error: { message: "permission denied" } }); });
    expect(h.toastError).not.toHaveBeenCalled();
  });
});

describe("Your data", () => {
  const onDelete = vi.fn(async () => null);
  beforeEach(() => { onDelete.mockReset(); });

  it("says exactly what stays: the do-not-mail note only for a proven address, and email-only job alerts", () => {
    page(<DataPrivacyCard onExport={() => undefined} onDelete={onDelete} />);
    const terms = document.querySelector("[data-delete-terms]")!.textContent!;
    expect(terms).toMatch(/Kept: payment records/);
    expect(terms).toMatch(/Once your address is proven, a do-not-mail note/);
    expect(terms).toMatch(/Job alerts made with only your email address are not part of the account and are not deleted here/);
  });

  it("export: says the file is coming, and a failed export says so", async () => {
    const onExport = vi.fn(async (): Promise<void> => { throw new Error("read failed"); });
    page(<DataPrivacyCard onExport={onExport} onDelete={onDelete} />);
    fireEvent.click(screen.getByRole("button", { name: /Download all my data/ }));
    await waitFor(() => expect(document.querySelector('[data-export-msg="failed"]')).not.toBeNull());
    expect(document.querySelector('[data-export-msg="failed"]')!.textContent).toMatch(/couldn't put your file together/);
    onExport.mockImplementation(async () => undefined);
    fireEvent.click(screen.getByRole("button", { name: /Download all my data/ }));
    await waitFor(() => expect(document.querySelector('[data-export-msg="ok"]')).not.toBeNull());
  });

  it("double: a second export press while the first runs sends nothing", async () => {
    let done: () => void = () => undefined;
    const onExport = vi.fn(() => new Promise<void>((r) => { done = r; }));
    page(<DataPrivacyCard onExport={onExport} onDelete={onDelete} />);
    const btn = screen.getByRole("button", { name: /Download all my data/ });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(onExport).toHaveBeenCalledTimes(1);
    await act(async () => { done(); });
  });

  it("timeout: a delete that does not answer says it cannot tell, never that it failed", async () => {
    onDelete.mockImplementation(never as () => Promise<null>);
    page(<DataPrivacyCard onExport={() => undefined} onDelete={onDelete} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    const yes = screen.getByRole("button", { name: "Yes, delete my account" });
    fireEvent.click(yes);
    fireEvent.click(yes);
    expect(onDelete, "double: one delete").toHaveBeenCalledTimes(1);
    await waitFor(() => expect(document.querySelector("[data-delete-unknown]")).not.toBeNull());
    expect(document.querySelector("[data-delete-unknown]")!.textContent).toMatch(/can't tell whether it finished/);
  });

  it("the destructive button uses the design token for its text", () => {
    page(<DataPrivacyCard onExport={() => undefined} onDelete={onDelete} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    expect(screen.getByRole("button", { name: "Yes, delete my account" }).className).toMatch(/text-destructive-foreground/);
  });
});

describe("Connected AIs and Email preferences", () => {
  const SETTINGS = {
    connectors: [{ id: "k1", prefix: "rb_live_ab12", name: "Claude", createdAt: "2026-12-01T00:00:00Z", lastUsedAt: null }],
    mail: { marketPulse: [] }, mailboxProven: true, mailStopped: null,
  };

  it("names each connected AI, and Revoke asks before it stops one", async () => {
    h.invoke.mockResolvedValue({ data: SETTINGS, error: null });
    page(<AccountSettingsCards />);
    expect(await screen.findByText("Claude")).toBeTruthy();
    fireEvent.click(screen.getByText("Revoke"));
    expect(h.invoke.mock.calls.filter(([, o]) => (o as { body: { action: string } }).body.action === "revoke_connector")).toHaveLength(0);
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.getByText("Revoke")).toBeTruthy();
  });

  it("points the mail card at the one list of every email", async () => {
    h.invoke.mockResolvedValue({ data: SETTINGS, error: null });
    page(<AccountSettingsCards />);
    await screen.findByText("Claude");
    expect(document.querySelector('[data-mail-card] a[href="#emails"]')).not.toBeNull();
  });

  it("timeout: a read that never answers says so with Try again, and Try again reads again", async () => {
    h.invoke.mockImplementation(never);
    page(<AccountSettingsCards />);
    await waitFor(() => expect(document.querySelector('[data-settings-failed="timeout"]')).not.toBeNull());
    h.invoke.mockResolvedValue({ data: SETTINGS, error: null });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Claude")).toBeTruthy();
  });

  it("429: a rate-limited revoke says so and is sent once", async () => {
    h.invoke.mockImplementation(async (_fn: string, o: { body: { action: string } }) =>
      (o.body.action === "read" ? { data: SETTINGS, error: null } : { data: null, error: { name: "FunctionsHttpError", context: { status: 429 } } }));
    page(<AccountSettingsCards />);
    fireEvent.click(await screen.findByText("Revoke"));
    fireEvent.click(screen.getByText("Yes, revoke"));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith(expect.stringMatching(/Too many tries/)));
    await new Promise((r) => setTimeout(r, 100));
    expect(h.invoke.mock.calls.filter(([, o]) => (o as { body: { action: string } }).body.action === "revoke_connector")).toHaveLength(1);
  });

  it("unmount: a read that lands after the card is gone changes nothing", async () => {
    let land: (v: unknown) => void = () => undefined;
    h.invoke.mockImplementation(() => new Promise((r) => { land = r; }));
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const view = page(<AccountSettingsCards />);
    view.unmount();
    await act(async () => { land({ data: SETTINGS, error: null }); });
    expect(err).not.toHaveBeenCalled();
    err.mockRestore();
  });
});

describe("Sign-in and security", () => {
  const fill = (label: string, value: string) => fireEvent.change(screen.getAllByLabelText(label)[0], { target: { value } });

  it("a refused password change is said in the site's words, not the auth server's English", async () => {
    h.auth.signInWithPassword.mockResolvedValue({ data: {}, error: null });
    h.auth.updateUser.mockResolvedValue({ data: {}, error: { message: "New password should be different from the old password." } });
    page(<SecurityCard />);
    fill("Current password", "old-password-1");
    fill("New password", "new-password-1");
    fireEvent.click(screen.getAllByRole("button", { name: "Update" })[0]);
    await waitFor(() => expect(document.querySelector('[data-pw-msg="failed"]')).not.toBeNull());
    const text = document.querySelector('[data-pw-msg="failed"]')!.textContent!;
    expect(text).toBe("Choose a password you haven't used here before.");
  });

  it("Enter in the password form submits it, once, however many times it is pressed", async () => {
    let finish: (v: unknown) => void = () => undefined;
    h.auth.signInWithPassword.mockResolvedValue({ data: {}, error: null });
    h.auth.updateUser.mockImplementation(() => new Promise((r) => { finish = r; }));
    page(<SecurityCard />);
    fill("Current password", "old-password-1");
    fill("New password", "new-password-1");
    const form = document.querySelector("[data-password-form]") as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    // Two waits of 2 s stay under the 5 s test budget; the 1 s default ran out in the full suite (12-19).
    await waitFor(() => expect(h.auth.updateUser).toHaveBeenCalledTimes(1), { timeout: 2000 });
    fireEvent.submit(form);
    expect(h.auth.updateUser).toHaveBeenCalledTimes(1);
    await act(async () => { finish({ data: {}, error: null }); });
    await waitFor(() => expect(document.querySelector('[data-pw-msg="ok"]')).not.toBeNull(), { timeout: 2000 });
    expect(document.querySelector('[data-pw-msg="ok"]')!.textContent).toMatch(/Sign out everywhere/);
  });

  it("timeout: a change that never answers says so, and the button comes back", async () => {
    h.auth.signInWithPassword.mockResolvedValue({ data: {}, error: null });
    h.auth.updateUser.mockImplementation(never);
    page(<SecurityCard />);
    fill("Current password", "old-password-1");
    fill("New password", "new-password-1");
    const update = screen.getAllByRole("button", { name: "Update" })[0] as HTMLButtonElement;
    fireEvent.click(update);
    await waitFor(() => expect(document.querySelector('[data-pw-msg="failed"]')?.textContent ?? "").toMatch(/too long/));
    expect(update.disabled).toBe(false);
  });

  it("429: a rate-limited current-password check says so and is asked once", async () => {
    h.auth.signInWithPassword.mockResolvedValue({ data: {}, error: { status: 429, message: "Request rate limit reached" } });
    page(<SecurityCard />);
    fill("Current password", "old-password-1");
    fill("New password", "new-password-1");
    fireEvent.click(screen.getAllByRole("button", { name: "Update" })[0]);
    await waitFor(() => expect(document.querySelector('[data-pw-msg="failed"]')?.textContent ?? "").toMatch(/Too many tries/));
    expect(h.auth.signInWithPassword).toHaveBeenCalledTimes(1);
    expect(h.auth.updateUser).not.toHaveBeenCalled();
  });
});

describe("the 14-day withdrawal", () => {
  let confirm: ReturnType<typeof vi.spyOn>;
  beforeEach(() => { confirm = vi.spyOn(window, "confirm").mockReturnValue(true); });
  afterEach(() => { confirm.mockRestore(); });
  const withdrawals = () => h.invoke.mock.calls.filter(([, o]) => !(o as { body?: { preview?: boolean } })?.body?.preview);

  it("a failed withdrawal says so and offers the button again (it used to leave no way on)", async () => {
    h.invoke.mockImplementation(async (_fn: string, o: { body?: { preview?: boolean } }) =>
      (o?.body?.preview ? { data: { eligible: 1 }, error: null } : { data: null, error: { message: "boom" } }));
    page(<WithdrawalPanel />);
    fireEvent.click(await screen.findByRole("button", { name: /withdraw/i }));
    await waitFor(() => expect(document.querySelector('[data-withdraw-failed="refused"]')).not.toBeNull());
    expect(screen.getByRole("button", { name: "Try the withdrawal again" })).toBeTruthy();
  });

  it("429 and double: a rate-limited withdrawal says so, and a double press sends one", async () => {
    let answer: (v: unknown) => void = () => undefined;
    h.invoke.mockImplementation((_fn: string, o: { body?: { preview?: boolean } }) =>
      (o?.body?.preview ? Promise.resolve({ data: { eligible: 1 }, error: null }) : new Promise((r) => { answer = r; })));
    page(<WithdrawalPanel />);
    const btn = await screen.findByRole("button", { name: /withdraw/i });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(withdrawals()).toHaveLength(1);
    await act(async () => { answer({ data: null, error: { context: { status: 429 } } }); });
    await waitFor(() => expect(document.querySelector('[data-withdraw-failed="rateLimited"]')).not.toBeNull());
    expect(withdrawals()).toHaveLength(1);
  });

  it("timeout: a withdrawal that never answers says so", async () => {
    h.invoke.mockImplementation((_fn: string, o: { body?: { preview?: boolean } }) =>
      (o?.body?.preview ? Promise.resolve({ data: { eligible: 1 }, error: null }) : never()));
    page(<WithdrawalPanel />);
    fireEvent.click(await screen.findByRole("button", { name: /withdraw/i }));
    await waitFor(() => expect(document.querySelector('[data-withdraw-failed="timeout"]')).not.toBeNull());
  });
});
