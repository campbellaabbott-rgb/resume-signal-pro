// @vitest-environment node
/**
 * A PLACE THAT NAMES ITS COUNTRY IS FILED UNDER IT (result-quality round, 2026-12-08).
 *
 * Read live on 2026-12-08: "NYC Office", "SF Office", "Yarraville", "KAZ - Almaty - Almaty", "Metro Manila, PH"
 * and "Saipan" were served with no country, so a search filtered to the US, Australia, Kazakhstan, the
 * Philippines or the Northern Mariana Islands never found them.
 *
 * The corpus is every distinct place on 131 live pages, 3,870 of them (fixtures/result-quality-2026-12-08.json,
 * columns source, location, stored, before, after). Measured: the change fills 67 rows' country and changes
 * none that detectCountry already read. Of the fills, 35 agree with the country the vendor's own structured
 * field stored, 30 had none stored, and 2 are USAJOBS posts in Saipan, which the federal reader still files
 * in the US (its territory rule runs first). This file pins every one of the 3,870.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { COUNTRY_MAP_VERSION, detectCountry, normalizeUsajobs } from "../../supabase/functions/job-board/normalize";

const FIXTURE = JSON.parse(readFileSync(resolve(__dirname, "fixtures/result-quality-2026-12-08.json"), "utf8")) as {
  places: { columns: string[]; rows: Array<[string, string, string | null, string | null, string | null]> };
};
const PLACES = FIXTURE.places.rows;

describe("the places served with no country on 2026-12-08", () => {
  it.each([
    ["NYC Office", "US"],
    ["SF Office", "US"],
    ["San Francisco (HQ)", "US"],
    ["HQ: San Francisco", "US"],
    ["Berlin office", "DE"],
    ["Yarraville", "AU"],
    ["KAZ - Almaty - Almaty", "KZ"],
    ["AUS - Melbourne - Remote", "AU"],
    ["IND-Hyderabad-GCC", "IN"],
    ["TWN - Taipei - Taipei City", "TW"],
    ["Metro Manila, PH", "PH"],
    ["Manila (One Ayala Tower 2)", "PH"],
    ["Saipan", "MP"],
    ["Saipan, Northern Marianas", "MP"],
  ])("%s is filed in %s", (place, country) => {
    expect(detectCountry(place)).toBe(country);
  });

  it("a federal post in Saipan stays in the US, as every US territory does on USAJOBS", () => {
    const it = {
      MatchedObjectId: "1",
      MatchedObjectDescriptor: {
        PositionID: "X-1", PositionTitle: "Park Ranger",
        PositionURI: "https://www.usajobs.gov/GetJob/ViewDetails/1",
        ApplyURI: ["https://www.usajobs.gov/GetJob/ViewDetails/1"],
        PositionLocationDisplay: "Saipan, Mariana Island, Northern Mariana Islands",
        PositionLocation: [{ LocationName: "Saipan, Mariana Island, Northern Mariana Islands", CountryCode: "Northern Mariana Islands" }],
        OrganizationName: "National Park Service", PublicationStartDate: "2026-12-01T00:00:00Z",
      },
    };
    expect((normalizeUsajobs([it as never], "USAJOBS", "usajobs")[0] as { country: string | null }).country).toBe("US");
  });
});

describe("every live place in the corpus", () => {
  it("holds at least 300 places and reads each as measured", () => {
    expect(PLACES.length).toBeGreaterThanOrEqual(300);
    const wrong = PLACES.filter(([, loc, , , after]) => detectCountry(loc) !== after);
    expect(wrong).toEqual([]);
  });

  it("changes no country detectCountry read before; it only fills ones it could not", () => {
    const changed = PLACES.filter(([, , , before, after]) => before !== null && before !== after);
    expect(changed).toEqual([]);
    expect(PLACES.filter(([, , , before, after]) => before === null && after !== null).length).toBe(46);
  });

  it("never files a place against the country its employer's own system stored, outside USAJOBS's territory rule", () => {
    const against = PLACES.filter(([src, , stored, before, after]) => before === null && after !== null && stored !== null && stored !== after && src !== "usajobs");
    expect(against).toEqual([]);
  });

  it("re-derives stored rows: the country map moved to 14", () => {
    expect(COUNTRY_MAP_VERSION).toBe(14);
  });
});
