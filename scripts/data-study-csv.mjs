#!/usr/bin/env node
// Writes each data-study edition's CSV into public/data/ from its stored
// reading (src/data/studies/*.json), through the same builder the page uses.
// Run with: npx tsx scripts/data-study-csv.mjs   (--check: exit 1 on a stale file)
// src/test/get-found-r21-pay-study.test.ts fails when a committed CSV is not
// what this writes, so the file and the page cannot disagree.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PAY_STUDY_EDITIONS, payStudyCsv, payStudyCsvPath } from "../src/lib/studies/pay-transparency-study.ts";
import { LISTING_AGE_EDITIONS, LISTING_AGE_BAND_READINGS, listingAgeCsv, listingAgeCsvPath, listingAgeBandsCsv, listingAgeBandsCsvPath } from "../src/lib/studies/listing-age-study.ts";
import { ENTRY_SHARE_EDITIONS, ENTRY_BAND_READINGS, entryShareCsv, entryShareCsvPath, entryBandsCsv, entryBandsCsvPath } from "../src/lib/studies/entry-share-study.ts";
import { PAY_LAWS_EDITIONS, PAY_PLACE_READINGS, lawsFor, payLawsCsv, payLawsCsvPath, payPlaceCsv, payPlaceCsvPath } from "../src/lib/studies/pay-laws-study.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
let stale = 0;
// Every file this script owns: the study editions (round 21), the laws tables
// and, once stored, the place readings (round 22).
const files = [
  ...PAY_STUDY_EDITIONS.map((e) => [payStudyCsvPath(e), payStudyCsv(e)]),
  ...PAY_LAWS_EDITIONS.map((e) => [payLawsCsvPath(e), payLawsCsv(e)]),
  // A place reading is judged against the laws edition it names, never a later one.
  ...PAY_PLACE_READINGS.map((r) => {
    const laws = lawsFor(r);
    if (!laws) throw new Error(`[data-study-csv] ${r.edition} names laws edition ${r.laws_edition}, which is not in PAY_LAWS_EDITIONS`);
    return [payPlaceCsvPath(r), payPlaceCsv(r, laws)];
  }),
  // The listing-age editions and, once stored, their age bands (round 23).
  ...LISTING_AGE_EDITIONS.map((e) => [listingAgeCsvPath(e), listingAgeCsv(e)]),
  ...LISTING_AGE_BAND_READINGS.map((r) => [listingAgeBandsCsvPath(r), listingAgeBandsCsv(r)]),
  // The entry-level share editions and, once stored, the owner's band counts (round 24).
  ...ENTRY_SHARE_EDITIONS.map((e) => [entryShareCsvPath(e), entryShareCsv(e)]),
  ...ENTRY_BAND_READINGS.map((r) => [entryBandsCsvPath(r), entryBandsCsv(r)]),
];
for (const [path, want] of files) {
  const file = join(root, "public", path);
  let have = null;
  try { have = readFileSync(file, "utf8"); } catch { /* not written yet */ }
  if (have === want) { console.log(`[data-study-csv] ${path} current`); continue; }
  if (check) { stale++; console.error(`[data-study-csv] ${path} is stale or missing`); continue; }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, want);
  console.log(`[data-study-csv] wrote ${path}`);
}
process.exit(stale ? 1 : 0);
