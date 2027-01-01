#!/usr/bin/env node
/**
 * SPELL THE CATALOGUE'S FIELD SEPARATORS AS `\v` (job-board .135, fix/0101-job-board-size).
 *
 * Board .126 wrote every packed field separator in sources.ts as a raw U+000B inside a template literal.
 * One raw byte each, but Lovable's upload measure escapes control characters, and .130 (89,260 of them)
 * was refused as too large while .119-.125, with MORE raw bytes and `\v` escapes, deployed
 * (scripts/job-board-upload-size.mjs has the table). This rewrites every raw U+000B in sources.ts as the
 * two characters `\v` (the same string at runtime: a template literal cooks `\v` to U+000B), keeps the
 * raw line break between records, replaces .126's note above `u` with this form's, and copies the file
 * to layoff-filings/board-sources.ts, which must stay byte-identical.
 *
 * Idempotent: on a file already in this form it changes nothing. A round that appended boards in the raw
 * form (fj11, fj12, anything cut before .135) merges main, takes its own sources.ts, and runs this:
 *
 *   git merge origin/main                                          # sources.ts (and the copy) conflict
 *   git checkout --ours -- supabase/functions/job-board/sources.ts # the round's boards, raw separators
 *   node scripts/catalogue-respell.mjs                             # respell, fix the note, copy
 *   git add supabase/functions/job-board/sources.ts supabase/functions/layoff-filings/board-sources.ts
 *
 * Because .135 changed nothing else in sources.ts, the result is main's file plus the round's boards.
 *
 *   node scripts/catalogue-respell.mjs [--check]   # --check: exit 1 if anything would change, write nothing
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const SOURCES = resolve(ROOT, "supabase/functions/job-board/sources.ts");
const COPY = resolve(ROOT, "supabase/functions/layoff-filings/board-sources.ts");

export const OLD_NOTE =
  "// Board .126: each packed literal is a template literal, one board a line; a raw line break ends a record and a raw\n" +
  "// U+000B ends a field (3 bytes a board less than the \\n and \\v escapes; same strings at runtime). Append in this form.\n";
export const NEW_NOTE =
  "// Board .135: each packed literal is a template literal, one board a line; a raw line break ends a record and the\n" +
  "// escape \\v ends a field (a raw U+000B costs Lovable's escaped upload measure more; same strings at runtime). Append in this form.\n";

/** The respelled text: raw U+000B -> `\v`, .126's note -> .135's. */
export function respell(text) {
  return text.replaceAll("\u000b", "\\v").replace(OLD_NOTE, NEW_NOTE);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const before = readFileSync(SOURCES, "utf8");
  const after = respell(before);
  if (!after.includes(NEW_NOTE)) { console.error("sources.ts carries neither .126's nor .135's note above `u`: respell it by hand"); process.exit(2); }
  const raw = [...before].filter((c) => c === "\u000b").length;
  const copyDiffers = readFileSync(COPY, "utf8") !== after;
  if (process.argv.includes("--check")) {
    console.log(`sources.ts: ${raw} raw separator(s) left; the note ${before.includes(NEW_NOTE) ? "is .135's" : "is not .135's"}; the copy ${copyDiffers ? "differs" : "is identical"}`);
    process.exit(after !== before || copyDiffers ? 1 : 0);
  }
  writeFileSync(SOURCES, after);
  writeFileSync(COPY, after);
  console.log(`sources.ts: ${raw} raw separator(s) respelled as \\v, ${Buffer.byteLength(before)} -> ${Buffer.byteLength(after)} bytes; layoff-filings/board-sources.ts copied`);
}
