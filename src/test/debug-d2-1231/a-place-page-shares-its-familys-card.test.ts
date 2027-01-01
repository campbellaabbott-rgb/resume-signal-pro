/**
 * A PLACE PAGE SHARES ITS FAMILY'S CARD (full debug D2, 2026-12-31). Live,
 * /jobs/in/houston-tx, /jobs/entry-level/new-york-ny and /companies/a carried
 * og:image /og-image.png with the alt "live job board and free resume scan":
 * a shared city page previewed as the resume tool.
 */
import { describe, expect, it } from "vitest";
import { shareCardFor, shareCardIdFor } from "../../../scripts/share-cards.mjs";

describe("the share card of a place page", () => {
  it.each([
    ["/jobs/in/houston-tx", "jobs"],
    ["/jobs/in/washington-dc/reston-va", "jobs"],
    ["/jobs/remote/chicago-il", "hub-remote"],
    ["/jobs/entry-level/new-york-ny", "hub-entry-level"],
    ["/jobs/part-time/austin-tx", "hub-part-time"],
    ["/jobs/second-chance/chicago-il", "hub-second-chance"],
    ["/companies/a", "companies"],
    ["/companies/0-9", "companies"],
  ])("%s carries the %s card", (path, id) => {
    expect(shareCardIdFor(path)).toBe(id);
    expect(shareCardFor(path).image).toBe(`https://resumebooster.work/og/${id}.png`);
  });
  it("keeps the default for a page that is not live and for paths no family claims", () => {
    expect(shareCardFor("/jobs/in/houston-tx", { live: false }).image).toBe("https://resumebooster.work/og-image.png");
    expect(shareCardIdFor("/jobs/in")).toBeNull();
    expect(shareCardIdFor("/companies/a/b")).toBeNull();
    expect(shareCardIdFor("/jobs/remote/chicago-il/extra")).toBeNull();
  });
});
