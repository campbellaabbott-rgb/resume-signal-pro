#!/usr/bin/env node
// THE DEPLOY LEDGER: what production is missing, computed, never typed.
//
// Every deploy mistake of October 2026 was a hand-written list: a migration no
// message named (20261001090000 sat unapplied for a week), a superseded file
// that must never apply (20260928003117), functions changed without a build
// bump (generate-resume-roast, send-scan-report), a message naming builds the
// branch no longer carried. This script reads the repo and production and
// prints the gap, plus the Lovable message that closes it.
//
//   node scripts/deploy-ledger.mjs            # report for HEAD
//   node scripts/deploy-ledger.mjs --message  # also print the Lovable message (only from origin/main)
//   node scripts/deploy-ledger.mjs --draft    # a labelled preview of it from any checkout (not sendable)
//   node scripts/deploy-ledger.mjs --json     # machine-readable
//   node scripts/deploy-ledger.mjs --record-deploy  # the verifiedDeploys entry for this commit once it verified (from GitHub main only)
//   node scripts/deploy-ledger.mjs --against <git-ref> [--against <git-ref> ...] [--main <git-ref>] [--head <git-ref>]
//                                             # integration check, no network (exit 3 on a violation)
//   node scripts/deploy-ledger.mjs --overlap <git-ref> [<git-ref> ...] [--main <git-ref>]
//                                             # parallel branches' shared files and functions, no network
//                                             # (exit 4 when one is not declared in sharedFiles)
//   node scripts/deploy-ledger.mjs --push-verdict <git-ref>
//                                             # the Deploy workflow's verify job: every function the commits
//                                             # from <git-ref> to HEAD changed must answer HEAD's build or later
//                                             # (OPTIONS preflights only; GitHub annotations; exit 1 when one does not)
//
// Read-only: OPTIONS preflights (no function logic runs), `git fetch origin
// main` and git/file reads; --against makes no network call at all. Policy
// (never-apply, hold-until-verified, migration order, reservations) lives in
// docs/deploy-ledger.json; the rules are in docs/DEPLOY-LEDGER.md. Exit 2:
// MUST BUMP. Exit 3: --against found a function whose code moved without a
// later build. Exit 4: a function's preflight did not answer, so the ledger
// could not check it. Exit 5: --message refused, HEAD is not origin/main.
// Exit 6: a migrationOrder rule cannot be met. Exit 7: an unapplied
// migration defines or alters an object that an applied migration with a
// LATER stamp defines (a late-stamped deploy would revert it). Exit 8: a
// function's live build is later than the one main carries (main is behind
// production). In --overlap mode, exit 4 means two refs change a file or a
// function that sharedFiles gives no owner.
//
// Importing this module runs nothing: the report runs only when the file is
// the entry point, so the pure rules below are testable without git or a
// network (src/test/an-integration-reused-a-build-string-on-different-code.test.ts).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// fileURLToPath, never URL.pathname: the repo path has spaces (%20 breaks fs).
const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const FN_DIR = join(ROOT, "supabase/functions");
const MIG_DIR = join(ROOT, "supabase/migrations");
const DRIZZLE_DIR = join(ROOT, "drizzle/migrations");
const SITE_URL = "https://resumebooster.work";
const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 }).trim();

// ── functions ───────────────────────────────────────────────────────────────
/** The build string a function's preflight should answer, read from its source. */
export function buildOf(fn, src) {
  if (!src) return null;
  const esc = fn.replace(/[-]/g, "\\-");
  const lit = new RegExp(`["'\`](${esc}\\.\\d{4}-\\d{2}-\\d{2}\\.[A-Za-z0-9-]+)["'\`]`).exec(src);
  if (lit) return readable(lit[1]);
  const tpl = /\$\{FN_NAME\}\.(\d{4}-\d{2}-\d{2}\.[A-Za-z0-9-]+)/.exec(src);
  const name = /const FN_NAME\s*=\s*["']([^"']+)["']/.exec(src);
  if (tpl && name && name[1] === fn) return readable(`${fn}.${tpl[1]}`);
  const bv = /const BUILD_VERSION\s*=\s*["'](\d{4}-\d{2}-\d{2}\.[A-Za-z0-9-]+)["']/.exec(src);
  if (bv) return readable(`${fn}.${bv[1]}`);
  return null;
}

/**
 * A build the ledger can order: "fn.YYYY-MM-DD.N" where N is a plain number
 * with no leading zero. "fn.2026-10-09.04" names the same position as ".4"
 * under a numeric comparison, so it would pass as a new build on moved code
 * (and read live-ahead in the live report, never deployed): it is unreadable.
 */
const BUILD_TAIL = /\.(\d{4}-\d{2}-\d{2})\.(0|[1-9]\d*)$/;
export function readableBuild(b) {
  return typeof b === "string" && BUILD_TAIL.test(b);
}
const readable = (b) => (readableBuild(b) ? b : null);

/** a >= b for readable builds of one function (date first, then the numeric N); false for anything else. */
export function buildAtLeast(a, b) {
  if (!a || !b) return false;
  const pa = BUILD_TAIL.exec(a), pb = BUILD_TAIL.exec(b);
  if (!pa || !pb) return false;
  if (a.slice(0, a.length - pa[0].length) !== b.slice(0, b.length - pb[0].length)) return false;
  if (pa[1] !== pb[1]) return pa[1] > pb[1];
  return Number(pa[2]) >= Number(pb[2]);
}

/**
 * True when a diff of `fn`'s index.ts only RELABELS the build: every changed
 * line carries the function's own marker (the literal "fn.YYYY-MM-DD.N", the
 * `${FN_NAME}.YYYY-MM-DD.N` template, or the value of `const BUILD_VERSION =`),
 * and with that marker masked the removed lines and the added lines are the
 * same lines. Such a difference moves no behaviour, so the --against rule does
 * not ask it for a later build (an integration may give a function a stamp
 * that sorts below a branch's when a guard forbids the branch's date, as the
 * pass checkout's does). A line that changes anything besides the marker
 * (code beside the declaration, a comment turned into code) is moved code.
 */
export function onlyMarkerLines(fn, diffLines) {
  const esc = fn.replace(/[-]/g, "\\-");
  const SEQ = "\\d{4}-\\d{2}-\\d{2}\\.[A-Za-z0-9-]+";
  const masks = [
    [new RegExp(`(?<![A-Za-z0-9_-])${esc}\\.${SEQ}`, "g"), "<BUILD>"],
    [new RegExp(`\\$\\{FN_NAME\\}\\.${SEQ}`, "g"), "<BUILD>"],
    [new RegExp(`(const\\s+BUILD_VERSION\\s*=\\s*["'\`])${SEQ}`, "g"), "$1<BUILD>"],
  ];
  const changed = diffLines.filter((l) => /^[-+]/.test(l) && !/^(---|\+\+\+) /.test(l));
  if (!changed.length) return false;
  const side = { "-": [], "+": [] };
  for (const l of changed) {
    let body = l.slice(1);
    let hit = false;
    for (const [re, to] of masks) body = body.replace(re, (...m) => { hit = true; return to.replace("$1", m[1]); });
    if (!hit) return false;
    side[l[0]].push(body);
  }
  const removed = side["-"].sort(), added = side["+"].sort();
  return removed.length === added.length && removed.every((x, i) => x === added[i]);
}

/**
 * THE --against RULE (docs/DEPLOY-LEDGER.md §2). For every function whose code
 * differs between a ref and HEAD (`changed`), HEAD's build must sort at or
 * after the ref's (buildAtLeast) AND be a different string: the same string on
 * different code is the October collision class (three branches shipped
 * send-search-digest.2026-10-09.1 on three different bundles). `allowEqual`
 * names strings a ref may share with HEAD: at most the one job-board version
 * reserved to the workstream both the ref and HEAD belong to, while main does
 * not carry it (sharedReservation). Pure: no git, no network.
 *
 *   entries: [{ fn, ref: build|null, head: build|null, changed: boolean }]
 *   returns: [{ fn, ref, head, reason }]
 */
export function againstViolations(entries, { allowEqual = new Set() } = {}) {
  const out = [];
  for (const e of entries) {
    if (!e.changed) continue;
    if (!readableBuild(e.head)) { out.push({ ...pick(e), reason: "its code changed and it carries no build the ledger can read" }); continue; }
    if (!e.ref) continue; // a new function, or a marker added: nothing earlier to sort after
    if (e.head === e.ref) {
      if (!allowEqual.has(e.head)) out.push({ ...pick(e), reason: "same build string on different code" });
      continue;
    }
    if (!buildAtLeast(e.head, e.ref)) out.push({ ...pick(e), reason: "HEAD's build sorts before the ref's" });
  }
  return out;
}
const pick = (e) => ({ fn: e.fn, ref: e.ref ?? null, head: e.head ?? null });

/** Job-board versions reserved to any workstream (docs/deploy-ledger.json reservations), as full build strings. */
export function reservedJobBoardBuilds(policy) {
  return new Set(Object.values(policy?.reservations ?? {})
    .map((r) => r?.jobBoard)
    .filter((v) => typeof v === "string" && readableBuild(`job-board.${v}`))
    .map((v) => `job-board.${v}`));
}

/**
 * The workstream a branch belongs to: the reservation whose `branches` list
 * names it (an entry ending in "/" is a prefix, any other an exact name), with
 * any "origin/" or "refs/heads/" in front of the name ignored. null for a
 * commit id or a branch no reservation names.
 */
export function workstreamOf(policy, refName) {
  const name = String(refName ?? "").replace(/^refs\/(heads|remotes)\//, "").replace(/^origin\//, "");
  if (!name) return null;
  for (const [ws, r] of Object.entries(policy?.reservations ?? {})) {
    for (const b of Array.isArray(r?.branches) ? r.branches : []) {
      if (typeof b === "string" && b && (b.endsWith("/") ? name.startsWith(b) && name.length > b.length : name === b)) return ws;
    }
  }
  return null;
}

/**
 * THE ONE STRING A REF MAY SHARE WITH HEAD (docs/DEPLOY-LEDGER.md §2): the
 * job-board version reserved to the workstream that owns the ref, and only
 * when HEAD belongs to that same workstream and main does not already carry
 * that version or a later one. Another workstream's reservation, a version
 * main has deployed (wave 2's .91), or a ref no reservation names shares
 * nothing. Pure: `head` and `mainJobBoard` are passed in.
 *
 *   returns: a Set holding zero or one full build string
 */
export function sharedReservation(policy, { ref, head, mainJobBoard = null }) {
  const ws = workstreamOf(policy, ref);
  if (!ws || workstreamOf(policy, head) !== ws) return new Set();
  const v = policy.reservations[ws]?.jobBoard;
  const build = typeof v === "string" ? `job-board.${v}` : null;
  if (!readableBuild(build)) return new Set();
  if (mainJobBoard && buildAtLeast(mainJobBoard, build)) return new Set();
  return new Set([build]);
}

/**
 * THE _shared MODULES A FUNCTION REACHES, CLOSED OVER _shared'S OWN IMPORTS
 * (S11-126). This used to be the `../_shared/x` specifiers in the function's
 * own files and nothing further, so a change to a module reached THROUGH
 * another (create-product-checkout imports pro.ts, and pro.ts imports
 * agent.ts) was never in the MUST BUMP diff, the --against diff or the
 * functions a push must answer for: the function shipped the new code under
 * its old build stamp. Each relative specifier is resolved against the file
 * that names it; one that lands inside _shared joins the set and is read in
 * turn. Pure: `seeds` are [path, text] pairs of the function's own files and
 * `read(path)` gives a _shared file's text, or null for one it cannot read
 * (still listed, as a direct import always was, but not followed).
 */
const SHARED_DIR = "supabase/functions/_shared/";
const RELATIVE_FROM = /from\s+["'](\.{1,2}\/[^"']+)["']/g;
export function sharedClosure(seeds, read) {
  const out = new Set();
  const queue = [];
  const visit = (from, text) => {
    for (const m of String(text ?? "").matchAll(RELATIVE_FROM)) {
      const p = posix.normalize(posix.join(posix.dirname(from), m[1]));
      if (!p.startsWith(SHARED_DIR) || out.has(p)) continue;
      out.add(p);
      const t = read(p);
      if (t !== null && t !== undefined) queue.push([p, t]);
    }
  };
  for (const [path, text] of seeds) visit(path, text);
  while (queue.length) visit(...queue.shift());
  return [...out].sort();
}

function sharedImports(fn, root = ROOT) {
  const dir = join(root, "supabase/functions", fn);
  const files = readdirSync(dir).filter((f) => f.endsWith(".ts"));
  const seeds = files.map((f) => [`supabase/functions/${fn}/${f}`, readFileSync(join(dir, f), "utf8")]);
  return sharedClosure(seeds, (p) => { try { return readFileSync(join(root, p), "utf8"); } catch { return null; } });
}

/**
 * The line of a function's index.ts that declares `build` (S14X-137): the
 * first line holding its YYYY-MM-DD.N that is not a comment line, which is
 * the line buildOf reads its marker from. 1-based; 0 when no line does. A
 * history note naming the build ("// 2026-11-08.1: ...") is a comment line
 * and never the declaration. Pure.
 */
export function declarationLine(fn, build, src) {
  const tail = BUILD_TAIL.exec(String(build ?? ""));
  if (!tail || !String(build).startsWith(`${fn}.`)) return 0;
  const seq = new RegExp(`(?<![0-9])${`${tail[1]}.${tail[2]}`.replace(/\./g, "\\.")}(?![0-9])`);
  const lines = String(src ?? "").split("\n");
  return lines.findIndex((l) => seq.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l)) + 1;
}

/**
 * The commit the live stamp proves deployed, and what changed in the
 * function's own folder or its _shared imports since (the MUST BUMP input).
 *
 * THE ANCHOR IS THE DECLARATION (S14X-137). It was `git log -1 -S<build>`:
 * the newest commit that changed how many times the build string appears in
 * index.ts. A comment that names the build (a history note, "kept from
 * 2026-11-08.1") changes that count, so the anchor jumped to the comment's
 * commit and every unbumped code change before it went unseen: on main of
 * 2026-11-15 six functions were anchored that way (agent-mcp on af016311,
 * where its declaration was written in b2ef3f25). Now it is the commit that
 * last wrote the declaration line (git blame of declarationLine at HEAD),
 * moved to the newest verified deploy of this very build when that deploy
 * came later. `root` is the checkout (a test points it at a throwaway repo).
 */
export function changedSinceStamp(fn, build, policy, { root = ROOT } = {}) {
  const run = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });
  const index = `supabase/functions/${fn}/index.ts`;
  let c = "";
  try {
    const n = declarationLine(fn, build, run("show", `HEAD:${index}`));
    if (n) c = run("blame", "-L", `${n},${n}`, "--porcelain", "HEAD", "--", index).split(/\s/)[0];
  } catch { /* no such file at HEAD, or no history */ }
  if (!/^[0-9a-f]{40,64}$/.test(c) || /^0+$/.test(c)) return { since: null, changed: [] };
  // A verified deploy that shipped this very build from a later commit proves
  // everything up to that commit is live: Lovable deploys the function as main
  // holds it, not as it was when the stamp was written. Only changes after the
  // newest such deploy are unproven (docs/deploy-ledger.json verifiedDeploys).
  for (const d of [...(policy?.verifiedDeploys ?? [])].reverse()) {
    if (d.functions?.[fn] !== build) continue;
    if (isAncestor(c, d.commit, root)) c = run("rev-parse", d.commit).trim();
    break;
  }
  const paths = [`supabase/functions/${fn}`, ...sharedImports(fn, root)];
  let changed = [];
  try { changed = run("diff", "--name-only", `${c}..HEAD`, "--", ...paths).split("\n").filter(Boolean); } catch { /* none */ }
  return { since: c.slice(0, 8), changed };
}

/**
 * The text of each function's code: its own .ts files (not the Deno or vitest
 * tests beside them) and the _shared modules it imports, the reach the rest
 * of the ledger uses. For callsAheadOfMigrations.
 */
function functionSources(fns, root = ROOT) {
  const out = new Map();
  for (const fn of fns) {
    const dir = join(root, "supabase/functions", fn);
    const own = readdirSync(dir).filter((f) => f.endsWith(".ts") && !/(_test|\.test)\.ts$/.test(f)).map((f) => join(dir, f));
    const shared = sharedImports(fn, root).map((p) => join(root, p)).filter((p) => existsSync(p));
    out.set(fn, [...own, ...shared].map((p) => readFileSync(p, "utf8")));
  }
  return out;
}

/**
 * A stamp in the source proves nothing unless the function sends it: the
 * ledger reads x-fn-build from the preflight, so a BUILD_VERSION that only
 * reaches a JSON body (layoff-filings) would read "to deploy" forever.
 */
function sendsBuildHeader(fn) {
  const dir = join(FN_DIR, fn);
  const own = readdirSync(dir).filter((f) => f.endsWith(".ts")).map((f) => join(dir, f));
  const shared = sharedImports(fn).map((p) => join(ROOT, p)).filter((p) => existsSync(p));
  return [...own, ...shared].some((p) => /x-fn-build/i.test(readFileSync(p, "utf8")));
}

// ── --against: git reads only ───────────────────────────────────────────────
// A path absent at the ref (a new function) is null, quietly.
const showAt = (ref, p) => { try { return execFileSync("git", ["show", `${ref}:${p}`], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] }); } catch { return null; } };
const filesAt = (ref, dir) => { try { return git("ls-tree", "-r", "--name-only", ref, "--", dir).split("\n").filter(Boolean); } catch { return []; } };
/** sharedClosure at a git ref: what fn's files there reach inside _shared there. */
function importsAt(ref, fn) {
  const own = filesAt(ref, `supabase/functions/${fn}`).filter((x) => x.endsWith(".ts"));
  return new Set(sharedClosure(own.map((f) => [f, showAt(ref, f) ?? ""]), (p) => showAt(ref, p)));
}
/** Does fn's code (its folder, or a _shared module it imports at either end) differ between ref and HEAD, its own marker line aside? */
function codeChanged(ref, fn, headRef = "HEAD") {
  const index = `supabase/functions/${fn}/index.ts`;
  const paths = [`supabase/functions/${fn}`, ...new Set([...importsAt(ref, fn), ...importsAt(headRef, fn)])];
  const names = git("diff", "--name-only", ref, headRef, "--", ...paths).split("\n").filter(Boolean);
  if (!names.length) return false;
  if (names.some((n) => n !== index)) return true;
  return !onlyMarkerLines(fn, git("diff", "-U0", ref, headRef, "--", index).split("\n"));
}
function isAncestor(a, b, root = ROOT) {
  try { execFileSync("git", ["merge-base", "--is-ancestor", a, b], { cwd: root, stdio: "ignore" }); return true; } catch { return false; }
}
export function runAgainst(refs, mainRef, policy, headRef = "HEAD") {
  const fns = filesAt(headRef, "supabase/functions")
    .map((p) => /^supabase\/functions\/([^/]+)\/index\.ts$/.exec(p)?.[1])
    .filter((f) => f && f !== "_shared")
    .sort();
  let bad = 0;
  // HEAD's branch name, so its workstream can be read; a detached HEAD has none.
  let headName = headRef;
  if (headRef === "HEAD") { try { headName = git("rev-parse", "--abbrev-ref", "HEAD"); } catch { headName = ""; } }
  const mainJobBoard = buildOf("job-board", showAt(mainRef, "supabase/functions/job-board/index.ts"));
  for (const ref of refs) {
    git("rev-parse", "--verify", `${ref}^{commit}`); // an unknown ref is an error, not an empty pass
    const deployable = isAncestor(ref, mainRef);
    const allowEqual = deployable ? new Set() : sharedReservation(policy, { ref, head: headName, mainJobBoard });
    const entries = fns.map((fn) => {
      const changed = codeChanged(ref, fn, headRef);
      const p = `supabase/functions/${fn}/index.ts`;
      return { fn, changed, ref: changed ? buildOf(fn, showAt(ref, p)) : null, head: changed ? buildOf(fn, showAt(headRef, p)) : null };
    });
    const moved = entries.filter((e) => e.changed);
    const v = againstViolations(entries, { allowEqual });
    const shared = moved.filter((e) => e.head && e.head === e.ref && allowEqual.has(e.head));
    console.log(`AGAINST ${ref}${deployable ? ` (contained in ${mainRef})` : ""}: ${moved.length} functions' code differs from ${headRef}; ${v.length} violation(s)`);
    for (const e of shared) console.log(`  RESERVED  ${e.fn.padEnd(32)} ${e.head} (${workstreamOf(policy, ref)}'s reservation, shared with its own undeployed branch; docs/deploy-ledger.json)`);
    for (const x of v) console.log(`  VIOLATION ${x.fn.padEnd(32)} ref ${x.ref ?? "-"}  HEAD ${x.head ?? "-"}  (${x.reason})`);
    bad += v.length;
  }
  return bad;
}

// ── --overlap: parallel branches must not share files unless one owns them ───
/**
 * The workstream that owns a path, from docs/deploy-ledger.json `sharedFiles`
 * (path -> workstream). A key ending in "/" covers every path under it, so
 * "supabase/functions/agent-mcp/" declares that function's whole folder; a
 * function is also declared by "fn:<name>". The longest matching key wins.
 * Pure. Returns the owner string, or null when nothing declares the path.
 */
export function sharedOwner(sharedFiles, path) {
  const map = sharedFiles && typeof sharedFiles === "object" ? sharedFiles : {};
  let best = null;
  for (const [k, v] of Object.entries(map)) {
    if (k.startsWith("_") || typeof v !== "string" || !v) continue;
    const hit = k === path || (k.endsWith("/") && path.startsWith(k));
    if (hit && (!best || k.length > best.k.length)) best = { k, v };
  }
  return best ? best.v : null;
}

/**
 * THE OVERLAP RULE (docs/DEPLOY-LEDGER.md §6). Parallel branches must change
 * disjoint files, or the ledger must name who owns each file they share.
 * `changes` is one entry per ref: { ref, files: [path], functions: [name] },
 * each the ref's own diff from its merge-base with main. A file or a function
 * changed by two or more refs is an overlap; it is DECLARED only when
 * `sharedFiles` names an owner and that owner is a workstream in
 * `reservations` (an owner nobody reserved is a typo, not a decision). Pure:
 * no git, no network.
 *
 *   returns { files: [{ path, refs, owner, declared }], functions: [{ fn, refs, owner, declared }], undeclared: number }
 */
export function overlapReport(changes, policy = {}) {
  const known = new Set(Object.keys(policy?.reservations ?? {}));
  const judge = (owner) => owner !== null && known.has(owner);
  const multi = (key) => {
    const by = new Map();
    for (const c of changes ?? []) for (const x of new Set(c[key] ?? [])) by.set(x, [...(by.get(x) ?? []), c.ref]);
    return [...by.entries()].filter(([, refs]) => refs.length > 1).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  };
  const files = multi("files").map(([path, refs]) => {
    const owner = sharedOwner(policy?.sharedFiles, path);
    return { path, refs, owner, declared: judge(owner) };
  });
  const functions = multi("functions").map(([fn, refs]) => {
    const owner = sharedOwner(policy?.sharedFiles, `fn:${fn}`) ?? sharedOwner(policy?.sharedFiles, `supabase/functions/${fn}/`);
    return { fn, refs, owner, declared: judge(owner) };
  });
  return { files, functions, undeclared: [...files, ...functions].filter((x) => !x.declared).length };
}

/**
 * The changed _shared modules at `ref` and every _shared module there that
 * reaches one of them through _shared's own imports (S11-126): a function
 * importing pro.ts runs a changed agent.ts. Read from _shared's small files
 * only, then handed to the one `git grep` below.
 */
function sharedReachingAt(ref, changed) {
  if (!changed.length) return [];
  const importers = new Map();
  for (const f of filesAt(ref, SHARED_DIR.slice(0, -1)).filter((x) => x.endsWith(".ts"))) {
    // A reader that follows nothing gives the file's direct imports alone.
    for (const p of sharedClosure([[f, showAt(ref, f) ?? ""]], () => null)) {
      if (!importers.has(p)) importers.set(p, new Set());
      importers.get(p).add(f);
    }
  }
  const out = new Set(changed);
  const queue = [...changed];
  while (queue.length) {
    for (const f of importers.get(queue.shift()) ?? []) if (!out.has(f)) { out.add(f); queue.push(f); }
  }
  return [...out].sort();
}

/**
 * The functions a set of changed paths reaches at `ref`: every function whose
 * own folder changed, and every function that imports a changed _shared
 * module there, directly or through another _shared module (the same reach
 * the ledger's MUST BUMP and --against use).
 */
function functionsTouched(ref, files) {
  const out = new Set();
  for (const f of files) {
    const m = /^supabase\/functions\/([^/]+)\//.exec(f);
    if (m && m[1] !== "_shared") out.add(m[1]);
  }
  const shared = sharedReachingAt(ref, files.filter((f) => f.startsWith(SHARED_DIR)));
  if (shared.length) {
    // One `git grep` at the ref for the import specifiers, not a read of every
    // function's files (that took minutes on job-board's 4 MB catalogue).
    // --text: a file holding a NUL byte is still searched.
    let hits = "";
    try {
      hits = execFileSync("git", ["grep", "--text", "-l", "-F", ...shared.flatMap((p) => ["-e", `../_shared/${p.slice("supabase/functions/_shared/".length)}`]), ref, "--", "supabase/functions"],
        { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });
    } catch { /* exit 1: no function imports them */ }
    for (const l of hits.split("\n")) {
      const m = /^[^:]+:supabase\/functions\/([^/]+)\//.exec(l);
      if (m && m[1] !== "_shared") out.add(m[1]);
    }
  }
  return [...out].sort();
}

/**
 * The listed refs a ref is BUILT ON (docs/DEPLOY-LEDGER.md §6): every other
 * ref with which it shares commits main does not have, where it is the one
 * that went further. A branch cut from wave4/integration carries all of
 * wave 4's changes; diffed from its merge-base with main alone, each of them
 * would read as its own, and it would overlap wave 4 on every file wave 4
 * touched. Returns [{ ref, fork }], fork being the shared commit. A ref that
 * is itself an ancestor of the other (the base, not the stack) has none.
 */
function stackedOn(i, refs, tips, mainRef) {
  const out = [];
  for (let j = 0; j < refs.length; j++) {
    if (j === i) continue;
    let fork;
    try { fork = git("merge-base", tips[i], tips[j]); } catch { continue; } // unrelated histories share nothing
    if (fork === tips[i]) continue; // refs[i] is the base refs[j] is built on
    if (isAncestor(fork, mainRef)) continue; // they share only main
    out.push({ ref: refs[j], fork });
  }
  return out;
}

/**
 * What git makes of a stack's fork and the ref's main base on its own: the
 * tree `git merge-tree --write-tree` writes (conflicted files keep their
 * markers). A file the ref holds exactly as that tree has it came from the
 * stack or from main, not from the ref.
 */
function automaticMerge(fork, base) {
  let out;
  try { out = execFileSync("git", ["merge-tree", "--write-tree", fork, base], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] }); }
  catch (e) { out = String(e?.stdout ?? ""); } // exit 1 means conflicts; the tree is still the first line
  const tree = out.split("\n")[0].trim();
  if (!/^[0-9a-f]{40,64}$/.test(tree)) throw new Error(`git merge-tree ${fork} ${base} wrote no tree`);
  return tree;
}

/**
 * --overlap: git reads only. Each ref is diffed from its merge-base with
 * `mainRef`; a ref built on other listed refs keeps only the files it holds
 * differently from every one of its stacks merged with main (stackedOn,
 * automaticMerge), so it is judged by its own changes and not by the branch
 * it was cut from. A change two refs share from before they forked is
 * neither's own. Returns the undeclared count.
 */
export function runOverlap(refs, mainRef, policy) {
  const tips = refs.map((ref) => git("rev-parse", "--verify", `${ref}^{commit}`)); // an unknown ref is an error, not an empty pass
  const changes = refs.map((ref, i) => {
    const base = git("merge-base", ref, mainRef);
    let files = git("diff", "--name-only", base, ref).split("\n").filter(Boolean);
    const stacks = stackedOn(i, refs, tips, mainRef);
    for (const s of stacks) {
      const mine = new Set(git("diff", "--name-only", automaticMerge(s.fork, base), ref).split("\n").filter(Boolean));
      files = files.filter((f) => mine.has(f));
    }
    return { ref, base, stacks, files, functions: functionsTouched(ref, files) };
  });
  const r = overlapReport(changes, policy);
  console.log(`OVERLAP across ${refs.length} ref(s), each diffed from its merge-base with ${mainRef} (git only, no network)`);
  for (const c of changes) {
    const on = c.stacks.length ? `; built on ${c.stacks.map((s) => `${s.ref} (fork ${s.fork.slice(0, 8)})`).join(", ")}, so only what it holds differently from each` : "";
    console.log(`  ${c.ref}: ${c.files.length} files, ${c.functions.length} functions (since ${c.base.slice(0, 8)}${on})`);
  }
  const line = (x, name) => {
    const who = x.declared ? `owned by ${x.owner}` : x.owner ? `sharedFiles names "${x.owner}", which no reservation is` : "no owner in sharedFiles";
    console.log(`  ${x.declared ? "DECLARED  " : "UNDECLARED"} ${name.padEnd(48)} ${who}; changed by ${x.refs.join(", ")}`);
  };
  console.log(`Files changed by more than one ref: ${r.files.length}`);
  for (const x of r.files) line(x, x.path);
  console.log(`Functions changed by more than one ref: ${r.functions.length}`);
  for (const x of r.functions) line(x, x.fn);
  console.log(r.undeclared
    ? `${r.undeclared} undeclared overlap(s): give each file one owner in docs/deploy-ledger.json sharedFiles, or move the change to one branch (docs/DEPLOY-LEDGER.md §6).`
    : `No undeclared overlap.`);
  return r.undeclared;
}

/**
 * One preflight's x-fn-build: the header's value, null when the function
 * answered without one, undefined when nothing answered (a network error or
 * the 20 s clock). A function that did not answer is tried once more before it
 * is reported "unreachable", and an unreachable row is a gap, never a pass
 * (S11-048: with every preflight failing, the ledger listed 0 to deploy,
 * exited 0, and section 49 printed PASS).
 */
export async function liveBuild(base, fn, { tries = 2, timeoutMs = 20_000, pauseMs = 1_500 } = {}) {
  for (let t = 0; t < tries; t++) {
    if (t > 0 && pauseMs > 0) await new Promise((r) => setTimeout(r, pauseMs));
    try {
      const r = await fetch(`${base}/functions/v1/${fn}`, { method: "OPTIONS", signal: AbortSignal.timeout(timeoutMs) });
      return r.headers.get("x-fn-build");
    } catch { /* tried again, then unreachable */ }
  }
  return undefined;
}

/**
 * WHICH COMMIT THE SITE SERVES (S11-124). Every production build writes
 * /build.json naming the commit it was built from (vite.config.ts
 * buildStamp). Until it did, the message could only say "publish again only
 * if the site does not serve this commit", which nobody could check, so the
 * frontend could be ahead of or behind its functions unseen. One GET, with a
 * fresh copy asked for. Returns { sha, source } or { error }: an answer that
 * is not JSON is the host's app page standing in for a missing file.
 */
export async function servedBuild(site, { timeoutMs = 20_000, fetchImpl = fetch } = {}) {
  let r;
  try {
    r = await fetchImpl(`${site}/build.json`, { cache: "no-store", headers: { "cache-control": "no-cache" }, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    return { error: `it did not answer (${String(e?.name ?? e).slice(0, 60)})` };
  }
  if (!r.ok) return { error: `it answered HTTP ${r.status}` };
  let j;
  try { j = JSON.parse(await r.text()); } catch { return { error: "it is not JSON: the host served its app page, so this build wrote no build.json" }; }
  const sha = typeof j?.sha === "string" ? j.sha.trim().toLowerCase() : "";
  if (!/^[0-9a-f]{7,64}$/.test(sha)) return { error: `it names no commit (${JSON.stringify(j?.sha ?? null).slice(0, 40)}${j?.source ? `, ${String(j.source).slice(0, 40)}` : ""})` };
  return { sha, source: typeof j?.source === "string" ? j.source : null };
}

/**
 * The frontend step's verdict: FRONTEND LIVE when the site serves this
 * commit or one that contains it, PUBLISH otherwise, with the reason. Pure:
 * `contains(a, b)` answers whether commit a has commit b in its history
 * (git merge-base --is-ancestor b a), and is false for a commit it cannot
 * read. `served` null means it was not read, and the message keeps its
 * unchecked line.
 */
export function frontendVerdict(head, served, contains = () => false) {
  if (!served) return null;
  const short = (x) => String(x).slice(0, 12);
  if (served.error) return { live: false, sha: null, line: `PUBLISH the frontend: the site's /build.json could not be read (${served.error}), so the ledger cannot tell which commit it serves.` };
  const a = served.sha, b = String(head).toLowerCase();
  if (a.startsWith(b) || b.startsWith(a)) return { live: true, sha: a, line: `FRONTEND LIVE at ${short(a)}, this commit (the site's /build.json): publish nothing.` };
  if (contains(a, b)) return { live: true, sha: a, line: `FRONTEND LIVE at ${short(a)}, which contains this commit (the site's /build.json): publish nothing.` };
  return { live: false, sha: a, line: `PUBLISH the frontend: the site serves ${short(a)} (its /build.json), not this commit.` };
}

/** The publishable key this checkout's site ships (.env), or the environment's. */
function anonKey() {
  if (process.env.VITE_SUPABASE_PUBLISHABLE_KEY) return process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  try {
    const m = /^VITE_SUPABASE_PUBLISHABLE_KEY="?([^"\n]+)"?/m.exec(readFileSync(join(ROOT, ".env"), "utf8"));
    return m ? m[1].trim() : null;
  } catch { return null; }
}

/**
 * get_cron_health's rows (anon-readable aggregates: job name, schedule,
 * active, run counts; never a command), read with a GET, which PostgREST runs
 * in a read-only transaction. null when it could not be read.
 */
async function cronHealth(base, { timeoutMs = 20_000 } = {}) {
  const key = anonKey();
  if (!key) return null;
  try {
    const r = await fetch(`${base}/rest/v1/rpc/get_cron_health?p_hours=24`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(timeoutMs) });
    if (!r.ok) return null;
    const j = await r.json();
    return Array.isArray(j) ? j : null;
  } catch { return null; }
}

/** A row's state from what the repo carries (`want`) and what the preflight answered (`have`). Pure. */
export function rowState(want, have) {
  if (!want) return "no-marker";
  if (have === undefined) return "unreachable";
  if (!have) return "deploy (no live header)";
  return buildAtLeast(have, want) ? (have === want ? "live" : "live-ahead") : "deploy";
}

/**
 * Does the row's function answer `need` or later now, and still after this
 * message? Its live build must reach `need`, and a deploy in the message
 * (a rollback included) must not take it below. State "deploy" alone does not
 * say no: with job-board .96 live and main at .98 (fix/post-deploy,
 * 2026-11-01), the rules that asked `state === "live" || "live-ahead"` read
 * .96 as short of .93, re-dated the Privacy page in the draft and printed the
 * held prune's condition "not live". No live header or no answer is never
 * enough. Pure.
 */
export function answersAtLeast(r, need) {
  if (!r || !buildAtLeast(r.have, need)) return false;
  return r.state === "live" || r.state === "live-ahead" || buildAtLeast(r.want, need);
}

async function pool(items, n, f) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await f(items[k]); } }));
  return out;
}

// ── --push-verdict: the Deploy workflow's verify job ───────────────────────
/**
 * THE DEPLOY CHECK VERIFIED ONE FUNCTION (S14X-139). .github/workflows/
 * deploy.yml announced "Deploy verified" after comparing job-board's
 * BUILD_VERSION with this commit's, whatever the push changed: a push that
 * changed mail-watch went green on job-board's build while mail-watch served
 * an older one, and a push that changed no function went red whenever
 * job-board lagged main.
 *
 * Now the verify job judges the functions the push changed (their own
 * folders, and every function importing a _shared module it changed), each
 * by the same rule as the ledger's rows: the build its preflight answers must
 * be this commit's or later. `rows` are { fn, want, have, state } as rowState
 * names them. Pure. Returns { ok, notice: { title, text } | null, errors:
 * [{ title, text }] }; the texts are GitHub annotations, one line each.
 */
export function pushVerdict(rows) {
  if (!rows.length) return { ok: true, warnings: [], notice: { title: "No function changed", text: "this push changed no edge function, so no live build was compared" }, errors: [] };
  const behind = rows.filter((r) => r.state === "deploy" || r.state === "deploy (no live header)");
  const unread = rows.filter((r) => r.state === "unreachable" || r.state === "no-marker");
  const errors = [];
  // BEHIND IS A WARNING, NOT A RED RUN (2026-12-20). Every function deploy is
  // the owner's Lovable step, so between a merge and that deploy production
  // lags main by design, and a red Deploy run on every such merge was noise
  // that hid the red worth reading. The warning still names each function and
  // both builds, and the verify battery's sections 78 and S14X-139b read it by
  // its title. A function that does not answer or names no build stays red:
  // that is a run that compared nothing.
  const warnings = [];
  if (behind.length) {
    warnings.push({ title: "Deployed code is not this commit", text: `${behind.map((r) => `${r.fn} serves '${r.have || "no build header"}' and this commit is '${r.want}'`).join("; ")}. Either the Lovable deploy has not run yet (re-run this job after it does) or it shipped stale code, which happened twice on 2026-08-07.` });
  }
  if (unread.length) {
    errors.push({ title: "Deploy not verified", text: `${unread.map((r) => (r.state === "no-marker" ? `${r.fn} names no build its preflight sends` : `${r.fn} did not answer its preflight`)).join("; ")}, so nothing was compared for ${unread.length === 1 ? "it" : "them"}.` });
  }
  if (errors.length) return { ok: false, notice: null, errors, warnings };
  if (warnings.length) return { ok: true, notice: null, errors, warnings };
  return { ok: true, warnings, notice: { title: "Deploy verified", text: `${rows.length} function(s) this push changed serve this commit's builds or later: ${rows.map((r) => r.have).join(", ")}` }, errors: [] };
}

/** --push-verdict: the rows for the functions changed from `from` to HEAD, judged by pushVerdict. Returns the exit code. */
async function runPushVerdict(from, policy) {
  const say = (kind, a) => console.log(`::${kind} title=${a.title}::${a.text}`);
  let files;
  try {
    if (!from) throw new Error("no ref was given");
    files = execFileSync("git", ["diff", "--name-only", from, "HEAD"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] }).split("\n").filter(Boolean);
  } catch (e) {
    say("error", { title: "Deploy not verified", text: `what this push changed could not be listed from ${from ?? "(none)"} (${String(e?.stderr || e?.message || e).split("\n")[0].slice(0, 160)}), so nothing was compared.` });
    return 1;
  }
  const fns = functionsTouched("HEAD", files).filter((fn) => existsSync(join(FN_DIR, fn, "index.ts")));
  const rows = await pool(fns, 8, async (fn) => {
    const stamp = buildOf(fn, readFileSync(join(FN_DIR, fn, "index.ts"), "utf8"));
    const want = stamp && sendsBuildHeader(fn) ? stamp : null;
    const have = await liveBuild(policy.supabaseUrl, fn);
    return { fn, want, have: have ?? null, state: rowState(want, have) };
  });
  console.log(`this push: ${files.length} file(s) changed from ${from}, ${rows.length} function(s) to compare`);
  for (const r of rows) console.log(`  ${r.fn.padEnd(32)} this commit ${r.want ?? "(names no build)"}  live ${r.have ?? "(none)"}  ${r.state}`);
  const v = pushVerdict(rows);
  if (v.notice) say("notice", v.notice);
  for (const w of v.warnings ?? []) say("warning", w);
  for (const e of v.errors) say("error", e);
  return v.ok ? 0 : 1;
}

// ── migrations ──────────────────────────────────────────────────────────────
/** The staged-runner record Lovable writes (drizzle/migrations): how many stubs, and the newest. */
// ── late stamps (spec 2026-10-11 §3.3) ──────────────────────────────────────
const SQL_NAME = String.raw`(?:"?public"?\.)?"?([A-Za-z_][A-Za-z0-9_]*)"?`;
const DEFINES = new RegExp(String.raw`\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:UNIQUE\s+)?(?:MATERIALIZED\s+VIEW|FUNCTION|PROCEDURE|TABLE|VIEW|TYPE|SEQUENCE|INDEX|TRIGGER)\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?${SQL_NAME}`, "gi");
const ALTERS = new RegExp(String.raw`\b(?:ALTER|DROP)\s+(?:MATERIALIZED\s+VIEW|FUNCTION|PROCEDURE|TABLE|VIEW|TYPE|SEQUENCE|INDEX|TRIGGER)\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?${SQL_NAME}`, "gi");

/**
 * The objects one migration defines, and every object it defines, alters or
 * drops, by bare lower-case name (a function by its name alone, whatever its
 * arguments: two overloads are one name here, which can only over-report).
 * Comments are removed first, so a name written in prose is no object. Pure.
 */
export function objectsOf(sql) {
  const code = String(sql ?? "").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
  const defines = new Set([...code.matchAll(DEFINES)].map((m) => m[1].toLowerCase()));
  const touches = new Set([...defines, ...[...code.matchAll(ALTERS)].map((m) => m[1].toLowerCase())]);
  // What this file could put back over a later definition (2026-12-14): a
  // CREATE ... IF NOT EXISTS does nothing to an object that exists, so it
  // reverts nothing; pg_temp is the session's scratch schema, never a stored
  // object (DROP TABLE IF EXISTS pg_temp.x read as an object named pg_temp).
  const reverts = new Set([
    ...[...code.matchAll(DEFINES)].filter((m) => !/\bIF\s+NOT\s+EXISTS\b/i.test(m[0])).map((m) => m[1].toLowerCase()),
    ...[...code.matchAll(ALTERS)].map((m) => m[1].toLowerCase()),
  ].filter((o) => o !== "pg_temp"));
  return { defines, touches, reverts };
}

/**
 * THE LATE-STAMP RULE (spec 2026-10-11 §3.3). A migration stamp need not sort
 * in deploy order: wave 4's 20261011* deploys after profiles' 20261012*. An
 * unapplied migration that defines or alters an object an APPLIED migration
 * with a later stamp defines would put the older definition back. Only what it
 * could revert counts (objectsOf's reverts): CREATE ... IF NOT EXISTS of an
 * object that exists changes nothing. `pending`
 * and `applied` are file names; `sqlOf(file)` reads one. Returns every such
 * pair with the objects they share, in file order. Pure apart from sqlOf.
 */
export function lateStampViolations(pending, applied, sqlOf) {
  const stamp = (f) => f.slice(0, 14);
  const memo = new Map();
  const objs = (f) => { if (!memo.has(f)) memo.set(f, objectsOf(sqlOf(f))); return memo.get(f); };
  const out = [];
  for (const p of [...pending].sort()) {
    for (const a of [...applied].sort()) {
      if (stamp(a) <= stamp(p)) continue;
      const shared = [...objs(p).reverts].filter((o) => objs(a).defines.has(o)).sort();
      if (shared.length) out.push({ pending: p, applied: a, objects: shared });
    }
  }
  return out;
}

// ── calls ahead of their migration (NB-33) ─────────────────────────────────
/** What a function's code calls by name: `.rpc("x")`, `.from("x")`, and the REST paths /rest/v1/rpc/x and /rest/v1/x. */
const CALLS = [
  /\.rpc\(\s*["'`]([A-Za-z_][A-Za-z0-9_]*)["'`]/g,
  /\.from\(\s*["'`]([A-Za-z_][A-Za-z0-9_]*)["'`]/g,
  /\/rest\/v1\/rpc\/([A-Za-z_][A-Za-z0-9_]*)/g,
  /\/rest\/v1\/(?!rpc\/)([A-Za-z_][A-Za-z0-9_]*)(?=[?"'`/])/g,
];

/**
 * A FUNCTION THAT CALLS WHAT ONLY A PENDING MIGRATION CREATES (NB-33). The
 * message's order says migrations before the functions, and Lovable Cloud
 * does not keep it: on 2026-11-15 it deployed every function and the
 * frontend while twelve of the cost wave's fourteen migrations stayed
 * unapplied. So a function that calls an RPC or a table that only a pending
 * (or held, or never-applied) migration creates is live without it, and it
 * must work while it is absent. The ledger cannot read a fallback, so each
 * such call is an error that stops the message until a person has checked
 * the function and written how it copes under `absentTolerant` in
 * docs/deploy-ledger.json:
 *
 *   "absentTolerant": { "<fn>:<object>": "what the function does while <object> is absent" }
 *
 * `sources` maps each function to the text of its code (its own files and
 * the _shared modules it imports); `pending` are the files not applied
 * (pending, held and never applied); `applied` the rest; `sqlOf(file)` reads
 * one. An object an applied file also creates is not ahead of anything.
 * Names only: a new column, or a new signature of an existing function, is
 * not seen here. Pure apart from sqlOf.
 *
 *   returns { calls: [{ fn, object, files, tolerated }], errors: [sentence] }
 */
export function callsAheadOfMigrations({ sources, pending, applied, sqlOf, policy }) {
  const made = new Set();
  for (const f of applied ?? []) for (const o of objectsOf(sqlOf(f)).defines) made.add(o);
  const onlyPending = new Map();
  for (const f of [...(pending ?? [])].sort()) {
    for (const o of objectsOf(sqlOf(f)).defines) if (!made.has(o)) onlyPending.set(o, [...(onlyPending.get(o) ?? []), f]);
  }
  const ack = policy?.absentTolerant && typeof policy.absentTolerant === "object" ? policy.absentTolerant : {};
  const out = { calls: [], errors: [] };
  const fns = sources instanceof Map ? [...sources.keys()].sort() : Object.keys(sources ?? {}).sort();
  for (const fn of fns) {
    const texts = sources instanceof Map ? sources.get(fn) : sources[fn];
    const seen = new Set();
    for (const text of Array.isArray(texts) ? texts : [texts]) {
      for (const re of CALLS) for (const m of String(text ?? "").matchAll(re)) seen.add(m[1].toLowerCase());
    }
    for (const object of [...seen].sort()) {
      const files = onlyPending.get(object);
      if (!files) continue;
      const why = ack[`${fn}:${object}`];
      const tolerated = typeof why === "string" && why.trim() ? why.trim() : null;
      out.calls.push({ fn, object, files, tolerated });
      if (!tolerated) {
        out.errors.push(`${fn} calls ${object}, which only ${files.join(" and ")} create${files.length === 1 ? "s" : ""}, and Lovable deploys functions ahead of their migrations (2026-11-15): make ${fn} work while ${object} is absent, then record how under absentTolerant "${fn}:${object}" in docs/deploy-ledger.json`);
      }
    }
  }
  return out;
}

// ── owner steps (OI-47b) ────────────────────────────────────────────────────
/** A migration that reads the vault, in its code or its comments (Lovable's agent refuses on the words). */
const VAULT_READ = /\bvault\s*\.|decrypted_secrets/i;

/**
 * A MIGRATION LOVABLE'S AGENT WILL REFUSE IS THE OWNER'S STEP (OI-47b). On
 * 2026-11-06 the agent refused 20261103120000 and 20261103221000 ("Agent
 * access to secrets is not allowed") and the deploy stopped part-way; both
 * were listed as ordinary Lovable steps, and only a hand-written neverApply
 * entry took them out. Every pending or held file whose text reads the vault
 * (comments count) is selected here. Pure apart from sqlOf.
 */
export function ownerStepMigrations(files, sqlOf) {
  return [...(files ?? [])].sort().filter((f) => VAULT_READ.test(String(sqlOf(f) ?? "")));
}

/**
 * Where each owner step goes. It is taken out of the Lovable steps and run
 * by the owner in the SQL editor BEFORE the message is sent, so it must have
 * a migrationOrder entry (the order is a decision, never a guess), and that
 * entry may name the functions it must precede (`before`) but no later step:
 * no `after`, and no afterMigrations naming a file Lovable applies in this
 * message. A held one stays held (the message's hold line says so) and is
 * listed with `held`. Pure.
 *
 *   returns { steps: [{ file, note, held }], errors }
 */
export function ownerStepPlan(ownerFiles, policy, { hold = [], pending = [], rows = [] } = {}) {
  const order = policy?.migrationOrder ?? {};
  const byFn = new Map((rows ?? []).map((r) => [r.fn, r]));
  const owner = new Set(ownerFiles ?? []);
  const out = { steps: [], errors: [] };
  for (const file of [...owner].sort()) {
    const stamp = file.slice(0, 14);
    const held = (hold ?? []).includes(file);
    const e = Object.prototype.hasOwnProperty.call(order, stamp) ? order[stamp] : null;
    const why = `${file} reads the vault, which Lovable's agent refuses, so it is an owner step (the SQL editor, before the message)`;
    if (!e || typeof e !== "object") { out.errors.push(`${why}, and it has no migrationOrder entry to place it: add one naming the functions it must precede (before: ["fn:<name>"], or an empty list)`); continue; }
    if (e.after !== undefined) out.errors.push(`${why}, yet its migrationOrder entry waits for ${e.after}, a step that comes after the owner's`);
    const lovableFirst = (Array.isArray(e.afterMigrations) ? e.afterMigrations.map(String) : [])
      .map((x) => (pending ?? []).find((f) => f.startsWith(`${x}_`)))
      .filter((f) => f && !owner.has(f));
    if (lovableFirst.length) out.errors.push(`${why}, yet it must apply after ${lovableFirst.join(" and ")}, which Lovable applies in this message`);
    const before = (Array.isArray(e.before) ? e.before : []).map((b) => BEFORE_FN.exec(String(b))?.[1]).filter(Boolean);
    const deploying = before.filter((fn) => { const r = byFn.get(fn); return !r || !(r.state === "live" || r.state === "live-ahead"); });
    const note = [deploying.length ? `before ${deploying.join(" and ")}` : "", typeof e.note === "string" ? e.note : ""].filter(Boolean).join("; ");
    out.steps.push({ file, note, held });
  }
  return out;
}

/**
 * THE MESSAGE'S PLAN, from what is pending (OI-47b, NB-33): the owner steps
 * (ownerStepPlan) and the Lovable steps (migrationPhases over every pending
 * file that is not an owner step), with every error from both. The report
 * builds its message from this. Pure apart from sqlOf.
 */
export function messagePlan({ pending = [], hold = [], policy, rows = [], onDisk = null, sqlOf }) {
  const ownerFiles = ownerStepMigrations([...pending, ...hold], sqlOf);
  const owner = ownerStepPlan(ownerFiles, policy, { hold, pending, rows });
  const phases = migrationPhases(pending.filter((f) => !ownerFiles.includes(f)), policy, rows, onDisk);
  phases.errors.push(...owner.errors);
  return { phases, ownerSteps: owner.steps };
}

/** Rows whose live build is LATER than the one main carries: main is behind production (exit 8). Pure. */
export function liveAheadRows(rows) {
  return (rows ?? []).filter((r) => r.state === "live-ahead");
}

/**
 * A ROLLBACK IS A DEPLOY (S12-161). When main reverts a broken build, the
 * live build sorts after main's, and the report read that row as
 * "live-ahead": no message named the function, so the rollback could not go
 * through the process at all. `policy.rollbacks` declares one per function:
 *
 *   "rollbacks": { "<fn>": { "from": "<the live build being rolled back>", "why": "..." } }
 *
 * A live-ahead row whose live build is exactly the declared `from` becomes a
 * deploy (state "deploy (rollback)", `rollbackFrom` set): the message names
 * it with the build it rolls back, and section 49 FAILs it until production
 * answers main's build. Every other live-ahead row stays "main is behind
 * production" (exit 8): a build nobody declared is never rolled back by a
 * pasted message. A declaration that matches no row is stale. Pure.
 *
 *   returns { rows, rollbacks, stale }: rows with the declared rollbacks
 *   re-stated, the rollback rows, and [{ fn, from }] for stale declarations
 */
export function applyRollbacks(rows, policy) {
  const decl = Object.entries(policy?.rollbacks ?? {}).filter(([k, v]) => !k.startsWith("_") && v && typeof v === "object");
  const from = new Map(decl.map(([fn, d]) => [fn, typeof d.from === "string" ? d.from : null]));
  const out = (rows ?? []).map((r) => (r.state === "live-ahead" && from.get(r.fn) && from.get(r.fn) === r.have
    ? { ...r, state: "deploy (rollback)", rollbackFrom: r.have }
    : r));
  const rollbacks = out.filter((r) => r.rollbackFrom);
  const stale = decl.filter(([fn]) => !rollbacks.some((r) => r.fn === fn)).map(([fn]) => ({ fn, from: from.get(fn) }));
  return { rows: out, rollbacks, stale };
}

/**
 * A MIGRATION LIVE BY BEHAVIOUR (S12-162). Lovable has applied migrations
 * without writing a staged-runner stub (20261008125000 and 20261008128000),
 * and every report after listed them as not applied: four of the eleven FAILs
 * the wave-3 verify read were the ledger's own. `policy.appliedByBehaviour`
 * names, per migration stamp, what production must show for it to count as
 * applied: `cronJobs`, the pg_cron jobs it schedules, each listed and active
 * by get_cron_health (anon-readable, aggregates only; verify section 7m reads
 * the same function). `cronRows` is that reader's answer, or null when it
 * could not be read: then nothing is proven, and each such migration stays
 * pending with the reason. Pure.
 *
 * A job two files schedule proves neither by being active (2026-10-31:
 * 20261014120000 re-schedules 20261014100000's rb-auth-mail-drain). Such an
 * entry names `cronTimeouts`, { "<job>": "<timeout>" }: the statement_timeout
 * only its file's command begins with, which get_cron_health reports as
 * ch_timeout. Another timeout, or none, leaves the migration pending.
 *
 *   returns { pending: [file], proven: [{ file, jobs, timeouts? }], unproven: [{ file, why }] }
 */
export function behaviourApplied(pending, policy, cronRows) {
  const proofs = Object.entries(policy?.appliedByBehaviour ?? {}).filter(([k]) => /^\d{14}$/.test(k));
  const active = Array.isArray(cronRows) ? new Map(cronRows.map((r) => [String(r?.ch_jobname ?? ""), r?.ch_active === true])) : null;
  const timeout = new Map((Array.isArray(cronRows) ? cronRows : []).map((r) => [String(r?.ch_jobname ?? ""), typeof r?.ch_timeout === "string" && r.ch_timeout ? r.ch_timeout : null]));
  const out = { pending: [], proven: [], unproven: [] };
  for (const file of pending ?? []) {
    const proof = proofs.find(([stamp]) => file.startsWith(`${stamp}_`))?.[1];
    if (!proof) { out.pending.push(file); continue; }
    const jobs = (Array.isArray(proof.cronJobs) ? proof.cronJobs : []).filter((j) => typeof j === "string" && j);
    const want = proof.cronTimeouts && typeof proof.cronTimeouts === "object" ? Object.entries(proof.cronTimeouts) : [];
    let why = "";
    if (!jobs.length) why = "its appliedByBehaviour entry names no cronJobs";
    else if (!active) why = "get_cron_health could not be read, so its jobs could not be seen";
    else {
      const missing = jobs.filter((j) => active.get(j) !== true);
      if (missing.length) why = `get_cron_health lists no active ${missing.join(", ")}`;
      const off = want.find(([j, t]) => timeout.get(j) !== String(t));
      if (!why && off) why = `get_cron_health reports ${off[0]}'s statement_timeout as ${timeout.get(off[0]) ?? "none"}, not ${off[1]}`;
    }
    if (why) { out.pending.push(file); out.unproven.push({ file, why }); continue; }
    out.proven.push({ file, jobs, ...(want.length ? { timeouts: Object.fromEntries(want.map(([j, t]) => [j, String(t)])) } : {}) });
  }
  return out;
}

/**
 * THE RECORD OF A VERIFIED DEPLOY, GENERATED (S12-162). verifiedDeploys was
 * typed by hand, so the record that clears a false MUST BUMP came a deploy
 * late or not at all. `--record-deploy` prints this entry for the owner to
 * add once the deploy has verified: main's commit and every function that
 * answers exactly the build main carries. Pure.
 */
export function verifiedDeployEntry({ commit, date, rows, note = "" }) {
  const functions = {};
  for (const r of [...(rows ?? [])].sort((a, b) => (a.fn < b.fn ? -1 : a.fn > b.fn ? 1 : 0))) {
    if (r.state === "live" && r.have && r.have === r.want) functions[r.fn] = r.have;
  }
  return {
    commit: String(commit ?? "").slice(0, 8),
    date,
    note: note || `generated by node scripts/deploy-ledger.mjs --record-deploy: ${Object.keys(functions).length} functions answering main's build; add it only after verify-deploy passed`,
    functions,
  };
}

/** Why `--record-deploy` refuses: a record is written only from GitHub main with no gap left. null when it may print. Pure. */
export function recordRefusal({ refusal = null, toDeploy = [], unreachable = [], liveAhead = [] }) {
  if (refusal) return refusal;
  const gap = [...toDeploy.map((r) => r.fn), ...unreachable.map((r) => r.fn), ...liveAhead.map((r) => r.fn)];
  return gap.length ? `${gap.length} function(s) do not answer main's build yet (${gap.slice(0, 6).join(", ")}${gap.length > 6 ? ", ..." : ""}): a deploy is recorded only once nothing is left to deploy` : null;
}

/**
 * WHY A FILE NEVER APPLIES, PRINTED BESIDE IT (the upkeep hotfix, 2026-11-07).
 * neverApply held only superseded files, and the message said "(superseded)"
 * after every one. Since 2026-11-06 it also holds files Lovable's agent refuses
 * to run (20261103120000 and 20261103221000 read the vault), and "superseded"
 * was false for 120000. `policy.neverApplyWhy` maps a 14-digit stamp to its
 * reason; a file with no entry reads "superseded". Only a whole stamp matches.
 * Pure.
 *
 *   returns { "<file>": "<reason>" } for every file given
 */
export function neverApplyReasons(files, policy) {
  const why = Object.entries(policy?.neverApplyWhy ?? {}).filter(([k, v]) => /^\d{14}$/.test(k) && typeof v === "string" && v.trim());
  const out = {};
  for (const f of files ?? []) out[f] = why.find(([stamp]) => String(f).startsWith(`${stamp}_`))?.[1] ?? "superseded";
  return out;
}

/**
 * A STUB THAT RAN ANOTHER TEXT (the upkeep hotfix review, 2026-11-07).
 * Lovable's agent retypes migration SQL; it does not pipe the file. Its stub
 * of 20261103100000 (drizzle 0208, 2026-11-06) carries a condition twice that
 * the repo file has once: the ledger matched the stub by its name, read the
 * file as applied, and only a hand diff found the difference. `pairs` are the
 * stubs matched to a repo file by stamped name or title, each with both texts.
 * A stub that only runs SQL staged under a name holds no text of its own and
 * is skipped. Comments and whitespace are set aside on both sides, since
 * Lovable drops comments. `policy.retypedRead` maps a stamp to what reading
 * the diff found; a difference with no entry is unread. Pure.
 *
 *   returns [{ file, stub, repo: "<excerpt>", ran: "<excerpt>", read: "<what reading it found>" | null }]
 */
export function retypedStubs(pairs, policy) {
  const read = Object.entries(policy?.retypedRead ?? {}).filter(([k, v]) => /^\d{14}$/.test(k) && typeof v === "string" && v.trim());
  const out = [];
  for (const { file, stub, repoSql, stubSql } of pairs ?? []) {
    if (STAGED_EXEC.test(String(stubSql ?? ""))) continue;
    const a = sqlText(repoSql), b = sqlText(stubSql);
    if (a === b) continue;
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    const cut = (t) => t.slice(Math.max(0, i - 40), i + 60);
    out.push({ file, stub, repo: cut(a), ran: cut(b), read: read.find(([stamp]) => String(file).startsWith(`${stamp}_`))?.[1] ?? null });
  }
  return out;
}
/** A stub that executes the SQL staged under a name, the runner's call and nothing else. */
const STAGED_EXEC = /_mig_exec\s*\(\s*\(\s*SELECT\s+sql\s+FROM\s+public\._mig_stag/i;
/** SQL with its comments and runs of whitespace set aside, to compare a retyped copy with its file. Pure. */
export function sqlText(sql) {
  return String(sql ?? "").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ").replace(/\s+/g, " ").trim();
}

function stubRecord() {
  const stubs = readdirSync(DRIZZLE_DIR).filter((f) => f.endsWith(".sql")).sort();
  return { count: stubs.length, newest: stubs[stubs.length - 1] ?? null };
}

/**
 * The repo file a staged-runner stub names, or null (the 5ef5e1a7 closeout,
 * 2026-11-15). Lovable stages a migration under a name and its stub runs
 * public._mig_exec on the row of that name. Until 2026-11-10 the name was the
 * file name with its .sql; the stubs of 2026-11-15 (drizzle 0221-0225) name
 * the stamp and title WITHOUT it, and the ledger, comparing names with repo
 * file names, listed all five as not applied although each had applied. The
 * name matches a file with or without the suffix, but only the WHOLE name:
 * the stamp and the title. A stage named by its stamp and another title
 * (20260909212000_fixed, the runner's edited copy of a failing file) names
 * no file. Pure.
 */
export function stagedFile(stageName, repo) {
  const name = String(stageName ?? "");
  const file = name.endsWith(".sql") ? name : `${name}.sql`;
  return (repo ?? []).includes(file) ? file : null;
}

/**
 * The one repo file a stub that names none holds, read by its text (the
 * closeout review of 2026-11-16). Lovable applied 20261109100000 and
 * 20261109110000 on 2026-11-15 as drizzle 0226_stop_unused_recency_ladder.sql
 * and 0227_slim_explore_cache.sql: stubs with no stamp, a title of Lovable's
 * own and no staged name, byte for byte the repo files. Matched by name only,
 * both stayed pending, so every generated message asked Lovable to apply them
 * again ahead of every later file, and section 49 printed "migration not
 * applied" for both after every deploy. A stub whose SQL, comments and
 * whitespace aside (sqlText), equals exactly one file's names that file; an
 * empty stub, or one whose text two files share, names none, and a stub that
 * ran another text is left to a person (the file stays pending and section 49
 * says so). `texts` maps each candidate file to its sqlText. Pure.
 */
export function sameTextFile(stubSql, texts) {
  const want = sqlText(stubSql);
  if (!want) return null;
  const hits = [...(texts ?? new Map())].filter(([, t]) => t === want).map(([f]) => f);
  return hits.length === 1 ? hits[0] : null;
}

/**
 * The repo's migrations against the staged-runner record: pending, held,
 * never applied by decision, applied, and the stubs that ran another text
 * than their file (retypedStubs). Reads the working tree only (or the two
 * directories `dirs` names, which a test points at a fixture); no git, no
 * network.
 */
export function migrations(policy, dirs = {}) {
  const migDir = dirs.migrations ?? MIG_DIR, drizzleDir = dirs.drizzle ?? DRIZZLE_DIR;
  const repo = readdirSync(migDir).filter((f) => /^\d{14}_.+\.sql$/.test(f)).sort();
  const lovableAuthored = (f) => /^\d{14}_[0-9a-f]{8}-[0-9a-f]{4}-/.test(f);
  const applied = new Set();
  const byTitle = new Map(repo.map((f) => [f.replace(/^\d{14}_/, ""), f]));
  const baseline = policy.drizzleBaseline;
  // Only a file the record decides (at or after the baseline) is read by its text, and only once a stub needs it.
  let texts = null;
  const byText = (src) => sameTextFile(src, texts ??= new Map(repo.filter((f) => f >= baseline)
    .map((f) => [f, sqlText(readFileSync(join(migDir, f), "utf8"))])));
  const pairs = [];
  for (const d of readdirSync(drizzleDir).filter((f) => f.endsWith(".sql")).sort()) {
    const src = readFileSync(join(drizzleDir, d), "utf8");
    const staged = /_mig_stage WHERE name = '([^']+)'/.exec(src);
    if (staged) { applied.add(stagedFile(staged[1], repo) ?? staged[1]); continue; }
    const stamped = /^\d{4}_(\d{14}_.+\.sql)$/.exec(d);
    const title = d.replace(/^\d{4}_/, "");
    const named = stamped && repo.includes(stamped[1]) ? stamped[1] : byTitle.get(title);
    // A stub that names no file applied the one whose text it holds, if exactly one does.
    const file = named ?? byText(src);
    if (!file) continue;
    applied.add(file);
    // Before the baseline every file counts as applied whatever its stub says.
    if (file >= baseline) pairs.push({ file, stub: d, repoSql: readFileSync(join(migDir, file), "utf8"), stubSql: src });
  }
  const pending = repo.filter((f) => f >= baseline && !lovableAuthored(f) && !applied.has(f)
    && !policy.neverApply.some((n) => f.startsWith(n)) && !policy.appliedOutsideDrizzle.some((n) => f.startsWith(n)));
  const hold = pending.filter((f) => policy.holdUntilVerified.some((h) => f.startsWith(h.stamp)));
  const never = (f) => policy.neverApply.some((n) => f.startsWith(n));
  return {
    pending: pending.filter((f) => !hold.includes(f)), hold, neverApplyPresent: repo.filter(never),
    neverApplyWhy: neverApplyReasons(repo.filter(never), policy),
    retyped: retypedStubs(pairs, policy),
    // Everything else on disk is applied: recorded by the runner, applied outside it, before the baseline, or written by Lovable as it applied.
    applied: repo.filter((f) => !pending.includes(f) && !never(f)),
  };
}

// ── order inside one deploy ─────────────────────────────────────────────────
const AFTER_FN = /^fn:([a-z0-9-]+)@(\d{4}-\d{2}-\d{2}\.(?:0|[1-9]\d*))$/;
const BEFORE_FN = /^fn:([a-z0-9-]+)$/;
/**
 * A migration that waits for a job-board build's FIRST SLICE, not its
 * preflight (land/all recheck, 2026-10-27). 20261025110000 and 20261026110000
 * RAISE until job_board_meta.slice_stats.build names their build or later,
 * and only a slice of that build writes it, at the end of its board loop
 * (stampSliceWork), minutes after an OPTIONS request already answers it. A
 * message that said "check with an OPTIONS request" handed Lovable a failing
 * migration, and Lovable edits failing migrations (20261011212000). The rule
 * orders exactly like fn:job-board@<build>; the message says what to read
 * (the status action's sliceStats.build) and that re-applying the same file,
 * unedited, is the remedy. Only job-board has a status action with slices.
 */
const AFTER_SLICE = /^slice:(job-board)@(\d{4}-\d{2}-\d{2}\.(?:0|[1-9]\d*))$/;
/** The `after` rule's function, build and kind ("fn" or "slice"), or null for anything else. */
function afterRule(after) {
  const s = String(after ?? "");
  const f = AFTER_FN.exec(s);
  if (f) return { kind: "fn", fn: f[1], build: f[2] };
  const sl = AFTER_SLICE.exec(s);
  if (sl) return { kind: "slice", fn: sl[1], build: sl[2] };
  return null;
}
/**
 * The note a slice-gated migration carries in the message: what to read, and
 * the remedy if it refuses. `deploying` is the job-board build main carries
 * (the one this deploy ships): a rule written for .95 is met by .96, and the
 * OPTIONS clause names the build that will answer, since .95 never will (land/all
 * final recheck, 2026-10-31). The retry has an end: an hour of refusals after
 * that build first answers is an error to send, not a reason to keep applying.
 */
export function sliceNote(build, deploying = build) {
  const serving = deploying && buildAtLeast(`job-board.${deploying}`, `job-board.${build}`) ? deploying : build;
  const qualifier = serving !== build ? ` (this deploy's ${serving} qualifies)` : "";
  return `once the job-board status action's sliceStats.build reads ${build} or later${qualifier}: the first slice of that build writes it, minutes after an OPTIONS request already answers ${serving}, so an OPTIONS answer is not enough. If the file refuses, wait for the next slice and apply the same file again, unedited; if it still refuses an hour after job-board first answers ${serving} to an OPTIONS request, stop and send the error`;
}

/**
 * THE ORDER INSIDE ONE DEPLOY (S11-049). Lovable works the message top to
 * bottom, and in wave 2 it stopped for hours between steps. A migration the
 * live code cannot survive, or one that new code must be serving before it
 * runs, has to sit in the right step, not in one block before every function.
 * docs/deploy-ledger.json `migrationOrder` names, per migration stamp:
 *
 *   after:  "fn:<name>@<YYYY-MM-DD.N>"  apply once <name> answers that build or later
 *           "slice:job-board@<YYYY-MM-DD.N>"
 *                                       apply once job-board's status action reads
 *                                       that build or later in sliceStats.build
 *                                       (its first slice writes it, after OPTIONS
 *                                       answers it; ordered as fn:job-board@...)
 *           "frontend"                  apply once the frontend is published
 *   before: ["fn:<name>", ...]          apply before <name> deploys (printed beside
 *                                       it; an `after` that puts it later is an error)
 *   afterMigrations: ["<stamp>", ...]   apply after these migrations (2026-10-31: the
 *                                       name-sync re-arm, 20261030100000, refuses
 *                                       until 20261025100000 and 20261026100000 are
 *                                       applied). Inside a step files go in filename
 *                                       order, so each must sort before this one; one
 *                                       pending in a later step, held or never to
 *                                       apply is an error. The note names those still
 *                                       pending and, with no other rule, says the
 *                                       file waits for nothing else. Handed the
 *                                       listing (`onDisk`, every migration file),
 *                                       a stamp no file carries is an error: it
 *                                       was dropped as "not pending" before, so a
 *                                       typo emptied the order (review of
 *                                       fix/name-sync-rerun).
 *   repairedBy: "<stamp>"               the `before` function already deployed
 *                                       (2026-10-31: job-board .96 went out
 *                                       without 20261025100000 and 20261026100000)
 *                                       and this pending migration repairs that;
 *                                       its afterMigrations must name this one.
 *   note: "<sentence>"                  printed on the file's own line, in whatever
 *                                       step it lands; a `why` never reaches the
 *                                       message, so this is where a file that may
 *                                       be applied again says so (the message's
 *                                       failure sentence defers to it).
 *
 * A migration with no `after` goes before the functions, as every migration
 * did. An `after` function that already answers the named build (or later)
 * makes the migration wait for nothing. A `before` function that already
 * answers main's build (or later) deployed first: the order is broken, and
 * the message said "before job-board" in a deploy with no job-board step, so
 * it is an error unless `repairedBy` names a pending repair, and the note
 * says the function went first. An entry with `repairedBy` records that its
 * function went first at a deploy the ledger recorded, so it still has while
 * the function's live build reaches the build the newest verifiedDeploys
 * entry lists for it, whatever later build main carries (with .98 in the repo
 * over the live .96, the name migrations read "before job-board" and their
 * missing repair stopped nothing). A function this message deploys (with no
 * repair recorded, or a live build short of that record), or one whose build
 * could not be read, keeps "before <fn>". A rule that cannot be
 * met (main carries an earlier build, or no such function) is an error,
 * never a guess. Pure: `rows` are the report's rows ({ fn, want, have,
 * state }); `onDisk`, optional, is every migration file name on disk (the
 * report always passes it).
 *
 *   returns { pre, afterFunctions, afterFrontend, errors }, each phase
 *   [{ file, note }] in filename order
 */
export function migrationPhases(pending, policy, rows, onDisk = null) {
  const order = policy?.migrationOrder ?? {};
  const byFn = new Map((rows ?? []).map((r) => [r.fn, r]));
  // Each function's build in the newest verified deploy that recorded it (verifiedDeploys, oldest first).
  const recordedBuild = new Map();
  for (const d of Array.isArray(policy?.verifiedDeploys) ? policy.verifiedDeploys : []) {
    for (const [fn, b] of Object.entries(d?.functions ?? {})) if (typeof b === "string") recordedBuild.set(fn, b);
  }
  const out = { pre: [], afterFunctions: [], afterFrontend: [], errors: [] };
  const rules = Object.entries(order).filter(([k]) => !k.startsWith("_"));
  for (const [stamp, e] of rules) {
    if (!/^\d{14}$/.test(stamp)) out.errors.push(`migrationOrder key "${stamp}" is not a 14-digit migration stamp`);
    if (e?.note !== undefined && !(typeof e.note === "string" && e.note.trim())) out.errors.push(`migrationOrder ${stamp}: note must be a sentence, printed on the file's line`);
    if (e?.after !== undefined && e.after !== "frontend" && !afterRule(e.after)) {
      out.errors.push(`migrationOrder ${stamp}: after "${e.after}" is neither "frontend" nor "fn:<name>@<YYYY-MM-DD.N>" nor "slice:job-board@<YYYY-MM-DD.N>"`);
    }
    for (const b of Array.isArray(e?.before) ? e.before : []) if (!BEFORE_FN.test(String(b))) out.errors.push(`migrationOrder ${stamp}: before "${b}" is not "fn:<name>"`);
    if (e?.afterMigrations !== undefined) {
      const am = e.afterMigrations;
      if (!Array.isArray(am) || !am.length || am.some((x) => !/^\d{14}$/.test(String(x)))) {
        out.errors.push(`migrationOrder ${stamp}: afterMigrations must list one or more 14-digit migration stamps`);
        continue;
      }
      for (const x of am.map(String)) {
        if (x >= stamp) out.errors.push(`migrationOrder ${stamp}: afterMigrations names ${x}, which does not sort before it, so filename order cannot put it first`);
        else if (Array.isArray(onDisk) && !onDisk.some((f) => String(f).startsWith(`${x}_`))) out.errors.push(`migrationOrder ${stamp}: afterMigrations names ${x}, which no migration file carries, so nothing orders this file after it`);
        else if ((policy?.holdUntilVerified ?? []).some((h) => h?.stamp === x)) out.errors.push(`migrationOrder ${stamp}: afterMigrations names ${x}, which is held (holdUntilVerified), so this file could apply before it`);
        else if ((policy?.neverApply ?? []).some((n) => x.startsWith(String(n)) || String(n).startsWith(x))) out.errors.push(`migrationOrder ${stamp}: afterMigrations names ${x}, which must never apply (neverApply)`);
      }
    }
    if (e?.repairedBy !== undefined) {
      const y = e.repairedBy;
      if (typeof y !== "string" || !/^\d{14}$/.test(y)) out.errors.push(`migrationOrder ${stamp}: repairedBy must be one 14-digit migration stamp`);
      else if (!(Array.isArray(e?.before) && e.before.length)) out.errors.push(`migrationOrder ${stamp}: repairedBy names ${y}, but the entry has no before rule for it to repair`);
      else {
        const follows = order[y]?.afterMigrations;
        if (!Array.isArray(follows) || !follows.map(String).includes(stamp)) out.errors.push(`migrationOrder ${stamp}: repairedBy names ${y}, whose afterMigrations does not name ${stamp}, so it could apply first`);
      }
    }
  }
  const pendingStamp = (x) => (pending ?? []).find((f) => f.startsWith(`${x}_`)) ?? null;
  // The predecessors still pending, for the note and the step check below.
  const predsOf = (e) => (Array.isArray(e?.afterMigrations) ? e.afterMigrations.map(String).filter((x) => /^\d{14}$/.test(x) && pendingStamp(x)) : []);
  for (const file of pending) {
    // Only a whole stamp matches: a short key would claim every file it prefixes.
    const e = rules.find(([stamp]) => /^\d{14}$/.test(stamp) && file.startsWith(`${stamp}_`))?.[1] ?? null;
    const before = (Array.isArray(e?.before) ? e.before : []).map((b) => BEFORE_FN.exec(String(b))?.[1]).filter(Boolean);
    const preds = predsOf(e);
    const afterMigNote = preds.length ? `after ${preds.join(" and ")}${!e?.after && !before.length ? "; it waits for nothing else" : ""}` : "";
    // A before function already serving main's build (or later) went first: this message deploys none of it.
    // An entry with repairedBy records that it went first, at a deploy the ledger recorded: it still has while
    // its live build reaches the newest verifiedDeploys build of it, whatever later build main carries
    // (fix/post-deploy: .98 over the live .96 read the two name migrations "before job-board" again, and with
    // their repair not pending nothing stopped the message, which on main at .96 stops it).
    const brokeAt = typeof e?.repairedBy === "string";
    const wentFirst = before.filter((fn) => {
      const r = byFn.get(fn);
      if (!r) return false;
      if (r.state === "live" || r.state === "live-ahead") return true;
      const at = brokeAt ? recordedBuild.get(fn) : null;
      return Boolean(at && r.have && buildAtLeast(r.have, at));
    });
    const stillBefore = before.filter((fn) => !wentFirst.includes(fn));
    const stamp = file.slice(0, 14);
    const repair = typeof e?.repairedBy === "string" && /^\d{14}$/.test(e.repairedBy) ? e.repairedBy : null;
    const repairPending = repair && pendingStamp(repair) ? repair : null;
    const wentFirstNotes = wentFirst.map((fn) => `${fn} already answers ${byFn.get(fn).have}: it deployed first${repairPending ? `, and ${repairPending} repairs that` : ""}`);
    for (const fn of wentFirst) {
      const have = byFn.get(fn).have;
      if (!repair) out.errors.push(`${file} must apply before ${fn}, but ${fn} already answers ${have} and this message deploys none: it deployed first. Name the pending migration that repairs that (migrationOrder ${stamp} repairedBy, ordered after it by its afterMigrations), or drop the rule if it waits for a build main does not carry yet`);
      else if (!repairPending) out.errors.push(`${file} must apply before ${fn}, but ${fn} already answers ${have}, and its repairedBy ${repair} is not pending, so nothing in this message repairs that`);
    }
    const ownNote = typeof e?.note === "string" ? e.note : "";
    const beforeNote = [afterMigNote, stillBefore.length ? `before ${stillBefore.join(" and ")}` : "", ...wentFirstNotes].filter(Boolean).join("; ");
    for (const fn of before) if (!byFn.has(fn)) out.errors.push(`${file} must apply before ${fn}, but main has no function ${fn}`);
    if (!e?.after) { out.pre.push({ file, note: [beforeNote, ownNote].filter(Boolean).join("; ") }); continue; }
    if (e.after === "frontend") {
      if (before.length) out.errors.push(`${file} waits for the frontend, yet it must apply before ${before.join(" and ")}`);
      out.afterFrontend.push({ file, note: [afterMigNote, "after the frontend is published", ownNote].filter(Boolean).join("; ") });
      continue;
    }
    const rule = afterRule(e.after);
    if (!rule) { out.pre.push({ file, note: [beforeNote, ownNote].filter(Boolean).join("; ") }); continue; } // its rule is reported above
    const { fn, build: b } = rule;
    const need = `${fn}.${b}`;
    const r = byFn.get(fn);
    if (!r) { out.errors.push(`${file} waits for ${need}, but main has no function ${fn}`); continue; }
    if (!r.want || !buildAtLeast(r.want, need)) { out.errors.push(`${file} waits for ${need}, but main carries ${r.want ?? "no build the ledger can read"}: that step can never come`); continue; }
    if (before.includes(fn)) { out.errors.push(`${file} must apply both before and after ${fn}`); continue; }
    if (answersAtLeast(r, need)) {
      out.pre.push({ file, note: [beforeNote, `${fn} already answers ${r.have}`, ownNote].filter(Boolean).join("; ") });
      continue;
    }
    // Deploying in this message, or its live build could not be read: wait for it.
    const waitNote = rule.kind === "slice" ? sliceNote(b, String(r.want).slice(fn.length + 1)) : `once ${fn} answers ${need} or later`;
    out.afterFunctions.push({ file, note: [beforeNote, waitNote, ownNote].filter(Boolean).join("; "), ...(rule.kind === "slice" ? { slice: true } : {}) });
  }
  // A file ordered after another must not sit in an earlier step than it.
  const steps = [out.pre, out.afterFunctions, out.afterFrontend];
  const stepOf = (f) => steps.findIndex((list) => list.some((m) => m.file === f));
  for (const [i, list] of steps.entries()) {
    for (const m of list) {
      const e = rules.find(([stamp]) => /^\d{14}$/.test(stamp) && m.file.startsWith(`${stamp}_`))?.[1] ?? null;
      for (const x of predsOf(e)) {
        const pf = pendingStamp(x);
        const j = stepOf(pf);
        if (j > i) out.errors.push(`${m.file} must apply after ${x}, which waits for a later step (${steps[j].find((q) => q.file === pf)?.note || "a later step"})`);
      }
    }
  }
  return out;
}

/**
 * THE HOLD, CHECKED BY MACHINE (S12-032). A held migration's conditions were
 * prose in `until`, read by nobody: all three of wave 3's holds were met
 * while every message still said "Do NOT apply yet", so an owner pasting the
 * message would have skipped 20261009112000 (the shortlist lockdown) for
 * good. Each holdUntilVerified entry now names `releaseWhen`, one or more
 * "fn:<name>@<YYYY-MM-DD.N>" the ledger reads from the preflight rows; `until`
 * keeps what only the owner can check (a verify section, a published page).
 *
 * For every held pending file: its conditions, each met when that function
 * answers the build or later, and `releasable` when every one is met (then
 * section 49 FAILs until the hold is released and its message sent). A hold
 * the ledger cannot check is an error that stops the message (exit 6): no
 * releaseWhen, a malformed one, a function main lacks, or a build main never
 * reaches. An entry that names no held pending file is stale. Pure.
 *
 *   returns { holds: [{ file, stamp, until, conditions: [{ fn, need, have, met }], releasable }], errors, stale: [stamp] }
 */
export function holdStates(heldFiles, policy, rows) {
  const byFn = new Map((rows ?? []).map((r) => [r.fn, r]));
  const out = { holds: [], errors: [], stale: [] };
  for (const h of policy?.holdUntilVerified ?? []) {
    const stamp = String(h?.stamp ?? "");
    const file = /^\d{14}$/.test(stamp) ? (heldFiles ?? []).find((f) => f.startsWith(`${stamp}_`)) ?? null : null;
    if (!file) { out.stale.push(stamp); continue; }
    const when = Array.isArray(h?.releaseWhen) ? h.releaseWhen : [];
    if (!when.length) out.errors.push(`hold ${file} names no releaseWhen ("fn:<name>@<YYYY-MM-DD.N>"), so the ledger can never say it is releasable`);
    const conditions = [];
    for (const c of when) {
      const m = AFTER_FN.exec(String(c));
      if (!m) { out.errors.push(`hold ${file}: releaseWhen "${c}" is not "fn:<name>@<YYYY-MM-DD.N>"`); continue; }
      const [, fn, b] = m;
      const need = `${fn}.${b}`;
      const r = byFn.get(fn);
      if (!r) { out.errors.push(`hold ${file} waits for ${need}, but main has no function ${fn}`); continue; }
      if (!r.want || !buildAtLeast(r.want, need)) { out.errors.push(`hold ${file} waits for ${need}, but main carries ${r.want ?? "no build the ledger can read"}: it can never be released`); continue; }
      conditions.push({ fn, need, have: r.have ?? null, met: answersAtLeast(r, need) });
    }
    const releasable = when.length > 0 && conditions.length === when.length && conditions.every((c) => c.met);
    out.holds.push({ file, stamp, until: String(h?.until ?? ""), conditions, releasable });
  }
  return out;
}

/**
 * THE CHECKOUT A MESSAGE MAY COME FROM (S11-127). Lovable pulls GitHub main,
 * so a message must name main's commit and list main's pending migrations. A
 * checkout behind origin/main re-lists migrations Lovable already applied (the
 * 503fff27 checkout still listed 132000, 140000 and 141000); one ahead of it
 * names a commit Lovable cannot pull. Pure.
 *
 * The commit is not the whole question: every input below is read from the
 * working tree, so a checkout at origin/main with an edited function, an
 * untracked migration or an edited policy printed a message naming main's
 * commit and listing what main does not have (review of S11-127). `dirty`
 * is the git status of DEPLOY_INPUTS.
 *
 *   returns null when HEAD is origin/main and its inputs are clean, else the refusal sentence
 */
export const DEPLOY_INPUTS = ["supabase/functions", "supabase/migrations", "drizzle/migrations", "docs/deploy-ledger.json", "scripts/deploy-ledger.mjs"];
export function checkoutRefusal({ head, originMain, fetched = true, behind = 0, ahead = 0, dirty = [] }) {
  if (!fetched) return "git fetch origin failed, so the ledger cannot tell whether this checkout is GitHub main";
  if (!originMain) return "origin/main could not be read";
  if (head === originMain) {
    if (!dirty.length) return null;
    return `HEAD is origin/main ${String(originMain).slice(0, 8)} but ${dirty.length} deploy input(s) differ from that commit: ${dirty.slice(0, 8).join(", ")}${dirty.length > 8 ? ", ..." : ""} (commit, stash or remove them)`;
  }
  const where = behind && ahead ? `${behind} commit(s) behind and ${ahead} ahead of` : behind ? `${behind} commit(s) behind` : ahead ? `${ahead} commit(s) ahead of` : "not";
  return `HEAD ${String(head).slice(0, 8)} is ${where} origin/main ${String(originMain).slice(0, 8)}`;
}

/**
 * The Lovable message, as lines. Pure: everything it prints is passed in.
 * Five steps, each printed only when it has work (the frontend always):
 *   1. migrations before the functions   2. the functions
 *   3. migrations that wait for a function   4. the frontend
 *   5. migrations that wait for the frontend
 * Functions whose preflight never answered head the message as a STOP: the
 * ledger could not say whether they are live (S11-048).
 *
 * THE MERGE PUBLISHES THE FRONTEND (land/all final recheck, 2026-10-31).
 * Production served main's newest pages hours after the last driven Lovable
 * session, while every function still answered its old build: Lovable
 * publishes the frontend from main by itself, and only a driven session
 * deploys functions and migrations. So a draft tells the owner to merge only
 * when the message can go to Lovable at once, a deploy message tells Lovable
 * to work straight through, and one line says that a failing migration is
 * sent back, never edited (Lovable edits failing migrations and stages them
 * under other names, 20260909212000, and the ledger's title matching would
 * count such a copy as applied). `dated` is datedAtDeploy's checks: a draft
 * names each one still due.
 *
 * OWNER FIRST (OI-47b). `ownerSteps` (messagePlan) are migrations Lovable's
 * agent refuses because they read the vault: they are in no step below, and
 * one line before step 1 tells the owner to run them in the SQL editor
 * before sending, and tells Lovable they are not its steps. A held one is
 * left to the hold line.
 *
 * THE FRONTEND STEP READS THE SITE (S11-124). `frontend` is frontendVerdict's
 * answer: FRONTEND LIVE at the commit /build.json names, or PUBLISH with the
 * reason. Without it the step keeps the instruction nobody could check.
 */
export function lovableMessage({ head, draftOf = null, phases, hold = [], holds = null, neverApply = [], neverApplyWhy = {}, toDeploy = [], unreachable = [], liveAhead = [], dated = [], ownerSteps = [], frontend = null }) {
  const L = [];
  const holdsAny = hold.length || (holds && holds.length) || neverApply.length;
  const backendSteps = (phases.pre.length || holdsAny ? 1 : 0) + (toDeploy.length ? 1 : 0) + (phases.afterFunctions.length ? 1 : 0);
  if (draftOf) {
    const gap = backendSteps ? `, in front of the functions that serve until step ${backendSteps} is done` : "";
    L.push(`DRAFT from ${draftOf} at ${head}: NOT a deploy message. Lovable pulls GitHub main; regenerate this at the merge commit on main. Merge into main only when this message can go to Lovable at once: the merge publishes the frontend by itself${gap}.`);
    for (const d of dated.filter((x) => x.due)) {
      L.push(`On the merge day, before merging, set ${d.file} ${d.constant} (it reads ${d.value ?? "nothing readable"}) to that day (UTC): the deploy message refuses another day while ${d.fn} is older than ${d.need}${d.why ? ` (${d.why})` : ""}.`);
    }
    L.push("");
  } else {
    L.push(`Pull GitHub main at commit **${head}** (or later ONLY if the deploy ledger is re-run on it).`, "");
  }
  if (unreachable.length) {
    L.push(`STOP: could not check ${unreachable.length} function(s), so this message may leave them out. Their preflight did not answer, twice. Re-run the deploy ledger before sending: ${unreachable.map((r) => r.fn).join(", ")}.`, "");
  }
  if (liveAhead.length) {
    L.push(`STOP: ${liveAhead.length} function(s) answer a build later than the one main carries, and this message leaves them out: ${liveAhead.map((r) => `${r.fn} (live ${r.have}, main ${r.want})`).join(", ")}. Merge the code that is live into main, or, to roll one back on purpose, declare it under rollbacks in docs/deploy-ledger.json and regenerate this message.`, "");
  }
  L.push("Merging into main publishes the frontend by itself, so this commit's pages may already be serving in front of the old edge functions: work the steps below straight through, without a pause.");
  L.push("If a migration fails, stop and send its error (only a file whose own note below says to wait and apply it again may be retried, unedited): never edit, rename or re-stage a migration file.", "");
  const owners = (ownerSteps ?? []).filter((s) => !s.held);
  if (owners.length) {
    L.push(`OWNER FIRST, before this message is sent (not a step for Lovable, whose agent refuses a migration that reads a stored key): run ${owners.length === 1 ? "this migration" : `these ${owners.length} migrations, in this order,`} yourself in the SQL editor, then record ${owners.length === 1 ? "it" : "each"} under appliedOutsideDrizzle in docs/deploy-ledger.json: ${owners.map((s, i) => `${i + 1}. ${s.file}${s.note ? ` (${s.note})` : ""}`).join("; ")}.`, "");
  }
  let step = 0;
  const migs = (list, lead) => {
    L.push(`${++step}. ${lead}`);
    list.forEach((m, i) => L.push(`   ${i + 1}. ${m.file}${m.note ? ` (${m.note})` : ""}`));
  };
  // A hold the ledger checked says which of its conditions are live (S12-032):
  // "Do NOT apply" over a hold whose every condition is met is how a release
  // gets skipped for good.
  const heldNow = holds ? holds.filter((h) => !h.releasable) : null;
  const releasable = holds ? holds.filter((h) => h.releasable) : [];
  const waits = (h) => h.conditions.filter((c) => !c.met).map((c) => `${c.need} or later, live ${c.have ?? "unknown"}`).join("; ");
  // HELD FOR THE SESSION (land/all final recheck): a hold waits for builds this
  // same message deploys, so "Do NOT apply yet ... (waits for ...)" came true
  // mid-session and read as permission. A hold is released by a later message.
  const holdLines = () => {
    if (heldNow) {
      if (heldNow.length) L.push(`   Do NOT apply in this session, even once the builds it waits for serve: ${heldNow.map((h) => `${h.file} (waits for ${[waits(h) || "its conditions", `a later message releases it once ${h.until || "its hold is checked"}`].join("; ")})`).join(", ")}.`);
      for (const h of releasable) {
        L.push(`   RELEASABLE, still held: ${h.file}. Every condition it names is live (${h.conditions.map((c) => `${c.fn} answers ${c.have}`).join("; ")}). Confirm what only you can check (${h.until || "see its hold"}), then release it in docs/deploy-ledger.json and regenerate this message; do not apply it from this one.`);
      }
    } else if (hold.length) L.push(`   Do NOT apply in this session: ${hold.join(", ")} (a later message releases ${hold.length === 1 ? "it" : "them"}).`);
    // One line, each file with its own reason (neverApplyReasons), so the indices of the lines after it do not move.
    if (neverApply.length) L.push(`   NEVER apply: ${neverApply.map((f) => `${f} (${neverApplyWhy?.[f] || "superseded"})`).join(", ")}.`);
  };
  if (phases.pre.length) {
    migs(phases.pre, phases.pre.length === 1 ? `Apply this migration (it is self-verifying and safe to re-run):` : `Apply these ${phases.pre.length} migrations, in this order, one at a time (each is self-verifying and safe to re-run):`);
    holdLines();
  } else if (holdsAny) {
    L.push(`${++step}. Apply no migration before the functions.`);
    holdLines();
  }
  if (toDeploy.length) {
    L.push(`${++step}. Deploy these ${toDeploy.length} edge functions. An OPTIONS request to each must answer this x-fn-build:`);
    for (const r of toDeploy) L.push(`   - ${r.fn}: ${r.want}${r.rollbackFrom ? ` (a declared rollback from the live ${r.rollbackFrom})` : ""}`);
  }
  const these = (n) => (n === 1 ? "this migration" : `these ${n} migrations, in this order`);
  if (phases.afterFunctions.length) {
    // A slice-gated file waits for something an OPTIONS request cannot show
    // (AFTER_SLICE): the lead says so, and each file's note says what to read.
    const lead = phases.afterFunctions.some((m) => m.slice)
      ? `Only once the condition after each one holds, apply ${these(phases.afterFunctions.length)}. "Answers" a build means an OPTIONS request's x-fn-build; "sliceStats.build" is what the job-board status action (a POST of {"action":"status"}) reports, which comes later:`
      : `Only once the function each one names answers its build (check with an OPTIONS request), apply ${these(phases.afterFunctions.length)}:`;
    migs(phases.afterFunctions, lead);
  }
  // The site's own answer when the ledger read it (frontendVerdict); the
  // unchecked instruction only when it did not.
  L.push(`${++step}. ${frontend?.line ?? "Publish the frontend. The merge into main has usually published it already: publish again only if the site does not serve this commit."}`);
  if (phases.afterFrontend.length) {
    migs(phases.afterFrontend.map((m) => ({ file: m.file })), `Only once the frontend is published, apply ${these(phases.afterFrontend.length)}:`);
  }
  return L;
}

/**
 * DATED AT THE DEPLOY (land/all final recheck, 2026-10-31). Some text names
 * the day a change goes live: the Privacy page's "Last updated", and the day
 * connector searches stop naming the postings shown. Typed when the branch
 * was made, it was false for every day the merge slipped. docs/deploy-ledger.json
 * `datedAtDeploy` lists each such constant:
 *   { file, constant, whenDeploying: "fn:<name>@<YYYY-MM-DD.N>", why }
 * While <name> answers an earlier build (the change is not live), the constant
 * must read the day the message is made (UTC); once it answers that build or
 * later, the date is history and is not checked. A constant or rule the ledger
 * cannot read is an error. Pure: read(file) gives the file's text or null.
 *
 *   returns { checks: [{ file, constant, value, fn, need, due, ok, why }], errors }
 */
export function datedAtDeploy(policy, rows, read, today) {
  const byFn = new Map((rows ?? []).map((r) => [r.fn, r]));
  const out = { checks: [], errors: [] };
  for (const d of policy?.datedAtDeploy ?? []) {
    const file = String(d?.file ?? ""), constant = String(d?.constant ?? "");
    const m = AFTER_FN.exec(String(d?.whenDeploying ?? ""));
    if (!m) { out.errors.push(`datedAtDeploy ${file} ${constant}: whenDeploying "${d?.whenDeploying}" is not "fn:<name>@<YYYY-MM-DD.N>"`); continue; }
    const [, fn, b] = m;
    const need = `${fn}.${b}`;
    const r = byFn.get(fn);
    if (!r) { out.errors.push(`datedAtDeploy ${file} ${constant} waits for ${need}, but main has no function ${fn}`); continue; }
    const text = read(file);
    if (text == null) { out.errors.push(`datedAtDeploy: ${file} cannot be read`); continue; }
    const v = new RegExp(`export const ${constant.replace(/[^A-Za-z0-9_$]/g, "")}(?::\\s*string)?\\s*=\\s*"(\\d{4}-\\d{2}-\\d{2})"`).exec(text);
    if (!v) { out.errors.push(`datedAtDeploy: ${file} has no ${constant} = "YYYY-MM-DD"`); continue; }
    const live = answersAtLeast(r, need);
    out.checks.push({ file, constant, value: v[1], fn, need, due: !live, ok: live || v[1] === today, today, why: d?.why ? String(d.why) : "" });
  }
  return out;
}

/** Why a deploy message may not be printed today, from datedAtDeploy's result (empty when it may). */
export function datedRefusals(dated) {
  return [
    ...dated.errors,
    ...dated.checks.filter((c) => !c.ok).map((c) => `${c.file} ${c.constant} reads ${c.value}, not today (${c.today}, UTC), and ${c.fn} is older than ${c.need}: set it to ${c.today} on main, then regenerate this message`),
  ];
}

// ── report ──────────────────────────────────────────────────────────────────
async function main(argv) {
  const POLICY = JSON.parse(readFileSync(join(ROOT, "docs/deploy-ledger.json"), "utf8"));
  const args = new Set(argv);

  if (argv.includes("--overlap")) {
    // Every argument after --overlap up to the next flag is a ref; --main names the base.
    const at = argv.indexOf("--overlap");
    const refs = [];
    for (let i = at + 1; i < argv.length && !argv[i].startsWith("--"); i++) refs.push(argv[i]);
    if (!refs.length) { console.error("--overlap needs at least one git ref"); process.exit(1); }
    const mi = argv.indexOf("--main");
    const bad = runOverlap(refs, mi >= 0 && argv[mi + 1] ? argv[mi + 1] : "origin/main", POLICY);
    process.exit(bad ? 4 : 0);
  }

  const against = argv.flatMap((a, i) => (a === "--against" && argv[i + 1] ? [argv[i + 1]] : []));
  if (argv.includes("--against")) {
    if (!against.length) { console.error("--against needs a git ref"); process.exit(1); }
    const opt = (name, dflt) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; };
    // --main: the ref whose commits may be deployed (a ref it contains shares no build with HEAD).
    // --head: judge another commit in place of HEAD (read-only; e.g. a commit before a restamp).
    const bad = runAgainst(against, opt("--main", "origin/main"), POLICY, opt("--head", "HEAD"));
    process.exit(bad ? 3 : 0);
  }

  if (argv.includes("--push-verdict")) {
    const at = argv.indexOf("--push-verdict");
    const from = argv[at + 1] && !argv[at + 1].startsWith("--") ? argv[at + 1] : null;
    process.exit(await runPushVerdict(from, POLICY));
  }

  const BASE = POLICY.supabaseUrl;
  const head = git("rev-parse", "--short", "HEAD");
  const fns = readdirSync(FN_DIR).filter((d) => d !== "_shared" && existsSync(join(FN_DIR, d, "index.ts"))).sort();
  const measured = await pool(fns, 8, async (fn) => {
    const src = readFileSync(join(FN_DIR, fn, "index.ts"), "utf8");
    const stamp = buildOf(fn, src);
    const want = stamp && sendsBuildHeader(fn) ? stamp : null;
    const have = await liveBuild(BASE, fn);
    const drift = want ? changedSinceStamp(fn, want, POLICY) : { since: null, changed: [] };
    const state = rowState(want, have);
    return { fn, want, have: have ?? null, state, changedSinceStamp: drift.changed, stampCommit: drift.since, ...(stamp && !want ? { stampNotSent: stamp } : {}) };
  });
  // A declared rollback is a deploy, not a live-ahead row (S12-161).
  const rb = applyRollbacks(measured, POLICY);
  const rows = rb.rows;
  const mig = migrations(POLICY);
  // A migration with no stub but a behaviour proof is judged by production (S12-162).
  const needsProof = mig.pending.some((f) => Object.keys(POLICY.appliedByBehaviour ?? {}).some((s) => /^\d{14}$/.test(s) && f.startsWith(`${s}_`)));
  const behaviour = behaviourApplied(mig.pending, POLICY, needsProof ? await cronHealth(BASE) : null);
  mig.pending = behaviour.pending;
  mig.applied = [...mig.applied, ...behaviour.proven.map((p) => p.file)].sort();
  mig.appliedByBehaviour = behaviour.proven;
  mig.unproven = behaviour.unproven;
  const stubs = stubRecord();
  const toDeploy = rows.filter((r) => r.state.startsWith("deploy"));
  const unreachable = rows.filter((r) => r.state === "unreachable");
  // Changed-since-stamp matters only when that stamp is ALREADY LIVE: a build
  // not yet deployed ships whatever the branch holds. Own-folder changes after a
  // live stamp cannot be told apart from what is deployed (MUST bump); changes
  // only in a _shared import may be harmless (an added export) — CHECK.
  const liveStamped = rows.filter((r) => (r.state === "live" || r.state === "live-ahead") && r.changedSinceStamp.length > 0);
  const unbumped = liveStamped.filter((r) => r.changedSinceStamp.some((p) => p.startsWith(`supabase/functions/${r.fn}/`)));
  const sharedOnly = liveStamped.filter((r) => !unbumped.includes(r));
  const noMarker = rows.filter((r) => r.state === "no-marker");
  // Every migration file on disk, so an afterMigrations stamp that names none is an error.
  const onDisk = [...mig.applied, ...mig.pending, ...mig.hold, ...mig.neverApplyPresent];
  const sqlOf = (f) => readFileSync(join(MIG_DIR, f), "utf8");
  // A file that reads the vault is the owner's step, in no Lovable step (OI-47b).
  const { phases, ownerSteps } = messagePlan({ pending: mig.pending, hold: mig.hold, policy: POLICY, rows, onDisk, sqlOf });
  // A hold the ledger cannot check stops the message like an order rule (S12-032).
  const holds = holdStates(mig.hold, POLICY, rows);
  phases.errors.push(...holds.errors);
  const late = lateStampViolations([...mig.pending, ...mig.hold], mig.applied, sqlOf);
  // A function that calls what only an unapplied migration creates must work without it (NB-33).
  const callsAhead = callsAheadOfMigrations({ sources: functionSources(fns), pending: [...mig.pending, ...mig.hold, ...mig.neverApplyPresent], applied: mig.applied, sqlOf, policy: POLICY });
  const liveAhead = liveAheadRows(rows);
  // Text that names the deploy day must read today while its change is not live (datedAtDeploy).
  const dated = datedAtDeploy(POLICY, rows, (f) => { try { return readFileSync(join(ROOT, f), "utf8"); } catch { return null; } }, new Date().toISOString().slice(0, 10));
  const datedBad = datedRefusals(dated);

  // Is this checkout GitHub main? (S11-127) Fetched, never assumed.
  let fetched = true;
  try { execFileSync("git", ["fetch", "--quiet", "origin", "main"], { cwd: ROOT, stdio: "ignore", timeout: 60_000 }); } catch { fetched = false; }
  let originMain = null, behind = 0, ahead = 0;
  try { originMain = git("rev-parse", "origin/main"); } catch { /* unreadable */ }
  const headFull = git("rev-parse", "HEAD");
  if (originMain) { try { [behind, ahead] = git("rev-list", "--left-right", "--count", `origin/main...HEAD`).split(/\s+/).map(Number); } catch { /* unknown */ } }
  // Every input this report reads from the working tree, as git sees it.
  let dirty = [];
  try {
    // Untrimmed: a porcelain line opens with its two status columns, the first often a space.
    dirty = execFileSync("git", ["status", "--porcelain", "--untracked-files=all", "--", ...DEPLOY_INPUTS], { cwd: ROOT, encoding: "utf8" })
      .split("\n").filter(Boolean).map((l) => l.slice(3));
    // The files a datedAtDeploy constant is read from are inputs too.
    const datedFiles = [...new Set(dated.checks.map((c) => c.file))];
    if (datedFiles.length) {
      dirty.push(...execFileSync("git", ["status", "--porcelain", "--untracked-files=all", "--", ...datedFiles], { cwd: ROOT, encoding: "utf8" })
        .split("\n").filter(Boolean).map((l) => l.slice(3)));
    }
  } catch { dirty = ["(git status failed)"]; }
  const refusal = checkoutRefusal({ head: headFull, originMain, fetched, behind, ahead, dirty });
  const checkout = { head: headFull, originMain, behind, ahead, refusal };
  // Which commit the site serves (S11-124): one GET of its /build.json.
  const served = await servedBuild(POLICY.siteUrl ?? SITE_URL);
  const frontend = { ...served, ...frontendVerdict(headFull, served, (a, b) => isAncestor(b, a)) };

  // Exit: 5 refused (not main), 6 a function calls ahead of its migration or an
  // order rule cannot be met, 7 a late-stamped migration would revert a later
  // one, 8 main is behind a live build, 4 a function could not be checked,
  // 2 MUST BUMP. (3 is --against's.)
  const exitFor = (withMessage) => (withMessage && refusal ? 5 : callsAhead.errors.length ? 6 : phases.errors.length ? 6 : late.length ? 7 : liveAhead.length ? 8
    : unreachable.length ? 4 : unbumped.length ? 2 : 0);
  // 9: a constant dated at the deploy does not read today (datedAtDeploy), with
  // --message only, after every refusal that stops the message before it.
  const exitWithDated = (withMessage) => { const e = exitFor(withMessage); return withMessage && datedBad.length && ![5, 6, 7, 8].includes(e) ? 9 : e; };

  if (args.has("--json")) {
    // The applied list is the late-stamp rule's input, not the report: hundreds of
    // names would push the JSON past the 64 KB a pipe takes before exit cuts it
    // off (section 49 reads it through one), so only its length is printed.
    const { applied, ...migOut } = mig;
    console.log(JSON.stringify({ head, checkout, frontend, stubs, toDeploy, unreachable, unbumped, sharedOnly, noMarker, migrations: { ...migOut, appliedCount: applied.length }, phases, ownerSteps, aheadOfMigration: callsAhead, holds: holds.holds, staleHolds: holds.stale, staleRollbacks: rb.stale, late, liveAhead, dated, rows }, null, 2));
    process.exit(exitFor(false));
  }
  if (args.has("--record-deploy")) {
    // The verifiedDeploys entry for this commit (S12-162), printed, never written.
    const why = recordRefusal({ refusal, toDeploy, unreachable, liveAhead });
    if (why) { console.log(`REFUSED: ${why}.`); process.exit(5); }
    const entry = verifiedDeployEntry({ commit: headFull, date: new Date().toISOString().slice(0, 10), rows });
    console.log(`Add this to docs/deploy-ledger.json verifiedDeploys once verify-deploy has passed for ${head}:\n`);
    console.log(JSON.stringify(entry, null, 2));
    process.exit(0);
  }
  console.log(`DEPLOY LEDGER at ${head} (${new Date().toISOString()})\n`);
  console.log(refusal ? `Checkout: NOT GitHub main (${refusal}).` : `Checkout: HEAD is origin/main.`);
  console.log(`Frontend: ${frontend.line}`);
  console.log(`Staged-runner record: ${stubs.count} stubs, newest ${stubs.newest ?? "none"}.\n`);
  console.log(`Functions: ${rows.length} (${rows.filter((r) => r.state === "live").length} live at the repo build, ${toDeploy.length} to deploy, ${unreachable.length} could not be checked, ${noMarker.length} without a build marker)`);
  for (const r of toDeploy) console.log(`  DEPLOY  ${r.fn.padEnd(32)} live ${r.have ?? "-"}  ->  ${r.want}${r.rollbackFrom ? "  (a declared rollback)" : ""}`);
  for (const x of rb.stale) console.log(`  STALE ROLLBACK  ${x.fn}: docs/deploy-ledger.json rollbacks names ${x.from ?? "no build"}, which ${x.fn} does not answer ahead of main: remove the entry`);
  if (unreachable.length) {
    console.log(`\nCOULD NOT CHECK (the preflight did not answer, twice): re-run the ledger. Each of these may be a function to deploy:`);
    for (const r of unreachable) console.log(`  UNREACHABLE  ${r.fn.padEnd(32)} the checkout carries ${r.want}`);
  }
  if (unbumped.length) {
    console.log(`\nMUST BUMP: the live stamp predates code in the function's own folder (a deploy could not be told apart from what is live):`);
    for (const r of unbumped) console.log(`  ${r.fn.padEnd(32)} live+repo ${r.want} (${r.stampCommit}) ; changed: ${r.changedSinceStamp.slice(0, 4).join(", ")}${r.changedSinceStamp.length > 4 ? " ..." : ""}`);
  }
  if (sharedOnly.length) {
    console.log(`\nCHECK: only a _shared import changed after the live stamp (bump if the change reaches this function's behaviour):`);
    for (const r of sharedOnly) console.log(`  ${r.fn.padEnd(32)} ${r.changedSinceStamp.map((p) => p.replace("supabase/functions/_shared/", "")).join(", ")}`);
  }
  if (noMarker.length) console.log(`\nNo build marker (a deploy of these cannot be verified): ${noMarker.map((r) => r.stampNotSent ? `${r.fn} (carries ${r.stampNotSent} but never sends x-fn-build)` : r.fn).join(", ")}`);
  console.log(`\nMigrations pending (in apply order): ${mig.pending.length}`);
  const pr = (label, list) => { if (list.length) { console.log(`  ${label}:`); for (const m of list) console.log(`    ${m.file}${m.note ? ` (${m.note})` : ""}`); } };
  pr("before the functions", phases.pre);
  pr("after the functions they wait for", phases.afterFunctions);
  pr("after the frontend", phases.afterFrontend);
  for (const p of behaviour.proven) console.log(`  APPLIED BY BEHAVIOUR (no stub)  ${p.file}: get_cron_health lists ${p.jobs.join(", ")} active${p.timeouts ? `, ${Object.entries(p.timeouts).map(([j, t]) => `${j} at statement_timeout ${t}`).join(", ")}` : ""}`);
  for (const u of behaviour.unproven) console.log(`  NOT PROVEN  ${u.file}: ${u.why}`);
  if (holds.holds.length) {
    console.log(`Held until the step before is verified live:`);
    for (const h of holds.holds) {
      console.log(`  ${h.releasable ? "RELEASABLE" : "HOLD"}  ${h.file}: ${h.conditions.map((c) => `${c.need} ${c.met ? "live" : "not live"} (answers ${c.have ?? "unknown"})`).join("; ") || "no condition the ledger can check"}`);
    }
  }
  for (const st of holds.stale) console.log(`  STALE HOLD  ${st}: holdUntilVerified names no pending migration (applied, or no such file): remove it`);
  if (mig.neverApplyPresent.length) {
    console.log(`NEVER apply:`);
    for (const f of mig.neverApplyPresent) console.log(`  ${f} (${mig.neverApplyWhy[f] || "superseded"})`);
  }
  if (mig.retyped.length) {
    console.log(`Stubs that ran another text than their repo file (comments and whitespace aside; docs/deploy-ledger.json retypedRead):`);
    for (const r of mig.retyped) console.log(`  ${r.read ? "READ" : "UNREAD"}  ${r.stub} vs ${r.file}: the repo reads "...${r.repo}..." where the stub reads "...${r.ran}..."${r.read ? ` (${r.read})` : ""}`);
  }
  if (dated.checks.length || dated.errors.length) {
    console.log(`Dated at the deploy (docs/deploy-ledger.json datedAtDeploy):`);
    for (const c of dated.checks) console.log(`  ${!c.due ? "HISTORY" : c.ok ? "TODAY" : "WRONG DAY"}  ${c.file} ${c.constant} = ${c.value}${c.due ? ` (must read the deploy day while ${c.fn} is older than ${c.need}; today is ${c.today})` : ` (${c.fn} answers ${c.need} or later)`}`);
    for (const e of dated.errors) console.log(`  CANNOT CHECK  ${e}`);
  }
  if (phases.errors.length) {
    console.log(`\nORDER RULES THAT CANNOT BE MET (docs/deploy-ledger.json migrationOrder): no message until they are fixed:`);
    for (const e of phases.errors) console.log(`  ${e}`);
  }
  if (ownerSteps.length) {
    console.log(`\nOWNER STEPS (each reads the vault, which Lovable's agent refuses: the owner runs it in the SQL editor before the message, then records it under appliedOutsideDrizzle):`);
    for (const s of ownerSteps) console.log(`  ${s.held ? "HELD  " : ""}${s.file}${s.note ? ` (${s.note})` : ""}`);
  }
  if (callsAhead.calls.length) {
    console.log(`\nCALLS AHEAD OF THEIR MIGRATION (Lovable deploys functions before migrations, so each function must work while the object is absent; docs/deploy-ledger.json absentTolerant):`);
    for (const c of callsAhead.calls) console.log(`  ${c.tolerated ? "TOLERATED" : "UNCHECKED"}  ${c.fn} calls ${c.object}, which only ${c.files.join(" and ")} create${c.files.length === 1 ? "s" : ""}${c.tolerated ? `: ${c.tolerated}` : ""}`);
  }
  if (late.length) {
    console.log(`\nLATE STAMPS: an unapplied migration defines or alters what an applied migration with a later stamp defines; applying it would put the older definition back (no message until each is resolved):`);
    for (const v of late) console.log(`  ${v.pending}  touches  ${v.objects.join(", ")}  defined by the later ${v.applied}`);
  }
  if (liveAhead.length) {
    console.log(`\nMAIN IS BEHIND PRODUCTION: these functions answer a build later than the one main carries (a deploy from main would roll them back; a rollback on purpose is declared under rollbacks in docs/deploy-ledger.json):`);
    for (const r of liveAhead) console.log(`  ${r.fn.padEnd(32)} main ${r.want}  live ${r.have}`);
  }

  const wantMessage = args.has("--message") || args.has("--draft");
  if (wantMessage) {
    console.log(`\n──────── Lovable message ────────\n`);
    if (phases.errors.length) {
      console.log(`REFUSED: the order rules above cannot be met, so no order can be printed.`);
    } else if (callsAhead.errors.length) {
      console.log(`REFUSED: a function above calls what only an unapplied migration creates, and Lovable deploys functions ahead of their migrations; record how each copes under absentTolerant first.`);
    } else if (late.length) {
      console.log(`REFUSED: a late-stamped migration above would revert a later one; resolve it before any message is printed.`);
    } else if (args.has("--message") && refusal) {
      console.log(`REFUSED: ${refusal}. Lovable pulls GitHub main, so a message from this checkout would name the wrong commit or re-list migrations already applied. Check out origin/main and re-run (or pass --draft for a labelled preview that is not a deploy message).`);
    } else if (args.has("--message") && datedBad.length) {
      console.log(`REFUSED: text this deploy publishes names the deploy day, and it would be false: ${datedBad.join("; ")}.`);
    } else {
      let branch = "";
      try { branch = git("rev-parse", "--abbrev-ref", "HEAD"); } catch { /* detached */ }
      const draftOf = args.has("--message") ? null : (branch && branch !== "HEAD" ? branch : head);
      for (const l of lovableMessage({ head, draftOf, phases, hold: mig.hold, holds: holds.holds, neverApply: mig.neverApplyPresent, neverApplyWhy: mig.neverApplyWhy, toDeploy, unreachable, liveAhead, dated: dated.checks, frontend, ownerSteps })) console.log(l);
    }
  }
  process.exitCode = exitWithDated(args.has("--message"));
}

// The entry point, compared by real path (a symlinked checkout must still run).
const isEntry = (() => { try { return realpathSync(resolve(process.argv[1] ?? "")) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (isEntry) await main(process.argv.slice(2));
