// @vitest-environment jsdom
/**
 * CHECK FIT ROUND 8: ONE NAME FOR ONE BUTTON.
 *
 * The card said "Check fit"; the job pane, the phone sheet and the posting
 * page said "Check my fit, free" for the same press. Two names make a reader
 * wonder whether they are two things. Now every surface says the card's words,
 * in all nine locales.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { PostingActions } from "@/components/jobs/listing/PostingActions";

afterEach(cleanup);
const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];

it("the posting's action row says Check fit, as the card does", () => {
  render(<PostingActions employer="Acme" applyUrl="https://boards.greenhouse.io/acme/jobs/1" onCheckFit={() => {}} />);
  expect(screen.getByRole("button", { name: "Check fit" })).toBeTruthy();
  expect(screen.queryByText(/Check my fit/)).toBeNull();
});

it("in every locale the action's label is the card's label", () => {
  for (const l of LOCALES) {
    const d = JSON.parse(readFileSync(resolve(__dirname, `../../i18n/shards/listing/${l}.json`), "utf8"));
    expect(d.listing.actions.checkFit, l).toBe(d.listing.card.checkFit);
  }
});
