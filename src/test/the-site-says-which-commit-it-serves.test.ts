// @vitest-environment node
/**
 * THE SITE SAYS WHICH COMMIT IT SERVES (S11-124).
 *
 * The deploy message's frontend step read "publish again only if the site
 * does not serve this commit", and nothing could tell whether it did: no
 * build wrote its commit anywhere, and the ledger read none. Lovable
 * publishes the frontend from main by itself, so the pages could run ahead
 * of the functions they call, or behind them, and the message could not say.
 *
 * Every production build now writes /build.json naming its commit
 * (vite.config.ts buildStamp), and the ledger reads it: the frontend step
 * says FRONTEND LIVE at that commit, or PUBLISH with the reason. Asserted on
 * the plugin itself (no build is run), on the ledger's reader with a
 * stand-in for the site, and on the message.
 */
import { describe, expect, it } from "vitest";
import viteConfig, { buildStamp, commitOf } from "../../vite.config";
import * as L from "../../scripts/deploy-ledger.mjs";

const SHA = "93d6798b440dfb511327209ba13123403ca89146";
const OTHER = "d2b451fe7aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const phases = { pre: [], afterFunctions: [], afterFrontend: [], errors: [] };

/** What a plugin's generateBundle emits, without a build. */
function emitted(plugin: ReturnType<typeof buildStamp>): { fileName: string; source: string }[] {
  const out: { fileName: string; source: string }[] = [];
  const hook = plugin.generateBundle as unknown as (this: unknown) => void;
  hook.call({ emitFile: (f: { fileName: string; source: string }) => { out.push(f); return "id"; } });
  return out;
}

const answer = (status: number, body: string) => async () => new Response(body, { status, headers: { "content-type": status === 200 && body.startsWith("{") ? "application/json" : "text/html" } });

describe("the site says which commit it serves", () => {
  it("every production build writes build.json with the commit it was built from", () => {
    const config = (typeof viteConfig === "function" ? (viteConfig as (e: { mode: string; command: string }) => { plugins: unknown[] })({ mode: "production", command: "build" }) : viteConfig) as { plugins: { name?: string; apply?: string }[] };
    const stamp = config.plugins.find((p) => p?.name === "rb-build-stamp");
    expect(stamp, "the production build no longer writes /build.json").toBeTruthy();
    expect(stamp?.apply).toBe("build");
    const files = emitted(buildStamp(() => ({ sha: SHA, source: "git" })));
    expect(files.map((f) => f.fileName)).toEqual(["build.json"]);
    expect(JSON.parse(files[0].source)).toEqual({ sha: SHA, source: "git" });
  });

  it("reads the commit from git, else from the build host, and says so when it has neither", () => {
    expect(commitOf({}, () => `${SHA}\n`)).toEqual({ sha: SHA, source: "git" });
    const noGit = () => { throw new Error("not a git repository"); };
    expect(commitOf({ GITHUB_SHA: SHA.toUpperCase() }, noGit)).toEqual({ sha: SHA, source: "env:GITHUB_SHA" });
    expect(commitOf({ COMMIT_REF: "main" }, noGit).sha, "a branch name is not a commit").toBe(null);
    const none = commitOf({}, noGit);
    expect(none.sha).toBe(null);
    expect(none.source).toMatch(/^none/);
    // A reader that throws still writes the file, saying why, and never blocks the build.
    const files = emitted(buildStamp(() => { throw new Error("boom"); }));
    expect(JSON.parse(files[0].source)).toMatchObject({ sha: null, source: expect.stringMatching(/^none: boom/) });
  });

  it("the ledger reads the site's build.json, and an app page in its place is not an answer", async () => {
    expect(await L.servedBuild("https://site.test", { fetchImpl: answer(200, JSON.stringify({ sha: SHA, source: "git" })) })).toEqual({ sha: SHA, source: "git" });
    expect((await L.servedBuild("https://site.test", { fetchImpl: answer(200, "<!doctype html><div id=\"root\"></div>") })).error).toMatch(/not JSON/);
    expect((await L.servedBuild("https://site.test", { fetchImpl: answer(404, "nope") })).error).toMatch(/HTTP 404/);
    expect((await L.servedBuild("https://site.test", { fetchImpl: answer(200, JSON.stringify({ sha: null, source: "none" })) })).error).toMatch(/names no commit/);
    expect((await L.servedBuild("https://site.test", { fetchImpl: async () => { throw new TypeError("fetch failed"); } })).error).toMatch(/did not answer/);
  });

  it("says FRONTEND LIVE when the site serves this commit or one after it, and PUBLISH otherwise", () => {
    expect(L.frontendVerdict(SHA, null), "not read: the message keeps its old line").toBe(null);
    const live = L.frontendVerdict(SHA, { sha: SHA });
    expect(live).toMatchObject({ live: true, sha: SHA });
    expect(live.line).toMatch(/^FRONTEND LIVE at 93d6798b440d, this commit/);
    expect(L.frontendVerdict(SHA.slice(0, 9), { sha: SHA }).live, "a short head names the same commit").toBe(true);
    const later = L.frontendVerdict(SHA, { sha: OTHER }, (a: string, b: string) => a === OTHER && b === SHA);
    expect(later.live).toBe(true);
    expect(later.line).toMatch(/^FRONTEND LIVE at d2b451fe7aaa, which contains this commit/);
    const behind = L.frontendVerdict(SHA, { sha: OTHER });
    expect(behind.live).toBe(false);
    expect(behind.line).toMatch(/^PUBLISH the frontend: the site serves d2b451fe7aaa \(its \/build\.json\), not this commit\./);
    const unread = L.frontendVerdict(SHA, { error: "it answered HTTP 404" });
    expect(unread.live).toBe(false);
    expect(unread.line).toMatch(/^PUBLISH the frontend: the site's \/build\.json could not be read \(it answered HTTP 404\)/);
  });

  it("puts the site's answer in the message's frontend step", () => {
    const step = (frontend?: unknown) => (L.lovableMessage({ head: SHA.slice(0, 9), phases, toDeploy: [], frontend }) as string[]).find((l) => /^\d+\. /.test(l)) ?? "";
    expect(step(L.frontendVerdict(SHA, { sha: SHA }))).toMatch(/^1\. FRONTEND LIVE at 93d6798b440d, this commit/);
    expect(step(L.frontendVerdict(SHA, { sha: OTHER }))).toMatch(/^1\. PUBLISH the frontend: the site serves d2b451fe7aaa/);
    expect(step(), "unread, the unchecked instruction stays").toMatch(/^1\. Publish the frontend\. The merge into main has usually published it already/);
  });
});
