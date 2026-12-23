// @vitest-environment node
//
// Node, not jsdom: this file builds a throwaway git repository and runs the
// tracked pre-push hook in it, with npm stood in for.
/**
 * THE PUSH HOOK TESTS THE COMMIT BEING PUSHED (S11-130).
 *
 * scripts/hooks/pre-push runs the suite, and the typecheck, deno gate and
 * apply harness when the push touches their areas. It ignored the refs git
 * passes it on stdin, scoped by @{u}...HEAD and ran in the working tree. So
 * a tree with uncommitted changes was tested as something no commit holds,
 * `git push origin other-branch` tested HEAD, and a branch whose upstream
 * was not the ref being pushed was scoped by the wrong range.
 *
 * Each case runs the real hook in a throwaway repository. npm is a stand-in
 * on PATH that records what it was asked to run and succeeds, so what the
 * hook decides is read from that record and its exit code.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const HOOK = resolve(__dirname, "../../scripts/hooks/pre-push");
const ZERO = "0".repeat(40);
const dirs: string[] = [];
// The suite may itself run under a hook with GIT_DIR (and friends) set.
const saved: Record<string, string | undefined> = {};
beforeAll(() => { for (const k of Object.keys(process.env).filter((x) => x.startsWith("GIT_"))) { saved[k] = process.env[k]; delete process.env[k]; } });
afterAll(() => {
  Object.assign(process.env, saved);
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

function repo() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "push hook ")));
  dirs.push(dir);
  const g = (...a: string[]) => execFileSync("git", a, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const put = (p: string, body: string) => { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), body); };
  const commit = (msg: string) => { g("add", "-A"); g("-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", msg); return g("rev-parse", "HEAD"); };
  g("init", "-q", "-b", "main");
  // The stand-in npm, and the worker folder the harness step cds into.
  const bin = join(dir, ".bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "npm"), `#!/bin/sh\nprintf '%s\\n' "$*" >> "${join(dir, ".npm-calls")}"\nexit 0\n`);
  chmodSync(join(bin, "npm"), 0o755);
  put(".gitignore", ".bin/\n.npm-calls\n");
  put("worker/package.json", "{}\n");
  const root = commit("root: no src/ yet");
  put("docs/a.md", "a\n");
  put("src/a.ts", "export const a = 1;\n");
  const base = commit("base");
  /** Run the hook with these stdin lines; what it ran, and how it ended. */
  const push = (lines: string[]) => {
    rmSync(join(dir, ".npm-calls"), { force: true });
    const r = spawnSync("sh", [HOOK], {
      cwd: dir, input: lines.map((l) => `${l}\n`).join(""), encoding: "utf8",
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
    });
    const calls = existsSync(join(dir, ".npm-calls")) ? readFileSync(join(dir, ".npm-calls"), "utf8").split("\n").filter(Boolean) : [];
    return { status: r.status, out: `${r.stdout}${r.stderr}`, calls };
  };
  return { dir, g, put, commit, root, base, push };
}

describe("the push hook tests the commit being pushed", () => {
  it("scopes the gates by what the push carries, not by the upstream", () => {
    const r = repo();
    r.put("docs/a.md", "b\n");
    const head = r.commit("a docs change");
    // The branch's upstream is the root commit, from before src/ existed, so
    // @{u}...HEAD reaches src/a.ts and would ask for the typecheck. The
    // remote ref being pushed already has `base`: this push carries docs/.
    r.g("remote", "add", "origin", r.dir);
    r.g("update-ref", "refs/remotes/origin/main", r.root);
    r.g("branch", "--set-upstream-to=origin/main");
    const { status, calls, out } = r.push([`refs/heads/main ${head} refs/heads/main ${r.base}`]);
    expect(status, out).toBe(0);
    expect(calls, "the push carries docs/ only: the suite runs, nothing else").toEqual(["run --silent test"]);
  });

  it("asks for the typecheck when the pushed range touches src/", () => {
    const r = repo();
    r.put("src/b.ts", "export const b = 2;\n");
    const head = r.commit("a src change");
    const { status, calls } = r.push([`refs/heads/main ${head} refs/heads/main ${r.base}`]);
    expect(status).toBe(0);
    expect(calls).toEqual(["run --silent test", "run --silent typecheck"]);
  });

  it("runs every gate for a branch the remote does not have yet", () => {
    const r = repo();
    const { status, calls } = r.push([`refs/heads/main ${r.base} refs/heads/new ${ZERO}`]);
    expect(status).toBe(0);
    expect(calls).toEqual(["run --silent test", "run --silent typecheck", "run --silent check:functions", "run --silent harness"]);
  });

  it("refuses a tree with changes the pushed commit does not hold, and tests nothing", () => {
    const r = repo();
    r.put("src/a.ts", "export const a = 'uncommitted';\n");
    const { status, calls, out } = r.push([`refs/heads/main ${r.base} refs/heads/main ${ZERO}`]);
    expect(status, "a dirty tree was tested as the pushed commit").not.toBe(0);
    expect(calls).toEqual([]);
    expect(out).toMatch(/src\/a\.ts/);
  });

  it("refuses a pushed commit that is not HEAD, and tests nothing", () => {
    const r = repo();
    r.put("docs/a.md", "c\n");
    r.commit("HEAD moves on");
    const { status, calls, out } = r.push([`refs/heads/other ${r.base} refs/heads/other ${ZERO}`]);
    expect(status, "another ref's push tested HEAD").not.toBe(0);
    expect(calls).toEqual([]);
    expect(out).toMatch(/is not|but this tree is HEAD/);
  });

  it("runs nothing for a push that only deletes", () => {
    const r = repo();
    const { status, calls } = r.push([`(delete) ${ZERO} refs/heads/gone ${r.base}`]);
    expect(status).toBe(0);
    expect(calls).toEqual([]);
  });
});
