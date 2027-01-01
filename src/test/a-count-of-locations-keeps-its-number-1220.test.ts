// @vitest-environment node
// "51 Locations" (Highmark Health, on the home page) printed as the bare word "Locations" (2026-12-20).
import { describe, expect, it } from "vitest";
import { displayLocation } from "@/lib/listing/location";

describe("a count of places keeps its number", () => {
  it.each(["51 Locations", "2 Locations", "12 sites", "104 Standorte"])("%s", (raw) => {
    expect(displayLocation(raw)).toEqual({ text: raw, raw, reduced: false });
  });
  it("a code before a place is still dropped", () => {
    expect(displayLocation("0427 Royal Oak, MI").text).toBe("Royal Oak, MI");
    expect(displayLocation("51 Royal Oak").text).toBe("Royal Oak");
  });
});
