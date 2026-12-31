/**
 * A POSTING TITLE LONGER THAN THE WHOLE SNIPPET (2026-12-31). The built-output
 * guard (get-found-r4-served-heads) failed main's CI on a live Target seasonal
 * posting whose title lists eleven roles: the title alone was over the
 * 160-character description budget, so the bake's clamp ended the meta
 * description with "…". The description now ends inside the budget at the
 * last whole item of the title's own list ("…, and more."), or else at the
 * last whole word, and never with an ellipsis.
 */
import { describe, expect, it } from "vitest";
import { postingPageDescription, type PostingRow } from "@/components/jobs/posting-page";

const row = (over: Partial<PostingRow> = {}): PostingRow => ({
  id: "workday:acme~wd3~Careers:JR1",
  title: "Customer Service Specialist",
  company: "Acme Health",
  location: "Leeds",
  country: "GB",
  workMode: null,
  postedAt: "2026-12-28T00:00:00+00:00",
  missingSince: null,
  applyUrl: "https://acme.example/jobs/JR1",
  token: "acme~wd3~Careers",
  ...over,
});

const LIST = "Seasonal: Guest Advocate (Cashier), General Merchandise, Fulfillment, Food & Beverage, Front of Store Attendant (Cart Attendant), Style, Inbound (Stocking), Beauty, Home, Electronics, Toys";

describe("a title over the description budget", () => {
  it("ends at the last whole list item that fits, says 'and more', and never trails off", () => {
    const d = postingPageDescription(row({ title: LIST }));
    const served = d.replace(/&/g, "&amp;").length;
    expect(served).toBeLessThanOrEqual(160);
    expect(d).not.toMatch(/…$|\.\.\.$/);
    expect(d).toMatch(/, and more\.$/);
    expect(LIST.startsWith(d.replace(/, and more\.$/, ""))).toBe(true);
  });

  it("with no list to end on, ends at a whole word", () => {
    const words = Array.from({ length: 40 }, (_, i) => `Word${i}`).join(" ");
    const d = postingPageDescription(row({ title: words }));
    expect(d.length).toBeLessThanOrEqual(160);
    expect(d).not.toMatch(/…$/);
    expect(d).toMatch(/Word\d+\.$/);
    expect(words.startsWith(d.slice(0, -1))).toBe(true);
  });

  it("leaves an ordinary title's description as it was", () => {
    const d = postingPageDescription(row());
    expect(d.startsWith("Customer Service Specialist at Acme Health, Leeds.")).toBe(true);
    expect(d).not.toMatch(/and more/);
  });
});
