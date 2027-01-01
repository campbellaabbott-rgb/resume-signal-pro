/**
 * "MY ACTIVITY": WHAT WE RECORDED ABOUT YOU (accounts-tools round 2, F23).
 *
 * The account's own activity record, read through account_my_activity
 * (migration 20261229110000): a definer that filters every row by auth.uid(),
 * so the page names no account and can read no one else's. The same rows the
 * delete erases (20261229100000) and the download holds (get-account-data).
 *
 * parseMyActivity accepts only what the function answers, field by field, so
 * a short or odd answer renders as less, never as a crash. A function that is
 * not there yet (its migration unapplied) is "unavailable", said as such,
 * never as an empty record.
 */

export type ActivityKind = { name: string; n: number };
export type ActivitySearch = { at: string; q: string; location: string; results: number | null };
export type ActivityEvent = { at: string; name: string; route: string | null; element: string | null; targetKind: string | null };
export type ActivityBrowser = { firstSeen: string | null; lastSeen: string | null; device: string | null; browser: string | null; os: string | null; country: string | null };

export type MyActivity = {
  total: number;
  firstAt: string | null;
  lastAt: string | null;
  byName: ActivityKind[];
  searches: ActivitySearch[];
  recent: ActivityEvent[];
  browsers: ActivityBrowser[];
};

/** How many of the newest events the card asks for (the function allows 1-200). */
export const RECENT_LIMIT = 50;

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const when = (v: unknown): string | null => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null);
const count = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d{1,12}$/.test(v) ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
};
const list = (v: unknown): Array<Record<string, unknown>> =>
  (Array.isArray(v) ? v : []).filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x));

/** The function's answer as the card reads it; null when it says the record is not available. */
export function parseMyActivity(raw: unknown): MyActivity | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.available === false) return null;
  return {
    total: count(r.total) ?? 0,
    firstAt: when(r.first_at),
    lastAt: when(r.last_at),
    byName: list(r.by_name).flatMap((k) => {
      const name = str(k.name);
      const n = count(k.n);
      return name && n !== null ? [{ name, n }] : [];
    }),
    searches: list(r.searches).flatMap((s) => {
      const at = when(s.at);
      return at ? [{ at, q: typeof s.q === "string" ? s.q : "", location: typeof s.location === "string" ? s.location : "", results: count(s.results) }] : [];
    }),
    recent: list(r.recent).flatMap((e) => {
      const at = when(e.at);
      const name = str(e.name);
      return at && name ? [{ at, name, route: str(e.route), element: str(e.element), targetKind: str(e.target_kind) }] : [];
    }),
    browsers: list(r.browsers).map((b) => ({
      firstSeen: when(b.first_seen), lastSeen: when(b.last_seen), device: str(b.device), browser: str(b.browser), os: str(b.os), country: str(b.country),
    })),
  };
}

export type ActivityAnswer =
  | { state: "ready"; activity: MyActivity }
  | { state: "unavailable" }
  | { state: "failed"; error: unknown };

type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;

/** A function PostgREST does not know (its migration unapplied): not a failure of the read. */
const notThereYet = (e: unknown): boolean => {
  const o = e as { code?: unknown; message?: unknown } | null;
  return String(o?.code ?? "") === "PGRST202" || String(o?.code ?? "") === "42883" || /could not find the function|does not exist/i.test(String(o?.message ?? ""));
};

/** One read of the signed-in member's record. */
export async function loadMyActivity(rpc: Rpc, limit = RECENT_LIMIT): Promise<ActivityAnswer> {
  try {
    const { data, error } = await rpc("account_my_activity", { p_limit: limit });
    if (error) return notThereYet(error) ? { state: "unavailable" } : { state: "failed", error };
    const activity = parseMyActivity(data);
    return activity ? { state: "ready", activity } : { state: "unavailable" };
  } catch (error) {
    return { state: "failed", error };
  }
}

/** Event names the card words (accountActivity.kind.*); any other name is shown as it is stored. */
export const KNOWN_KINDS = [
  "page_view", "page_leave", "session_start", "click", "hover", "impression", "scroll_depth",
  "board_search", "search_input", "filter_set", "result_click", "job_detail_view", "apply_click",
  "check_fit_scored", "job_saved", "sign_in", "sign_up", "sign_out", "error", "fetch_failed", "web_vital",
] as const;
