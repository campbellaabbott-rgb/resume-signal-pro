// @vitest-environment node
/**
 * THE JOB-BOARD UPLOAD IS TALLIED THE WAY THE DEPLOY TALLIES IT (S12-083).
 *
 * WHAT THIS GUARDS. Past about 4.5 MB the deploy of job-board reports success
 * and the PREVIOUS bundle keeps serving (.27, .29, .32, .60, .79 and .80 all
 * went that way). The deploy's tally is not the import graph: it is the raw
 * size of every file in the function's own folder plus every file in the WHOLE
 * _shared folder, comments and prose included, whether job-board imports the
 * file or not (the .79 refusal: sources.ts + index.ts + all of _shared, 268 KB
 * of it a module job-board never reads). The wave 4 note measured 4,479,387
 * bytes that way, about 20 KB under the line, and the profiles round adds two
 * _shared files (hiring-record-gate.ts and perks-extract.ts, 54,684 bytes on
 * origin/profiles/integration) whichever order the rounds deploy in, which
 * puts the next job-board deploy over it.
 *
 * WHAT IT MEASURES. The folder tally above, plus what other rounds are known
 * to be adding to _shared and have not merged here: every file at least at its
 * measured size on that round's branch (PENDING_SHARED below; a new file counts
 * whole, a grown file counts its growth, and once the branch merges the disk
 * holds that size and the entry adds nothing, so a merge never counts it
 * twice). Wave 4's second round runs six builders on one bundle: the five
 * besides this one add about 109 KB to _shared between them, which with the
 * profiles round's two files put the round-1 trim over the line at
 * integration. The tally must stay HEADROOM_BYTES under the line, the room the
 * S12 fix asked for.
 *
 * TEETH. The folder walk is shown counting a _shared file job-board never
 * imports (a graph walk would miss it, and the deploy does not); the tally is
 * shown counting comment bytes (the raw file is bigger than its code); the gate
 * is shown refusing a tally one byte over it; and the comment runs the trims
 * moved into docs/job-board-index-notes.md are shown to be what keeps the
 * deploy under the line: put back beside their code, the tally is over it.
 * Every pointer left in the code is shown to name a section the doc has.
 *
 * THE _SHARED NOTES. The runs moved out of _shared/ai-fallback.ts and
 * _shared/posting-text.ts (2026-11-01, room for the next rounds' _shared
 * growth) live in docs/shared-notes.md, one `## sN` section per run, and the code
 * keeps a `docs/shared-notes.md#sN` pointer where each stood. Every such
 * pointer anywhere in _shared is shown to name a section the doc has, each
 * section to name the file its pointer is in, and each section to have a
 * pointer; the check is shown catching each of the three on fixtures.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { codeOf } from "./helpers/strip-comments";
import { RAW_GUARD } from "../../scripts/job-board-upload-size.mjs";

const ROOT = resolve(__dirname, "../..");
const JOB_BOARD = resolve(ROOT, "supabase/functions/job-board");
const SHARED = resolve(ROOT, "supabase/functions/_shared");
const NOTES = resolve(ROOT, "docs/job-board-index-notes.md");
const SHARED_NOTES = resolve(ROOT, "docs/shared-notes.md");

/** The size past which the deploy keeps serving the previous bundle, as the raw tally was thought to measure it. */
const DEPLOY_LINE_BYTES = 4_500_000;
/**
 * The room kept under it. Since job-board .135 the raw ceiling is the largest raw upload Lovable has accepted (.119,
 * 4,442,339; RAW_GUARD), and the guard that decides is the ESCAPED tally in scripts/job-board-upload-size.mjs (.130 was
 * refused at 4,313,117 raw bytes, under this line: src/test/the-upload-fits-under-the-trigger-before-it-merges.test.ts).
 */
const HEADROOM_BYTES = DEPLOY_LINE_BYTES - RAW_GUARD;
/**
 * _shared files another round has written or grown and not merged here yet,
 * with their size on that round's branch: the profiles round's two files as
 * origin/design/integration holds them (2026-10-18; they grew from 54,684
 * bytes on profiles/integration to 72,818 there) and the wave 4 round 2
 * builder branches w4b/agents-api, w4b/checkout-catalogue, w4b/generators,
 * w4b/payments-delivery and w4b/account-compliance (2026-10-17), which have
 * all merged at integration, so their entries now add nothing. A file counts
 * the bytes its branch has beyond what the disk holds. The board-stream merge
 * (2026-11-01, on main 21518390, where fix/full-analysis-timeout has landed)
 * added the round then in flight beside it, fix/free-scan-wave, which grew
 * industry-detection.ts. That round reached main at 340a8959 (2026-11-02) and
 * board-stream merged it, so its growth is on disk and no round is in flight.
 */
const PENDING_SHARED: Record<string, number> = {
  // profiles, as design/integration holds them (perks-extract.ts left _shared for employer-profiles' folder in job-board
  // .135, as w4b's customer-ownership.ts, planted-instructions.ts and shortlist-attestation.ts left for theirs: a file not
  // in _shared is not in job-board's upload, so it is no longer listed)
  "hiring-record-gate.ts": 23_563,
  // w4b/agents-api
  "application-form.ts": 17_557,
  "application-questions.ts": 43_288,
  "self-apply.ts": 12_714,
  // w4b/checkout-catalogue
  "affiliate-commission.ts": 5_276,
  "checkout-buyer.ts": 8_959,
  "consumable-paid.ts": 4_180,
  "pro-cancel.ts": 4_157,
  "product-cuts.ts": 10_139,
  // sales-territory.ts and sales-territory-zones.ts left _shared on land/all
  // (the owner, 2026-10-27: "keep selling as today"), so they add nothing.
  // w4b/generators
  "model-spend-gate.ts": 27_126,
  "posting-language.ts": 7_332,
  "posting-text.ts": 4_837,
  "resume-grounding.ts": 31_296,
  "writing-allowance.ts": 9_244,
  // w4b/payments-delivery
  "scan-credits.ts": 17_264,
  // w4b/account-compliance
  "account-billing.ts": 6_605,
  "account-proof.ts": 1_632,
  "subscription-notice.ts": 17_344,
};
/** The entries above whose round had not merged when the board-stream merge measured them. */
const IN_FLIGHT: string[] = [];
/**
 * Each in-flight file's size HERE when its branch tip was measured. While the
 * round is out the disk holds exactly that; once it merges (or the file is
 * edited here) the disk differs and the entry is stale, whether the branch
 * grew, shrank or moved its comments out after it was measured.
 */
const IN_FLIGHT_BASE: Record<string, number> = {};

/** Every in-flight entry whose file no longer holds the size it had when its round was measured. */
function staleInFlight(base: Record<string, number>, onDisk: (name: string) => number): string[] {
  return Object.entries(base).filter(([name, bytes]) => onDisk(name) !== bytes)
    .map(([name, bytes]) => `${name} is ${onDisk(name).toLocaleString("en-US")} bytes here, not the ${bytes.toLocaleString("en-US")} it held when its round was measured: the round merged or the file changed, so re-measure the entry at the branch tip or drop it`);
}

/** What the pending files add: the bytes each has on its branch beyond what the disk holds. */
function pendingBytes(pending: Record<string, number>, onDisk: (name: string) => number): number {
  let n = 0;
  for (const [name, bytes] of Object.entries(pending)) n += Math.max(0, bytes - onDisk(name));
  return n;
}

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...filesUnder(p));
    else out.push(p);
  }
  return out;
}

/** Every file the deploy counts for job-board, and its raw size. */
function uploadTally(): { files: Map<string, number>; pending: number; total: number } {
  const files = new Map<string, number>();
  for (const f of [...filesUnder(JOB_BOARD), ...filesUnder(SHARED)]) files.set(f, statSync(f).size);
  const pending = pendingBytes(PENDING_SHARED, (name) => {
    const p = join(SHARED, name);
    return existsSync(p) ? statSync(p).size : 0;
  });
  const onDisk = [...files.values()].reduce((n, b) => n + b, 0);
  return { files, pending, total: onDisk + pending };
}

/** The local import graph from job-board's entry, as the layoff-filings guard walks it. */
function importGraph(entry: string): Set<string> {
  const seen = new Set<string>();
  const walk = (file: string) => {
    if (seen.has(file) || !existsSync(file)) return;
    seen.add(file);
    for (const m of readFileSync(file, "utf8").matchAll(/(?:from|import)\s+"([^"]+)"/g)) {
      if (m[1].startsWith(".")) walk(resolve(dirname(file), m[1]));
    }
  };
  walk(entry);
  return seen;
}

const POINTER = /^([ \t]*)\/\/ Rationale: docs\/job-board-index-notes\.md#([a-z0-9-]+)[ \t]*$/gm;

/** Each section of the notes doc: its slug and the comment text it holds (the lines after its "above" line). */
function noteSections(): Map<string, string> {
  const doc = readFileSync(NOTES, "utf8");
  const out = new Map<string, string>();
  const parts = doc.split(/^## /m).slice(1);
  for (const part of parts) {
    const nl = part.indexOf("\n");
    const slug = part.slice(0, nl).trim();
    const rest = part.slice(nl + 1).replace(/^\n+/, "");
    // The first paragraph names the code line the run stood above; the rest is the run.
    const cut = rest.indexOf("\n\n");
    out.set(slug, cut < 0 ? "" : rest.slice(cut + 2).replace(/\n+$/, ""));
  }
  return out;
}

/**
 * The section a pointer names. Since free-jobs round 4 (2026-12-30) a pointer may carry only the section's
 * id (#n1931) instead of the whole heading slug (#n1931-u-fortinet-...): it resolves to the one heading that
 * starts with that id. An id two headings share resolves to nothing, so such a pointer must keep its slug.
 */
function sectionFor(sections: Map<string, string>, ref: string): string | undefined {
  const exact = sections.get(ref);
  if (exact !== undefined || !/^n\d+$/.test(ref)) return exact;
  const hits = [...sections.keys()].filter((k) => k.startsWith(`${ref}-`) || k === ref);
  return hits.length === 1 ? sections.get(hits[0]) : undefined;
}

/** A pointer from a _shared file into docs/shared-notes.md; the section's `## sN` heading is its anchor. */
const SHARED_POINTER = /docs\/shared-notes\.md#([A-Za-z0-9_-]+)/g;

/** Every way the _shared pointers and the notes doc's sections fail to meet, and how many pointers were read. */
function sharedNoteProblems(sources: Array<{ file: string; text: string }>, doc: string): { pointers: number; problems: string[] } {
  const problems: string[] = [];
  // Each section: its heading (the anchor) and its first line, which names the file the run came from.
  const sections = new Map<string, string>();
  for (const part of doc.split(/^## /m).slice(1)) {
    const nl = part.indexOf("\n");
    const slug = (nl < 0 ? part : part.slice(0, nl)).trim();
    if (!/^s\d+$/.test(slug)) problems.push(`docs/shared-notes.md heading "## ${slug}" is not an sN anchor`);
    if (sections.has(slug)) problems.push(`docs/shared-notes.md has two sections ${slug}`);
    sections.set(slug, nl < 0 ? "" : part.slice(nl + 1).replace(/^\n+/, "").split("\n")[0]);
  }
  const pointed = new Set<string>();
  let pointers = 0;
  for (const { file, text } of sources) {
    for (const m of text.matchAll(SHARED_POINTER)) {
      pointers++;
      pointed.add(m[1]);
      const lead = sections.get(m[1]);
      if (lead === undefined) problems.push(`${file} points to #${m[1]}, a section docs/shared-notes.md does not have`);
      else if (!lead.includes(`\`${file}\``)) problems.push(`${file} points to #${m[1]}, whose section names another file: ${lead.slice(0, 80)}`);
    }
  }
  for (const slug of sections.keys()) {
    if (!pointed.has(slug)) problems.push(`docs/shared-notes.md section ${slug} has no pointer left in _shared`);
  }
  return { pointers, problems };
}

describe("the job-board upload, tallied the deploy's way", () => {
  const { files, pending, total } = uploadTally();
  const ceiling = DEPLOY_LINE_BYTES - HEADROOM_BYTES;

  it(`stays ${HEADROOM_BYTES.toLocaleString("en-US")} bytes under the ${DEPLOY_LINE_BYTES.toLocaleString("en-US")}-byte line, counting the _shared files other rounds are adding`, () => {
    const biggest = [...files.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)
      .map(([f, n]) => `${relative(ROOT, f)} ${n.toLocaleString("en-US")}`).join(", ");
    expect(
      total,
      `job-board's upload is ${total.toLocaleString("en-US")} bytes (${files.size} files on disk, ${pending.toLocaleString("en-US")} pending from other rounds; biggest: ${biggest}). ` +
        `Over ${ceiling.toLocaleString("en-US")} the next deploy has less than the agreed room; over ${DEPLOY_LINE_BYTES.toLocaleString("en-US")} it reports success and serves the PREVIOUS bundle. ` +
        "Move comment runs out with scripts/trim-job-board-comments.mjs (job-board) or into docs/shared-notes.md (_shared) before adding code.",
    ).toBeLessThanOrEqual(ceiling);
  });

  it("TEETH: the tally counts a _shared file job-board never imports, which a graph walk would miss", () => {
    const graph = importGraph(join(JOB_BOARD, "index.ts"));
    expect(graph.size, "the import walk found nothing: it is not reading index.ts").toBeGreaterThan(20);
    const unimported = [...files.keys()].filter((f) => f.startsWith(SHARED) && !graph.has(f));
    expect(unimported.length, "every _shared file is imported by job-board, so this cannot show the folder is counted").toBeGreaterThan(0);
    const missed = unimported.reduce((n, f) => n + (files.get(f) ?? 0), 0);
    expect(missed, "the unimported _shared files weigh nothing").toBeGreaterThan(10_000);
    expect(total - missed, "the tally is the folder, not the graph").toBeLessThan(total);
  });

  it("TEETH: the tally counts comment bytes, which an esbuild size would not", () => {
    const raw = readFileSync(join(JOB_BOARD, "index.ts"), "utf8");
    const counted = files.get(join(JOB_BOARD, "index.ts"));
    expect(counted).toBe(Buffer.byteLength(raw, "utf8"));
    expect(Buffer.byteLength(codeOf(raw), "utf8"), "index.ts has no comments left to count").toBeLessThan(counted! - 50_000);
  });

  it("TEETH: a pending file counts whole while it is missing, its growth while it is smaller, and nothing once it has landed", () => {
    const disk: Record<string, number> = { "grown.ts": 1_000, "landed.ts": 5_000 };
    const sizeOf = (name: string) => disk[name] ?? 0;
    expect(pendingBytes({ "missing.ts": 700 }, sizeOf)).toBe(700);
    expect(pendingBytes({ "grown.ts": 1_250 }, sizeOf)).toBe(250);
    expect(pendingBytes({ "landed.ts": 5_000 }, sizeOf)).toBe(0);
    expect(pendingBytes({ "missing.ts": 700, "grown.ts": 1_250, "landed.ts": 5_000 }, sizeOf)).toBe(950);
    // The w4b builders merged at integration, and the profiles round's two
    // files arrived with main (merged into this branch on 2026-10-25): each is
    // on disk at least at its measured size, so the folder tally counts it and
    // the pending list adds nothing for it.
    for (const f of ["hiring-record-gate.ts"]) {
      expect(files.get(join(SHARED, f)) ?? 0, `${f} is counted on disk`).toBeGreaterThanOrEqual(PENDING_SHARED[f]);
    }
    // Only the rounds still in flight add anything, and each adds exactly its growth over the disk.
    const inFlight = Object.fromEntries(IN_FLIGHT.map((f) => [f, PENDING_SHARED[f]]));
    const sizeOnDisk = (name: string) => files.get(join(SHARED, name)) ?? 0;
    expect(pending).toBe(pendingBytes(inFlight, sizeOnDisk));
    // With no round in flight the list adds nothing; a listed round that adds nothing is stale.
    if (IN_FLIGHT.length) expect(pending, "the in-flight rounds are listed but add nothing: their entries are stale").toBeGreaterThan(0);
    else expect(pending, "no round is in flight, so the pending list adds nothing").toBe(0);
    expect(Object.keys(IN_FLIGHT_BASE).sort(), "every in-flight entry names the size it was measured against").toEqual([...IN_FLIGHT].sort());
    expect(staleInFlight(IN_FLIGHT_BASE, sizeOnDisk), "an in-flight entry outlived its measurement").toEqual([]);
  });

  it("TEETH: an in-flight entry is stale once its file moves off the size it was measured against, whichever way it moved", () => {
    const base = { "grew.ts": 1_000, "shrank.ts": 10_715, "out.ts": 500 };
    // fix/full-analysis-timeout's case: measured at 22,660 over a base of 10,715, merged at 15,584.
    const disk: Record<string, number> = { "grew.ts": 1_000, "shrank.ts": 15_584, "out.ts": 500 };
    expect(staleInFlight(base, (n) => disk[n] ?? 0)).toEqual([expect.stringContaining("shrank.ts is 15,584 bytes here, not the 10,715")]);
    expect(pendingBytes({ "shrank.ts": 22_660 }, (n) => disk[n] ?? 0), "the old check: the stale entry still adds, so pending > 0 never fired").toBe(7_076);
    expect(staleInFlight(base, (n) => ({ ...disk, "shrank.ts": 10_715 })[n] ?? 0)).toEqual([]);
    expect(staleInFlight({ "gone.ts": 400 }, () => 0)).toHaveLength(1);
  });

  it("TEETH: the gate refuses a tally one byte over it", () => {
    expect(() => expect(ceiling + 1).toBeLessThanOrEqual(ceiling)).toThrow();
  });

  it("every pointer the trims left names a section of the notes doc, and putting the runs back puts the upload over the line", () => {
    const sections = noteSections();
    expect(sections.size, "the notes doc has no sections").toBeGreaterThan(400);
    let pointers = 0;
    let restored = 0;
    const dangling: string[] = [];
    for (const f of filesUnder(JOB_BOARD)) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(POINTER)) {
        pointers++;
        const body = sectionFor(sections, m[2]);
        if (body === undefined) { dangling.push(`${relative(ROOT, f)} #${m[2]}`); continue; }
        // A lower bound on the run that stood there: each line back under "// ", no indent.
        const lines = body.split("\n");
        restored += Buffer.byteLength(body, "utf8") + 3 * lines.length - Buffer.byteLength(m[0], "utf8");
      }
    }
    expect(dangling, "a pointer names a section the notes doc does not have").toEqual([]);
    expect(pointers, "no pointers found: the pattern is not reading the code").toBeGreaterThan(400);
    expect(
      total + restored,
      `with the ${pointers} moved runs back beside their code the upload would be ${(total + restored).toLocaleString("en-US")} bytes, under the line: the notes doc is not what keeps the deploy serving, and this test no longer proves anything about it`,
    ).toBeGreaterThan(DEPLOY_LINE_BYTES);
  });

  it("TEETH: a short pointer resolves to the one section its id starts, and an id two sections share resolves to none", () => {
    const secs = new Map([["n7-alpha", "why alpha"], ["n8-beta", "why beta"], ["n8-gamma", "why gamma"], ["n80-delta", "why delta"]]);
    expect(sectionFor(secs, "n7-alpha")).toBe("why alpha");
    expect(sectionFor(secs, "n7")).toBe("why alpha");
    expect(sectionFor(secs, "n80")).toBe("why delta");
    expect(sectionFor(secs, "n8"), "two sections start n8-: ambiguous").toBeUndefined();
    expect(sectionFor(secs, "n9"), "no section starts n9-").toBeUndefined();
    expect(sectionFor(secs, "n7-alph"), "a slug resolves only exactly").toBeUndefined();
  });

  it("every docs/shared-notes.md pointer in _shared names a section that names its file, and every section has a pointer", () => {
    const sources = filesUnder(SHARED).map((f) => ({ file: relative(ROOT, f), text: readFileSync(f, "utf8") }));
    const { pointers, problems } = sharedNoteProblems(sources, readFileSync(SHARED_NOTES, "utf8"));
    expect(problems, "the _shared pointers and docs/shared-notes.md disagree").toEqual([]);
    expect(pointers, "no pointers found: the pattern is not reading _shared").toBeGreaterThanOrEqual(32);
    for (const f of ["ai-fallback.ts", "posting-text.ts"]) {
      const own = sources.find((s) => s.file === relative(ROOT, join(SHARED, f)));
      expect([...(own?.text ?? "").matchAll(SHARED_POINTER)].length, `${f} keeps no pointer into the notes doc`).toBeGreaterThan(10);
    }
  });

  it("TEETH: the shared-notes check catches a dangling pointer, a section naming another file, and a section with no pointer", () => {
    const A = "supabase/functions/_shared/a.ts";
    const B = "supabase/functions/_shared/b.ts";
    const doc = `# notes\n\n## s1\n\n\`${A}\`, f. Above: \`f()\`\n\nwhy f\n\n## s2\n\n\`${B}\`, g. Above: \`g()\`\n\nwhy g\n`;
    const a = { file: A, text: "// f: docs/shared-notes.md#s1\nf();\n" };
    const b = { file: B, text: "/** g. docs/shared-notes.md#s2 */\ng();\n" };
    expect(sharedNoteProblems([a, b], doc)).toEqual({ pointers: 2, problems: [] });
    const dangling = sharedNoteProblems([a, b, { file: B, text: "// h: docs/shared-notes.md#s9\n" }], doc);
    expect(dangling.problems).toEqual([`${B} points to #s9, a section docs/shared-notes.md does not have`]);
    const crossed = sharedNoteProblems([{ file: A, text: "// docs/shared-notes.md#s1 docs/shared-notes.md#s2" }], doc);
    expect(crossed.problems).toEqual([expect.stringContaining(`${A} points to #s2, whose section names another file`)]);
    expect(sharedNoteProblems([a], doc).problems).toEqual(["docs/shared-notes.md section s2 has no pointer left in _shared"]);
    expect(sharedNoteProblems([a, b], `${doc}\n## notes\n\nx\n`).problems).toEqual([
      'docs/shared-notes.md heading "## notes" is not an sN anchor',
      "docs/shared-notes.md section notes has no pointer left in _shared",
    ]);
  });
});
