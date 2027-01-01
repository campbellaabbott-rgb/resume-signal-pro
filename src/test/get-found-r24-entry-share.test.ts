// Get found, round 24: the dated entry-level-share-by-field study on
// /entry-level-index. "Entry-level" is our classifier's label, so the section
// must say how it decides (and the test holds those words to the classifier's
// code), must say no error rate was measured and print the audit's
// contradiction count as only that, must count unlabelled postings in the
// denominator, and every number it prints must come from the stored reading.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { render } from "@testing-library/react";
import {
  ENTRY_SHARE_EDITIONS, ENTRY_SHARE_LATEST, ENTRY_BAND_READINGS, ENTRY_SHARE_LICENCE, ENTRY_CACHE_FIELD_LIMIT,
  ENTRY_SHARE_WINDOW_DAYS, ENTRY_YEARS_MAX, ENTRY_AUDIT_YEARS, ENTRY_SHARE_MAX_GAP_MIN, ENTRY_SHARE_FINDING_MIN,
  entryShareHtml, entryShareCsv, entryShareCsvPath, entryShareFields, entryShareOverall, entryShareUnsplit, entryAudit,
  entryShareGapMinutes, entryShareDrawable, entryShareDatasetLd, entryBands, entryBandsHtml, entryBandsCsv,
  type EntryShareEdition, type EntryBandReading,
} from "@/lib/studies/entry-share-study";
import { PAY_STUDY_LICENCE, studyAxisMax } from "@/lib/studies/pay-transparency-study";
import { EntryShareStudy } from "@/components/studies/EntryShareStudy";
import { bandFromTitle, bandFromYears, detectExperience } from "../../supabase/functions/job-board/experience";

const root = join(__dirname, "..", "..");
const shardDir = join(root, "src", "i18n", "shards", "data-study");
const EN = JSON.parse(readFileSync(join(shardDir, "en.json"), "utf8")).dataStudy as Record<string, string>;
// Pinned to the December 2026 edition (round 25): its figures are typed below, and a later month must not move them.
const E = ENTRY_SHARE_EDITIONS.find((x) => x.edition === "2026-12") ?? ENTRY_SHARE_LATEST;
const html = entryShareHtml(E, EN);
const text = (h: string) => h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const r1 = (n: number, of: number) => Math.round((1000 * n) / of) / 10;
const migrations = join(root, "supabase", "migrations");
const migrationFiles = readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort();
/** The newest CREATE OR REPLACE of a function, as SQL text. */
const latestDef = (fn: string) => {
  const re = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${fn}\\([\\s\\S]*?\\$\\$;`, "g");
  let last = "";
  for (const f of migrationFiles) for (const m of readFileSync(join(migrations, f), "utf8").matchAll(re)) last = m[0];
  return last;
};

describe("the stored reading", () => {
  it("bounds the gap by both ends of the field count's window (review M4)", () => {
    const c = Date.parse(E.reading.entry.cache_computed_at), lo = Date.parse(E.reading.fields.refreshed_at), hi = Date.parse(E.reading.fields.read_at);
    expect(lo).toBeLessThanOrEqual(hi);
    expect(entryShareGapMinutes(E)).toBe(Math.ceil(Math.max(Math.abs(c - lo), Math.abs(hi - c)) / 60_000));
    const log = join(process.env.HOME ?? "", ".config", "resumebooster", "get-found-1230", "r24", "requests.log");
    if (existsSync(log)) expect(readFileSync(log, "utf8")).toContain(`${E.reading.fields.read_at} POST board-facets`);
  });
  it("names its three sources, is fresh and was counted in the edition's month", () => {
    for (const e of ENTRY_SHARE_EDITIONS) {
      expect(e.source).toContain("get_stats_cache");
      expect(e.source).toContain("facets");
      expect(e.source).toContain("get_audit_result");
      expect(e.reading.entry.cache_computed_at.slice(0, 7)).toBe(e.edition);
      expect(e.reading.fields.refreshed_at.slice(0, 7)).toBe(e.edition);
      expect(e.reading.entry.stale_parts).toEqual([]);
      expect(e.reading.fields.facets_carried).toBe(false);
      expect(entryShareGapMinutes(e)).toBeLessThanOrEqual(ENTRY_SHARE_MAX_GAP_MIN);
      expect(entryShareDrawable(e)).toBe(true);
    }
  });
  it("keeps no count whose count time is unknown, and nothing the study does not print", () => {
    const raw = readFileSync(join(root, "src", "data", "studies", `entry-share-${E.edition}.json`), "utf8");
    expect(raw).not.toMatch(/"(total_open|companies_with_entry|remote_entry|totalAllCompanies|sources)"/);
  });
  it("the cache keeps exactly its top fields, and every one has a field count it fits inside", () => {
    const by = E.reading.entry.by_category;
    expect(Object.keys(by).length).toBe(ENTRY_CACHE_FIELD_LIMIT);
    for (const [k, n] of Object.entries(by)) expect(n, k).toBeLessThanOrEqual(E.reading.fields.categories[k]);
  });
});

/** The window fence either types the study's window or, since WINDOW-90 W2 (2026-12-31), reads
 *  public.serving_window_days(), whose body must then answer the study's window. */
const HELPER_DAYS = Number(/AS \$fn\$\s*SELECT (\d+)\s*\$fn\$/.exec(readFileSync(join(migrations, migrationFiles.filter((f) => readFileSync(join(migrations, f), "utf8").includes("FUNCTION public.serving_window_days()")).pop()!), "utf8"))?.[1]);
const windowFence = (prefix: string) => {
  const typed = `${prefix}effective_posted >= now() - interval '${ENTRY_SHARE_WINDOW_DAYS} days'`;
  const helper = `${prefix}effective_posted >= now() - public.serving_window_days() * interval '1 day'`;
  return (sql: string) => sql.includes(typed) || (HELPER_DAYS === ENTRY_SHARE_WINDOW_DAYS && sql.includes(helper));
};
describe("the two counts use the same rule (the SQL, not a comment)", () => {
  const entry = latestDef("get_entry_level_stats");
  const facets = latestDef("refresh_job_board_facets");
  it("the numerator: entry-labelled, still listed, inside the window, top fields only", () => {
    expect(entry).toContain("p.experience_band = 'entry'");
    expect(entry).toContain("p.missing_since IS NULL");
    expect(windowFence("p.")(entry), "the numerator's window fence").toBe(true);
    expect(entry).toMatch(new RegExp(`GROUP BY category ORDER BY n DESC LIMIT ${ENTRY_CACHE_FIELD_LIMIT}\\)`));
  });
  it("the denominator: every posting per field under the same two predicates", () => {
    const cat = (facets.match(/'categoriesFacet'[\s\S]*?GROUP BY category/) ?? [""])[0];
    expect(cat).toContain("WHERE missing_since IS NULL");
    expect(windowFence("AND ")(cat), "the denominator's window fence").toBe(true);
    expect(cat).not.toContain("experience_band");
  });
  it("the cache's entry_stats is that function's row", () => {
    const f = migrationFiles.filter((x) => readFileSync(join(migrations, x), "utf8").includes("'entry_stats'")).pop()!;
    expect(readFileSync(join(migrations, f), "utf8")).toMatch(/'entry_stats',\s*\(SELECT row_to_json\(x\) FROM public\.get_entry_level_stats\(\) x LIMIT 1\)/);
  });
});

describe("the words describe the classifier's code", () => {
  it("at most the stated years is entry-level, one more is not", () => {
    expect(bandFromYears(ENTRY_YEARS_MAX)).toBe("entry");
    expect(bandFromYears(ENTRY_YEARS_MAX + 1)).toBe("mid");
  });
  it("the section lists exactly the title words the code reads, each makes a posting entry-level, and a senior word wins over it", () => {
    const list = (EN.entryIs1.match(/the English words ([^)]+)\)/) ?? [])[1];
    const words = list.split(", ");
    const src = readFileSync(join(root, "supabase", "functions", "job-board", "experience.ts"), "utf8");
    const alt = (src.match(/if \(\/\\b\((intern\|[^)]+)\)\\b\/\.test\(t\)\) return "entry";/) ?? [])[1];
    expect(alt).toBe("intern|internship|trainee|apprentice|entry[ -]?level|junior|jr\\.?|graduate|new grad|early career");
    expect(words.length).toBe(alt.split("|").length);
    for (const w of words) expect(bandFromTitle(`${w} analyst`), w).toBe("entry");
    expect(bandFromTitle("Senior graduate recruiter")).toBe("senior");
    expect(EN.entryIs3).toContain("unless the title also carries a senior word");
    // a word in another language is not read (the limit the section states)
    expect(bandFromTitle("Praktikant Marketing")).toBeNull();
  });
  it("a range counts by its lower end (review M2), and the audit's pattern flags the same text by its top (review H1)", () => {
    const desc = "1-3 years of experience required";
    expect(detectExperience("Analyst", desc).band).toBe("entry");
    const idx = readFileSync(join(root, "supabase", "functions", "job-board", "index.ts"), "utf8");
    const src = (idx.match(/const P_YEARS = \/(.+)\/i;/) ?? [])[1];
    const m = desc.match(new RegExp(src, "i"));
    expect(Number(m![1])).toBeGreaterThanOrEqual(ENTRY_AUDIT_YEARS);
    // so the page never says the posting "asked for" those years
    for (const k of ["entryStatAudit", "entryError2", "entryBandsContradicted"]) expect(EN[k]).not.toMatch(/asked for|asking for/);
    expect(EN.entryError3).toContain("the top of a range our classifier reads by its lower end");
  });
  it("Personio's own years field, by its lower end, comes before its level field", () => {
    expect(detectExperience("Analyst", null, { band: "entry", minYears: 5 }).band).toBe("mid");
    expect(detectExperience("Analyst", null, { band: null, minYears: 2 }).band).toBe("entry");
    expect(detectExperience("Analyst", null, { band: "entry", minYears: null }).band).toBe("entry");
    const norm = readFileSync(join(root, "supabase", "functions", "job-board", "normalize.ts"), "utf8");
    expect(norm).toContain('minYears: /^(?:\\d+-\\d+|lt-1|gt-15)$/.test(yrs) ? (yrs === "lt-1" ? 0 : parseInt(yrs.replace("gt-", ""))) : null,');
  });
  it("a figure called preferred does not bind, a binding figure beats the title, and the highest binding figure wins", () => {
    expect(detectExperience("Analyst", "5+ years of experience preferred").band).toBeNull();
    expect(detectExperience("Junior Analyst", "Requires 4+ years of experience.").band).toBe("mid");
    expect(detectExperience("Analyst", "1+ years of experience required. Minimum 6 years of experience in finance.").minYears).toBe(6);
  });
  it("only Personio's own level field is read, and an unlabelled posting is stored as unspecified", () => {
    const norm = readFileSync(join(root, "supabase", "functions", "job-board", "normalize.ts"), "utf8");
    expect((norm.match(/^\s*level: \{$/gm) ?? []).length).toBe(1);
    expect(norm).toMatch(/sen === "entry-level" \|\| sen === "student" \? "entry"/);
    const idx = readFileSync(join(root, "supabase", "functions", "job-board", "index.ts"), "utf8");
    expect(idx).toContain('experience_band: exp.band ?? "unspecified"');
    // the audit's own threshold and its demotion
    expect(idx).toContain(`if (m && Number(m[1]) >= ${ENTRY_AUDIT_YEARS}) { labelAudit.entryContradicted++; entryDemote.push(r.id); }`);
    expect(idx).toContain('.update({ experience_band: "unspecified" }).in("id", entryDemote.slice(i, i + 100));');
  });
});

describe("the figures", () => {
  it("every field adds up to the overall denominator, and unlabelled postings stay in it", () => {
    const rows = entryShareFields(E);
    const all = entryShareOverall(E);
    expect(rows.reduce((s, r) => s + r.postings, 0)).toBe(all.open);
    expect(all.entry).toBe(E.reading.entry.total_entry);
    const split = rows.reduce((s, r) => s + (r.entry ?? 0), 0);
    expect(entryShareUnsplit(E)!.entry).toBe(all.entry - split);
    for (const r of rows) if (r.entry !== null) expect(r.pct).toBe(r1(r.entry, r.postings));
  });
  it("the audit is pooled from the stored days", () => {
    const a = entryAudit(E)!;
    const h = E.reading.label_audit;
    expect(a.days).toBe(h.length);
    expect(a.checked).toBe(h.reduce((s, x) => s + x.entry_checked, 0));
    expect(a.contradicted).toBe(h.reduce((s, x) => s + x.entry_contradicted, 0));
  });
  it("the finding names only fields at or above the floor, never Other", () => {
    const t = text(html);
    const named = entryShareFields(E).filter((r) => r.pct !== null && r.key !== "other" && r.postings >= ENTRY_SHARE_FINDING_MIN);
    const hi = named[0], lo = named[named.length - 1];
    expect(t).toContain(`${hi.label} has the highest entry-level share, ${hi.pct}% (${hi.entry!.toLocaleString("en-US")} of ${hi.postings.toLocaleString("en-US")})`);
    expect(t).toContain(`${lo.label} the lowest, ${lo.pct}%`);
    // a tiny field with the top share is not named
    const tiny = { ...E, reading: { ...E.reading, entry: { ...E.reading.entry, by_category: { ...E.reading.entry.by_category, design: 3000 } }, fields: { ...E.reading.fields, categories: { ...E.reading.fields.categories, design: 3400 } } } } as EntryShareEdition;
    const tt = text(entryShareHtml(tiny, EN));
    expect(tt).toContain(`${hi.label} has the highest`);
    expect(entryShareHtml(tiny, EN)).toContain("<title>Design: 88.2% (3,000 of 3,400 postings)</title>");
  });
});

describe("what the section says about the label", () => {
  const t = text(html);
  it("calls it our classification, says no error rate was measured, and the audit is a contradiction count", () => {
    expect(t).toContain("It is our classification of each posting's own words, not a label the employer chose.");
    expect(t).toContain("No error rate has been measured.");
    expect(t).toContain("That is a count of one kind of contradiction, not an error rate, and it can count too many as well as too few.");
    expect(t).toContain("Postings that state no level are not left out.");
    expect(t).not.toMatch(/\baccura(te|cy)\b|\bprecision\b/i);
  });
  it("never presents the label as the employer's", () => {
    expect(t).not.toMatch(/employers? (say|label|call)s? (it|them|the role)? ?entry/i);
    expect(t).toContain("entry-level by our classification");
  });
});

// Per locale, as round 23 checks: prose with the SVG and stamps removed.
const LANGS = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const allowed = (lang: string, nums: number[]) => {
  const tag = lang === "en" ? "en-US" : lang;
  const f0 = new Intl.NumberFormat(tag);
  const f1 = new Intl.NumberFormat(tag, { maximumFractionDigits: 1 });
  const set = new Set<string>();
  for (const n of nums) for (const v of [String(n), f0.format(n), f1.format(n)]) set.add(v);
  return set;
};
const strip = (h: string) => h.replace(/<style[\s\S]*?<\/style>/g, " | ").replace(/<svg[\s\S]*?<\/svg>/g, " | ").replace(/<[^>]+>/g, " | ").replace(/&amp;/g, "&").replace(/https?:\/\/[^\s|]+/g, " ").replace(/\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?( UTC)?/g, " ").replace(/CC BY 4\.0/g, " ");
const numsIn = (t: string) => t.match(/\d{1,3}(?:[\u00a0\u202f.,]\d{2,3})+(?:[.,]\d)?(?!\d)|\d+(?:[.,]\d+)?/g) ?? ([] as string[]);

describe("every number printed comes from the edition", () => {
  it("each figure in every language is a reading value, a share of them, a declared constant or the row count", () => {
    const r = E.reading;
    const open = Object.values(r.fields.categories).reduce((s, n) => s + n, 0);
    const nums: number[] = [open, r.entry.total_entry, r1(r.entry.total_entry, open)];
    for (const [k, n] of Object.entries(r.fields.categories)) {
      nums.push(n, r1(n, open));
      const e = r.entry.by_category[k];
      if (e !== undefined) nums.push(e, r1(e, n));
    }
    const split = Object.values(r.entry.by_category).reduce((s, n) => s + n, 0);
    const unsplitKeys = Object.keys(r.fields.categories).filter((k) => !(k in r.entry.by_category));
    const unN = unsplitKeys.reduce((s, k) => s + r.fields.categories[k], 0);
    nums.push(r.entry.total_entry - split, unN, r1(r.entry.total_entry - split, unN), unsplitKeys.length);
    const checked = r.label_audit.reduce((s, x) => s + x.entry_checked, 0);
    const contra = r.label_audit.reduce((s, x) => s + x.entry_contradicted, 0);
    nums.push(r.label_audit.length, checked, contra, r1(contra, checked));
    nums.push(ENTRY_YEARS_MAX, ENTRY_AUDIT_YEARS, ENTRY_SHARE_WINDOW_DAYS, ENTRY_SHARE_FINDING_MIN, ENTRY_CACHE_FIELD_LIMIT,
      entryShareGapMinutes(E), 1 + entryShareFields(E).length + 1, Number(E.edition.slice(0, 4)));
    // the chart note's axis: it starts at 0 and ends where the builder picks (review 2, N1)
    nums.push(0, studyAxisMax([...entryShareFields(E).filter((x) => x.pct !== null).map((x) => x.pct!), entryShareOverall(E).pct]));
    for (const lang of LANGS) {
      const S = JSON.parse(readFileSync(join(shardDir, `${lang}.json`), "utf8")).dataStudy;
      const ok = allowed(lang, nums);
      const strays = numsIn(strip(entryShareHtml(E, S, { lang: lang === "en" ? "en-US" : lang }))).filter((n) => !ok.has(n));
      expect(strays, lang).toEqual([]);
    }
  });
  it("one deliberate typed number fails the check (the check can fail)", () => {
    const S = { ...EN, entryIs3: "Internships count as entry-level, 7 of them." };
    const r = E.reading;
    const strays = numsIn(strip(entryShareHtml(E, S))).filter((n) => n === "7");
    expect(strays.length).toBe(1);
    expect(Object.values(r.entry.by_category)).not.toContain(7);
  });
  it("numbers follow the reader's convention", () => {
    const de = JSON.parse(readFileSync(join(shardDir, "de.json"), "utf8")).dataStudy;
    expect(text(entryShareHtml(E, de, { lang: "de" }))).toContain(entryShareOverall(E).open.toLocaleString("de"));
  });
});

describe("the chart and table", () => {
  const svgs = html.match(/<svg[\s\S]*?<\/svg>/g) ?? [];
  it("one labelled inline SVG from zero, on the smallest fixed axis that holds every bar, with the all-postings line", () => {
    expect(svgs.length).toBe(1);
    const s = svgs[0];
    expect(s).toContain('role="img"');
    const ids = (s.match(/aria-labelledby="([^"]+)"/) ?? [])[1]?.split(" ") ?? [];
    for (const id of ids) expect(s).toContain(`id="${id}"`);
    expect(s).toContain("stroke-dasharray");
    const ticks = [...s.matchAll(/text-anchor="middle" font-size="11" fill="currentColor" fill-opacity="0.7">([^<]+)</g)].map((m) => m[1]);
    const max = studyAxisMax(entryShareFields(E).filter((r) => r.pct !== null).map((r) => r.pct!));
    expect(ticks[0]).toBe("0%");
    expect(ticks[ticks.length - 1]).toBe(`${max}%`);
    expect(ticks.length).toBe(5);
    expect(text(html)).toContain(`on a scale from 0 to ${max}%`);
    // and the sighted reader is told too (review L13)
    expect(text(html.replace(/<svg[\s\S]*?<\/svg>/g, " "))).toContain(`Scale from 0 to ${max}%. The ${entryShareFields(E).filter((r) => r.pct === null).length} fields the reading does not split are in the table only.`);
  });
  it("draws only fields with a share; the table lists every field and says which are not split", () => {
    const drawn = entryShareFields(E).filter((r) => r.pct !== null);
    expect((svgs[0].match(/<g><title>/g) ?? []).length).toBe(drawn.length);
    const table = (html.match(/<table[\s\S]*?<\/table>/) ?? [""])[0];
    expect((table.match(/<tr>/g) ?? []).length - 1).toBe(entryShareFields(E).length);
    expect((table.match(/not split/g) ?? []).length).toBe(entryShareFields(E).filter((r) => r.pct === null).length);
  });
  it("each bar's tooltip gives the share, the count and the field's postings", () => {
    const top = entryShareFields(E)[0];
    expect(svgs[0]).toContain(`<title>${top.label.replace(/&/g, "&amp;")}: ${top.pct}% (${top.entry!.toLocaleString("en-US")} of ${top.postings.toLocaleString("en-US")} postings)</title>`);
  });
});

describe("it prints nothing rather than a doubtful share", () => {
  it("counts too far apart, carried facets, a stale cache or a numerator over its denominator", () => {
    const late = { ...E, reading: { ...E.reading, fields: { ...E.reading.fields, refreshed_at: new Date(Date.parse(E.reading.entry.cache_computed_at) - (ENTRY_SHARE_MAX_GAP_MIN + 1) * 60_000).toISOString() } } } as EntryShareEdition;
    expect(entryShareHtml(late, EN)).toBe("");
    expect(entryShareHtml({ ...E, reading: { ...E.reading, fields: { ...E.reading.fields, facets_carried: true } } } as EntryShareEdition, EN)).toBe("");
    expect(entryShareHtml({ ...E, reading: { ...E.reading, entry: { ...E.reading.entry, stale_parts: ["entry_stats"] } } } as EntryShareEdition, EN)).toBe("");
    const over = { ...E, reading: { ...E.reading, entry: { ...E.reading.entry, by_category: { ...E.reading.entry.by_category, science: 999_999 } } } } as EntryShareEdition;
    expect(entryShareHtml(over, EN)).toBe("");
    // and the CSV then carries its header only (review L12)
    expect(entryShareCsv(late).trim().split("\n").length).toBe(1);
    // a field count read before its own stamp, or an unreadable stamp, is refused too
    expect(entryShareHtml({ ...E, reading: { ...E.reading, fields: { ...E.reading.fields, read_at: "2026-12-01T00:00:00Z" } } } as EntryShareEdition, EN)).toBe("");
    expect(entryShareHtml({ ...E, reading: { ...E.reading, fields: { ...E.reading.fields, read_at: "soon" } } } as EntryShareEdition, EN)).toBe("");
  });
});

describe("the owner's band count waits for its reading", () => {
  const reading = (over: Partial<EntryBandReading> = {}): EntryBandReading => ({
    edition: "2027-01", computed_at: "2027-01-05T10:00:00Z", window_days: 30, audit_years: 3,
    fields: [
      { category: "healthcare", postings: 1000, entry: 200, mid: 300, senior: 100, expert: 0, unspecified: 400, entry_with_description: 150, entry_contradicted: 15 },
      { category: "sales", postings: 500, entry: 50, mid: 50, senior: 0, expert: 0, unspecified: 400, entry_with_description: 40, entry_contradicted: 4 },
    ],
    ...over,
  });
  it("none is stored, so the page prints no band", () => {
    expect(ENTRY_BAND_READINGS.length).toBe(0);
    expect(html).not.toContain("data-bands");
  });
  it("a stored reading draws every level with the share among postings that state one", () => {
    const b = entryBandsHtml(reading(), EN);
    const t = text(b);
    expect(t).toContain("Healthcare & Clinical 1,000 60% 20% 33.3% 10% (15)");
    expect(t).toContain("finds 19 of 190 (10%) whose first “N years of experience” phrase has N of 3 or more");
    const ok = allowed("en", [1000, 60, 20, 33.3, 10, 15, 500, 50, 4, 19, 190, 3, 30, 2027]);
    expect(numsIn(strip(b)).filter((n) => !ok.has(n))).toEqual([]);
    expect(entryBandsCsv(reading()).trim().split("\n").length).toBe(3);
  });
  it("refuses a reading on another window, another audit threshold, or levels that do not add up", () => {
    expect(entryBandsHtml(reading({ window_days: 45 }), EN)).toBe("");
    expect(entryBandsHtml(reading({ audit_years: 2 }), EN)).toBe("");
    expect(entryBands(reading({ fields: [{ category: "sales", postings: 500, entry: 50, mid: 50, senior: 0, expert: 0, unspecified: 300, entry_with_description: 40, entry_contradicted: 4 }, reading().fields[0]] }))).toBeNull();
  });
  it("the owner's SQL counts what the reading's type names, read-only and rolled back", () => {
    const p = join(process.env.HOME ?? "", ".config", "resumebooster", "get-found-1230", "r24", "owner-entry-bands.sql");
    if (!existsSync(p)) return; // the SQL lives beside the round notes, outside the repo
    const sql = readFileSync(p, "utf8");
    expect(sql).toMatch(/BEGIN;[\s\S]*SET TRANSACTION READ ONLY;[\s\S]*SET LOCAL statement_timeout[\s\S]*ROLLBACK;/);
    for (const k of ["window_days", "audit_years", "entry_with_description", "entry_contradicted", "unspecified"]) expect(sql).toContain(k);
    // its pattern is the audit's P_YEARS, quote-doubled for SQL
    const idx = readFileSync(join(root, "supabase", "functions", "job-board", "index.ts"), "utf8");
    const js = (idx.match(/const P_YEARS = \/(.+)\/i;/) ?? [])[1];
    expect(sql).toContain(`substring(description FROM '(?i)${js.replace(/'/g, "''")}')`);
  });
});

describe("the citation and the Dataset", () => {
  it("names a free CSV that exists, the data pages' licence, and the reading's own day", () => {
    const ld = entryShareDatasetLd(E, "https://resumebooster.work", "https://resumebooster.work/#organization");
    expect(ld.license).toBe(PAY_STUDY_LICENCE);
    expect(ENTRY_SHARE_LICENCE).toBe(PAY_STUDY_LICENCE);
    expect(ld.dateCreated).toBe(E.reading.entry.cache_computed_at.slice(0, 10));
    expect(ld.distribution[0].contentUrl).toBe(`https://resumebooster.work${entryShareCsvPath(E)}`);
    expect(ld.description).toContain("not the employers' labels");
    expect(ld.description).toContain("at most two years");
    expect(ld.description).toContain("by its lower end");
    expect(ld.description).toContain("Personio");
    expect(ENTRY_YEARS_MAX).toBe(2);
    expect(text(html)).toContain(`“Entry-level share by field, December 2026 edition”, measured 2026-12-31, https://resumebooster.work/entry-level-index#study-${E.edition}`);
  });
  it("the committed CSV is exactly what the builder writes", () => {
    const file = join(root, "public", entryShareCsvPath(E));
    expect(readFileSync(file, "utf8")).toBe(entryShareCsv(E));
    const lines = entryShareCsv(E).trim().split("\n");
    expect(lines.length).toBe(1 + 1 + entryShareFields(E).length + 1);
    expect(lines.every((l, i) => i === 0 || l.endsWith(`,${ENTRY_SHARE_LICENCE}`))).toBe(true);
  });
});

describe("the strings", () => {
  it("every language carries every entry key with the same placeholders, keeps the English title words, and renders whole", () => {
    const files = readdirSync(shardDir).filter((f) => f.endsWith(".json"));
    expect(files.length).toBe(9);
    const ph = (s: string) => (s.match(/\{\{\w+\}\}/g) ?? []).sort().join(",");
    const keys = Object.keys(EN).filter((k) => k.startsWith("entry"));
    expect(keys.length).toBeGreaterThan(40);
    for (const f of files) {
      const S = JSON.parse(readFileSync(join(shardDir, f), "utf8")).dataStudy as Record<string, string>;
      for (const k of keys) {
        expect(typeof S[k], `${f} ${k}`).toBe("string");
        expect(S[k].length, `${f} ${k}`).toBeGreaterThan(0);
        expect(ph(S[k]), `${f} ${k}`).toBe(ph(EN[k]));
      }
      expect(S.entryIs1, f).toContain("intern, internship, trainee, apprentice, junior, jr, graduate, new grad, entry-level, early career");
      expect(S.entryIs1, f).toContain("Personio");
      const h = entryShareHtml(E, S, { lang: f.replace(".json", "") });
      expect(h).not.toMatch(/\{\{/);
      expect(h.length).toBeGreaterThan(1000);
    }
  });
});

describe("the page", () => {
  it("React prints the same section the bake prints (English)", () => {
    const { container } = render(createElement(EntryShareStudy));
    // The page shows the NEWEST edition (round 25): compared with the builder's own output for it, whatever month that is.
    const section = container.querySelector(`section#study-${ENTRY_SHARE_LATEST.edition}`);
    expect(section).not.toBeNull();
    expect(text(section!.outerHTML)).toBe(text(entryShareHtml(ENTRY_SHARE_LATEST, EN)));
  });
});
