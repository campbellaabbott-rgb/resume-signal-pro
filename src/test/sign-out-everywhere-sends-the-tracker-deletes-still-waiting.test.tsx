/**
 * "SIGN OUT EVERYWHERE" SENDS THE TRACKER DELETES STILL WAITING (full debug
 * round D3, 2026-12-31; the rest of accounts-tools L2).
 *
 * WHAT WAS WRONG. Round 2 made the account page's own Sign out send the
 * tracker deletes still inside their 6-second Undo window before the session
 * ends (beforeSignOut). The Security card's "Sign out everywhere" was left
 * out: it ended this session too, so a delete made just before it was sent
 * after the session was gone and refused, and the row came back on the next
 * sign-in.
 *
 * WHAT HOLDS NOW.
 *   - the Security card hands beforeSignOut to its "Sign out everywhere", which
 *     runs it to its end and only then signs out every device;
 *   - the account page gives the Security card the same waiting deletes it
 *     gives its own Sign out.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

const h = vi.hoisted(() => ({ order: [] as string[], signOutEverywhere: vi.fn(), signOut: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: async () => ({ data: null, error: null }) },
    auth: {
      signInWithPassword: async () => ({ data: {}, error: null }),
      updateUser: async () => ({ data: {}, error: null }),
      reauthenticate: async () => ({ data: {}, error: null }),
    },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u-1", email: "member@example.com" },
    session: { access_token: "t" },
    signOut: h.signOut,
    signOutEverywhere: h.signOutEverywhere,
    ensureGuard: async () => ({ state: "done" }),
  }),
}));

import { SecurityCard } from "@/components/account/SecurityCard";

beforeEach(() => {
  h.order.length = 0;
  h.signOut.mockReset();
  h.signOutEverywhere.mockReset();
  h.signOutEverywhere.mockImplementation(async () => { h.order.push("signed out everywhere"); });
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ mailer_autoconfirm: true }), { status: 200 })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Sign out everywhere sends what is waiting first", () => {
  it("runs the page's waiting deletes to their end, then signs out every device", async () => {
    let release!: () => void;
    const before = vi.fn(() => new Promise<void>((r) => { release = () => { h.order.push("deletes sent"); r(); }; }));
    render(<MemoryRouter><SecurityCard proven proof={null} beforeSignOut={before} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "Sign out everywhere" }));
    await waitFor(() => expect(before).toHaveBeenCalledTimes(1));
    expect(h.signOutEverywhere, "every session ended before the waiting deletes were sent").not.toHaveBeenCalled();
    await act(async () => { release(); });
    await waitFor(() => expect(h.signOutEverywhere).toHaveBeenCalledTimes(1));
    expect(h.order).toEqual(["deletes sent", "signed out everywhere"]);
    expect(h.signOut).not.toHaveBeenCalled();
  });

  it("the account page hands the Security card its waiting tracker deletes", () => {
    const page = readFileSync(resolve(__dirname, "../pages/Account.tsx"), "utf8");
    expect(page).toMatch(/<SecurityCard[^>]*beforeSignOut=\{flushPendingDeletes\}/);
  });
});
