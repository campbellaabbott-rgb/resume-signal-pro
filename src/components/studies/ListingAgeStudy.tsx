// The dated listing-age study section on /ghost-job-index (get found, round
// 23). It prints the SAME builder the bake prints (src/lib/studies/
// listing-age-study.ts) with the reader's strings, so the person and the
// crawler get one section: figures from the stored edition, never from a live
// read, and no takedown figure at all.
import { useTranslation } from "react-i18next";
import type { StudyStrings } from "@/lib/studies/pay-transparency-study";
// (the edition draws the band reading of its own month, if one is stored: round 25)
import { LISTING_AGE_LATEST, listingAgeHtml } from "@/lib/studies/listing-age-study";

export function ListingAgeStudy() {
  const { t, i18n } = useTranslation();
  // Read so the component re-renders when the reader's shard loads.
  void t;
  const lng = i18n.resolvedLanguage || i18n.language || "en";
  const own = i18n.getResource?.(lng, "translation", "dataStudy") as unknown;
  const ok = (v: unknown): v is StudyStrings => !!v && typeof v === "object" && typeof (v as StudyStrings).ageHeading === "string";
  // English strings get English month names and number marks, never a mix.
  const [S, lang] = ok(own) ? [own, lng] : [i18n.getResource?.("en", "translation", "dataStudy") as unknown, "en-US"];
  const html = ok(S) ? listingAgeHtml(LISTING_AGE_LATEST, S, { lang }) : "";
  if (!html) return null;
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}
