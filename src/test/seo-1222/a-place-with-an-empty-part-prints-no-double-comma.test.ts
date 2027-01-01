// @vitest-environment node
/**
 * A PLACE WITH AN EMPTY PART PRINTS NO DOUBLE COMMA (SEO audit 2026-12-22,
 * S22-02; carried from 2026-12-08, S08-17).
 *
 * Served live on 2026-12-22 to a Googlebot user agent:
 * /jobs/posting/smartrecruiters/DeliveryHero/744000166296325 had the <title>
 * "Sales Executive — Delivery Hero, Santiago, , Chile". SmartRecruiters and
 * Workday send a town and a country with an empty region between them, and
 * postingText, which the <title>, the meta description and the bake's board
 * rows all print the place through, kept the empty part.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { postingPageDescription, postingPageTitle, postingText, type PostingRow } from "@/components/jobs/posting-page";

const row = (location: string): PostingRow => ({
  id: "smartrecruiters:DeliveryHero:744000166296325",
  token: "DeliveryHero",
  title: "Sales Executive",
  company: "Delivery Hero",
  location,
  country: "CL",
  postedAt: "2026-12-12",
}) as unknown as PostingRow;

describe("postingText", () => {
  it("drops an empty part between commas", () => {
    expect(postingText("Santiago, , Chile")).toBe("Santiago, Chile");
    expect(postingText("bengaluru, , India")).toBe("bengaluru, India");
    expect(postingText("USA wide,  ,  , United States")).toBe("USA wide, United States");
    expect(postingText(", , India")).toBe("India");
  });

  it("leaves a place and a title with no empty part as they were (positive control)", () => {
    expect(postingText("Boston, MA")).toBe("Boston, MA");
    expect(postingText("Director, Sales  Operations")).toBe("Director, Sales Operations");
    expect(postingText(null)).toBe("");
  });
});

describe("the page's head", () => {
  it("the <title> and the description name the place once, with no double comma", () => {
    const title = postingPageTitle(row("Santiago, , Chile"));
    expect(title).toBe("Sales Executive — Delivery Hero, Santiago, Chile");
    expect(postingPageDescription(row("Santiago, , Chile"))).not.toMatch(/,\s*,/);
  });

  it("the bake prints board rows' places through postingText, so they are cleaned too", () => {
    const src = readFileSync(join(__dirname, "../../../scripts/prerender-seo.mjs"), "utf8");
    expect(src).toMatch(/esc\(D\.postingText\(job\.location\)\)/);
  });
});
