/**
 * WHAT THIS GUARDS
 * ----------------
 * The comment stripper (helpers/strip-comments.ts codeOf) on a template
 * literal that holds another one. More than 250 guard files read their
 * evidence through codeOf, so a construct it mis-reads is a hole in every one
 * of them at once.
 *
 * THE DEFECT (S10-169). A template was copied to the NEXT backtick. Inside
 * `${ ... }` that backtick is the nested template's opener, so the outer
 * template "closed" there, the nested template's text was read as code, and
 * from the next backtick on the scanner read code as text and text as code.
 * An escaped backtick inside the nested template left the count odd, and
 * nothing brought the scanner back into step. Measured on 2026-11-28 over
 * supabase/functions/agent-mcp/index.ts, one such line (the prompt and
 * resource listing) left 249 lines of comment prose in what codeOf called
 * code, the first of them the heading of the keyed-discovery metering block.
 * Across the repository 386 such lines survived in 27 files. A guard that
 * forbids a spelling in that region could be failed by the explanation beside
 * the fix, and a guard that requires one could be satisfied by it.
 *
 * WHAT IS ASSERTED: the shapes by hand, then the real file, then that no
 * declaration of the real file was lost on the way.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { codeOf } from "./helpers/strip-comments";

const ROOT = resolve(__dirname, "../..");
const AGENT_MCP = readFileSync(resolve(ROOT, "supabase/functions/agent-mcp/index.ts"), "utf8");
/** The first comment line that survived on origin/main, 93d6798b4. */
const FIRST_SURVIVOR = "What a keyed discovery read is metered as";

describe("a nested template does not hide a comment from the stripper", () => {
  it("removes a comment after a template that holds another template", () => {
    const out = codeOf("const a = `x ${`inner`} y`; // forbiddenCall()\nconst after = 1;");
    expect(out, "the comment after a nested template survived").not.toContain("forbiddenCall");
    expect(out).toContain("const after = 1;");
    expect(out).toContain("`x ${`inner`} y`");
  });

  it("removes a comment after a nested template with an escaped backtick, the shape agent-mcp has", () => {
    const src = [
      "const line = `Prompts: ${names.map((p) => `\\`${p}\\``).join(\", \")}.`;",
      "// forbiddenCall() is what the old scanner kept",
      "const after = 1;",
    ].join("\n");
    const out = codeOf(src);
    expect(out).not.toContain("forbiddenCall");
    expect(out).toContain("const after = 1;");
    expect(out).toContain("names.map((p) =>");
  });

  it("reads a template expression as code, so a comment inside one goes", () => {
    expect(codeOf("const a = `${ /* hiddenNote */ v }`;")).not.toContain("hiddenNote");
    expect(codeOf("const a = `${v // hiddenNote\n}`;\nconst after = 1;")).not.toContain("hiddenNote");
    expect(codeOf("const a = `${v // hiddenNote\n}`;\nconst after = 1;")).toContain("const after = 1;");
  });

  it("keeps the template's own text, a // in it included", () => {
    const out = codeOf("const u = `https://x.dev/${id}?a=${`b//c`}`;");
    expect(out).toContain("https://x.dev/");
    expect(out).toContain("`b//c`");
  });

  it("closes a template expression at its own brace, not at a brace inside it", () => {
    // An object literal, a string holding a brace and a backtick, and a regex
    // holding a backtick: each is read by its own rule, and none of them ends
    // the expression or the template.
    for (const src of [
      "const a = `${ ({ k: 1 }).k } tail`; // forbiddenCall()\nconst after = 1;",
      "const a = `${ \"}\" + '`' } tail`; // forbiddenCall()\nconst after = 1;",
      "const a = `${ s.replace(/`/g, \"\") } tail`; // forbiddenCall()\nconst after = 1;",
    ]) {
      const out = codeOf(src);
      expect(out, src).not.toContain("forbiddenCall");
      expect(out, src).toContain("const after = 1;");
      expect(out, src).toContain(" tail`;");
    }
  });

  it("leaves no comment line in agent-mcp's code, the first survivor included", () => {
    expect(AGENT_MCP, "the fixture line left agent-mcp: name the file's new first nested-template comment here").toContain(FIRST_SURVIVOR);
    const out = codeOf(AGENT_MCP);
    expect(out).not.toContain(FIRST_SURVIVOR);
    const survivors = out.split("\n").filter((l) => /^\s*\/\//.test(l));
    expect(survivors.slice(0, 3), `${survivors.length} comment lines survived the strip of agent-mcp`).toEqual([]);
    expect(out).not.toContain("/*");
  });

  it("loses no top-level declaration of agent-mcp on the way", () => {
    const DECL = /^(?:export\s+)?(?:async\s+)?(?:const|let|function|class|type|interface|enum)\s+([A-Za-z_$][\w$]*)/gm;
    const declared = [...new Set([...AGENT_MCP.matchAll(DECL)].map((m) => m[1]))];
    expect(declared.length, "the declaration regex found nothing: it broke").toBeGreaterThan(50);
    const out = codeOf(AGENT_MCP);
    const lost = declared.filter(
      (n) => !new RegExp(`^(?:export\\s+)?(?:async\\s+)?(?:const|let|function|class|type|interface|enum)\\s+${n.replace(/\$/g, "\\$")}\\b`, "m").test(out),
    );
    expect(lost, "the strip swallowed real declarations of agent-mcp").toEqual([]);
  });
});
