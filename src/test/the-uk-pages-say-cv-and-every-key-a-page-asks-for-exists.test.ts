/**
 * THE UK PAGES SAY CV, AND EVERY KEY A PAGE ASKS FOR EXISTS (L4-16).
 *
 * en-GB exists for one variance: a British reader says CV where an American
 * says résumé. About twenty of its values still used the American noun on
 * live surfaces (the free report's "Live openings matching this …", the
 * board's "Scan your … first", the hero's headline), beside more than four
 * hundred that say CV, and four more sat in the board-ui and listing shards.
 * The scan reads what the reader is served, shards merged in. The verb (a paused queue that resumes) is a different
 * word and stays: the keys that carry it are listed below, and each must
 * still hold it, so the list cannot go stale.
 *
 * The second half: a call t("ns.key", "English") renders its English default
 * when no English bundle holds the key, and nothing throws. The board's old
 * hero asked for ten keys no bundle held; it was imported by no page and is
 * deleted. Every literal key a source file asks for must now be in English:
 * the main locale with its shards, the sign-in strings or the changelog.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { deepMerge, type Bundle } from "@/i18n/merge-shards";
import { I18N_DIR, readLocale, readMainLocale, shardLeaves, stringLeaves } from "./helpers/locale-strings";

const SRC = resolve(__dirname, "..");

/** The keys whose value uses "resume" as a verb: a queue or a mandate that resumes. */
const VERB_KEYS = [
  "agentQueue.paused",
  "agentQueue.resume",
  "agentState.sender-offline",
  "agentControls.pause.active",
  "agentControls.pause.resumeNow",
  "accountView.ssResume",
  "accountView.ssResumeAria",
  "accountView.alertResumeAria",
];

/**
 * The American noun, outside the product's name (and the export's file name,
 * resume-booster-data.json) and the MCP tool fit_resume: a tool name is code
 * the reader's AI sends, untranslated in every locale (/docs/mcp).
 */
const nounIn = (value: string) => /(?<![A-Za-zÀ-ÿ])r[eé]sum[eé]s?(?![A-Za-zÀ-ÿ])/i.test(value.replace(/Resume Booster|resume-booster-[\w.-]+|\bfit_resume\b/g, ""));

describe("the UK pages say CV", () => {
  // What a British reader is served: the main file with every shard merged in,
  // so a string that moved to a shard is still read.
  const leaves = stringLeaves(readLocale("en-GB.json"));

  it("the scan reads the files it is about, the shards included", () => {
    expect(leaves.length).toBeGreaterThan(5000);
    expect(leaves.filter(([, v]) => /\bCVs?\b/.test(v)).length).toBeGreaterThan(400);
    expect(shardLeaves("en-GB.json").length, "no en-GB shard was read").toBeGreaterThan(100);
    expect(new Map(leaves).get("boardUi.unscoredResumeTerms"), "the board-ui shard is merged in").toBeTruthy();
  });

  it("no en-GB value uses the American noun outside the verb keys", () => {
    const verbs = new Set(VERB_KEYS);
    const bad = leaves.filter(([k, v]) => !verbs.has(k) && nounIn(v)).map(([k, v]) => `${k}: ${v.slice(0, 90)}`);
    expect(bad, "these en-GB values say résumé where a British reader says CV").toEqual([]);
  });

  it("each verb key still holds the verb, so the list cannot hide a noun", () => {
    const byKey = new Map(leaves);
    for (const k of VERB_KEYS) {
      expect(byKey.has(k), `${k} is gone: take it off VERB_KEYS`).toBe(true);
      expect(byKey.get(k), k).toMatch(/\bresum(?:e|es|ed|ing)\b/i);
    }
  });

  it("the free report's live openings, the board's fit prompt and the posting's fit caption say CV", () => {
    const gb = readMainLocale("en-GB.json") as Record<string, Record<string, Record<string, string>>>;
    expect(gb.freeResults.matches.title).toBe("Live openings matching this CV");
    expect((gb.jobsPage as unknown as Record<string, string>).fitNeedsResumeTitle).toBe("Scan your CV first");
    expect(new Map(leaves).get("listing.actions.checkFitCaption")).toBe("Scores your CV against this posting's own description.");
  });

  it("teeth: the sentences en-GB carried are caught, and the product's name is not", () => {
    expect(nounIn("Live openings matching this resume")).toBe(true);
    expect(nounIn("Most resumes are screened by software first")).toBe(true);
    expect(nounIn("Ordered by keyword fit score against your scanned résumé")).toBe(true);
    expect(nounIn("Resume Booster Pro")).toBe(false);
    expect(nounIn("Live openings matching this CV")).toBe(false);
  });
});

// ── every key a page asks for exists in English ─────────────────────────────

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) {
      if (f === "test" || f === "__tests__") continue;
      out.push(...sourceFiles(p));
    } else if (/\.tsx?$/.test(f) && !/\.(test|spec)\.tsx?$/.test(f) && !f.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

const CALL = /(?<![\w$.])(?:i18n\.|i18next\.)?t\(\s*(["'`])([A-Za-z][\w-]*(?:\.[\w-]+)+)\1/g;
const PLURAL = /_(zero|one|two|few|many|other)$/;

function english(): Bundle {
  let b = readLocale("en.json");
  for (const extra of ["auth", "changelog"]) {
    const p = join(I18N_DIR, extra, "en.json");
    if (existsSync(p)) b = deepMerge(b, JSON.parse(readFileSync(p, "utf8")) as Bundle);
  }
  return b;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
function holds(b: Bundle, key: string): boolean {
  const parts = key.split(".");
  const leaf = parts.pop() as string;
  let o: unknown = b;
  for (const p of parts) o = isObj(o) ? o[p] : undefined;
  if (!isObj(o)) return false;
  if (o[leaf] !== undefined) return true;
  return Object.keys(o).some((k) => PLURAL.test(k) && k.replace(PLURAL, "") === leaf);
}

describe("every key a page asks for exists", () => {
  const EN = english();
  const asks = sourceFiles(SRC).flatMap((f) => {
    const s = readFileSync(f, "utf8");
    return [...s.matchAll(CALL)].filter((m) => !(m[1] === "`" && m[2].includes("${"))).map((m) => ({ key: m[2], file: relative(SRC, f) }));
  });

  it("the scan reads the calls it is about", () => {
    expect(asks.length).toBeGreaterThan(2000);
    expect(asks.some((a) => a.key === "freeResults.matches.title")).toBe(true);
    expect(holds(EN, "freeResults.matches.title")).toBe(true);
  });

  it("every literal key a source file asks for is in an English bundle", () => {
    const missing = asks.filter((a) => !holds(EN, a.key)).map((a) => `${a.file}: ${a.key}`);
    expect([...new Set(missing)], "these render their English default or the raw key: no bundle holds them").toEqual([]);
  });

  it("teeth: a key no bundle holds is caught", () => {
    expect(holds(EN, "boardHero.headlinePre")).toBe(false);
    expect(holds(EN, "freeResults.matches.nope")).toBe(false);
  });
});
