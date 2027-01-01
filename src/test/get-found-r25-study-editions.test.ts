// Get found, round 25: the monthly refresh routine for all four studies.
//  * the capture rebuilds each December edition from its raw answers exactly,
//    so next month's capture stores the same shape the pages were built for;
//  * a reading that fails a study's own gate is refused and never written;
//  * editions stack newest first, one a month, from a generated registry;
//  * earlier editions keep their anchors and CSVs; "what changed" lines print
//    only between editions on the same basis, and say so otherwise;
//  * the changelog line is a draft, never published by the routine;
//  * llms.txt gets one dataset line per study (through the bake, lane A).
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { render } from "@testing-library/react";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { parseStudyFile, registrySource, STUDY_KINDS } from "@/lib/studies/study-registry";
import { olderEditions, withoutEditionsBlock, fieldMoves, sameBasis } from "@/lib/studies/study-editions";
import {
  capturePayTransparency, captureListingAge, captureEntryShare, checkPayLawsEdition, checkEntryBandsReading, checkAgeBandsReading,
  checkPlaceReading, changelogDraft, sequenceProblems, PAY_STUDY_NOTE, CAPTURE_MAX_AGE_HOURS,
} from "@/lib/studies/study-capture";
import { PAY_STUDY_EDITIONS, PAY_STUDY_LATEST, payStudyCsvPath, payStudyHtml, type PayStudyEdition } from "@/lib/studies/pay-transparency-study";
import { LISTING_AGE_EDITIONS, LISTING_AGE_BAND_READINGS, FROZEN_DATE_CLASSES, listingAgeBandsCsvPath, listingAgeCsvPath, listingAgeHtml, systemDateClass, type ListingAgeEdition } from "@/lib/studies/listing-age-study";
import { ENTRY_SHARE_EDITIONS, ENTRY_BAND_READINGS, ENTRY_SHARE_RULES, RULES_BEFORE_CAPTURE, entryBandsCsvPath, entryShareCsvPath, entryShareHtml, type EntryShareEdition } from "@/lib/studies/entry-share-study";
import { PAY_LAWS_EDITIONS, PAY_PLACE_READINGS, payLawsCsvPath, payLawsHtml, payPlaceCsvPath, type PayLawsEdition } from "@/lib/studies/pay-laws-study";
import { STUDY_LLMS_PREFIX, withStudyLlmsLines } from "@/lib/studies/study-llms";

const root = resolve(__dirname, "../..");
const studiesDir = join(root, "src", "data", "studies");
const shardDir = join(root, "src", "i18n", "shards", "data-study");
const LANGS = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const shard = (l: string) => JSON.parse(readFileSync(join(shardDir, `${l}.json`), "utf8")).dataStudy as Record<string, string>;
const EN = shard("en");
const shards = Object.fromEntries(LANGS.map((l) => [l, shard(l)]));
const fx = (d: string, f: string) => JSON.parse(readFileSync(join(root, "src", "test", "fixtures", "studies", d, f), "utf8"));
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const text = (h: string) => h.replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const DEC = (list: readonly { edition: string }[]) => list.find((e) => e.edition === "2026-12")!;
const PAY_DEC = DEC(PAY_STUDY_EDITIONS) as PayStudyEdition;
const AGE_DEC = DEC(LISTING_AGE_EDITIONS) as ListingAgeEdition;
const ENTRY_DEC = DEC(ENTRY_SHARE_EDITIONS) as EntryShareEdition;
const LAWS_DEC = DEC(PAY_LAWS_EDITIONS) as PayLawsEdition;

describe("the registry: editions come from the stored files, newest first, one a month", () => {
  it("the committed src/data/studies/editions.ts is exactly what the capture writes", () => {
    expect(readFileSync(join(studiesDir, "editions.ts"), "utf8")).toBe(registrySource(readdirSync(studiesDir)));
  });
  it("names files by kind and month, and no other file", () => {
    expect(parseStudyFile("listing-age-bands-2027-01.json")).toEqual({ kind: "listing-age-bands", edition: "2027-01" });
    expect(parseStudyFile("listing-age-2027-01.json")).toEqual({ kind: "listing-age", edition: "2027-01" });
    expect(parseStudyFile("pay-transparency-2027-13.json")).toBeNull();
    expect(parseStudyFile("editions.ts")).toBeNull();
    expect(parseStudyFile("ghost-2027-01.json")).toBeNull();
    // every JSON in the directory is a known kind (a typo would never be registered)
    for (const f of readdirSync(studiesDir).filter((x) => x.endsWith(".json"))) expect(parseStudyFile(f), f).not.toBeNull();
  });
  it("lists newest first in the generated source, whatever order the directory gives", () => {
    const src = registrySource(["pay-transparency-2026-12.json", "pay-transparency-2027-02.json", "pay-transparency-2027-01.json", "notes.md"]);
    expect(src).toContain("export const PAY_TRANSPARENCY_FILES: readonly unknown[] = [payTransparency202702, payTransparency202701, payTransparency202612];");
    expect(src).toContain("export const ENTRY_BANDS_FILES: readonly unknown[] = [];");
    expect(STUDY_KINDS.map((k) => k.exportName).every((n) => src.includes(`export const ${n}:`))).toBe(true);
  });
  it("every study's list is newest first, one edition a month, each named for the month it was measured in", () => {
    const lists: Array<[string, readonly { edition: string }[], (e: never) => string]> = [
      ["pay", PAY_STUDY_EDITIONS, (e: PayStudyEdition) => e.reading.computed_at],
      ["age", LISTING_AGE_EDITIONS, (e: ListingAgeEdition) => e.reading.date_coverage_computed_at],
      ["entry", ENTRY_SHARE_EDITIONS, (e: EntryShareEdition) => e.reading.entry.cache_computed_at],
      ["laws", PAY_LAWS_EDITIONS, (e: PayLawsEdition) => e.as_of],
    ] as never;
    for (const [name, list, stamp] of lists) {
      const eds = list.map((e) => e.edition);
      expect(eds, name).toEqual([...eds].sort().reverse());
      expect(new Set(eds).size, name).toBe(eds.length);
      for (const e of list) expect(new Date(stamp(e as never)).toISOString().slice(0, 7), `${name} ${e.edition}`).toBe(e.edition);
    }
    expect(PAY_STUDY_LATEST).toBe(PAY_STUDY_EDITIONS[0]);
  });
});

describe("the CSVs: every edition keeps its file, and no file is left without an edition", () => {
  it("each edition and stored reading has its CSV in public/data", () => {
    const paths = [
      ...PAY_STUDY_EDITIONS.map(payStudyCsvPath), ...PAY_LAWS_EDITIONS.map(payLawsCsvPath), ...PAY_PLACE_READINGS.map(payPlaceCsvPath),
      ...LISTING_AGE_EDITIONS.map(listingAgeCsvPath), ...LISTING_AGE_BAND_READINGS.map(listingAgeBandsCsvPath),
      ...ENTRY_SHARE_EDITIONS.map(entryShareCsvPath), ...ENTRY_BAND_READINGS.map(entryBandsCsvPath),
    ];
    for (const p of paths) expect(existsSync(join(root, "public", p)), p).toBe(true);
    const studyCsv = readdirSync(join(root, "public", "data")).filter((f) => /^(pay-transparency|listing-age|entry-level)-.*\d{4}-\d{2}\.csv$/.test(f));
    expect(studyCsv.map((f) => `/data/${f}`).sort()).toEqual([...paths].sort());
  });
});

describe("the capture rebuilds each December edition from its raw answers", () => {
  it("pay transparency: get_transparency_cache minus top_companies, verbatim", () => {
    const v = capturePayTransparency(fx("r21", "transparency-cache.json"), fx("r21", "reads.json").transparency, { S: EN, stored: [] });
    expect(v.reasons).toEqual([]);
    if (!v.ok) return;
    expect(v.edition).toBe("2026-12");
    expect(v.value.reading).toEqual(PAY_DEC.reading);
    expect(v.value.captured_at).toBe(PAY_DEC.captured_at);
    expect(v.value._note).toBe((PAY_DEC as unknown as { _note: string })._note);
    expect(v.value._note).toBe(PAY_STUDY_NOTE);
    expect(JSON.stringify(v.value.reading)).not.toContain("top_companies");
  });
  it("listing age: date_coverage and the window only, never a takedown figure; the date kinds are stored", () => {
    const raw = fx("r23", "stats-cache.json");
    expect(JSON.stringify(raw)).toContain("closed_90d");
    const v = captureListingAge(raw, fx("r23", "reads.json").stats, { S: EN, stored: [] });
    expect(v.reasons).toEqual([]);
    if (!v.ok) return;
    const { date_classes, ...reading } = v.value.reading;
    expect(reading).toEqual(AGE_DEC.reading);
    expect(v.value.captured_at).toBe(AGE_DEC.captured_at);
    expect(date_classes).toEqual(FROZEN_DATE_CLASSES["2026-12"]);
    expect(JSON.stringify(v.value)).not.toMatch(/closed_90d|median_days_to_close|observed_days|median_days_open|total_open|fill_curve/);
  });
  it("the frozen December date kinds are the ones the published December CSV states (never today's rule)", () => {
    const csv = readFileSync(join(root, "public", "data", "listing-age-2026-12.csv"), "utf8").trim().split("\n");
    const head = csv[0].split(",");
    const rows = csv.slice(1).map((l) => l.split(",")).filter((c) => c[head.indexOf("dimension")] === "hiring_system");
    expect(rows.length).toBe(AGE_DEC.reading.date_coverage.length);
    for (const c of rows) {
      const src = c[head.indexOf("key")], cls = c[head.indexOf("date_class")];
      const dated = Number(c[head.indexOf("dated_postings")]);
      // a system with no dated posting is "none" in the CSV, whatever its frozen kind
      expect(dated > 0 ? FROZEN_DATE_CLASSES["2026-12"][src] : "none", src).toBe(cls);
    }
  });
  it("entry-level share: the three reads, renamed and trimmed exactly as stored", () => {
    const v = captureEntryShare({ stats: fx("r24", "stats-cache.json"), facets: fx("r24", "board-facets.json"), audit: fx("r24", "audit-result.json") }, fx("r24", "reads.json"), { S: EN, stored: [], log: "test" });
    expect(v.reasons).toEqual([]);
    if (!v.ok) return;
    expect(v.value.reading).toEqual(ENTRY_DEC.reading);
    expect(v.value.captured_at).toBe(ENTRY_DEC.captured_at);
    expect(v.value.rules).toEqual(ENTRY_SHARE_RULES);
    expect(ENTRY_SHARE_RULES).toEqual(RULES_BEFORE_CAPTURE);
    expect(JSON.stringify(v.value)).not.toMatch(/"(total_open|companies_with_entry|remote_entry|totalAllCompanies|sources)"/);
  });
  it("and against the stored editions the only refusal is that December is already stored", () => {
    const p = capturePayTransparency(fx("r21", "transparency-cache.json"), fx("r21", "reads.json").transparency, { S: EN });
    expect(p.ok).toBe(false);
    expect(p.reasons).toEqual(["edition 2026-12 is already stored: an edition is never overwritten (a new month is a new file)"]);
  });
});

describe("a reading that fails a study's own gate is refused", () => {
  const payRaw = () => clone(fx("r21", "transparency-cache.json"));
  const payAt = fx("r21", "reads.json").transparency as string;
  const pay = (raw: unknown, at = payAt) => capturePayTransparency(raw, at, { S: EN, stored: [] });
  it("pay: stale parts, no stale_parts at all, an old cache, a stamp from the future, rows that do not add up", () => {
    const a = payRaw(); a.stale_parts = ["coverage"];
    expect(pay(a).reasons.join()).toContain("stale parts");
    const b = payRaw(); delete b.stale_parts;
    expect(pay(b).ok).toBe(false);
    const c = new Date(Date.parse(payRaw().computed_at) + (CAPTURE_MAX_AGE_HOURS + 1) * 3_600_000).toISOString();
    expect(pay(payRaw(), c).reasons.join()).toContain("the writer may have stopped");
    expect(pay(payRaw(), "2026-12-30T00:00:00Z").reasons.join()).toContain("after the read");
    const d = payRaw(); d.pay.categories[0].total += 1;
    expect(pay(d).reasons).toContain("the field rows do not add up to the total");
    const e = payRaw(); e.coverage.by_source[0].pay_n += 1;
    expect(pay(e).reasons).toContain("the hiring systems' pay counts do not add up to the overall pay count");
    expect(pay({ nope: 1 }).ok).toBe(false);
    // a share that is not its own count over its own total is refused (review M2)
    const f = payRaw(); f.coverage.overall.pay_pct = 33.4; f.pay.overall.pay_pct = 33.4;
    expect(pay(f).reasons).toContain("the overall pay share is not its pay count over the total");
    const g = payRaw(); g.coverage.by_source[0].pay_pct += 1;
    expect(pay(g).reasons.join()).toContain("workday: the pay share is not its pay count");
    const h = payRaw(); h.pay.overall.pay_pct = 30;
    expect(pay(h).reasons).toContain("pay.overall.pay_pct differs from coverage.overall.pay_pct");
  });
  it("one edition a month: never over a stored one, never older than the newest", () => {
    expect(sequenceProblems("2026-11", [{ edition: "2026-12" }])[0]).toContain("older than the newest");
    expect(sequenceProblems("2027-01", [{ edition: "2026-12" }])).toEqual([]);
    expect(sequenceProblems("2027-1", [])[0]).toContain("not YYYY-MM");
  });
  it("listing age: mixed stamps, stale ghost stats, an impossible row", () => {
    const at = fx("r23", "reads.json").stats;
    const a = clone(fx("r23", "stats-cache.json")); a.date_coverage[1].computed_at = "2026-12-31T01:30:00+00:00";
    expect(captureListingAge(a, at, { S: EN, stored: [] }).reasons.join()).toContain("computed_at stamps");
    const b = clone(fx("r23", "stats-cache.json")); b.ghost_stats.stale_parts = ["median"];
    expect(captureListingAge(b, at, { S: EN, stored: [] }).reasons.join()).toContain("ghost_stats stale parts");
    const c = clone(fx("r23", "stats-cache.json")); c.date_coverage[0].dated = c.date_coverage[0].total + 1;
    expect(captureListingAge(c, at, { S: EN, stored: [] }).ok).toBe(false);
  });
  it("entry-level: carried facets, counts more than an hour apart, a numerator above its denominator, an old audit", () => {
    const reads = fx("r24", "reads.json");
    const raw = () => ({ stats: clone(fx("r24", "stats-cache.json")), facets: clone(fx("r24", "board-facets.json")), audit: clone(fx("r24", "audit-result.json")) });
    const go = (r: ReturnType<typeof raw>, at = reads) => captureEntryShare(r, at, { S: EN, stored: [], log: "test" });
    const a = raw(); a.facets.facetsCarried = true;
    expect(go(a).reasons.join()).toContain("carried");
    const b = raw();
    expect(go(b, { ...reads, facets: "2026-12-31T05:30:00Z" }).reasons.join()).toContain("builder refuses");
    const c = raw(); c.stats.entry_stats.by_category.science = c.facets.categories.science + 1;
    expect(go(c).reasons.join()).toContain("numerator above its denominator");
    const d = raw(); d.audit.history = d.audit.history.slice(0, 20);
    expect(go(d).reasons.join()).toContain("newest label-audit run");
    const e = raw(); e.stats.stale_parts = ["entry_stats"];
    expect(go(e).reasons.join()).toContain("stale parts");
  });
  it("the owner's SQL answers go through their builders' gates", () => {
    expect(checkEntryBandsReading({ edition: "2027-01", computed_at: "2027-01-02T00:00:00Z", window_days: 14, audit_years: 3, fields: [] }, {}).ok).toBe(false);
    expect(checkAgeBandsReading({ edition: "2027-01", computed_at: "2027-01-02T00:00:00Z" }, {}).ok).toBe(false);
    expect(checkPlaceReading({ edition: "2027-01", laws_edition: "2026-11", computed_at: "2027-01-02T00:00:00Z", regions: [], countries: [], coverage: {} }, { S: EN }).reasons.join()).toContain("is not a stored laws table");
    // each part is stored only beside its own month's edition, or the newest laws table, once (review M3)
    expect(checkEntryBandsReading({ edition: "2027-01", computed_at: "2027-01-02T00:00:00Z", window_days: 30, audit_years: 3, fields: [] }, {}).reasons.join()).toContain("no entry-share edition 2027-01 is stored");
    expect(checkAgeBandsReading({ edition: "2027-01", computed_at: "2027-01-02T00:00:00Z" }, {}).reasons.join()).toContain("no listing-age edition 2027-01 is stored");
    const old = checkPlaceReading({ edition: "2027-02", laws_edition: "2026-12", computed_at: "2027-02-02T00:00:00Z", regions: [], countries: [], coverage: {} }, { S: EN, laws: [lawsJan(), LAWS_DEC] });
    expect(old.reasons.join()).toContain("is not the newest laws table (2027-01)");
    const twice = checkPlaceReading({ edition: "2027-01", laws_edition: "2026-12", computed_at: "2027-01-02T00:00:00Z", regions: [], countries: [], coverage: {} }, { S: EN, stored: [{ laws_edition: "2026-12", edition: "2026-12" } as never] });
    expect(twice.reasons.join()).toContain("already stored");
  });
});

/** A January table: every row read again on 2027-01-05, Rhode Island now unread (with a reason). */
function lawsJan(): PayLawsEdition {
  const j = clone(LAWS_DEC);
  j.edition = "2027-01"; j.as_of = "2027-01-05"; j.read_on = "2027-01-05";
  for (const l of j.laws) for (const s of l.sources) s.read = "2027-01-05";
  j.laws = j.laws.filter((l) => l.id !== "US-RI");
  j.not_listed = [...j.not_listed, { jurisdiction: "Rhode Island", region: "US-RI", why: "official page could not be read this month" }];
  return j;
}

describe("the laws table is stored only when every row was read again that month", () => {
  it("a re-read January table passes", () => {
    const v = checkPayLawsEdition(lawsJan(), { S: EN, today: "2027-01-10" });
    expect(v.reasons).toEqual([]);
  });
  it("a row carried from an earlier read, a dropped row with no reason, a future as_of are refused", () => {
    const a = lawsJan(); a.laws[0].sources[0].read = "2026-12-30";
    expect(checkPayLawsEdition(a, { S: EN, today: "2027-01-10" }).reasons.join()).toContain("every row is read again");
    const b = lawsJan(); b.not_listed = b.not_listed.filter((x) => x.jurisdiction !== "Rhode Island");
    expect(checkPayLawsEdition(b, { S: EN, today: "2027-01-10" }).reasons.join()).toContain("neither a row nor in not_listed");
    // another place's entry with the same region code never excuses a dropped row (review L1)
    const c = lawsJan(); c.not_listed = c.not_listed.map((x) => (x.jurisdiction === "Rhode Island" ? { ...x, jurisdiction: "Providence" } : x));
    expect(checkPayLawsEdition(c, { S: EN, today: "2027-01-10" }).reasons.join()).toContain("US-RI (Rhode Island)");
    const d = lawsJan(); d.laws = [...d.laws, d.laws[0]];
    expect(checkPayLawsEdition(d, { S: EN, today: "2027-01-10" }).reasons).toContain("two rows share an id");
    expect(checkPayLawsEdition(lawsJan(), { S: EN, today: "2027-01-04" }).reasons.join()).toContain("after today");
    expect(checkPayLawsEdition(LAWS_DEC, { S: EN, today: "2027-01-10" }).reasons.join()).toContain("already stored");
  });
});

// ---- Two editions on one page ----
function payJan(): PayStudyEdition {
  const j = clone(PAY_DEC);
  j.edition = "2027-01";
  j.reading.computed_at = "2027-01-31T00:37:00+00:00";
  j.captured_at = "2027-01-31T01:35:40Z";
  j.reading.pay.overall.pay_pct = 33.4; j.reading.coverage.overall.pay_pct = 33.4;
  j.reading.pay.categories.find((c) => c.category === "education")!.pay_pct = 50.1;
  j.reading.pay.categories.find((c) => c.category === "healthcare")!.pay_pct = 43.1;
  return j;
}
function entryJan(): EntryShareEdition {
  const j = clone(ENTRY_DEC);
  j.edition = "2027-01";
  j.reading.entry.cache_computed_at = "2027-01-31T03:27:00+00:00";
  j.reading.fields.refreshed_at = "2027-01-31T03:24:12Z";
  j.reading.fields.read_at = "2027-01-31T03:41:38Z";
  j.reading.entry.by_category.sales += 663; j.reading.entry.total_entry += 663;
  return j;
}
function ageJan(): ListingAgeEdition {
  const j = clone(AGE_DEC);
  j.edition = "2027-01";
  j.reading.date_coverage_computed_at = "2027-01-31T02:00:00+00:00";
  j.reading.cache_computed_at = "2027-01-31T02:27:00+00:00";
  return j;
}
const editionsPart = (h: string) => (h.match(/<div data-study-editions="[^"]*"[\s\S]*?<!--\/study-editions-->/) ?? [""])[0];

describe("the newest edition shows in full; earlier ones keep their anchor, CSV and citation", () => {
  it("one edition prints exactly what it printed before (no block at all)", () => {
    for (const h of [payStudyHtml(PAY_DEC, EN), listingAgeHtml(AGE_DEC, EN), entryShareHtml(ENTRY_DEC, EN), payLawsHtml(LAWS_DEC, EN)]) {
      expect(h).not.toContain("data-study-editions");
      expect(withoutEditionsBlock(h)).toBe(h);
    }
    // an older edition never lists the newer one
    expect(payStudyHtml(PAY_DEC, EN, { editions: [payJan(), PAY_DEC] })).toBe(payStudyHtml(PAY_DEC, EN));
  });
  it("pay: January in full, December under its own anchor with its CSV and citation, and the change lines", () => {
    const jan = payJan();
    const h = payStudyHtml(jan, EN, { editions: [jan, PAY_DEC] });
    expect(h).toContain('<section id="study-2027-01"');
    const block = editionsPart(h);
    expect(block).toContain('id="study-2026-12"');
    expect(block).toContain('href="/data/pay-transparency-2026-12.csv"');
    const t = text(block);
    expect(t).toContain("December 2026 edition, measured 2026-12-31: 32.9% of 794,783 postings stated pay.");
    expect(t).toContain("https://resumebooster.work/pay-transparency#study-2026-12");
    expect(t).toContain("What changed since the December 2026 edition");
    expect(t).toContain("Postings that state pay: 32.9% then, 33.4% now (+0.5 percentage points).");
    expect(t).toContain("Postings counted: 794,783 then, 794,783 now.");
    expect(t).toContain("Largest rise among fields with at least 5,000 postings in both editions: Education, from 48.1% to 50.1% (+2 percentage points).");
    expect(t).toContain("Largest fall among fields with at least 5,000 postings in both editions: Healthcare & Clinical, from 44.6% to 43.1% (-1.5 percentage points).");
    // the edition's own section (what round 21's number test reads) is untouched by the block
    expect(withoutEditionsBlock(h)).not.toContain("study-2026-12");
  });
  it("a different basis prints no comparison and says why", () => {
    const jan = payJan();
    jan.reading.coverage.by_source = [...jan.reading.coverage.by_source, { source: "icims", total: 0, pay_n: 0, pay_pct: 0, mode_n: 0, mode_pct: 0 }];
    const t = text(editionsPart(payStudyHtml(jan, EN, { editions: [jan, PAY_DEC] })));
    expect(t).toContain("Not compared with the December 2026 edition");
    expect(t).not.toContain(" then, ");
    expect(t).toContain('December 2026 edition, measured 2026-12-31');
  });
  it("entry-level: compared only on the same rules and the same split fields", () => {
    const jan = entryJan();
    const t = text(editionsPart(entryShareHtml(jan, EN, { editions: [jan, ENTRY_DEC] })));
    expect(t).toContain("Open postings entry-level by our classification: 13.1% then, 13.2% now (+0.1 percentage points).");
    expect(t).toContain("Open postings counted: 774,423 then, 774,423 now.");
    expect(t).toContain("Largest rise among fields with at least 5,000 postings in both editions: Sales & Partnerships");
    expect(t).not.toContain("Largest fall");
    const other = entryJan(); other.rules = { ...ENTRY_SHARE_RULES, entry_years_max: 3 };
    expect(text(editionsPart(entryShareHtml(other, EN, { editions: [other, ENTRY_DEC] })))).toContain("Not compared");
    const split = entryJan(); const by = split.reading.entry.by_category; by.legal = 10; split.reading.entry.total_entry += 10; delete (by as Record<string, number>).education;
    expect(text(editionsPart(entryShareHtml(split, EN, { editions: [split, ENTRY_DEC] })))).toContain("Not compared");
  });
  it("listing age: compared only when every system keeps its kind of date", () => {
    const jan = ageJan();
    const t = text(editionsPart(listingAgeHtml(jan, EN, { editions: [jan, AGE_DEC] })));
    expect(t).toContain("(0 percentage points)");
    expect(t).toContain("Still-listed postings counted: 773,631 then, 773,631 now.");
    expect(editionsPart(listingAgeHtml(jan, EN, { editions: [jan, AGE_DEC] }))).toContain('href="/data/listing-age-2026-12.csv"');
    const moved = ageJan(); moved.reading.date_classes = { ...FROZEN_DATE_CLASSES["2026-12"], ashby: "employer" };
    expect(text(editionsPart(listingAgeHtml(moved, EN, { editions: [moved, AGE_DEC] })))).toContain("Not compared");
  });
  it("laws: the earlier table keeps its anchor and CSV; the change list names rows, never a share", () => {
    const jan = lawsJan();
    const h = payLawsHtml(jan, EN, { editions: [jan, LAWS_DEC] });
    const block = editionsPart(h);
    expect(block).toContain('id="laws-2026-12"');
    expect(block).toContain('data-cite="laws-2026-12"');
    expect(block).toContain('href="/data/pay-transparency-laws-2026-12.csv"');
    expect(text(block)).toContain("No longer listed: Rhode Island.");
    expect(text(block)).toContain(`Table as of Dec 30, 2026: ${LAWS_DEC.laws.length} rows`);
  });
  it("every figure in the editions block is a figure of one of the two editions, a change between them, the floor or a date", () => {
    const jan = payJan();
    for (const lang of ["en", "de", "fr"]) {
      const tag = lang === "en" ? "en-US" : lang;
      const block = editionsPart(payStudyHtml(jan, shard(lang), { editions: [jan, PAY_DEC], lang: tag }));
      const f0 = new Intl.NumberFormat(tag), f1 = new Intl.NumberFormat(tag, { maximumFractionDigits: 1 });
      const ok = new Set<string>();
      for (const n of [32.9, 33.4, 0.5, 794783, 48.1, 50.1, 2, 44.6, 43.1, 1.5, 5000, 2026, 2027]) for (const v of [String(n), f0.format(n), f1.format(n)]) ok.add(v);
      // (grouping marks kept: a French no-break space must not split a number)
      const t = block.replace(/<[^>]+>/g, " | ").replace(/https?:\/\/[^\s|<"]+/g, " ").replace(/\d{4}-\d{2}-\d{2}/g, " ");
      const nums = t.match(/\d{1,3}(?:[\u00a0\u202f.,]\d{3})+(?!\d)|\d+(?:[.,]\d+)?/g) ?? [];
      expect(nums.filter((n) => !ok.has(n)), lang).toEqual([]);
    }
  });
  it("the helpers: older editions newest first, moves only above the floor in both, bases by content", () => {
    expect(olderEditions({ edition: "2027-03" }, [{ edition: "2027-01" }, { edition: "2027-03" }, { edition: "2027-02" }]).map((e) => e.edition)).toEqual(["2027-02", "2027-01"]);
    const mv = fieldMoves([{ key: "a", label: "A", pct: 10, n: 9000 }, { key: "b", label: "B", pct: 10, n: 100 }], [{ key: "a", label: "A", pct: 9, n: 9000 }, { key: "b", label: "B", pct: 30, n: 9000 }], 5000);
    expect(mv.up).toBeNull();
    expect(mv.down?.key).toBe("a");
    expect(sameBasis({ a: [1], b: 2 }, { b: 2, a: [1] })).toBe(true);
  });
});

describe("a stored January edition on the real page (registry replaced in this test only)", () => {
  it("the pay page renders the newest edition in full (equal to the builder), December under its own anchor; the entry section lists December too", async () => {
    const jan = payJan(), ejan = entryJan();
    vi.resetModules();
    vi.doMock("@/data/studies/editions", async (orig) => ({ ...(await orig<Record<string, unknown>>()), PAY_TRANSPARENCY_FILES: [jan, PAY_DEC], ENTRY_SHARE_FILES: [ejan, ENTRY_DEC] }));
    try {
      const lib = await import("@/lib/studies/pay-transparency-study");
      const elib = await import("@/lib/studies/entry-share-study");
      const { PayTransparencyStudy } = await import("@/components/studies/PayTransparencyStudy");
      expect(lib.PAY_STUDY_LATEST.edition).toBe("2027-01");
      const { container } = render(createElement(PayTransparencyStudy));
      const s = container.querySelector("section#study-2027-01");
      expect(s).not.toBeNull();
      expect(s!.querySelector('li#study-2026-12 a[href="/data/pay-transparency-2026-12.csv"]')).not.toBeNull();
      expect(text(s!.outerHTML)).toBe(text(lib.payStudyHtml(lib.PAY_STUDY_LATEST, EN)));
      // the entry section through the builder the component and the bake both call
      const div = document.createElement("div");
      div.innerHTML = elib.entryShareHtml(elib.ENTRY_SHARE_LATEST, EN);
      const s2 = div.querySelector("section#study-2027-01");
      expect(s2).not.toBeNull();
      expect(s2!.querySelector('li#study-2026-12[data-edition="2026-12"]')).not.toBeNull();
      expect(s2!.querySelector('[data-cite="entry-share-2026-12"]')).not.toBeNull();
      expect(text(s2!.outerHTML)).toBe(text(elib.entryShareHtml(elib.ENTRY_SHARE_LATEST, EN)));
    } finally { vi.doUnmock("@/data/studies/editions"); vi.resetModules(); }
  });
  it("a band reading is drawn only beside its own month, and an earlier month's bands keep their anchor and CSV", async () => {
    const jan = ageJan();
    const bands = { edition: "2026-12", computed_at: "2026-12-31T03:00:00Z" };
    vi.resetModules();
    vi.doMock("@/data/studies/editions", async (orig) => ({ ...(await orig<Record<string, unknown>>()), LISTING_AGE_FILES: [jan, AGE_DEC], LISTING_AGE_BANDS_FILES: [bands] }));
    try {
      const lib = await import("@/lib/studies/listing-age-study");
      expect(lib.listingAgeBandsFor(jan)).toBeNull();
      expect(lib.listingAgeBandsFor(AGE_DEC)).toBe(bands);
      const block = editionsPart(lib.listingAgeHtml(jan, EN));
      expect(block).toContain('<span id="bands-2026-12"');
      expect(block).toContain('href="/data/listing-age-bands-2026-12.csv"');
    } finally { vi.doUnmock("@/data/studies/editions"); vi.resetModules(); }
  });
});

describe("the new strings are in all nine languages", () => {
  const KEYS = ["editionsHeading", "editionsIntro", "editionCsv", "changesHeading", "changesNote", "basisChanged", "changeFieldUp", "changeFieldDown", "payEditionHeadline", "payChangeShare", "payChangeTotal", "ageEditionHeadline", "ageChangeShare", "ageChangeTotal", "entryEditionHeadline", "entryChangeShare", "entryChangeTotal", "lawsEditionsHeading", "lawsEditionHeadline", "lawsChangesHeading", "lawsChangeAdded", "lawsChangeRemoved", "lawsChangeStatus", "lawsChangeNone", "lawsChangesNote"];
  const vars = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
  it("each key, with the same placeholders as English", () => {
    for (const l of LANGS) for (const k of KEYS) {
      expect(typeof shards[l][k] === "string" && shards[l][k].trim().length > 0, `${l}.${k}`).toBe(true);
      expect(vars(shards[l][k]), `${l}.${k}`).toEqual(vars(EN[k]));
    }
  });
});

describe("the changelog line is a draft, never published", () => {
  it("drafts nine languages from the page's own strings, with no date until the edition is checked live", () => {
    const d = changelogDraft("pay-transparency", payJan(), shards);
    expect(d.status).toMatch(/^DRAFT, NOT PUBLISHED/);
    expect(d.entry).toEqual({ id: "payTransparencyEdition202701", date: null, tags: ["new"] });
    expect(Object.keys(d.strings).sort()).toEqual([...LANGS].sort());
    expect(d.strings.en.description).toContain("33.4% of 794,783 postings stated pay");
    expect(d.strings.de.description).toContain("794.783");
    // each language's description leads with the page's own headline, in that language's figures (review L7)
    const figure: Record<string, (l: string) => string> = {
      "pay-transparency": (l) => new Intl.NumberFormat(l === "en" ? "en-US" : l).format(794783),
      "listing-age": (l) => new Intl.NumberFormat(l === "en" ? "en-US" : l).format(773631),
      "entry-share": (l) => new Intl.NumberFormat(l === "en" ? "en-US" : l).format(774423),
      "pay-laws": (l) => new Intl.DateTimeFormat(l === "en" ? "en-US" : l, { dateStyle: "medium", timeZone: "UTC" }).format(new Date("2027-01-05T12:00:00Z")),
    };
    for (const k of ["pay-transparency", "listing-age", "entry-share", "pay-laws"] as const) {
      const e = k === "pay-transparency" ? payJan() : k === "listing-age" ? ageJan() : k === "entry-share" ? entryJan() : lawsJan();
      const x = changelogDraft(k, e, shards);
      for (const l of LANGS) {
        expect(x.strings[l].title.trim().length, `${k} ${l}`).toBeGreaterThan(0);
        expect(x.strings[l].description, `${k} ${l}`).toContain(figure[k](l));
      }
    }
    expect(() => changelogDraft("pay-transparency", payJan(), { ...shards, de: { ...shards.de, payEditionHeadline: "" } })).toThrow(/headline/);
  });
  it("the routine writes no changelog file: the script names neither the changelog list nor its strings", () => {
    const script = readFileSync(join(root, "scripts", "data-study-capture.mjs"), "utf8");
    expect(script).not.toMatch(/src\/data\/changelog|i18n["'/,\s]+changelog|"changelog\.ts"/);
    const lib = readFileSync(join(root, "src", "lib", "studies", "study-capture.ts"), "utf8").replace(/\/\/.*$/gm, "");
    expect(lib).not.toMatch(/writeFile|node:fs|fetch\(/);
  });
});

describe("llms.txt: one dataset line per study, through the bake", () => {
  const sample = [
    "## Original data", "",
    "- [Ghost Job Index](https://resumebooster.work/ghost-job-index): live.",
    "- [Entry-Level Index](https://resumebooster.work/entry-level-index): ranked.",
    "- [Pay Transparency Index](https://resumebooster.work/pay-transparency): who states pay.",
    "- [Weekly Hiring Trends](https://resumebooster.work/hiring-trends): weekly.",
  ].join("\n");
  it("ends each data page's line with its newest edition's CSV and citation, once, and replaces its own sentences on the next bake", () => {
    const once = withStudyLlmsLines(sample);
    // one line per page still (the bake's own list parsers read "- [" lines in a row)
    expect(once.split("\n").length).toBe(sample.split("\n").length);
    expect(once.split(STUDY_LLMS_PREFIX).length - 1).toBe(4);
    expect(once).toContain("CSV at /data/pay-transparency-2026-12.csv on this site, cite https://resumebooster.work/pay-transparency#study-2026-12 (CC BY 4.0;");
    expect(once).toContain("pay-transparency-laws-2026-12.csv on this site, cite https://resumebooster.work/pay-transparency#laws-2026-12 (no reuse licence set;");
    expect(once).not.toContain("hiring-trends): weekly. Dated");
    // every full address it adds is a page (the bake's SEO-027 guard: llms.txt names only sitemap pages)
    const added = once.split("\n").flatMap((l) => l.split(STUDY_LLMS_PREFIX).slice(1)).join(" ");
    expect([...added.matchAll(/https:\/\/resumebooster\.work(\/[^\s)#]*)/g)].map((m) => m[1]).sort()).toEqual(["/entry-level-index", "/ghost-job-index", "/pay-transparency", "/pay-transparency"]);
    expect(once).toContain("listing-age-2026-12.csv");
    expect(once).toContain("entry-level-share-2026-12.csv");
    expect(withStudyLlmsLines(once)).toBe(once);
    // a page the bake dropped gets no dataset line (its own line is gone, so is the anchor)
    expect(withStudyLlmsLines(sample.replace(/^- \[Ghost[^\n]*\n/m, ""))).not.toContain("listing-age-2026-12.csv");
  });
});

describe("the capture script writes only a passing reading, and never over a stored file", () => {
  const tsx = join(root, "node_modules", ".bin", "tsx");
  const script = join(root, "scripts", "data-study-capture.mjs");
  const run = (a: string[]) => spawnSync(tsx, [script, ...a], { cwd: root, encoding: "utf8", timeout: 60_000 });
  it("stores a January reading in --out (not the repo), drafts its changelog line, then refuses to overwrite it", () => {
    const dir = mkdtempSync(join(tmpdir(), "r25-cap-"));
    try {
      const raw = fx("r21", "transparency-cache.json");
      raw.computed_at = "2027-01-31T00:37:00.000+00:00";
      mkdirSync(join(dir, "in"));
      writeFileSync(join(dir, "in", "transparency-cache.json"), JSON.stringify(raw));
      writeFileSync(join(dir, "in", "reads.json"), JSON.stringify({ transparency: "2027-01-31T01:35:40Z" }));
      const registry = readFileSync(join(studiesDir, "editions.ts"), "utf8");
      const common = ["--from", join(dir, "in"), "--out", join(dir, "out"), "--drafts", join(dir, "drafts"), "--raw-dir", join(dir, "raw")];
      const a = run(["pay-transparency", ...common]);
      expect(a.status, a.stderr).toBe(0);
      const stored = JSON.parse(readFileSync(join(dir, "out", "pay-transparency-2027-01.json"), "utf8"));
      expect(stored.edition).toBe("2027-01");
      expect(existsSync(join(dir, "drafts", "pay-transparency-2027-01.changelog.json"))).toBe(true);
      // a run into another directory never touches the repo's registry
      expect(readFileSync(join(studiesDir, "editions.ts"), "utf8")).toBe(registry);
      const b = run(["pay-transparency", ...common]);
      expect(b.status).toBe(3);
      expect(b.stderr).toContain("never overwritten");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }, 60_000);
  it("a refused reading writes nothing, and saved answers need their recorded read times", () => {
    const dir = mkdtempSync(join(tmpdir(), "r25-cap-"));
    try {
      mkdirSync(join(dir, "in"));
      const f = fx("r24", "board-facets.json"); f.facetsCarried = true;
      writeFileSync(join(dir, "in", "board-facets.json"), JSON.stringify(f));
      for (const n of ["stats-cache.json", "audit-result.json", "reads.json"]) writeFileSync(join(dir, "in", n), readFileSync(join(root, "src", "test", "fixtures", "studies", "r24", n)));
      const a = run(["entry-share", "--from", join(dir, "in"), "--out", join(dir, "out"), "--drafts", join(dir, "drafts"), "--raw-dir", join(dir, "raw")]);
      expect(a.status).toBe(3);
      expect(a.stderr).toContain("carried");
      expect(existsSync(join(dir, "out"))).toBe(false);
      expect(existsSync(join(dir, "drafts"))).toBe(false);
      rmSync(join(dir, "in", "reads.json"));
      const b = run(["entry-share", "--from", join(dir, "in"), "--out", join(dir, "out"), "--raw-dir", join(dir, "raw")]);
      expect(b.status).toBe(2);
      expect(b.stderr).toContain("not guessed");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }, 60_000);
  it("register --check passes on the committed tree", () => {
    const r = run(["register", "--check"]);
    expect(r.status, r.stderr).toBe(0);
  }, 60_000);
});
