// ONE LLMS.TXT DATASET SENTENCE PER STUDY, NAMING ITS LATEST EDITION (get found, round 25).
//
// The bake rewrites public/llms.txt on every build (scripts/prerender-seo.mjs);
// this ends each data page's line in "## Original data" with a sentence naming
// that page's newest dated edition: its CSV, its citation anchor and its
// licence. It rides on the page's own line (the list keeps one "- [" line per
// page, which the bake's readers parse), and it is applied after the bake drops
// lines for pages it did not make indexable, so a dropped page gets none.
// Idempotent: sentences it wrote before are replaced.
//
// Pure. Every value comes from the stored editions (newest first).
import { PAY_STUDY_LATEST, PAY_STUDY_LICENCE, PAY_STUDY_PATH, payStudyAnchor, payStudyCsvPath, payStudyEditionName, payStudyMeasuredDay } from "@/lib/studies/pay-transparency-study";
import { PAY_LAWS_LATEST, PAY_LAWS_LICENCE, payLawsAnchor, payLawsCsvPath } from "@/lib/studies/pay-laws-study";
import { LISTING_AGE_LATEST, LISTING_AGE_LICENCE, LISTING_AGE_PATH, listingAgeAnchor, listingAgeCsvPath, listingAgeEditionName, listingAgeMeasuredDay } from "@/lib/studies/listing-age-study";
import { ENTRY_SHARE_LATEST, ENTRY_SHARE_LICENCE, ENTRY_SHARE_PATH, entryShareAnchor, entryShareCsvPath, entryShareEditionName, entryShareMeasuredDay } from "@/lib/studies/entry-share-study";

/** Every sentence this module writes starts with this, so a later bake can find and replace it. */
export const STUDY_LLMS_PREFIX = " Dated dataset (";
const licenceName = (url: string | null) => (url === "https://creativecommons.org/licenses/by/4.0/" ? "CC BY 4.0" : url ? url : "no reuse licence set");

/** The dataset sentences per data page path, newest editions only. */
export function studyLlmsLines(site = "https://resumebooster.work"): Record<string, string[]> {
  const line = (what: string, csv: string, cite: string, licence: string | null) =>
    // The CSV is named by its path on this site, not a full address: every full address in llms.txt must be a
    // sitemap page (seo-bake-crawler-output's SEO-027 guard), and a CSV is a file, not a page.
    `${STUDY_LLMS_PREFIX}${what}): CSV at ${csv} on this site, cite ${cite} (${licenceName(licence)}; earlier editions keep their own anchors and CSV files).`;
  const p = PAY_STUDY_LATEST, l = PAY_LAWS_LATEST, a = LISTING_AGE_LATEST, e = ENTRY_SHARE_LATEST;
  return {
    [PAY_STUDY_PATH]: [
      ...(p ? [line(`Pay Transparency Index study, ${payStudyEditionName(p)} edition, measured ${payStudyMeasuredDay(p)}`, payStudyCsvPath(p), `${site}${PAY_STUDY_PATH}#${payStudyAnchor(p)}`, PAY_STUDY_LICENCE)] : []),
      ...(l ? [line(`pay-transparency laws table as of ${l.as_of}, each row from an official page with its read date, not legal advice`, payLawsCsvPath(l), `${site}${PAY_STUDY_PATH}#${payLawsAnchor(l)}`, PAY_LAWS_LICENCE)] : []),
    ],
    [LISTING_AGE_PATH]: a ? [line(`listing-age study, which postings carry an employer's date and of what kind, ${listingAgeEditionName(a)} edition, measured ${listingAgeMeasuredDay(a)}`, listingAgeCsvPath(a), `${site}${LISTING_AGE_PATH}#${listingAgeAnchor(a)}`, LISTING_AGE_LICENCE)] : [],
    [ENTRY_SHARE_PATH]: e ? [line(`entry-level share by field, our classification, ${entryShareEditionName(e)} edition, measured ${entryShareMeasuredDay(e)}`, entryShareCsvPath(e), `${site}${ENTRY_SHARE_PATH}#${entryShareAnchor(e)}`, ENTRY_SHARE_LICENCE)] : [],
  };
}

/**
 * llms.txt with each data page's line ending in its dataset sentences (once),
 * and none left from an earlier bake. The sentences ride on the page's own
 * line, so the "## Original data" list keeps one line per page.
 */
export function withStudyLlmsLines(text: string, site = "https://resumebooster.work"): string {
  const add = studyLlmsLines(site);
  return text.split("\n").map((raw) => {
    const i = raw.indexOf(STUDY_LLMS_PREFIX);
    const line = i >= 0 ? raw.slice(0, i) : raw;
    const m = /^- \[[^\]]+\]\((https?:\/\/[^)/]+)(\/[^)#?]*)\)/.exec(line);
    return m && m[1] === site && add[m[2]]?.length ? line + add[m[2]].join("") : line;
  }).join("\n");
}
