// @vitest-environment node
/**
 * EVERY DIRECTORY STRING IS IN ALL NINE LANGUAGES (feat/1227-companies-insights).
 *
 * Every companyProfile.* key the directory's components and page call is in
 * all nine company shards, with each language's plural categories (es, fr
 * and pt carry _many), English's placeholders, no digit typed into copy, no
 * English left in place outside en and en-GB, German in the Sie form, and no
 * AI product named but the three the house allows.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "../../..");
const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const FILES = [
  "src/pages/Companies.tsx",
  ...readdirSync(resolve(ROOT, "src/components/companies")).filter((f) => /\.tsx?$/.test(f)).map((f) => `src/components/companies/${f}`),
];
const flat = (o: Record<string, unknown>, p = ""): Array<[string, string]> =>
  Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? flat(v as Record<string, unknown>, `${p}${k}.`) : [[`${p}${k}`, String(v)]]));
const shard = (l: string) => new Map(flat((JSON.parse(readFileSync(resolve(ROOT, `src/i18n/shards/company/${l}.json`), "utf8")) as { companyProfile: Record<string, unknown> }).companyProfile));
const placeholders = (s: string) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();

/** Every key the directory calls: plain ones and plural bases. */
const called = (() => {
  const plain = new Set<string>();
  const plural = new Set<string>();
  for (const f of FILES) {
    const src = readFileSync(resolve(ROOT, f), "utf8");
    for (const m of src.matchAll(/\bt\(\s*"companyProfile\.([\w.]+)"/g)) plain.add(m[1]);
    for (const m of src.matchAll(/tPlural\(\s*[^,]+,\s*"companyProfile\.([\w.]+)"/g)) plural.add(m[1]);
  }
  return { plain: [...plain].sort(), plural: [...plural].sort() };
})();

describe("the directory's strings", () => {
  it("the sweep finds the directory's keys", () => {
    expect(called.plain.length).toBeGreaterThan(40);
    expect(called.plural).toEqual(expect.arrayContaining(["directory.fieldOpen", "directory.readBasis", "directory.glanceBasis", "directory.matchOf", "directory.seeOpen"]));
  });

  it.each(LOCALES)("%s has every key, with its language's plural categories", (l) => {
    const s = shard(l);
    const cats = [...new Intl.PluralRules(l).resolvedOptions().pluralCategories].sort();
    for (const k of called.plain) expect(s.get(k)?.trim(), `${l} ${k}`).toBeTruthy();
    for (const b of called.plural) for (const c of cats) expect(s.get(`${b}_${c}`)?.trim(), `${l} ${b}_${c}`).toBeTruthy();
    if (["es", "fr", "pt"].includes(l)) expect(cats).toContain("many");
  });

  it.each(LOCALES)("%s keeps English's placeholders and types no digit", (l) => {
    const en = shard("en");
    const s = shard(l);
    for (const [k, v] of s) {
      if (!k.startsWith("directory.")) continue;
      const base = k.replace(/_(one|many|other)$/, "");
      const want = placeholders(en.get(k) ?? en.get(`${base}_other`) ?? "");
      if (!/_one$/.test(k)) expect(placeholders(v), `${l} ${k}`).toEqual(want);
      expect(v.replace(/\{\{[^}]*\}\}/g, ""), `${l} ${k}`).not.toMatch(/\d/);
    }
  });

  it("is translated outside the two English locales", () => {
    const en = shard("en");
    for (const l of ["de", "es", "fr", "hi", "nl", "pt", "tl"]) {
      const s = shard(l);
      for (const k of ["directory.howTo", "directory.glanceTitle", "directory.paceMedian", "directory.filterRemote", "directory.readBasis_other"]) {
        expect(s.get(k), `${l} ${k}`).not.toBe(en.get(k));
      }
    }
  });

  it("German addresses the reader as Sie", () => {
    const de = shard("de");
    expect(de.get("directory.paceSoon")).toMatch(/\bSie\b/);
    expect(de.get("directory.howTo")).toMatch(/\bSie\b/);
    for (const [k, v] of de) if (k.startsWith("directory.")) expect(v, k).not.toMatch(/\b(du|dich|dein|deine)\b/i);
  });

  it("names no AI product, and claims nothing the house rules ban", () => {
    for (const l of LOCALES) {
      for (const [k, v] of shard(l)) {
        if (!k.startsWith("directory.")) continue;
        expect(v, `${l} ${k}`).not.toMatch(/Gemini|Copilot|Perplexity|Grok|Llama|Mistral|\bverified\b|\bfilled\b/i);
      }
    }
  });
});
