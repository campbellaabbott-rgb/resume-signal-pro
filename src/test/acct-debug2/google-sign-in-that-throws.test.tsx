/**
 * CONTINUE WITH GOOGLE NEVER LEAVES THE PAGE STUCK (account debug2, 2026-12-19).
 * The press awaited the provider without a catch: a throw (offline, a blocked
 * script) left every button disabled with a spinner and nothing said. It also
 * had no guard against a second press. Both failed before the fix.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { TERMS_VERSION } from "@/config/terms";
import { MOUNT_TEST_BUDGET } from "../helpers/mount-budget";

vi.mock("@/config/auth-providers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/config/auth-providers")>()),
  GOOGLE_SIGN_IN_LIVE: true,
}));

const h = vi.hoisted(() => ({
  listeners: [] as Array<(event: string, s: unknown) => void>,
  updateUser: vi.fn(),
  invoke: vi.fn(),
  oauth: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      onAuthStateChange: (cb: (event: string, s: unknown) => void) => { h.listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
      getSession: async () => ({ data: { session: null } }),
      updateUser: (...a: unknown[]) => h.updateUser(...a),
      signOut: async () => ({ error: null }),
    },
    functions: { invoke: (...a: unknown[]) => h.invoke(...a) },
    rpc: async () => ({ data: null, error: null }),
  },
}));
vi.mock("@/integrations/lovable", () => ({ lovable: { auth: { signInWithOAuth: (...a: unknown[]) => h.oauth(...a) } } }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn(), useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));

import { AuthProvider } from "@/contexts/AuthContext";
import Auth from "../../pages/Auth";

vi.setConfig(MOUNT_TEST_BUDGET);

const mountAuth = () => render(
  <MemoryRouter initialEntries={["/auth"]}>
    <AuthProvider>
      <Routes><Route path="/auth" element={<Auth />} /></Routes>
    </AuthProvider>
  </MemoryRouter>,
);
beforeEach(() => {
  h.listeners = [];
  localStorage.clear();
  sessionStorage.clear();
  h.updateUser.mockReset().mockResolvedValue({ data: {}, error: null });
  h.invoke.mockReset().mockResolvedValue({ data: { proven: true, passwordCleared: false }, error: null });
  h.oauth.mockReset();
});
afterEach(cleanup);

describe("Continue with Google when the call throws", () => {
  it("says the sign-in didn't finish and gives the buttons back", async () => {
    h.oauth.mockRejectedValue(new TypeError("Failed to fetch"));
    mountAuth();
    const google = await screen.findByRole("button", { name: /Continue with Google/ });
    await act(async () => { fireEvent.click(google); });
    await waitFor(() => expect(screen.getByText(/That sign-in didn't finish/)).toBeTruthy());
    expect((screen.getByRole("button", { name: /Continue with Google/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("a second press while the first is out asks the provider once", async () => {
    let answer: (v: unknown) => void = () => undefined;
    h.oauth.mockImplementation(() => new Promise((r) => { answer = r; }));
    mountAuth();
    const google = await screen.findByRole("button", { name: /Continue with Google/ });
    fireEvent.click(google);
    fireEvent.click(google);
    expect(h.oauth).toHaveBeenCalledTimes(1);
    await act(async () => { answer({ error: null, redirected: true }); });
  });
});
