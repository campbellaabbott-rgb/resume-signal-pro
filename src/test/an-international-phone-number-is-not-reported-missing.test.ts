// @vitest-environment node
/**
 * AN INTERNATIONAL PHONE NUMBER IS NOT REPORTED MISSING (bug audit NB-8).
 *
 * The primary's contact check, its rule-based report and the backup scan
 * each read a phone number with a North American pattern, so "+44 7700
 * 900123" or "06 12 34 56 78" was "not detected", and the model was told to
 * flag the missing phone. One matcher now serves every reader
 * (resume-structure.ts hasPhoneNumber), and outside the US the model is not
 * told to flag a phone the matcher did not find.
 *
 * SCAN-06 (sweep 2026-11-18): a national number written with no "+" and no
 * leading 0 was still "not detected": Spain's "612 345 678", Brazil's "(11)
 * 98765-4321", Mexico's "55 1234 5678", India's "98765 43210". It is read
 * after a phone label, or in the header lines when it is written in groups,
 * and never when it is a date, an amount or an ID. The parse simulator
 * (src/lib/ats-parse-simulator.ts) carries the same rule, so the report's
 * parse check and the scan agree on every number. Corpus-first: on the
 * public cases in fixtures/phone-and-heading-corpus-2026-11-21.json no case
 * origin/main's rule read correctly is read worse.
 *
 * A number word with no phone word before it ("Office No.:", "Home No:",
 * "Nr.:", "Número:", "N° :") does not make a 0 or 00 number an ID: the
 * scanners on origin/main read "Office No.: 020 7946 0958" as a phone, and
 * every reader still does. An ID word before the number word ("Student No.",
 * "Passport No.") still makes the number an ID, and a ZIP+4 that opens with 0
 * is one only after its state, since "04523-1234" is also a German number.
 *
 * An ID word with only a separator after it does not make a 0 or 00 number
 * an ID either: driver and security CVs write the licence they hold beside
 * their number ("HGV Class 1 Licence | 07700 900123"), and main's scanners
 * read that number as a phone. With a colon, a "#" or a number word after
 * it ("Licence No.:", "Passport:") the ID word still names the ID's number.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EdgeHandler } from "./helpers/edge-harness";
import { loadScanners, resetWorld, scanPrimary, world } from "./helpers/free-scan-world";
import { hasPhoneNumber } from "../../supabase/functions/free-keyword-scan/resume-structure";
import { hasPhoneNumber as streamHasPhoneNumber } from "../../supabase/functions/free-keyword-scan-stream/resume-structure";
import { hasPhoneNumber as simulatorHasPhoneNumber, simulateAtsParse } from "@/lib/ats-parse-simulator";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 240_000 });

const PHONES: Array<[string, boolean]> = [
  ["(555) 123-4567", true],
  ["+1 415 555 0134", true],
  ["+44 7700 900123", true],
  ["+49 (0)30 1234567", true],
  ["+33 6 12 34 56 78", true],
  ["+63 917 123 4567", true],
  ["+91 98765 43210", true],
  ["0044 20 7946 0958", true],
  ["07700 900123", true],
  ["06 12 34 56 78", true],
  ["030 1234567", true],
  ["Tel: 0612345678", true],
  // Dates and short numbers are not phone numbers.
  ["01.2019 - 2021", false],
  ["05/2019 - 08/2022", false],
  ["2019 - 2022", false],
  ["+1 2", false],
  ["Grew revenue 40% in 2023", false],
];

describe("one phone matcher for every reader", () => {
  it.each(PHONES)("%s -> %s, in both copies", (text, want) => {
    expect(hasPhoneNumber(text)).toBe(want);
    expect(streamHasPhoneNumber(text)).toBe(want);
  });
});

// The parse simulator's contact check: true when it found a phone number.
const simulatorReadsAPhone = (text: string) =>
  ["contactBoth", "contactBothLinkedIn", "contactPhoneOnly"].includes(simulateAtsParse(text).checks.find((c) => c.id === "contact")!.detailKey);
const everyReader = (text: string) => ({
  server: hasPhoneNumber(text),
  stream: streamHasPhoneNumber(text),
  simulator: simulatorHasPhoneNumber(text),
  simulatorCheck: simulatorReadsAPhone(text),
});
const all = (v: boolean) => ({ server: v, stream: v, simulator: v, simulatorCheck: v });

// National numbers with no "+" and no leading 0 (SCAN-06).
const NATIONAL = ["612 345 678", "612 34 56 78", "912 345 678", "(11) 98765-4321", "11 98765-4321", "55 1234 5678", "98765 43210"];
// Dates, IDs, an address, an amount and a code that are not numbers to dial.
const NOT_PHONES = [
  "2019-06 - 2021", "12 2019 - 2021", "06 2019 - 2021", "CPF: 123.456.789-09", "RG: 12.345.678-9", "SSS No.: 34-1234567-8",
  "TIN: 123-456-789", "BSN: 123456789", "Student no. 012345678", "Columbus, OH 43215-1234", "Budget of 150.000.000 VND",
  "ORCID 0000-0002-1825-0097",
];

describe("a national number with no plus and no leading 0 is a phone number to every reader", () => {
  it.each(NATIONAL)("%s is read by both scanners and the parse simulator", (text) => {
    expect(everyReader(text)).toEqual(all(true));
  });

  it.each(["Móvil: 612345678", "Celular: (11) 98765-4321", "Cel. 55 1234 5678", "Mobile No.: 98765 43210"])("%s, after a label, is read by every reader", (text) => {
    expect(everyReader(text)).toEqual(all(true));
  });

  it.each(NOT_PHONES)("%s is not a phone number to any reader", (text) => {
    expect(everyReader(text)).toEqual(all(false));
  });

  it("a national number deep in a CV with no label is not guessed at", () => {
    const body = Array.from({ length: 12 }, (_, i) => `- Shipped release ${i + 1} on time`).join("\n");
    expect(everyReader(`Ana García\nana.garcia@example.com\n${body}\nOrder book 612 345 678`)).toEqual(all(false));
    expect(everyReader(`Ana García\nana.garcia@example.com\n${body}\nTeléfono: 612 345 678`)).toEqual(all(true));
  });
});

// The scanners on origin/main read each of these as a phone; the number word
// before it names no phone and no ID.
const UNDER_A_BARE_NUMBER_WORD = [
  "Sam Hart\nsam@example.co.uk\nOffice No.: 020 7946 0958",
  "Sam Hart\nsam@example.co.uk\nHome No: 01632 960123",
  "Sam Hart\nsam@example.co.uk\nWork No.: 07700 900123",
  "Sam Hart\nsam@example.co.uk\nDaytime No.: 01632 960123",
  "Priya Sharma\npriya@example.in\nLandline No.: 022 2345 6789",
  "Ravi\nravi@example.in\nRes. No.: 022 2345 6789",
  "Ana\nana@example.com\nEmergency No.: 0412 345 678",
  "Ana\nana@example.com\nNúmero: 0412 345 678",
  "Ana\nana@example.com\nNumber: 0412 345 678",
  "Max Mustermann\nmax.mustermann@example.de\nTel.-Nr.: 030 12 34 56 78",
  "Camille Martin\ncamille.martin@example.fr\nN° : 01 99 00 12 34",
  "Sam Hart\nsam@example.co.uk\nNo.: 0044 20 7946 0958",
  "Max Mustermann | max.mustermann@example.de | 04523-1234 | Eutin",
];
// The scanners on origin/main read each of these as a phone too; each is an ID or a ZIP code.
const AN_ID_WORD_FIRST = ["Student No.: 012345678", "Roll No.: 012345678", "Passport No.: 012345678", "Social Security Number: 012345678", "Cambridge, MA 02139-4307"];

describe("a number word that names no phone does not make a 0 number an ID", () => {
  it.each(UNDER_A_BARE_NUMBER_WORD)("%j is a phone number to every reader, as main's scanners read it", (text) => {
    expect(everyReader(text)).toEqual(all(true));
  });

  it.each(AN_ID_WORD_FIRST)("%j, an ID or a ZIP code, is not a phone number to any reader", (text) => {
    expect(everyReader(text)).toEqual(all(false));
  });
});

// Driver and security CVs put the licence they hold in the header, beside the
// number or on the line above it. The scanners on origin/main read each of
// these as a phone: an ID word with only a separator after it names what the
// person holds, not whose number follows.
const BESIDE_A_LICENCE_HELD = [
  "Sam Hart\nHGV Class 1 Licence | 07700 900123",
  "Sam Hart\nSIA Licence | 07700 900123 | sam@example.co.uk",
  "Sam Hart\nLeeds | Full UK driving licence | 07700 900123 | sam@example.co.uk",
  "Sam Hart\nsam@example.co.uk\nFull clean driving licence\n07700 900123",
  "Ana Silva\nana@example.com\nDriver Licence | 0412 345 678",
  "Priya\npriya@example.in\nPassport | 022 2345 6789",
  "Sam Hart\nsam@example.co.uk\nLinkedIn account | 07700 900123",
  "Jamie Ward | London | ADR licence | 0044 7700 900123",
];
// With a colon, a "#" or a number word after it, the ID word names the number.
const AN_ID_WORD_AND_ITS_MARK = ["Licence No.: 012345678", "Passport: 012345678", "Driving Licence #: 012345678", "Bank account no. 012345678", "Passeport n° 012345678"];

describe("an ID word with only a separator after it does not make a 0 number an ID", () => {
  it.each(BESIDE_A_LICENCE_HELD)("%j is a phone number to every reader, as main's scanners read it", (text) => {
    expect(everyReader(text)).toEqual(all(true));
  });

  it.each(AN_ID_WORD_AND_ITS_MARK)("%j, an ID's own number, is not a phone number to any reader", (text) => {
    expect(everyReader(text)).toEqual(all(false));
  });
});

type PhoneCase = { id: string; text: string; phone: boolean; mainServer: boolean; mainSimulator: boolean };
const CORPUS = (JSON.parse(readFileSync(resolve(__dirname, "fixtures/phone-and-heading-corpus-2026-11-21.json"), "utf8")) as { phone: PhoneCase[] }).phone;

describe("the corpus: public numbers, read no worse than main read them", () => {
  it("holds at least 300 numbers and texts that are not numbers", () => {
    expect(CORPUS.length).toBeGreaterThanOrEqual(300);
    expect(CORPUS.filter((c) => !c.phone).length).toBeGreaterThanOrEqual(100);
  });

  it("the scanners and the parse simulator agree on every case", () => {
    const apart = CORPUS.filter((c) => new Set(Object.values(everyReader(c.text))).size !== 1).map((c) => c.id);
    expect(apart).toEqual([]);
  });

  it("every case main's server rule or main's simulator read correctly is read correctly, and more are read", () => {
    const worse = CORPUS.filter((c) => (c.mainServer === c.phone || c.mainSimulator === c.phone) && hasPhoneNumber(c.text) !== c.phone).map((c) => c.id);
    expect(worse).toEqual([]);
    const right = CORPUS.filter((c) => hasPhoneNumber(c.text) === c.phone).length;
    expect(right).toBeGreaterThan(CORPUS.filter((c) => c.mainServer === c.phone).length);
  });
});

describe("the primary tells the model about a missing phone only where it can read every format", () => {
  let primary: EdgeHandler;
  const spies: Array<ReturnType<typeof vi.spyOn>> = [];
  beforeAll(async () => { ({ primary } = await loadScanners(["primary"])); }, 240_000);
  beforeEach(() => {
    resetWorld();
    for (const m of ["log", "warn", "error", "info"] as const) spies.push(vi.spyOn(console, m).mockImplementation(() => {}));
  });
  afterEach(() => { while (spies.length) spies.pop()!.mockRestore(); });

  const cv = (contact: string) => [
    contact,
    "SUMMARY",
    "Retail store manager with nine years in grocery and convenience retail, running teams of up to forty.",
    "EXPERIENCE",
    "Store Manager, Northside Grocers, Jan 2020 - Present",
    "- Grew weekly sales by 12% through range changes and better staffing",
    "- Cut stock loss by a third with daily counts on high-risk lines",
    "EDUCATION",
    "BA Business, University of Leeds, 2015",
    "SKILLS",
    "Team leadership, rota planning, stock control, merchandising",
  ].join("\n");
  const prompts = () => world.fetched.filter((f) => f.url.includes("ai.gateway.lovable.dev")).map((f) => f.body).join("\n");

  it("a UK number is a phone number: the model is not told it is missing", async () => {
    await scanPrimary(primary, { resumeText: cv("Sam Hart | sam.hart@example.co.uk | +44 7700 900123 | Leeds"), targetCountry: "GB" });
    expect(prompts()).not.toContain("phone number — not detected");
  });

  it("outside the US, a phone the matcher did not find is not flagged either", async () => {
    await scanPrimary(primary, { resumeText: cv("Sam Hart | sam.hart@example.co.uk | Leeds"), targetCountry: "GB" });
    expect(prompts()).not.toContain("phone number — not detected");
  });

  it("control: a US CV with no phone is still flagged", async () => {
    await scanPrimary(primary, { resumeText: cv("Sam Hart | sam.hart@example.com | Columbus, OH"), targetCountry: "US" });
    expect(prompts()).toContain("phone number — not detected");
  });
});
