/**
 * THE NAME A PUBLIC INDEX PAGE PRINTS FOR A BOARD SOURCE (indexes round 1).
 *
 * The vendor's own spelling from the vendor table (systemLabel), except for
 * the federal government's jobs feed, which public copy describes rather than
 * names. The Ghost Job Index printed raw source keys through CSS capitalize
 * ("Smartrecruiters", "Ukg", and the federal site's name), and the listing-age
 * study named the federal site in its list of systems whose dates move on
 * edit. Both read this now. The key stays what it is everywhere else (the
 * board, /v1, the CSV key column); only the words a reader sees change.
 */
import { systemLabel } from "@/lib/listing/apply-url";

export const FEDERAL_FEED_LABEL = "U.S. federal government jobs";
const FEDERAL_KEY = "usajobs";

export function publicSourceLabel(source: string | null | undefined): string | null {
  if (typeof source !== "string") return null;
  const key = source.trim().toLowerCase();
  if (key === FEDERAL_KEY) return FEDERAL_FEED_LABEL;
  return systemLabel(key);
}
