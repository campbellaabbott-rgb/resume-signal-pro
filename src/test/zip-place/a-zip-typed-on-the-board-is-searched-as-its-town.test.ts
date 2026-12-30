// @vitest-environment node
/**
 * A ZIP TYPED ON THE BOARD IS SEARCHED AS ITS TOWN (free jobs R2, 2026-12-29). A ZIP in /jobs's location box
 * returned 0 because the board reads places by name; src/lib/zip-place maps it to "City, ST" first.
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { locationToSearch, parseZipTable, readZip, setZipTableForTests, zipInLocation } from "@/lib/zip-place";
import { ZIP_NOTICE, zipNotice } from "@/lib/zip-place/strings";
import { PLACES, ZIPS } from "@/lib/zip-place/us-zip-places";

const ROOT = resolve(__dirname, "../../..");
let full: ReturnType<typeof parseZipTable>;
beforeAll(() => { full = parseZipTable(PLACES, ZIPS); });
afterEach(() => setZipTableForTests(full));

describe("the ZIP table", () => {
  it("names the town of well-known ZIPs", () => {
    setZipTableForTests(full);
    const cases: Array<[string, string]> = [
      ["77002", "Houston, TX"], ["77494", "Katy, TX"], ["60601", "Chicago, IL"], ["10001", "New York, NY"],
      ["90012", "Los Angeles, CA"], ["30303", "Atlanta, GA"], ["85004", "Phoenix, AZ"], ["75201", "Dallas, TX"],
      ["19103", "Philadelphia, PA"], ["46204", "Indianapolis, IN"], ["37203", "Nashville, TN"], ["40202", "Louisville, KY"],
      ["02139", "Cambridge, MA"], ["20001", "Washington, DC"], ["96813", "Honolulu, HI"],
    ];
    for (const [zip, place] of cases) expect(readZip(zip)?.search, zip).toBe(place);
  });

  it("holds tens of thousands of ZIPs, each place printed with a 2-letter state and no Census suffix", () => {
    expect(full.zips.size).toBeGreaterThan(28_000);
    for (const p of full.places) {
      expect(p, p).toMatch(/^[^|,]+, [A-Z]{2}$/);
      expect(p, p).not.toMatch(/ (city|town|village|CDP|borough|municipality|\(balance\)),/);
    }
  });

  it("is loaded on demand: no import of the table outside the reader's dynamic import", () => {
    const reader = readFileSync(resolve(ROOT, "src/lib/zip-place/index.ts"), "utf8");
    expect(reader).toMatch(/import\("\.\/us-zip-places"\)/);
    expect(reader).not.toMatch(/^import .*us-zip-places/m);
  });
});

describe("reading the typed location", () => {
  it("a valid ZIP, and ZIP+4, read as the town", () => {
    expect(readZip("77002")).toEqual({ kind: "place", zip: "77002", place: "Houston, TX", search: "Houston, TX" });
    expect(readZip(" 77002-1234 ")?.search).toBe("Houston, TX");
    expect(readZip("770021234")?.search).toBe("Houston, TX");
    expect(locationToSearch("60601", "US")).toBe("Chicago, IL");
  });

  it("a P.O.-box ZIP no area covers reads as its prefix's city, else its state", () => {
    const r = readZip("77001");
    expect(r?.kind).toBe("prefix");
    expect(r?.search).toBe("Houston, TX");
    setZipTableForTests(parseZipTable("HoustonTX", "770:02."));
    expect(readZip("77099")).toMatchObject({ kind: "state", place: "Texas", search: "Texas" });
  });

  it("an unknown ZIP says so and is searched as typed", () => {
    const r = readZip("00000");
    expect(r).toEqual({ kind: "unknown", zip: "00000", search: "00000" });
    expect(zipNotice(r!, "en")).toMatch(/isn't a U\.S\. ZIP code we can place/);
  });

  it("a 5-digit code with another country chosen is that country's own, untouched", () => {
    expect(readZip("10115", "DE")).toBeNull();
    expect(readZip("75008", "FR")).toBeNull();
    expect(readZip("77002", "US,CA")).toBeNull();
    expect(locationToSearch("10115", "DE")).toBe("10115");
    // With no country chosen the same digits are a U.S. ZIP (101 is a Manhattan prefix): the notice says which.
    expect(readZip("10115", "")?.search).toMatch(/, NY$|^New York$/);
  });

  it("a ZIP typed with a town searches the town and leaves the ZIP out", () => {
    expect(readZip("Houston, TX 77002")).toEqual({ kind: "withTown", zip: "77002", place: "Houston, TX", search: "Houston, TX" });
    expect(readZip("Austin TX 78701-1234")?.search).toBe("Austin TX");
    expect(zipInLocation("Unit 12, 77002")).toEqual({ zip: "77002", town: "Unit 12" });
  });

  it("text that is no ZIP is not read: towns, short or long numbers", () => {
    for (const t of ["Houston, TX", "Remote", "7700", "770021", "77002 Houston", ""]) expect(readZip(t), t).toBeNull();
    expect(locationToSearch(" Houston ")).toBe("Houston");
  });

  it("before the table loads, a bare ZIP reads only as its state", () => {
    setZipTableForTests(null);
    expect(readZip("77002")).toMatchObject({ kind: "state", place: "Texas" });
  });
});

describe("the notice", () => {
  it("says the ZIP and the place in every one of the nine languages", () => {
    expect(Object.keys(ZIP_NOTICE).sort()).toEqual(["de", "en", "en-GB", "es", "fr", "hi", "nl", "pt", "tl"]);
    const read = readZip("77002")!;
    expect(zipNotice(read, "en")).toBe("Showing jobs near 77002 · Houston, TX");
    for (const lang of Object.keys(ZIP_NOTICE)) {
      for (const kind of Object.keys(ZIP_NOTICE.en)) {
        const w = ZIP_NOTICE[lang][kind as keyof typeof ZIP_NOTICE.en];
        expect(w, `${lang} ${kind}`).toContain("{zip}");
        if (kind !== "unknown") expect(w, `${lang} ${kind}`).toContain("{place}");
      }
      expect(zipNotice(read, lang), lang).toContain("Houston, TX");
    }
    expect(zipNotice(read, "fr-CA")).toBe(zipNotice(read, "fr"));
    expect(zipNotice(read, "xx")).toBe(zipNotice(read, "en"));
  });
});
