/**
 * BACK FROM A CLOSED PRO CHECKOUT, /pricing SAYS NOTHING WAS CHARGED (full
 * debug D4, the round's UI pass).
 *
 * create-subscription-checkout's cancel_url is /pricing?pro=cancelled. The
 * page ignored the flag: a buyer who backed out of Stripe landed on the top
 * of the pricing page with no word on whether they had paid or started a
 * plan. The one-off checkout's cancel page has said "nothing was charged"
 * since L3-15. Now /pricing does the same for Pro, as a polite status with a
 * link back to the Pro card, and dismissing it drops the flag from the
 * address (a reload or a shared link does not show it again).
 *
 * Before the fix there is no such note to find, so every case here fails.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { MOUNT_TEST_BUDGET } from "../helpers/mount-budget";
import { codeOf } from "../helpers/strip-comments";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: async () => ({ data: null, error: null }) },
    rpc: async () => ({ data: null, error: null }),
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, session: null }) }));
vi.mock("@/hooks/use-pro-subscription", () => ({
  PRO_CONFIRM_INTERVAL_MS: 3000,
  useProSubscription: () => ({ pro: { active: false, status: null, currentPeriodEnd: null, loading: false }, subscribe: vi.fn(), manage: vi.fn(), actionLoading: false, knownEmail: "", refresh: vi.fn(), justSubscribed: false, notConfirmedYet: false }),
}));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/seo/SEO", () => ({ SEO: () => null }));

import PricingPage from "../../pages/pricing/PricingPage";
import { PRO_CHECKOUT_CLOSED } from "@/components/pricing/CheckoutClosedNote";

vi.setConfig(MOUNT_TEST_BUDGET);
afterEach(() => cleanup());

const ROOT = resolve(__dirname, "../../..");
const LANGS = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"] as const;

let where = "";
function Where() {
  const l = useLocation();
  where = `${l.pathname}${l.search}${l.hash}`;
  return null;
}
const mount = (at: string) =>
  render(
    <HelmetProvider>
      <MemoryRouter initialEntries={[at]}>
        <PricingPage />
        <Where />
      </MemoryRouter>
    </HelmetProvider>,
  );

describe("/pricing after a closed Pro checkout", () => {
  it("the Pro checkout sends a buyer who backs out to the flag this page reads", () => {
    const fn = codeOf(readFileSync(resolve(ROOT, "supabase/functions/create-subscription-checkout/index.ts"), "utf8"));
    const m = /cancel_url:\s*`\$\{origin\}\/pricing\?pro=([a-z]+)`/.exec(fn);
    expect(m, "create-subscription-checkout's cancel_url moved: re-anchor this guard").not.toBeNull();
    expect(m![1]).toBe(PRO_CHECKOUT_CLOSED);
  });

  it("says nothing was charged and no plan was started, as a status, with a link to the Pro card", async () => {
    mount("/pricing?pro=cancelled");
    const note = await screen.findByTestId("pro-checkout-closed");
    expect(note.getAttribute("role")).toBe("status");
    expect(note.textContent).toContain("You closed the Pro checkout.");
    expect(note.textContent).toContain("Nothing was charged and no plan was started.");
    expect(note.querySelector("a")?.getAttribute("href")).toBe("#pro");
    expect(document.getElementById("pro"), "the link's target is the Pro card").not.toBeNull();
  });

  it("dismissing it drops the flag and keeps the rest of the address", async () => {
    mount("/pricing?pro=cancelled&ref=abc#faq");
    fireEvent.click(await screen.findByRole("button", { name: "Dismiss this note" }));
    expect(screen.queryByTestId("pro-checkout-closed")).toBeNull();
    expect(where).toBe("/pricing?ref=abc#faq");
    expect(document.activeElement?.id, "focus moves to the main region, not <body>").toBe("main-content");
  });

  it("is not shown on a plain visit, or for any other value of the flag", async () => {
    mount("/pricing");
    await screen.findByTestId("plan-cards");
    expect(screen.queryByTestId("pro-checkout-closed")).toBeNull();
    cleanup();
    mount("/pricing?pro=success");
    await screen.findByTestId("plan-cards");
    expect(screen.queryByTestId("pro-checkout-closed")).toBeNull();
  });

  it("every interface language carries the note's four strings", () => {
    for (const lng of LANGS) {
      const shard = JSON.parse(readFileSync(resolve(ROOT, `src/i18n/shards/pricing/${lng}.json`), "utf8"));
      const c = shard.pricingPlans?.checkoutClosed ?? {};
      for (const k of ["title", "body", "toPro", "dismiss"]) {
        expect(typeof c[k] === "string" && c[k].trim().length > 0, `${lng}: pricingPlans.checkoutClosed.${k}`).toBe(true);
      }
      if (lng !== "en" && lng !== "en-GB") expect(c.body, `${lng} is translated`).not.toBe("Nothing was charged and no plan was started.");
    }
  });
});
