/**
 * THE RÉSUMÉ'S PLACE AND REACH, AS THE LIVE-MATCHES SURFACES READ THEM.
 *
 * Moved out of components/LiveMatches.tsx (2026-12-19) so lib/resume-matches
 * can own the whole pipeline and LiveMatches can call it without the two
 * modules importing each other. LiveMatches re-exports these names.
 */
/**
 * WHERE, AND HOW SENIOR (match bench, 2026-12-19). This card listed
 * {q, limit: 30} with no place: 91.7% of its rows were in places the reader
 * cannot work, P@5 6.7%. fit-terms now answers the résumé header's place as
 * a board filter (`placeSearch`, job-fit/resume-place.ts) and the years the
 * employment dates evidence; both ride into the list body and the order. The
 * same validation as Jobs.tsx's resumePlaceFrom: a place always carries its
 * country, or it is no place.
 */
export type PlaceFilter = { location?: string; country?: string; workMode?: "remote" };
export type CardPlace = { kind: "near" | "remote"; label: string; filter: PlaceFilter; wider: { label: string; filter: PlaceFilter } | null };
const placeFilterOf = (raw: unknown): PlaceFilter | null => {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const f: PlaceFilter = {};
  if (typeof r.location === "string" && r.location.trim()) f.location = r.location.trim().slice(0, 80);
  if (typeof r.country === "string" && /^[A-Z]{2}$/.test(r.country)) f.country = r.country;
  if (r.workMode === "remote") f.workMode = "remote";
  return f.country ? f : null;
};
export function cardPlaceFrom(raw: unknown): CardPlace | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const filter = placeFilterOf(r.filter);
  if (!filter || (r.kind !== "near" && r.kind !== "remote") || typeof r.label !== "string" || !r.label.trim()) return null;
  const w = r.wider as Record<string, unknown> | null | undefined;
  const wf = w ? placeFilterOf(w.filter) : null;
  return { kind: r.kind, label: r.label.trim().slice(0, 60), filter, wider: w && wf && typeof w.label === "string" ? { label: w.label, filter: wf } : null };
}

/**
 * Twin of Jobs.tsx's seniorityOff (a test holds the two equal): a posting
 * title plainly out of reach for the résumé's years sinks, never hides.
 */
const SENIOR_TITLE = /\b(?:senior|sr\.?|principal|lead|director|manager|head of|vp|vice president|chief|supervisor)\b|\bstaff\s+(?:software|engineer|data|machine|product|design|scientist|research|ml|backend|front|full|site|security|platform|infrastructure)/i;
const ENTRY_TITLE = /\b(?:intern|internship|new grad(?:uate)?|graduate (?:program|scheme)|entry[- ]level|apprentice|trainee|student)\b|\(entry\)/i;
const JUNIOR_TITLE = /\b(?:junior|jr\.?)\b/i;
export function seniorityOff(title: string, years: number | null | undefined): boolean {
  if (typeof years !== "number" || !Number.isFinite(years)) return false;
  if (years < 3) return SENIOR_TITLE.test(title);
  if (years > 3 && ENTRY_TITLE.test(title)) return true;
  return years > 5 && JUNIOR_TITLE.test(title);
}
export const SENIORITY_DEMOTION = 0.6;
