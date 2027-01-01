#!/usr/bin/env node
/**
 * JOB-BOARD'S UPLOAD, MEASURED BOTH WAYS THE EVIDENCE ALLOWS (fix/0101-job-board-size, job-board .135).
 *
 * Lovable packages a function as its own folder plus the WHOLE of supabase/functions/_shared
 * (src/test/a-function-deploys-from-its-own-folder-and-shared-only.test.ts), and refuses an upload
 * over its size limit; the old build keeps serving. What Lovable counts is not the raw bytes:
 *
 *   build  commit     raw bytes   escaped bytes  result
 *   .119   c9696192a  4,442,339   4,663,541      deployed (verifiedDeploys)
 *   .125   b61e3e72e  4,405,006   4,626,949      deployed
 *   .126   3ebc5b3f8  4,273,946   4,849,143      deployed (roadmap.md, 9109648e0)
 *   .130   28dfff716  4,313,117   4,893,054      REFUSED "as too large (4.5 MB upload: job-board 3.02 MB
 *                                                incl. sources.ts 1.77 MB, plus _shared 1.30 MB)" (ef0e22f50)
 *
 * Raw bytes cannot be the measure: .119-.125 deployed with more raw bytes than the refused .130, and
 * Lovable's own figures (3.02 + 1.30 = 4.32 MB raw) are under the 4.5 MB it refused at. What moved
 * between .125 and .130 is .126's raw U+000B field separators (88,544 of them then, 89,260 at .130):
 * one raw byte each, but an upload that escapes control characters (JSON writes "\u000b", six bytes)
 * pays more for each than for the two-character `\v` escape .125 wrote. The escaped tally here is
 * exactly that: every file's text through JSON.stringify, in UTF-8. It is the one measure consistent
 * with every deploy above (.126 in, .130 out), so it is the guard; the raw tally is kept as a second
 * line at the largest raw upload ever accepted.
 *
 * LIMITS. Neither line is Lovable's number (it is not published); each is the largest upload that
 * DEPLOYED under that measure, so a build at or under both is no bigger than one Lovable took:
 *   ESCAPED_GUARD 4,849,143 (.126)   ESCAPED_TRIGGER = guard - 150,000
 *   RAW_GUARD     4,442,339 (.119)   RAW_TRIGGER     = guard - 100,000
 * Over a trigger the round makes room before it adds bytes; over a guard the upload is bigger than
 * anything Lovable has accepted and must not merge. When Lovable next refuses or accepts a bigger
 * upload, move the guard to the new evidence and say which deploy it came from.
 *
 *   node scripts/job-board-upload-size.mjs            # the working copy of the tracked files
 *   node scripts/job-board-upload-size.mjs --ref HEAD # a commit, as git holds it
 * Exit 0 under both triggers, 1 over a trigger, 2 over a guard.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
export const DIRS = ["supabase/functions/job-board", "supabase/functions/_shared"];
export const ESCAPED_GUARD = 4_849_143;
export const ESCAPED_TRIGGER = ESCAPED_GUARD - 150_000;
export const RAW_GUARD = 4_442_339;
export const RAW_TRIGGER = RAW_GUARD - 100_000;

/** One file's bytes both ways: raw, and its text as a JSON string (control characters escaped). */
export function sizesOf(buf) {
  return { raw: buf.length, escaped: Buffer.byteLength(JSON.stringify(buf.toString("utf8")), "utf8") };
}

/** Sum of sizesOf over named buffers. */
export function tally(buffers) {
  let raw = 0, escaped = 0;
  for (const b of buffers) { const s = sizesOf(b); raw += s.raw; escaped += s.escaped; }
  return { raw, escaped };
}

const git = (...args) => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));
  return execFileSync("git", args, { cwd: ROOT, env, maxBuffer: 256 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
};

/** The tracked files of job-board and _shared, read from a commit (ref) or from the working copy (no ref). */
export function uploadBuffers(ref) {
  if (ref) {
    const names = git("ls-tree", "-r", "--name-only", ref, "--", ...DIRS).toString("utf8").split("\n").filter(Boolean);
    return names.map((n) => git("cat-file", "blob", `${ref}:${n}`));
  }
  const names = git("ls-files", "-z", "--", ...DIRS).toString("utf8").split("\0").filter(Boolean);
  return names.filter((n) => existsSync(resolve(ROOT, n))).map((n) => readFileSync(resolve(ROOT, n)));
}

/** null when both tallies fit under their triggers; otherwise what is wrong, naming the line crossed. */
export function overTheLines(t, lines = { ESCAPED_GUARD, ESCAPED_TRIGGER, RAW_GUARD, RAW_TRIGGER }) {
  if (!(t.raw > 0) || !(t.escaped > 0)) return `no tally: ${JSON.stringify(t)}`;
  const out = [];
  if (t.escaped > lines.ESCAPED_GUARD) out.push(`escaped ${t.escaped} is over the ${lines.ESCAPED_GUARD} guard: bigger than any upload Lovable has accepted`);
  else if (t.escaped > lines.ESCAPED_TRIGGER) out.push(`escaped ${t.escaped} is over the ${lines.ESCAPED_TRIGGER} trigger (${lines.ESCAPED_GUARD - t.escaped} under the guard): a room step comes first`);
  if (t.raw > lines.RAW_GUARD) out.push(`raw ${t.raw} is over the ${lines.RAW_GUARD} guard: bigger than any upload Lovable has accepted`);
  else if (t.raw > lines.RAW_TRIGGER) out.push(`raw ${t.raw} is over the ${lines.RAW_TRIGGER} trigger (${lines.RAW_GUARD - t.raw} under the guard): a room step comes first`);
  return out.length ? out.join("; ") : null;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--ref");
  const ref = i >= 0 ? process.argv[i + 1] : undefined;
  const t = tally(uploadBuffers(ref));
  const fmt = (n) => n.toLocaleString("en-US");
  console.log(`job-board upload (${ref ?? "working copy"}): escaped ${fmt(t.escaped)} (trigger ${fmt(ESCAPED_TRIGGER)}, guard ${fmt(ESCAPED_GUARD)}, ${fmt(ESCAPED_GUARD - t.escaped)} under it); raw ${fmt(t.raw)} (trigger ${fmt(RAW_TRIGGER)}, guard ${fmt(RAW_GUARD)}, ${fmt(RAW_GUARD - t.raw)} under it)`);
  const why = overTheLines(t);
  if (why) { console.log(`OVER: ${why}`); process.exit(t.escaped > ESCAPED_GUARD || t.raw > RAW_GUARD ? 2 : 1); }
}
