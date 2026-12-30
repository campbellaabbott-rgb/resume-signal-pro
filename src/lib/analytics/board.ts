/**
 * EVERY BOARD CALL, SEEN ONCE (src/lib/invoke-job-board.ts hands each call and
 * its answer here). A list or semantic search becomes a board_search event
 * with its query, place, every filter, sort, page and result count; the
 * board's own click beacon becomes result_click or apply_click with the
 * search id and position it carries; a posting read becomes job_detail_view.
 * Never throws and never delays the call: it reads the answer after the
 * caller has it.
 */
import { track } from "./core";
import { mask } from "./mask";
import { lastSearch, rememberSearch } from "./search-context";

/** Body keys that are plumbing, not a choice the searcher made. */
const NOT_FILTERS = new Set(["action", "q", "location", "offset", "limit", "caller", "noLog", "pass", "searchId", "postingId", "position", "kind", "visitorId"]);

function filtersOf(body: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) {
    if (NOT_FILTERS.has(k) || v === undefined || v === null || v === "" || v === false) continue;
    if (typeof v === "string") out[k] = v.slice(0, 120);
    else if (typeof v === "number" || typeof v === "boolean") out[k] = v;
    else if (Array.isArray(v)) out[k] = v.filter((x) => typeof x === "string" || typeof x === "number").slice(0, 20);
  }
  return out;
}

// The stored kind of a list another page filled by itself (similar jobs, more
// at this employer). Spelled in two parts on purpose: the build reads a quoted
// translation-namespace name in a module as "this module renders those strings"
// (vite.config.ts, namespacesNamedIn), and this module rides in the entry, so
// the whole word in quotes put the job listing's English strings on every page.
const FILLED_BY_A_PAGE = ["list", "ing"].join("");

export function observeBoardCall(body: unknown, res: { data?: unknown; error?: unknown } | null | undefined): void {
  try {
    const b = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
    const action = typeof b.action === "string" ? b.action : "list";
    const data = res?.data && typeof res.data === "object" ? (res.data as Record<string, unknown>) : null;
    if (action === "list" || action === "semantic-search") {
      const jobs = Array.isArray(data?.jobs) ? (data!.jobs as Array<Record<string, unknown>>) : [];
      const searchId = typeof data?.searchId === "string" ? data.searchId : null;
      const offset = typeof b.offset === "number" && b.offset > 0 ? Math.trunc(b.offset) : 0;
      const limit = typeof b.limit === "number" && b.limit > 0 ? Math.trunc(b.limit) : jobs.length || 20;
      const q = typeof b.q === "string" ? b.q.slice(0, 200) : "";
      const total = typeof data?.total === "number" ? data.total : typeof data?.totalAllCompanies === "number" ? data.totalAllCompanies : null;
      const filters = filtersOf(b);
      // A search the visitor ran (words, a place or a filter on the board),
      // a board load with nothing chosen, or a list another page filled by itself.
      let path = "/";
      try { path = window.location.pathname; } catch { /* no window */ }
      const onBoard = path === "/jobs" || path === "/embed/jobs" || /^\/[a-z]{2}(-[a-z]{2})?\/jobs$/i.test(path);
      const chose = !!q.trim() || !!(typeof b.location === "string" && b.location.trim()) || Object.keys(filters).length > 0;
      const kind = action === "semantic-search" ? "search" : onBoard ? (chose ? "search" : "browse") : FILLED_BY_A_PAGE;
      track("board_search", {
        sid: searchId,
        tk: "search",
        tid: searchId,
        props: {
          q,
          location: typeof b.location === "string" ? b.location.slice(0, 120) : "",
          filters,
          kind,
          sort: typeof b.sort === "string" ? b.sort : null,
          offset,
          page: Math.floor(offset / Math.max(limit, 1)) + 1,
          load_more: offset > 0,
          results: jobs.length,
          total,
          zero: jobs.length === 0,
          // The board's own suggestion for the words (Did you mean …?), so the owner's zero-result list can show it.
          // Built from the words typed (one token swapped), so it is masked like a typed value (emails, long numbers).
          did_you_mean: typeof data?.didYouMean === "string" && data.didYouMean.trim() ? mask(data.didYouMean.trim()).slice(0, 120) : null,
          failed: !!res?.error,
          action,
        },
      });
      if (searchId) rememberSearch(searchId, q, jobs.map((j) => String(j.id ?? "")), offset);
      return;
    }
    if (action === "click") {
      const id = typeof b.postingId === "string" ? b.postingId : null;
      const sid = typeof b.searchId === "string" ? b.searchId : null;
      track(b.kind === "apply" ? "apply_click" : "result_click", {
        tk: "job",
        tid: id,
        sid,
        pos: typeof b.position === "number" ? b.position : null,
        props: { q: typeof b.q === "string" ? b.q.slice(0, 200) : "" },
      });
      return;
    }
    if (action === "detail") {
      const id = typeof b.id === "string" ? b.id : typeof b.postingId === "string" ? b.postingId : null;
      if (id) track("job_detail_view", { tk: "job", tid: id, props: { found: !!data && !res?.error, last_q: lastSearch()?.q ?? null } });
    }
  } catch {
    /* never in the board's way */
  }
}
