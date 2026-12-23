import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Stripe's Checkout Session takes `discounts` or `allow_promotion_codes`, not
 * both. A ?coupon= link set the first and sent the second as false; leaving it
 * out means the same thing to Stripe and cannot be refused.
 */
describe("a coupon checkout sends Stripe one discount field", () => {
  it("drops allow_promotion_codes in the branch that sets discounts", () => {
    const src = readFileSync(resolve(__dirname, "../../supabase/functions/create-checkout/index.ts"), "utf8");
    const at = src.indexOf("if (promotionCodeId) {");
    expect(at).toBeGreaterThan(-1);
    const branch = src.slice(at, src.indexOf("\n    }", at));
    expect(branch).toContain("sessionParams.discounts = [{ promotion_code: promotionCodeId }]");
    expect(branch).toContain("delete sessionParams.allow_promotion_codes");
    expect(src).not.toMatch(/allow_promotion_codes\s*[:=]\s*false/);
  });
});
