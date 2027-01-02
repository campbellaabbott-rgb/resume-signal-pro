// @vitest-environment node
/**
 * THE CATALOGUE PACKS ITS SEPARATORS RAW (job-board 2026-09-09.126, layoff-filings 2026-12-30.5; free jobs search R4).
 *
 * Owner, 2026-12-30: "I want jobs added assume you have space". After .125 the job-board upload stood at 4,405,006 B,
 * 34,994 under the 4,440,000 trigger, and every board costs bytes. .126 makes room without touching a board: the 451
 * packed literals of sources.ts (44,272 boards) are re-spelled as template literals, one board a line, a RAW line
 * break ending each record and a RAW U+000B ending each field, where .125 wrote the two-character escapes \n and \v.
 * Three bytes a board, 131,758 bytes of source in each of job-board and layoff-filings. The `u` decoder is unchanged
 * and runs once at module load, as it did, so no request pays anything new.
 *
 * What this pins:
 *  1. the deployed module decodes to .125's catalogue byte for byte: JSON.stringify(JOB_SOURCES) hashes to the dump of
 *     sources.ts at f34d2b73b (.125, Essensys named as its feed gives it), and the layoff-filings copy decodes to the same;
 *  2. the shared text reader (src/test/helpers/catalog.ts, which every catalogue guard reads through) sees exactly what
 *     the module builds, board for board and field for field, under the new spelling, so no guard went blind;
 *  3. the room stays made: no packed literal falls back to the escaped form, and no record line is one an editor or a
 *     line-based tool would change (trailing whitespace, or a line that opens like a comment).
 *
 * JOB-BOARD .135 (fix/0101-job-board-size) KEEPS THE RAW LINE BREAKS AND WRITES EACH FIELD SEPARATOR AS \v AGAIN.
 * Lovable refused .130 as too large while .119-.125, with more raw bytes, deployed: its upload measure escapes control
 * characters, so a raw U+000B (six bytes as JSON writes it) costs more than the escape \v (two bytes, three in JSON).
 * scripts/job-board-upload-size.mjs has the table; scripts/catalogue-respell.mjs does the respelling. (1) and (2) hold
 * unchanged, byte for byte; (3) now pins raw line breaks and \v field escapes, and no raw U+000B.
 * When a later build moves a board, judge (1) through that build's inverse (as the as12x files do) before hashing.
 */
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { JOB_SOURCES } from "../../../supabase/functions/job-board/sources";
import { JOB_SOURCES as COPY } from "../../../supabase/functions/layoff-filings/board-sources";
import { CATALOG, CODE_SOURCE, RAW_SOURCE } from "../helpers/catalog";
import { APPENDED_127, as126 } from "./as126";
import { as127 } from "./as127";
import { as128 } from "./as128";

/** sha256 of JSON.stringify(JOB_SOURCES) for .125 (f34d2b73b), taken under Deno from the escaped form. */
const DUMP_125 = { boards: 44_823, jsonBytes: 3_435_713, sha256: "4560086d65660b51fefad813e7895ab274f927ff37106c929c66f8b3b225c89b" };
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
/** .127 (free jobs search R6) appends 356 boards in the packed form (354 packed, 2 agency object rows): judged through as126. */
const AT126 = as126(as127(as128(JOB_SOURCES)));
const PACKED_APPENDED_127 = 354;
/** .128 (free jobs search R7) appends 16: 4 spaced Ashby boards in a new packed literal, 12 object rows with `board`. */
const PACKED_APPENDED_128 = 4;
/** .133 (free jobs search R12) appends 204: 197 in one packed literal, 7 agency object rows. */
const PACKED_APPENDED_133 = 197;
/** .138 (free jobs search R13) appends 69: 14 in one packed literal, 55 object rows (53 with `host`, 2 with `board`). */
const PACKED_APPENDED_138 = 14;
/** .139 (free jobs search R14) appends 117: 116 in one packed literal, 1 agency object row. */
const PACKED_APPENDED_139 = 116;

/** Every packed literal in the comment-stripped source: [quote, body] (body raw, as written). */
function packedLiterals(code: string): Array<{ quote: string; body: string; at: number }> {
  const out: Array<{ quote: string; body: string; at: number }> = [];
  for (let i = code.indexOf("...u("); i !== -1; i = code.indexOf("...u(", i + 1)) {
    let j = i + 5;
    while (/\s/.test(code[j])) j++;
    const quote = code[j];
    let k = j + 1;
    while (k < code.length && code[k] !== quote) k += code[k] === "\\" ? 2 : 1;
    out.push({ quote, body: code.slice(j + 1, k), at: i });
  }
  return out;
}

describe(".126 decodes to .125's catalogue, byte for byte", () => {
  it("job-board's JOB_SOURCES is .125's dump", () => {
    const json = JSON.stringify(AT126);
    expect(AT126.length).toBe(DUMP_125.boards);
    expect(json.length).toBe(DUMP_125.jsonBytes);
    expect(sha(json), "the re-spelled catalogue does not decode to .125's: a board changed").toBe(DUMP_125.sha256);
  });

  it("layoff-filings' copy decodes to the same", () => {
    expect(sha(JSON.stringify(as126(as127(as128(COPY)))))).toBe(DUMP_125.sha256);
  });

  it("TEETH: one changed character in one board changes the hash", () => {
    const moved = AT126.map((s, i) => (i === 22_000 ? { ...s, name: `${s.name} ` } : s));
    expect(sha(JSON.stringify(moved))).not.toBe(DUMP_125.sha256);
  });
});

describe("a deploy can show it decodes the same catalogue", () => {
  const INDEX = readFileSync(resolve(__dirname, "../../../supabase/functions/job-board/index.ts"), "utf8");
  it("status publishes catalogDigest, the first 16 hex of the same sha256, and the verify section expects .125's", () => {
    expect(INDEX).toMatch(/catalogDigest: await catalogDigest\(\),/);
    expect(INDEX).toMatch(/crypto\.subtle\.digest\("SHA-256", new TextEncoder\(\)\.encode\(JSON\.stringify\(JOB_SOURCES\)\)\)/);
    expect(INDEX).toMatch(/\.catch\(\(\) => \{ catalogDigestMemo = null; return null; \}\)/);
    expect(INDEX).toMatch(/\.slice\(0, 8\)\.map\(\(x\) => x\.toString\(16\)\.padStart\(2, "0"\)\)\.join\(""\)/);
    const vd = readFileSync(resolve(__dirname, "../../../scripts/verify-deploy.d/99zzzzzzzzzzzzzzzzzzzzzzzz-freejobs1230r4.sh"), "utf8");
    expect(vd).toContain(`VDFJ4_DIGEST_125=${DUMP_125.sha256.slice(0, 16)}`);
  });
});

describe("the shared text reader sees what the module builds", () => {
  it("board for board and field for field", () => {
    expect(CATALOG.length).toBe(JOB_SOURCES.length);
    const differ: string[] = [];
    JOB_SOURCES.forEach((s, i) => {
      const e = CATALOG[i];
      const a = JSON.stringify([s.name, s.source, s.token, s.pages ?? null, s.agency ?? null, s.host ?? null]);
      const b = JSON.stringify([e.name, e.source, e.token, e.pages ?? null, e.agency ?? null, e.host ?? null]);
      if (a !== b) differ.push(`#${i} module ${a} reader ${b}`);
    });
    expect(differ.slice(0, 5), `${differ.length} boards read differently from the text`).toEqual([]);
  });

  it("reads the packed boards as packed and the flagged ones as objects, as the module does", () => {
    const packed = CATALOG.filter((e) => e.form === "packed").length;
    const objects = CATALOG.filter((e) => e.form === "object").length;
    expect(packed).toBe(44_272 + PACKED_APPENDED_127 + PACKED_APPENDED_128 + PACKED_APPENDED_133 + PACKED_APPENDED_138 + PACKED_APPENDED_139);
    expect(APPENDED_127.length - PACKED_APPENDED_127, ".127's two agencies are object rows").toBe(2);
    expect(packed + objects).toBe(JOB_SOURCES.length);
  });
});

describe("the room stays made", () => {
  const lits = packedLiterals(CODE_SOURCE);

  it("every packed literal is a template literal with raw line breaks and \\v between fields (.135), no raw U+000B", () => {
    expect(lits.length).toBeGreaterThan(400);
    const wrong = lits.filter((l) => l.quote !== "`" || /\\n|\\u000[bB]|\\x0[bBaA]|\u000b/.test(l.body));
    expect(
      wrong.map((l) => RAW_SOURCE.slice(l.at, l.at + 60)),
      "a packed literal is a template literal, a raw line break between boards and the escape \\v between fields " +
        "(sources.ts, the note above `u`; a raw U+000B costs Lovable's escaped upload measure six bytes): run " +
        "node scripts/catalogue-respell.mjs",
    ).toEqual([]);
    expect(RAW_SOURCE.includes("\u000b"), "a raw U+000B is left in sources.ts (a comment or a literal)").toBe(false);
    const boards = lits.reduce((n, l) => n + l.body.split("\n").length, 0);
    expect(boards).toBe(CATALOG.filter((e) => e.form === "packed").length);
  });

  it("no record line is one an editor or a line-based tool would change", () => {
    const bad: string[] = [];
    for (const l of lits) {
      if (l.body.includes("${")) bad.push(`substitution in ${l.body.slice(0, 40)}`);
      if (l.body.includes("\r")) bad.push(`raw carriage return in ${l.body.slice(0, 40)}`);
      for (const line of l.body.split("\n")) {
        if (/[ \t\v\f\u00a0]$/.test(line)) bad.push(`ends in whitespace: ${JSON.stringify(line)}`);
        if (/^\s*(\/\/|\/\*|\*)/.test(line)) bad.push(`opens like a comment: ${JSON.stringify(line)}`);
        if (/[\t\f\u00a0\u2028\u2029\ufeff]/.test(line)) bad.push(`raw invisible whitespace: ${JSON.stringify(line)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("a record that is not name, vendor index, token stops the module instead of serving", () => {
    expect(CODE_SOURCE).toMatch(/if \(p\.length !== 3 \|\| !V\[\+p\[1\]\] \|\| !p\[2\]\) throw new Error\(`catalogue decode: /);
  });

  it("the copy is the same bytes", () => {
    const root = resolve(__dirname, "../../../supabase/functions");
    expect(readFileSync(resolve(root, "layoff-filings/board-sources.ts")).equals(readFileSync(resolve(root, "job-board/sources.ts")))).toBe(true);
  });
});
