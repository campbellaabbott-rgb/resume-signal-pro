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

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
let stale = 0;
for (const e of PAY_STUDY_EDITIONS) {
  const file = join(root, "public", payStudyCsvPath(e));
  const want = payStudyCsv(e);
  let have = null;
  try { have = readFileSync(file, "utf8"); } catch { /* not written yet */ }
  if (have === want) { console.log(`[data-study-csv] ${payStudyCsvPath(e)} current`); continue; }
  if (check) { stale++; console.error(`[data-study-csv] ${payStudyCsvPath(e)} is stale or missing`); continue; }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, want);
  console.log(`[data-study-csv] wrote ${payStudyCsvPath(e)}`);
}
process.exit(stale ? 1 : 0);
