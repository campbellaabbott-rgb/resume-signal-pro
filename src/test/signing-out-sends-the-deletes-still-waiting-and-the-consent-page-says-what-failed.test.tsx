/**
 * TWO ACCOUNT-CORE FIXES OF ROUND 2 (accounts-tools audit 2026-12-29).
 *
 * L2. Signing out inside a tracker delete's 6-second Undo window unmounted the
 * page after the session was gone, so the delete was refused and an error
 * toast followed the person out. SignOutChoice now runs the page's
 * beforeSignOut first (the account page hands it the waiting deletes) and
 * signs out after it, even when it fails.
 *
 * M24. The OAuth consent page's decide() had no catch: a network drop left the
 * person stuck mid-connect with nothing said, a refusal printed the server's
 * English, and an answer with no way back printed "no redirect". Each now has
 * its own sentence, in an alert, and the buttons stay to try again.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";

const { oauthApi, signOut, order } = vi.hoisted(() => ({
  oauthApi: { getAuthorizationDetails: vi.fn(), approveAuthorization: vi.fn(), denyAuthorization: vi.fn() },
  signOut: vi.fn(),
  order: [] as string[],
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    session: { user: { id: "u1", email: "me@example.com" } }, user: { id: "u1", email: "me@example.com" }, loading: false,
    signOut, signOutEverywhere: signOut,
  }),
  safeNextPath: (s: string) => s,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: async () => ({ data: { pass: { state: "none" }, key: { live: false } }, error: null }) },
    auth: { oauth: oauthApi },
    rpc: async () => ({ data: null, error: null }),
    from: () => { const th: Record<string, unknown> = {}; const s = () => th; for (const k of ["select", "eq", "is", "not", "order", "limit"]) th[k] = s; th.maybeSingle = async () => ({ data: null }); th.then = (ok: (v: unknown) => void) => Promise.resolve({ data: null, error: null }).then(ok); return th; },
  },
}));

import { SignOutChoice } from "@/components/auth/SignOutChoice";
import OAuthConsent from "../pages/OAuthConsent";
import oc from "../i18n/shards/oauth-consent/en.json";

afterEach(cleanup);
beforeEach(() => {
  order.length = 0;
  signOut.mockReset();
  signOut.mockImplementation(async () => { order.push("signOut"); });
  localStorage.clear();
});

describe("L2: signing out sends what is waiting first", () => {
  it("runs beforeSignOut to its end, then signs out", async () => {
    let release!: () => void;
    const before = vi.fn(() => new Promise<void>((r) => { release = () => { order.push("deletes sent"); r(); }; }));
    render(<MemoryRouter><SignOutChoice beforeSignOut={before}>Sign out</SignOutChoice></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(before).toHaveBeenCalledTimes(1));
    expect(signOut).not.toHaveBeenCalled();
    await act(async () => { release(); });
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
    expect(order).toEqual(["deletes sent", "signOut"]);
  });

  it("a beforeSignOut that fails never stops the sign-out", async () => {
    render(<MemoryRouter><SignOutChoice beforeSignOut={async () => { throw new Error("refused"); }}>Sign out</SignOutChoice></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
  });

  it("round 2 review: a beforeSignOut that never answers holds the sign-out five seconds at most", async () => {
    vi.useFakeTimers();
    try {
      const before = vi.fn(() => new Promise<void>(() => { /* a stalled network: never settles */ }));
      render(<MemoryRouter><SignOutChoice beforeSignOut={before}>Sign out</SignOutChoice></MemoryRouter>);
      fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
      await act(async () => { await vi.advanceTimersByTimeAsync(4_900); });
      expect(before).toHaveBeenCalledTimes(1);
      expect(signOut).not.toHaveBeenCalled();
      await act(async () => { await vi.advanceTimersByTimeAsync(200); });
      expect(signOut).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("without one it signs out as before", async () => {
    render(<MemoryRouter><SignOutChoice>Sign out</SignOutChoice></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
  });

  it("the account page hands its waiting tracker deletes to the sign-out, and awaits each send", () => {
    const page = readFileSync(resolve(__dirname, "../pages/Account.tsx"), "utf8");
    expect(page).toMatch(/<SignOutChoice beforeSignOut=\{flushPendingDeletes\}/);
    expect(page).toMatch(/Promise\.allSettled\(\[\.\.\.pendingDeletes\.current\.values\(\)\]\.map\(\(send\) => send\(\)\)\)/);
    expect(page).toContain("pendingDeletes.current.set(id, send);");
  });
});

const mount = () => render(
  <HelmetProvider><MemoryRouter initialEntries={["/oauth/consent?authorization_id=auth_1"]}><OAuthConsent /></MemoryRouter></HelmetProvider>,
);
const asked = () => oauthApi.getAuthorizationDetails.mockResolvedValue({
  data: { client: { name: "Claude", uri: "https://claude.ai" }, scope: "email", redirect_uri: "https://claude.ai/api/mcp/auth_callback" }, error: null,
});

describe("M24: a consent decision that fails says so", () => {
  beforeEach(() => {
    oauthApi.getAuthorizationDetails.mockReset();
    oauthApi.approveAuthorization.mockReset();
    oauthApi.denyAuthorization.mockReset();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  it("a network drop: says the answer didn't arrive, and the buttons stay", async () => {
    asked();
    oauthApi.approveAuthorization.mockRejectedValue(new TypeError("Failed to fetch"));
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /Allow/ }));
    expect((await screen.findByTestId("consent-decide-error")).textContent).toBe(oc.oauthConsentPage.decideUnreached);
    expect(screen.getByTestId("consent-decide-error").getAttribute("role")).toBe("alert");
    expect((screen.getByRole("button", { name: /Allow/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("a refusal: says nothing was connected, in words, never the server's English", async () => {
    asked();
    oauthApi.denyAuthorization.mockResolvedValue({ data: null, error: { message: "authorization_id expired" } });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /Deny/ }));
    expect((await screen.findByTestId("consent-decide-error")).textContent).toBe(oc.oauthConsentPage.decideRefused);
    expect(document.body.textContent).not.toContain("authorization_id expired");
  });

  it("an answer with no way back: says to start again, never 'no redirect'", async () => {
    asked();
    oauthApi.approveAuthorization.mockResolvedValue({ data: {}, error: null });
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /Allow/ }));
    expect((await screen.findByTestId("consent-decide-error")).textContent).toBe(oc.oauthConsentPage.decideNoWayBack);
    expect(document.body.textContent).not.toContain("no redirect");
  });

  it("a request that can't be read with no reason says it may have expired, never 'unknown'", async () => {
    oauthApi.getAuthorizationDetails.mockResolvedValue({ data: null, error: null });
    mount();
    expect(await screen.findByText(new RegExp(oc.oauthConsentPage.readNoReason.slice(0, 30)))).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\bunknown\b/);
  });
});
