#!/usr/bin/env node
// THE SERVER'S BUILD HISTORY, READ FROM GIT (feat/1227-mcp-docs).
//
// Every build of supabase/functions/agent-mcp names itself in one line,
// `const FN_BUILD = "agent-mcp.<day>.<n>"`, and answers it in the x-fn-build
// header. This walks main's first-parent history of that line and writes
// src/data/mcp-docs/versions.json: each build, the day it reached main and
// the merge that brought it, newest first. Run it after a build lands:
//
//   node src/data/mcp-docs/versions-from-git.mjs
//
// src/test/mcp-docs-1227/the-mcp-docs-are-the-servers-own-answers.test.ts
// fails while the newest entry is not the build the server answers.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const FILE = "supabase/functions/agent-mcp/index.ts";
const ref = process.argv[2] || "HEAD";
const log = execFileSync("git", ["log", "--first-parent", ref, "--date=short", "--format=@@%h|%ad|%s", "-p", "-G", "const FN_BUILD = ", "--", FILE], { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
const out = [];
let head = null;
for (const line of log.split("\n")) {
  if (line.startsWith("@@") && line.includes("|") && !line.startsWith("@@ ")) {
    const [commit, date, ...subject] = line.slice(2).split("|");
    head = { commit, date, subject: subject.join("|") };
    continue;
  }
  const m = /^\+const FN_BUILD = "([^"]+)";/.exec(line);
  if (m && head) {
    if (!out.some((v) => v.build === m[1])) out.push({ build: m[1], date: head.date, commit: head.commit });
    head = null;
  }
}
writeFileSync(resolve(here, "versions.json"), `${JSON.stringify({ source: `git log --first-parent ${ref} of ${FILE}'s FN_BUILD line (src/data/mcp-docs/versions-from-git.mjs)`, builds: out }, null, 2)}\n`);
console.log(`${out.length} builds, newest ${out[0]?.build ?? "none"}`);
