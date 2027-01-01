import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

/**
 * A FUNCTION DEPLOYS FROM ITS OWN FOLDER AND _shared ONLY.
 *
 * 2026-12-14: Lovable deployed 19 of 20 functions and stopped on job-alerts,
 * whose index.ts imported ../send-search-digest/copy.ts and posted.ts. Its
 * packager takes a function's own folder and _shared, nothing else, so the
 * function answered 404 while every test passed. Two rules close it: no
 * function imports from a sibling function's folder, and the copies job-alerts
 * keeps of send-search-digest's two files stay byte-identical to theirs.
 */
const FNS = resolve(__dirname, "../../supabase/functions");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx|js|mjs)$/.test(n) ? [p] : [];
  });

describe("a function deploys from its own folder and _shared only", () => {
  it("no function imports from another function's folder", () => {
    const bad: string[] = [];
    for (const fn of readdirSync(FNS)) {
      if (fn.startsWith("_") || fn.startsWith(".") || !statSync(join(FNS, fn)).isDirectory()) continue;
      for (const f of files(join(FNS, fn))) {
        const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
        for (const m of src.matchAll(/(?:from|import)\s*\(?\s*["'](\.\.\/[^"']*)["']/g)) {
          // Where the import lands, resolved from the importing file: inside the function's own
          // folder (self-post/core -> ../checks) or _shared is packaged; anything else is not.
          const top = relative(FNS, resolve(dirname(f), m[1])).split(sep)[0];
          if (top !== fn && top !== "_shared") bad.push(`${f.slice(FNS.length + 1)} -> ${m[1]}`);
        }
      }
    }
    expect(bad, "Lovable cannot package these: copy the file into the function's folder or move it to _shared").toEqual([]);
  });

  it("the rule's landing test tells a sibling's folder from the function's own subfolder", () => {
    const lands = (from: string, spec: string) => relative(FNS, resolve(dirname(join(FNS, from)), spec)).split(sep)[0];
    expect(lands("job-alerts/index.ts", "../send-search-digest/copy.ts")).toBe("send-search-digest");
    expect(lands("self-post/core/posts.ts", "../checks/index.ts")).toBe("self-post");
    expect(lands("self-post/core/posts.ts", "../../_shared/fn-build.ts")).toBe("_shared");
    expect(lands("self-post/core/posts.ts", "../../job-board/index.ts")).toBe("job-board");
  });

  it("job-alerts' copies of send-search-digest's copy.ts, posted.ts and more-jobs.ts are byte-identical", () => {
    for (const [mine, theirs] of [["digest-copy.ts", "copy.ts"], ["digest-posted.ts", "posted.ts"], ["digest-more-jobs.ts", "more-jobs.ts"]]) {
      expect(readFileSync(join(FNS, "job-alerts", mine), "utf8"), mine).toBe(readFileSync(join(FNS, "send-search-digest", theirs), "utf8"));
    }
  });

  it("positive control: the rule sees a sibling import when one is written", () => {
    const src = 'import { x } from "../send-search-digest/copy.ts";';
    expect([...src.matchAll(/(?:from|import)\s*\(?\s*["'](\.\.\/(?:\.\.\/)?([^/"']+)\/[^"']*)["']/g)].map((m) => m[2])).toEqual(["send-search-digest"]);
  });
});
