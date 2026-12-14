/**
 * The only test that presses submit has to be attached to a gate.
 *
 * worker/src/harness.ts drives the REAL applyToPosting through an actual click
 * and classifies all six outcomes. Nothing invoked it. No test imported it, no
 * hook ran it — so the branch that decides whether a person's application is
 * recorded as SENT was last executed by hand in July.
 *
 * Everything else that looks like coverage stops short of the button.
 * vendor-adapters, broker-contract and the fixtures compare selectors and field
 * names against recordings. None of them submit, wait for the page to settle,
 * or run confirmed().
 *
 * THE BUG IT CATCHES ALREADY HAPPENED. "Thank you for your interest in this
 * role" is ordinary job-ad copy that sits on the form page, so a submit that
 * FAILED matched the phrase list and was recorded as sent — the application
 * silently lost, and the duplicate guard then blocking the candidate from
 * applying properly. Reintroducing it (checking phrases before visibility in
 * classifyConfirmation) makes the harness report
 *
 *   FAIL  failed submit that says 'thank you' -> submitted (expected not-submitted)
 *
 * so the guard has teeth against the exact historical fault.
 *
 * WHY THIS GUARDS scripts/hooks AND NOT .git/hooks: .git/hooks is untracked, so
 * a fix living only there is invisible to review and gone on a fresh clone —
 * the same shape as the .git/info/exclude fault that hid both workflow files.
 * The tracked file is the source of truth; the installed copy is a build
 * artifact of `npm run prepare`, and a tracked fix nobody installed fails
 * exactly like a fix nobody wrote.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(__dirname, "../..");
const hook = readFileSync(resolve(root, "scripts/hooks/pre-push"), "utf8");
const workerPkg = JSON.parse(readFileSync(resolve(root, "worker/package.json"), "utf8"));
const git = (...args: string[]) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

/**
 * WHERE GIT RUNS THIS CHECKOUT'S HOOKS, OR WHY THAT CANNOT BE JUDGED HERE
 * (S10-174). The check below used to read `<root>/.git/hooks/pre-push` and
 * return when it was absent. In a worktree `.git` is a FILE, so that path
 * never exists and every agent run passed the check without reading
 * anything. git is asked instead (`rev-parse --git-path hooks`, which also
 * honours core.hooksPath). A worktree shares the main checkout's hooks, and
 * scripts/install-hooks.mjs installs only from the main checkout, so in a
 * worktree whose branch changed the hook the installed copy is the main
 * checkout's, not a drift this branch can fix: that is a SKIP with its
 * reason printed, never a silent pass.
 */
function installedHook(): { path: string } | { skip: string } {
  let hooksDir: string, gitDir: string, commonDir: string;
  try {
    hooksDir = resolve(root, git("rev-parse", "--git-path", "hooks"));
    gitDir = resolve(root, git("rev-parse", "--git-dir"));
    commonDir = resolve(root, git("rev-parse", "--git-common-dir"));
  } catch {
    return { skip: "not a git checkout (a tarball build), so no hook is installed here" };
  }
  if (gitDir !== commonDir) {
    return { skip: `a worktree (${gitDir}): its hooks are the main checkout's ${hooksDir}, which install-hooks writes only from the main checkout` };
  }
  const path = resolve(hooksDir, "pre-push");
  if (!existsSync(path)) return { skip: `${path} is absent: a fresh clone, before \`npm install\` runs install-hooks` };
  return { path };
}

describe("the apply-driver harness is wired to a gate", () => {
  it("the worker exposes it as a script", () => {
    expect(workerPkg.scripts?.harness, "worker/package.json lost its harness script")
      .toMatch(/harness\.ts/);
  });

  it("the pre-push hook runs it", () => {
    expect(hook, "pre-push no longer runs the apply-driver harness")
      .toMatch(/npm run --silent harness/);
  });

  it("it is scoped to worker changes, so a docs push stays fast", () => {
    // 40s and six browsers. Scoped to worker/ rather than worker/src/ so that
    // dropping a dependency in worker/package.json still triggers it — the
    // adapters can break without a line of worker/src changing.
    expect(hook).toMatch(/grep -qE '\^worker\/'/);
  });

  it("finds the hooks folder by asking git, which a worktree's .git file cannot answer", () => {
    const dotGit = resolve(root, ".git");
    expect(existsSync(dotGit), "this checkout has no .git at all").toBe(true);
    const hooksDir = resolve(root, git("rev-parse", "--git-path", "hooks"));
    if (statSync(dotGit).isFile()) {
      // The path the old check read is under a file, so it can never exist.
      expect(existsSync(resolve(root, ".git/hooks/pre-push"))).toBe(false);
      expect(hooksDir.startsWith(resolve(root, ".git") + "/")).toBe(false);
      expect("skip" in installedHook(), "in a worktree the check must say why it skips").toBe(true);
    } else {
      // A main checkout: the check reads the hook git runs, wherever
      // core.hooksPath puts it, or says it is absent.
      const at = installedHook();
      if ("path" in at) expect(at.path).toBe(resolve(hooksDir, "pre-push"));
      else expect(at.skip).toMatch(/is absent/);
    }
  });

  it("the installed hook matches the tracked source", (ctx) => {
    const at = installedHook();
    if ("skip" in at) {
      console.log(`[harness-gate] SKIPPED the installed-hook check: ${at.skip}`);
      ctx.skip(at.skip);
      return;
    }
    expect(readFileSync(at.path, "utf8"),
      `run \`npm run prepare\` — ${at.path} has drifted from scripts/hooks/pre-push`)
      .toBe(hook);
  });
});
