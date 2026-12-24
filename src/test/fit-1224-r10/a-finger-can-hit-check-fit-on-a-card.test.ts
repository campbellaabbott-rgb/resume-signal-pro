// @vitest-environment node
/**
 * CHECK FIT ROUND 10: A FINGER CAN HIT "CHECK FIT" ON A CARD.
 *
 * Walked 2026-12-24 on a 375px phone: the card's "Check fit" (and the tier
 * that replaces it) measured 24px tall, 12px text. The site gives every button
 * 44px under a coarse pointer, but the card's own `min-h-6` outranks that
 * floor, so on a phone the one control the board is built around was a 24px
 * strip, and a near miss opened the posting instead. Both now carry
 * `coarse:min-h-11`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";

const card = readFileSync(resolve(__dirname, "../../components/jobs/listing/JobCard.tsx"), "utf8");
const classOf = (marker: string) => {
  const at = card.indexOf(marker);
  expect(at, `${marker} is on the card`).toBeGreaterThan(0);
  const tag = card.slice(card.lastIndexOf("<button", at), card.indexOf(">", at) + 1);
  return /className="([^"]+)"/.exec(tag)?.[1] ?? "";
};

it("Check fit is 44px under a finger", () => {
  expect(classOf('data-fit-check=""').split(/\s+/)).toContain("coarse:min-h-11");
});

it("the tier that opens the same panel is too", () => {
  expect(classOf('data-fit-chip=""').split(/\s+/)).toContain("coarse:min-h-11");
});

it("the 44px utility is one Tailwind generates (the coarse variant is registered)", () => {
  const tw = readFileSync(resolve(__dirname, "../../../tailwind.config.ts"), "utf8");
  expect(tw).toMatch(/addVariant\("coarse", "@media \(pointer: coarse\)"\)/);
});
