/**
 * Full debug D10 (frontend, 2027-01-01): what the page sweep found on three
 * screens, with each screen mounted for real (Supabase faked).
 *
 * - /payment-failed had no h1: its title was a CardTitle, which is an h3.
 * - /affiliates, signed out, had no h1 either, and its card was typed in
 *   English in every language: "Affiliate Login", "Join Our Affiliate
 *   Program", "Sign in to access your affiliate dashboard", "Sign In",
 *   "Create Account" and the two switch lines.
 * - The toast region was named by sonner's default, "Notifications", in
 *   English in all nine languages (a screen reader announces it on every page).
 * - /fix-plan/confirm printed its heading in the reader's language but its
 *   tab title ("Fix-plan emails | Resume Booster") in English in every one.
 * - /trust's before-and-after box was headed by an h5 under an h2.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import i18n from "@/i18n";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    channel: vi.fn(),
    rpc: async () => ({ data: null, error: null }),
    functions: { invoke: async () => ({ data: null, error: null }) },
  },
}));
vi.mock("@/hooks/use-product-checkout", async (orig) => ({
  ...(await orig<typeof import("@/hooks/use-product-checkout")>()),
  useProductCheckout: () => ({ purchaseProduct: async () => null, isLoading: false, currentProduct: null }),
}));

import PaymentFailed from "../../pages/PaymentFailed";
import Affiliates from "../../pages/Affiliates";
import { Toaster } from "@/components/ui/sonner";
import FixPlanConfirm from "../../pages/FixPlanConfirm";
import { ResumeBeforeAfter } from "@/components/ResumeBeforeAfter";

class NoResize { observe() {} unobserve() {} disconnect() {} }
const h1s = () => [...document.querySelectorAll("h1")].map((h) => h.textContent?.trim());
const german = async () => {
  await i18n.changeLanguage("de");
  await waitFor(() => expect(i18n.hasResourceBundle("de", "translation")).toBe(true));
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= NoResize;
});
afterEach(async () => {
  cleanup();
  await i18n.changeLanguage("en");
});

describe("/payment-failed", () => {
  it("has exactly one h1, and it is the page's title", async () => {
    await act(async () => { render(<MemoryRouter initialEntries={["/payment-failed"]}><PaymentFailed /></MemoryRouter>); });
    expect(h1s()).toEqual([i18n.t("paymentFailed.title")]);
  });
});

describe("/affiliates, signed out", () => {
  const mount = async () => {
    window.history.replaceState(null, "", "/affiliates");
    await act(async () => { render(<MemoryRouter><Affiliates /></MemoryRouter>); });
  };
  it("has exactly one h1: the sign-in card's title", async () => {
    await mount();
    expect(h1s()).toEqual(["Affiliate Login"]);
  });
  it("the new-password card a #reset= link opens has exactly one h1 too (review L2)", async () => {
    window.history.replaceState(null, "", `/affiliates#reset=${"a".repeat(64)}`);
    await act(async () => { render(<MemoryRouter><Affiliates /></MemoryRouter>); });
    await screen.findByRole("button", { name: "Save the new password" });
    expect(h1s()).toEqual([i18n.t("affiliateProgram.auth.newPasswordTitle")]);
  });
  it("speaks German to a German reader, in both modes, with no English left", async () => {
    await german();
    await mount();
    expect(h1s()).toEqual(["Partner-Anmeldung"]);
    expect(document.body.textContent).toContain("Melden Sie sich an, um Ihr Partner-Dashboard zu öffnen");
    expect(screen.getByRole("button", { name: "Anmelden" })).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Noch kein Konto? Registrieren" })); });
    expect(h1s()).toEqual(["Werden Sie Teil unseres Partnerprogramms"]);
    expect(screen.getByRole("button", { name: "Konto erstellen" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Schon ein Konto? Anmelden" })).toBeTruthy();
    const text = document.body.textContent ?? "";
    for (const english of ["Affiliate Login", "Join Our Affiliate Program", "Sign in to access", "Sign In", "Create Account", "Don't have an account", "Already have an account"]) {
      expect(text, english).not.toContain(english);
    }
  });
});

describe("the toast region", () => {
  const region = () => document.querySelector("section[aria-label]")?.getAttribute("aria-label") ?? "";
  it("is named in English for an English reader", async () => {
    await act(async () => { render(<Toaster />); });
    expect(region().startsWith("Notifications")).toBe(true);
  });
  it("is named in the reader's language, not sonner's English default", async () => {
    await german();
    await act(async () => { render(<Toaster />); });
    expect(region().startsWith("Benachrichtigungen"), region()).toBe(true);
  });
});

describe("/fix-plan/confirm", () => {
  it("names its tab in the reader's language, as its heading does", async () => {
    await german();
    await act(async () => { render(<HelmetProvider><MemoryRouter initialEntries={["/fix-plan/confirm"]}><FixPlanConfirm /></MemoryRouter></HelmetProvider>); });
    const heading = i18n.t("mailPrefs.fixPlanWithdrawnTitle");
    expect(heading).not.toBe("Fix-plan emails");
    expect(h1s()).toEqual([heading]);
    await waitFor(() => expect(document.title).toBe(`${heading} | Resume Booster`));
  });
});

describe("the before-and-after box on /trust", () => {
  it("is headed one level under the page's h2, not three", async () => {
    await act(async () => { render(<ResumeBeforeAfter />); });
    expect(document.querySelector("h5")).toBeNull();
    expect(document.querySelector("h3")?.textContent).toBe(i18n.t("resumeBeforeAfter.title"));
  });
});
