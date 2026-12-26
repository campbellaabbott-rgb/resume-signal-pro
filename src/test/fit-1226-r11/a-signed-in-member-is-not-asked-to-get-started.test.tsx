/**
 * A SIGNED-IN MEMBER IS NOT ASKED TO GET STARTED (round 11).
 *
 * Seen live, signed in on a desktop: the header showed "Account" and "Get
 * Started" side by side, two calls to action for one person who has already
 * started. Get started and its phone twin Start are for signed-out visitors.
 */
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: async () => ({ data: null, error: null }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
    rpc: async () => ({ data: null, error: null }),
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  },
}));
const auth = vi.hoisted(() => ({ session: null as null | { user: { id: string } } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: auth.session?.user ?? null, session: auth.session }) }));

import { Header } from "@/components/Header";

afterEach(() => { cleanup(); auth.session = null; });
const mount = () => render(<MemoryRouter initialEntries={["/jobs"]}><Header /></MemoryRouter>);

it("signed out: Get started and Start are there, and the account link says Sign in", () => {
  mount();
  expect(document.querySelector("[data-header-cta='desktop']")).not.toBeNull();
  expect(document.querySelector("[data-header-cta='phone']")).not.toBeNull();
  expect(screen.getAllByRole("link", { name: /Sign in/i }).length).toBeGreaterThan(0);
});

it("signed in: Account only, no Get started and no Start", () => {
  auth.session = { user: { id: "u1" } };
  mount();
  expect(document.querySelector("[data-header-cta]")).toBeNull();
  expect(screen.queryByRole("button", { name: /^(Get started|Start)$/i })).toBeNull();
  expect(screen.getAllByRole("link", { name: /Account/i }).length).toBeGreaterThan(0);
});
