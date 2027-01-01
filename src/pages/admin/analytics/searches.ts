/**
 * WHO SEARCHED (round 3). The board half of analytics_searches counts people
 * only by default: the site, the MCP connector and the API. Our own checks
 * (scan-heartbeat's hourly probe, the board's self-check, every verify probe
 * sent with x-rb-budget: probe, all stored as caller "maintenance"), digests
 * replaying a saved search and calls that declared no caller are counted
 * apart and never in a term list. Pure, so the tests drive it.
 */
import { num, obj, rows, type Row } from "./api";

export const SEARCH_CLASSES = ["site", "mcp", "api", "own_checks", "digest", "unlabelled"] as const;
export type SearchClass = (typeof SEARCH_CLASSES)[number];

export const SEARCH_CLASS_LABEL: Record<string, string> = {
  site: "Site",
  mcp: "MCP connector",
  api: "API",
  own_checks: "Our own checks",
  digest: "Saved-search digests",
  unlabelled: "Unlabelled (no caller)",
};

export const classLabel = (c: unknown): string => SEARCH_CLASS_LABEL[String(c ?? "")] ?? String(c ?? "—");

export interface SearchSplit {
  /** "people" (the default), "all" (search_callers=all), or null: the server predates round 3 and counts every caller. */
  scope: "people" | "all" | null;
  /** First-page searches counted (people, unless scope is "all"). */
  counted: number;
  site: number;
  mcp: number;
  api: number;
  /** Every board call in the range, any caller, any page. */
  allCalls: number;
  ownChecks: number;
  /** Calls not counted that are not our own checks (digests, unlabelled). */
  otherNotCounted: number;
  /** Every call is in exactly one class, and the counted callers add up to the counted total. */
  addsUp: boolean;
  byClass: Row[];
}

export function searchSplit(board: Row): SearchSplit {
  const scope = board.scope === "people" || board.scope === "all" ? board.scope : null;
  const byClass = rows(board.by_class);
  const callers = rows(board.callers);
  const of = (c: string) => num(callers.find((r) => r.caller === c)?.n);
  const allCalls = num(board.all_calls);
  const ownChecks = num(board.own_checks);
  const notCounted = num(board.not_counted);
  const counted = num(board.total);
  const classSum = byClass.reduce((s, r) => s + num(r.calls), 0);
  const callerSum = callers.reduce((s, r) => s + num(r.n), 0);
  const countedCalls = byClass.filter((r) => r.counted === true).reduce((s, r) => s + num(r.calls), 0);
  const addsUp = scope === null ? true : classSum === allCalls && callerSum === counted && countedCalls + notCounted === allCalls;
  return {
    scope, counted, site: of("site"), mcp: of("mcp"), api: of("api"), allCalls, ownChecks,
    otherNotCounted: Math.max(0, notCounted - (scope === "all" ? 0 : ownChecks)), addsUp, byClass,
  };
}

/** The board as a visitor would see it for these words (and place): the supply behind a term. */
export function jobsNowHref(q: unknown, location?: unknown): string | null {
  const t = String(q ?? "").trim();
  if (!t) return null;
  const p = new URLSearchParams({ q: t });
  const l = String(location ?? "").trim();
  if (l) p.set("location", l);
  return `/jobs?${p.toString()}`;
}

export interface MissSplit { people: number; unmatched: number; ownChecks: number; other: number; known: boolean }

/** job_board_search_misses has no caller; the server matches each to its search event (round 3). */
export function missSplit(existing: Row): MissSplit {
  const s = obj(existing.board_misses_split);
  const known = Object.keys(s).length > 0;
  return { people: num(s.people), unmatched: num(s.unmatched), ownChecks: num(s.own_checks), other: num(s.other), known };
}
