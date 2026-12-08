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
 * SCAN-03 (sweep 2026-11-18): the parse simulator the free report and the
 * paid ATS Defense report show (src/lib/ats-parse-simulator.ts, and
 * generate-ats-defense's copy of it) read a phone with a North American
 * pattern of its own, so one report could find "07700 900123" in the scan's
 * contact card and call it missing in the simulator's. The simulator now
 * carries the scanners' hasPhoneNumber block byte for byte, and every reader
 * reads every number one way. On the public cases in
 * fixtures/phone-and-heading-corpus-2026-11-21.json each reader reads exactly
 * what origin/main's scanners read (the corpus's mainServer): the rule the
 * live scanners serve, so the two cards of one report never disagree.
 *
 * SCAN-06 (a national number with no "+" and no leading 0, such as Spain's
 * "612 345 678") changes the scanners' own rule, and the scanners' build
 * stamps sit in lane free-scan-engine's index.ts files, so it ships with
 * that lane's two FN_BUILD bumps and not here: in this ship both
 * resume-structure.ts copies are origin/main's, and the scanners keep the
 * build they serve.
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

/** The phone block: from its "Phone numbers" banner to the end of hasPhoneNumber. */
const phoneBlockOf = (path: string) => {
  const src = readFileSync(resolve(__dirname, "../..", path), "utf8");
  const start = src.indexOf("// ── Phone numbers, as the world writes them");
  const fn = src.indexOf("export function hasPhoneNumber(", start);
  const end = src.indexOf("\n}\n", fn);
  return start >= 0 && fn > start && end > fn ? src.slice(start, end + 3) : "";
};

describe("the parse simulator reads every number as the scanners read it (SCAN-03)", () => {
  it("carries the scanners' phone block byte for byte, in both of its copies", () => {
    const scanner = phoneBlockOf("supabase/functions/free-keyword-scan/resume-structure.ts");
    expect(scanner).toContain("export function hasPhoneNumber(");
    expect(phoneBlockOf("supabase/functions/free-keyword-scan-stream/resume-structure.ts")).toBe(scanner);
    expect(phoneBlockOf("src/lib/ats-parse-simulator.ts")).toBe(scanner);
    expect(phoneBlockOf("supabase/functions/generate-ats-defense/ats-parse-simulator.ts")).toBe(scanner);
  });

  it.each(PHONES)("%s -> %s, to both scanners and the parse simulator's contact check", (text, want) => {
    expect(everyReader(text)).toEqual(all(want));
  });
});

type PhoneCase = { id: string; text: string; phone: boolean; mainServer: boolean; mainSimulator: boolean };
const CORPUS = (JSON.parse(readFileSync(resolve(__dirname, "fixtures/phone-and-heading-corpus-2026-11-21.json"), "utf8")) as { phone: PhoneCase[] }).phone;

describe("the corpus: public numbers, read by every reader as the live scanners read them", () => {
  it("holds at least 300 numbers and texts that are not numbers", () => {
    expect(CORPUS.length).toBeGreaterThanOrEqual(300);
    expect(CORPUS.filter((c) => !c.phone).length).toBeGreaterThanOrEqual(100);
  });

  it("the scanners and the parse simulator agree on every case", () => {
    const apart = CORPUS.filter((c) => new Set(Object.values(everyReader(c.text))).size !== 1).map((c) => c.id);
    expect(apart).toEqual([]);
  });

  it("every reader reads each case as origin/main's scanners read it, the rule the live scanners serve", () => {
    const moved = CORPUS.filter((c) => Object.values(everyReader(c.text)).some((v) => v !== c.mainServer)).map((c) => c.id);
    expect(moved).toEqual([]);
  });

  it("the parse simulator reads more cases right than main's simulator read", () => {
    const right = CORPUS.filter((c) => simulatorReadsAPhone(c.text) === c.phone).length;
    expect(right).toBeGreaterThan(CORPUS.filter((c) => c.mainSimulator === c.phone).length);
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
