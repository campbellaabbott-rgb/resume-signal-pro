/**
 * THE SETTINGS CARDS UNDER A DOUBLE PRESS, A SLOW ANSWER AND ANOTHER LANGUAGE
 * (account debug2, 2026-12-19). Each case failed before its fix:
 *
 *  1  "Email me a code instead" pressed twice sent two reset emails, and the
 *     second's rate limit could replace "a code is on its way";
 *  2  an export past 15 seconds said "too long, try again", downloaded anyway,
 *     and a second press downloaded it twice;
 *  3  a withdrawal that timed out was said as failed and offered again,
 *     though it may have gone through;
 *  4  a refused revoke showed the server's English reason on every page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MOUNT_TEST_BUDGET } from "../helpers/mount-budget";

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
  // A short clock: the calls' 60 ms, and the export's "still working" note at 60 ms too.
  return { ...real, CALL_TIMEOUT_MS: 60, withTimeout: <T,>(p: PromiseLike<T>) => real.withTimeout(p, 60) };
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

import { DataPrivacyCard } from "@/components/account/DataPrivacyCard";
import { AccountSettingsCards } from "@/components/account/ConnectedAIsCard";
import { SecurityCard } from "@/components/account/SecurityCard";
import { WithdrawalPanel } from "@/components/account/WithdrawalPanel";
import i18n from "i18next";

const never = () => new Promise<never>(() => undefined);
beforeEach(() => {
  h.read = null; h.rows = []; h.mandate = null; h.writes = []; h.write = null;
  h.invoke.mockReset(); h.toastError.mockReset(); h.toastSuccess.mockReset();
  for (const f of Object.values(h.auth)) f.mockReset();
});
afterEach(async () => { cleanup(); await i18n.changeLanguage("en"); });
const page = (el: React.ReactElement) => render(<MemoryRouter>{el}</MemoryRouter>);

describe("1. Email me a code instead, pressed twice", () => {
  it("asks for one code: the second press waits for the first", async () => {
    let answer: (v: unknown) => void = () => undefined;
    h.auth.resetPasswordForEmail.mockImplementation(() => new Promise((r) => { answer = r; }));
    page(<SecurityCard />);
    const ask = screen.getByRole("button", { name: /Email me a code instead/ });
    fireEvent.click(ask);
    fireEvent.click(ask);
    expect(h.auth.resetPasswordForEmail).toHaveBeenCalledTimes(1);
    await act(async () => { answer({ data: {}, error: null }); });
    await waitFor(() => expect(screen.getByRole("textbox", { name: /Code from the password-reset email/ })).toBeTruthy());
    expect(h.auth.resetPasswordForEmail).toHaveBeenCalledTimes(1);
  });
});

describe("2. a slow export is slow, not failed", () => {
  it("past the clock it says it is still working, keeps the button held, and then says done", async () => {
    let finish: () => void = () => undefined;
    const onExport = vi.fn(() => new Promise<void>((r) => { finish = r; }));
    page(<DataPrivacyCard onExport={onExport} onDelete={async () => null} />);
    const btn = screen.getByRole("button", { name: /Download all my data/ }) as HTMLButtonElement;
    fireEvent.click(btn);
    await new Promise((r) => setTimeout(r, 120));
    await waitFor(() => expect(document.querySelector('[data-export-msg]')?.textContent ?? "").toMatch(/Still putting your file together/));
    expect(document.querySelector('[data-export-msg="failed"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Putting your file together/ }));
    expect(onExport).toHaveBeenCalledTimes(1);
    await act(async () => { finish(); });
    await waitFor(() => expect(document.querySelector('[data-export-msg="ok"]')?.textContent ?? "").toMatch(/is made and your browser is saving it/));
  });
});

describe("3. a withdrawal that did not answer in time", () => {
  let confirm: ReturnType<typeof vi.spyOn>;
  beforeEach(() => { confirm = vi.spyOn(window, "confirm").mockReturnValue(true); });
  afterEach(() => { confirm.mockRestore(); });
  it("is said as unknown, and not offered again on the spot", async () => {
    h.invoke.mockImplementation((_fn: string, o: { body?: { preview?: boolean } }) =>
      (o?.body?.preview ? Promise.resolve({ data: { eligible: 1 }, error: null }) : never()));
    page(<WithdrawalPanel />);
    fireEvent.click(await screen.findByRole("button", { name: /withdraw/i }));
    await waitFor(() => expect(document.querySelector('[data-withdraw-failed="timeout"]')).not.toBeNull());
    expect(document.querySelector('[data-withdraw-failed="timeout"]')!.textContent).toMatch(/can't tell whether it went through\. Reload this page/);
    expect(screen.queryByRole("button", { name: "Try the withdrawal again" })).toBeNull();
  });
  it("positive control: a refused one still offers Try again", async () => {
    h.invoke.mockImplementation(async (_fn: string, o: { body?: { preview?: boolean } }) =>
      (o?.body?.preview ? { data: { eligible: 1 }, error: null } : { data: null, error: { message: "boom" } }));
    page(<WithdrawalPanel />);
    fireEvent.click(await screen.findByRole("button", { name: /withdraw/i }));
    expect(await screen.findByRole("button", { name: "Try the withdrawal again" })).toBeTruthy();
  });
});

describe("4. a refused revoke speaks the page's language", () => {
  const SETTINGS = {
    connectors: [{ id: "k1", prefix: "rb_live_ab12", name: "Claude", createdAt: "2026-12-01T00:00:00Z", lastUsedAt: null }],
    mail: { marketPulse: [] }, mailboxProven: true, mailStopped: null,
  };
  const refusedWith = (text: string) => async (_fn: string, o: { body: { action: string } }) => (o.body.action === "read"
    ? { data: SETTINGS, error: null }
    : { data: null, error: { name: "FunctionsHttpError", message: "404", context: new Response(JSON.stringify({ error: text }), { status: 404 }) } });

  it("a German page never shows the server's English reason", async () => {
    await i18n.changeLanguage("de");
    h.invoke.mockImplementation(refusedWith("No such key on this account."));
    page(<AccountSettingsCards />);
    fireEvent.click(await screen.findByText("Claude").then(() => screen.getAllByRole("button").find((b) => /Revoke|Widerrufen|Entziehen/i.test(b.textContent ?? ""))!));
    fireEvent.click(screen.getAllByRole("button").find((b) => /revoke|widerruf|entzieh|ja/i.test(b.textContent ?? "") && b.textContent !== "Revoke")!);
    await waitFor(() => expect(h.toastError).toHaveBeenCalled());
    expect(h.toastError.mock.calls[0][0]).not.toBe("No such key on this account.");
  });

  it("positive control: an English page still gets the server's exact reason", async () => {
    h.invoke.mockImplementation(refusedWith("No such key on this account."));
    page(<AccountSettingsCards />);
    fireEvent.click(await screen.findByText("Revoke"));
    fireEvent.click(screen.getByText("Yes, revoke"));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith("No such key on this account."));
  });
});
