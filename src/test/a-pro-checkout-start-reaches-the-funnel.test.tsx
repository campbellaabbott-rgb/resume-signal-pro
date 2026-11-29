/**
 * A PRO CHECKOUT START REACHES THE FUNNEL (bug round of 2026-11-19,
 * payments-webhook lane: S14X-152, the button's half; the webhook's half is
 * a-pro-purchase-reaches-the-funnel).
 *
 * WHAT WAS WRONG. Every one-time product's buy button sent the funnel's
 * checkout_started before it left for Stripe; Pro's subscribe() never did,
 * so the owner's funnel showed Pro buyers reaching a purchase from nowhere.
 *
 * NOW. subscribe() sends checkout_started for 'pro' at its price, on the
 * keepalive transport and only with the visitor's analytics consent (the
 * transport decides both), before it sets the page's address to Stripe's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  invoke: vi.fn(),
  posted: [] as Array<Record<string, unknown>>,
  order: [] as string[],
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: (...a: unknown[]) => h.invoke(...a) } } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { email: "member@example.com" }, session: { access_token: "jwt" } }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: () => undefined }) }));
vi.mock("@/lib/track-transport", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  postTrackEvent: (body: Record<string, unknown>) => {
    h.posted.push(body);
    h.order.push(`posted ${String(body.variant)}`);
  },
}));

import { useProSubscription } from "@/hooks/use-pro-subscription";

let navigated: string[] = [];

beforeEach(() => {
  h.invoke.mockReset();
  h.order.length = 0;
  h.posted.length = 0;
  navigated = [];
  localStorage.clear();
  // jsdom cannot leave the page: the redirect is recorded, in order, instead.
  const real = window.location;
  const loc: Record<string, unknown> = {};
  for (const k of ["origin", "protocol", "host", "hostname", "port", "pathname", "search", "hash"] as const) {
    Object.defineProperty(loc, k, { get: () => real[k], enumerable: true });
  }
  Object.defineProperty(loc, "href", {
    get: () => real.href,
    set: (v: string) => { navigated.push(v); h.order.push("left for Stripe"); },
    enumerable: true,
  });
  vi.stubGlobal("location", loc);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Pro's subscribe() tells the funnel a checkout started", () => {
  it("sends checkout_started for 'pro' at its price, before the page leaves for Stripe", async () => {
    h.invoke.mockImplementation(async (fn: string) => {
      if (fn === "check-subscription") return { data: { active: false }, error: null };
      if (fn === "create-subscription-checkout") return { data: { url: "https://checkout.stripe.com/c/pay/cs_live_x" }, error: null };
      return { data: null, error: null };
    });
    const { result } = renderHook(() => useProSubscription());
    await waitFor(() => expect(result.current.pro.loading).toBe(false));
    await act(async () => { await result.current.subscribe("member@example.com"); });

    const started = h.posted.filter((b) => b.testName === "conversion_funnel" && b.variant === "checkout_started");
    expect(started).toHaveLength(1);
    expect(started[0].metadata).toMatchObject({ productId: "pro", price: 45 });
    expect(navigated).toEqual(["https://checkout.stripe.com/c/pay/cs_live_x"]);
    expect(h.order.filter((o) => o === "posted checkout_started" || o === "left for Stripe")).toEqual(["posted checkout_started", "left for Stripe"]);
  });

  it("a checkout that never opened sends no checkout_started", async () => {
    h.invoke.mockImplementation(async (fn: string) => {
      if (fn === "check-subscription") return { data: { active: false }, error: null };
      if (fn === "create-subscription-checkout") return { data: null, error: { message: "Edge Function returned a non-2xx status code" } };
      return { data: null, error: null };
    });
    const { result } = renderHook(() => useProSubscription());
    await waitFor(() => expect(result.current.pro.loading).toBe(false));
    await act(async () => { await result.current.subscribe("member@example.com"); });
    expect(h.posted.filter((b) => b.variant === "checkout_started")).toEqual([]);
    expect(navigated).toEqual([]);
  });

  it("an address already on a plan starts no checkout and sends none", async () => {
    h.invoke.mockImplementation(async (fn: string) => {
      if (fn === "check-subscription") return { data: { active: true, status: "active" }, error: null };
      if (fn === "create-subscription-checkout") return { data: { alreadySubscribed: true, tier: "pro" }, error: null };
      return { data: null, error: null };
    });
    const { result } = renderHook(() => useProSubscription());
    await waitFor(() => expect(result.current.pro.loading).toBe(false));
    await act(async () => { await result.current.subscribe("member@example.com"); });
    expect(h.posted.filter((b) => b.variant === "checkout_started")).toEqual([]);
  });
});
