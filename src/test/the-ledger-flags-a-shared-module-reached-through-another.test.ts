// @vitest-environment node
//
// Node, not jsdom: this file builds a throwaway git repository and reads it
// through the ledger's git calls.
/**
 * THE LEDGER FLAGS A _shared MODULE REACHED THROUGH ANOTHER (S11-126).
 *
 * The deploy ledger asks, for each function, what changed in its code since
 * its live build stamp: its own folder, and the _shared modules it imports.
 * "Imports" was the `../_shared/x` specifiers in the function's own files and
 * nothing further. create-product-checkout imports _shared/pro.ts, and pro.ts
 * imports ./agent.ts; a change to agent.ts changes what create-product-checkout
 * runs, and the ledger never saw it. The same list fed --against (a function
 * whose code moved without a later build) and the functions a push must
 * answer for, so all three were blind to it.
 *
 * The reach is now closed over _shared's own imports: every relative
 * specifier is resolved against the file that names it, and a module that
 * lands in _shared is read in turn. Built here in a throwaway repository with
 * the real fixture's shape (pro.ts reaching agent.ts), so no test reads this
 * repository's history.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

let L: typeof import("../../scripts/deploy-ledger.mjs");

const ROOT = resolve(__dirname, "../..");
const dirs: string[] = [];
// The pre-push hook runs the suite with GIT_DIR (and friends) set; the ledger's
// git calls inherit this process's environment, so those are set aside here.
const saved: Record<string, string | undefined> = {};
beforeAll(async () => {
  for (const k of Object.keys(process.env).filter((x) => x.startsWith("GIT_"))) { saved[k] = process.env[k]; delete process.env[k]; }
  L = await import("../../scripts/deploy-ledger.mjs");
});
afterAll(() => {
  Object.assign(process.env, saved);
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const S = "supabase/functions/_shared";
const texts = (files: Record<string, string>) => (p: string) => (p in files ? files[p] : null);

describe("the ledger flags a _shared module reached through another", () => {
  it("closes a function's reach over _shared's own imports", () => {
    const files: Record<string, string> = {
      [`${S}/pro.ts`]: 'import { isAgentPriced } from "./agent.ts";\nimport {\n  standing,\n} from "./pro-standing.ts";\n',
      [`${S}/agent.ts`]: 'import { listAll } from "./stripe-paging.ts";\n',
      [`${S}/pro-standing.ts`]: 'import { isAgentPriced } from "./agent.ts";\n',
      [`${S}/stripe-paging.ts`]: "export const listAll = 1;\n",
      [`${S}/email-templates/auth-strings.ts`]: 'import { text } from "../mail-text.ts";\n',
      [`${S}/mail-text.ts`]: 'import { pro } from "./pro.ts";\n',
    };
    const seeds: [string, string][] = [
      ["supabase/functions/create-product-checkout/index.ts", 'import { accountProStanding } from "../_shared/pro.ts";\nimport { local } from "./local.ts";\n'],
    ];
    expect(L.sharedClosure(seeds, texts(files))).toEqual([
      `${S}/agent.ts`, `${S}/pro-standing.ts`, `${S}/pro.ts`, `${S}/stripe-paging.ts`,
    ]);
    // A module in a sub-folder resolves against its own folder, and a cycle
    // (mail-text -> pro -> ... ) ends.
    const viaTemplates = L.sharedClosure([["supabase/functions/auth-email-hook/index.ts", 'import { s } from "../_shared/email-templates/auth-strings.ts";\n']], texts(files));
    expect(viaTemplates).toContain(`${S}/mail-text.ts`);
    expect(viaTemplates).toContain(`${S}/agent.ts`);
    // One it cannot read is still listed, as a direct import always was, and not followed.
    expect(L.sharedClosure([["supabase/functions/x/index.ts", 'import { a } from "../_shared/gone.ts";\n']], () => null)).toEqual([`${S}/gone.ts`]);
  });

  it("finds agent.ts in create-product-checkout's reach on this tree, which no file of its own imports", () => {
    const dir = join(ROOT, "supabase/functions/create-product-checkout");
    const seeds = readdirSync(dir).filter((f) => f.endsWith(".ts"))
      .map((f) => [`supabase/functions/create-product-checkout/${f}`, readFileSync(join(dir, f), "utf8")] as [string, string]);
    expect(seeds.some(([, t]) => /from\s+["']\.\.\/_shared\/agent\.ts["']/.test(t)), "create-product-checkout imports agent.ts itself now: pick another fixture").toBe(false);
    const reach = L.sharedClosure(seeds, (p) => { try { return readFileSync(join(ROOT, p), "utf8"); } catch { return null; } });
    expect(reach).toContain(`${S}/pro.ts`);
    expect(reach).toContain(`${S}/agent.ts`);
  });

  it("lists a change to a module reached through another as a change since the live stamp", () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "shared reach ")));
    dirs.push(dir);
    const g = (...a: string[]) => execFileSync("git", a, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
    const put = (p: string, body: string) => { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), body); };
    const commit = (msg: string) => { g("add", "-A"); g("-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", msg); return g("rev-parse", "HEAD"); };
    g("init", "-q", "-b", "main");
    put(`${S}/pro.ts`, 'import { isAgentPriced } from "./agent.ts";\nexport const pro = isAgentPriced;\n');
    put(`${S}/agent.ts`, "export const isAgentPriced = 1;\n");
    put("supabase/functions/checkout/index.ts", 'import { pro } from "../_shared/pro.ts";\nconst FN_BUILD = "checkout.2026-11-21.1";\nexport const run = () => pro;\n');
    const A = commit("stamp checkout 2026-11-21.1");
    put(`${S}/agent.ts`, "export const isAgentPriced = 2;\n");
    commit("change what pro.ts reaches, and bump nothing");
    const r = L.changedSinceStamp("checkout", "checkout.2026-11-21.1", { verifiedDeploys: [] }, { root: dir });
    expect(r.since).toBe(A.slice(0, 8));
    expect(r.changed, "a change through pro.ts to agent.ts read as deployed").toEqual([`${S}/agent.ts`]);
  });
});
