/**
 * WHERE THE HOMEPAGE'S SEARCH GOES. Jobs.tsx reads q, location and mode from
 * the address on mount, so the hero's form and its try chips are plain /jobs
 * links. "Remote" typed as the place, in English or in the reader's own word
 * for it, is the work mode, not a town called Remote.
 *
 * THE CHIPS ARE NOT FOLLOWED (SEO audit 2026-12-06, upgrade 5): every
 * /jobs?q= and /jobs?mode= address serves /jobs with canonical /jobs, so the
 * homepage, the site's strongest page, spent its chip links on copies of one
 * page. They keep taking a person to the search they clicked, and carry
 * TRY_CHIP_REL so a crawler spends nothing on them; the field pages are
 * linked from the footer instead.
 */
export const TRY_CHIP_REL = "nofollow";
export const TRY_CHIPS: ReadonlyArray<{ key: string; to: string; optional?: boolean }> = [
  { key: "nurse", to: "/jobs?q=nurse" },
  { key: "dataAnalyst", to: "/jobs?q=data+analyst" },
  { key: "remote", to: "/jobs?mode=remote" },
  { key: "accountant", to: "/jobs?q=accountant", optional: true },
  { key: "warehouse", to: "/jobs?q=warehouse", optional: true },
];

export function searchHref(q: string, location: string, remoteWord: string): string {
  const params = new URLSearchParams();
  const query = q.trim();
  const place = location.trim();
  if (query) params.set("q", query);
  const isRemote = !!place && [remoteWord.trim().toLowerCase(), "remote"].includes(place.toLowerCase());
  if (isRemote) params.set("mode", "remote");
  else if (place) params.set("location", place);
  const s = params.toString();
  return s ? `/jobs?${s}` : "/jobs";
}
