/**
 * THE RECEIPT OPENS IN SAFARI, AND A REFUSAL IS SAID IN THE READER'S WORDS
 * (acct round 2, T8). Each case failed before the fix:
 *  - window.open ran after the await, so Safari and iOS blocked the receipt
 *    tab and nothing was said; the tab now opens in the click itself and is
 *    sent to the receipt, or closed when there is none;
 *  - account-order's English `error` text was shown to every language; its
 *    status and code now pick a translated line.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({
  invoke: null as null | ((...a: unknown[]) => Promise<unknown>),
  errors: [] as string[],
  order: [] as string[],
}));
vi.mock("sonner", () => ({ toast: Object.assign(() => undefined, { error: (m: string) => { h.errors.push(m); }, success: () => undefined }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: (...a: unknown[]) => { h.order.push("invoke"); return h.invoke!(...a); } } },
}));

import { OrdersList, type AccountOrder } from "@/components/account/OrdersList";

const ORDER: AccountOrder = { id: "o1", sessionId: "cs_live_abc", product: "Full Analysis", productType: "full_analysis", date: "2026-12-01T00:00:00Z", status: "ready", amountCents: 500, currency: "usd" };
const refused = (status: number, body: Record<string, unknown>) => ({
  data: null,
  error: Object.assign(new Error("non-2xx"), { context: new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }) }),
});
const flush = async () => { await act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); }); };

let tab: { location: { href: string }; close: ReturnType<typeof vi.fn>; opener: unknown };
let open: ReturnType<typeof vi.fn>;
beforeEach(() => {
  h.errors = []; h.order = [];
  tab = { location: { href: "about:blank" }, close: vi.fn(), opener: {} };
  open = vi.fn(() => { h.order.push("open"); return tab; });
  vi.stubGlobal("open", open);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Receipt", () => {
  it("opens its tab in the click, before the server answers, then sends it to the receipt", async () => {
    let answer: (v: unknown) => void = () => undefined;
    h.invoke = () => new Promise((r) => { answer = r; });
    render(<OrdersList orders={[ORDER]} />);
    fireEvent.click(screen.getByRole("button", { name: "Receipt" }));
    expect(h.order).toEqual(["open", "invoke"]);
    expect(tab.opener).toBeNull();
    answer({ data: { url: "https://pay.stripe.com/receipts/x" }, error: null });
    await flush();
    expect(tab.location.href).toBe("https://pay.stripe.com/receipts/x");
    expect(tab.close).not.toHaveBeenCalled();
  });

  it("closes the blank tab and says why when there is no receipt yet", async () => {
    h.invoke = async () => refused(404, { error: "Stripe holds no receipt for this order yet." });
    render(<OrdersList orders={[ORDER]} />);
    fireEvent.click(screen.getByRole("button", { name: "Receipt" }));
    await flush();
    expect(tab.close).toHaveBeenCalled();
    expect(h.errors).toEqual(["There is no receipt for this order yet. Try again later."]);
  });
});

describe("a refusal is said through the translator, never the server's English", () => {
  it.each([
    [429, { error: "SERVER ENGLISH", code: "rate_limited" }, "receipt", /Too many receipt requests/],
    [429, { error: "SERVER ENGLISH", code: "daily_limit" }, "mail_again", /emailed three times today/],
    [409, { error: "SERVER ENGLISH", code: "no_saved_copy" }, "mail_again", /no saved copy/],
    [404, { error: "SERVER ENGLISH" }, "mail_again", /couldn't find that order/],
    [503, { error: "SERVER ENGLISH" }, "mail_again", /Try again in a minute/],
  ])("%s %j on %s", async (status, body, action, said) => {
    h.invoke = async () => refused(status as number, body as Record<string, unknown>);
    render(<OrdersList orders={[ORDER]} />);
    fireEvent.click(screen.getByRole("button", { name: action === "receipt" ? "Receipt" : "Email it again" }));
    await flush();
    expect(h.errors).toHaveLength(1);
    expect(h.errors[0]).toMatch(said as RegExp);
    expect(h.errors[0]).not.toMatch(/SERVER ENGLISH/);
  });

  it("a network failure is said, not left unhandled", async () => {
    h.invoke = async () => { throw new Error("offline"); };
    render(<OrdersList orders={[ORDER]} />);
    fireEvent.click(screen.getByRole("button", { name: "Email it again" }));
    await flush();
    expect(h.errors).toEqual(["That didn't work. Try again in a minute."]);
  });
});
