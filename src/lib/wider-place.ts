/**
 * THE NEAREST WIDER PLACE (full debug D1, 2026-12-31; owner: "make sure when
 * users are searching for jobs that they are getting plenty of listings to
 * choose from").
 *
 * A thin or empty search with a place in it ended with one way out for the
 * place: "Remove Atlanta, GA — N openings", which throws the place away and
 * counts the whole world. Measured live the same day: "warehouse" in
 * "Atlanta, GA" posted in the last 7 days found 5 title matches; the same
 * search in Georgia, or remote, is the step a person would take next, and it
 * keeps what they asked for. This reads the place typed and names at most two
 * wider ones: its state, then remote work. The page counts each one exactly
 * as it counts a removal (the same countOnly read with the place swapped) and
 * offers only one that beats the page, so nothing here pads a search: it only
 * names a widening the board then measures.
 *
 * Pure: the alias tables only.
 */
import { METRO_STATE, STATE_ALIASES } from "../../supabase/functions/_shared/location-terms";

export type PlaceWidening = {
  /** "place:state" or "place:remote": a widen-help key no filter chip uses. */
  key: "place:state" | "place:remote";
  /** The state's name ("Georgia"), or "remote" for the remote step. */
  label: string;
  /** What the page's filter state becomes. */
  patch: { location: string; remoteOnly?: boolean; workMode?: string };
};

const own = <T,>(o: Readonly<Record<string, T>>, k: string): T | undefined =>
  Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined;

/** A state's alias entry by its typed name or code ("GA", "Georgia", "ga"), own keys only. */
function stateEntry(s: string): { names: string[] } | undefined {
  const k = s.trim().replace(/\./g, "").toLowerCase();
  return k ? own(STATE_ALIASES, k) : undefined;
}

/** The state's own name ("Georgia") from an alias entry: the first name that is not a ", XX" code. */
const nameOf = (e: { names: string[] }): string | null => e.names.find((n) => !n.startsWith(", ")) ?? null;

/**
 * The state a typed place sits in, or null. "Atlanta, GA", "Atlanta GA",
 * "Atlanta, Georgia", "Austin, TX 78701" and a metro the board knows by its
 * state ("Chicago") read as their state. A bare city the table cannot place
 * ("Dallas") reads as nothing: a guess at a state is how a search lands in
 * the wrong one ("Portland" is Oregon and Maine). A place that IS a state
 * already has no wider state.
 */
export function stateOfPlace(typed: unknown): string | null {
  if (typeof typed !== "string") return null;
  const t = typed.replace(/[,\s]+\d{5}(?:-\d{4})?\s*$/, "").replace(/\s+/g, " ").trim();
  if (!t || stateEntry(t)) return null;
  const comma = /^(.+?)\s*,\s*([\p{L} .]+)$/u.exec(t);
  if (comma) {
    const e = stateEntry(comma[2]);
    return e && comma[1].trim() ? nameOf(e) : null;
  }
  // "Atlanta GA": a two-letter code in capitals after a city word.
  const code = /^(\p{L}[\p{L} .'-]*?)\s+([A-Z]{2})$/u.exec(t);
  if (code) {
    const e = stateEntry(code[2]);
    return e ? nameOf(e) : null;
  }
  const metro = own(METRO_STATE, t.toLowerCase());
  if (metro) {
    const e = stateEntry(metro);
    return e ? nameOf(e) : null;
  }
  return null;
}

/**
 * The wider places to measure for a search with this place, nearest first.
 * Nothing without a place. Remote only while remote work is not already what
 * is asked for; it clears the place and any other work mode, which is what
 * "remote roles instead" means.
 */
export function widerPlaces(location: unknown, opts: { remoteOnly: boolean; workMode: string }): PlaceWidening[] {
  const place = typeof location === "string" ? location.trim() : "";
  if (!place) return [];
  const out: PlaceWidening[] = [];
  const state = stateOfPlace(place);
  if (state) out.push({ key: "place:state", label: state, patch: { location: state } });
  const modes = opts.workMode.split(",").map((m) => m.trim()).filter(Boolean);
  const remoteAsked = opts.remoteOnly || (modes.length === 1 && modes[0] === "remote");
  if (!remoteAsked && !/^remote\b/i.test(place)) {
    out.push({ key: "place:remote", label: "remote", patch: { location: "", remoteOnly: true, workMode: "" } });
  }
  return out;
}
