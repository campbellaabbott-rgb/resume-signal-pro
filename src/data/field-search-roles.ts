// THE ROLES PEOPLE SEARCH FOR FIRST, PER FIELD (get-found round 4, 2026-12-30).
// Pure data plus one pure function, so the bake can bundle it. Kept out of
// field-roles.ts on purpose: the verifier counts the role names in that file
// as /explore's vocabulary, and these are an ORDER over that vocabulary, not
// more of it.
import { FIELD_ROLES } from "./field-roles";

/** The field pages' titles name a role a searcher types, and the words people
 *  actually typed into the board's search in the week to 2026-12-29 (our own
 *  maintenance probes removed: ~/.config/resumebooster/demand-led-1229) were,
 *  most first: nurse ~221 a week, software engineer ~124, warehouse <=106,
 *  accountant <=66, registered nurse ~56, data analyst <=36, data scientist ~9.
 *  Each name here is a FIELD_ROLES name of that field (a test holds it), so it
 *  matches the same postings the field page links it to; the rest of the
 *  field's names follow in the page's own order. An ORDER, not a claim: a head
 *  names a role only when the page itself links an opening for it. */
export const FIELD_SEARCHED_FIRST: Record<string, readonly string[]> = {
  healthcare: ["registered nurse", "licensed practical nurse", "nurse practitioner"],
  engineering: ["software engineer"],
  operations: ["warehouse associate"],
  finance: ["accountant"],
  data_ai: ["data analyst", "data scientist"],
};

/**
 * The roles a field page's head names: of the roles the page links an opening
 * for (`linked`, FIELD_ROLES names), the most-searched first, then the rest in
 * the page's own order; at most two, never a role the page does not link.
 */
export function fieldHeadRoles(slug: string, linked: readonly string[]): string[] {
  const known = new Set(FIELD_ROLES[slug] ?? []);
  const have = linked.filter((r) => known.has(r));
  const first = (FIELD_SEARCHED_FIRST[slug] ?? []).filter((r) => have.includes(r));
  const rest = have.filter((r) => !first.includes(r));
  return [...first, ...rest].slice(0, 2);
}
