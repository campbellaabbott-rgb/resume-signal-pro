/**
 * EVERY BROWSER CALL TO job-board GOES THROUGH HERE.
 *
 * One door, so the board pass (src/lib/board-pass.ts) rides on every call
 * without each call site carrying it: src/test/the-board-pass-rides-every-
 * board-call.test.tsx fails on any other file that invokes job-board directly.
 *
 * With VITE_TURNSTILE_SITE_KEY unset this IS supabase.functions.invoke("job-board",
 * options): same arguments, no header, no wait, nothing loaded.
 *
 * With it set:
 *   - a counted read waits for a pass first (about a second, once a half hour;
 *     never longer than board-pass.ts's one deadline, script load included);
 *     a call that hands out no posting (status, click, report) never waits, but
 *     starts the check so the pass is ready for the counted read behind it;
 *   - the pass a call is given is the pass it sends as x-rb-pass;
 *   - a refusal with code "pass" gets a fresh pass and ONE retry -- the single
 *     exception to "a budget refusal is never retried" (src/lib/board-budget.ts),
 *     because a fresh pass lifts it at once. The refusal names the pass it
 *     refused, so refusals that land one after another share one new pass.
 *     A refusal that stands after that is the caller's to report, with its
 *     cause (code "pass"); requestFreshBoardPass below is the Retry a page
 *     offers for it;
 *   - a call that carried a pass and got no answer at all forgets that pass, so
 *     a job-board that does not allow the header (a rollback) is read without it.
 */
import type { FunctionInvokeOptions } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { readBoardBudgetRefusal } from "@/lib/board-budget";
import { observeBoardCall } from "@/lib/analytics/board";
import { BOARD_PASS_HEADER, boardPassEnabled, ensureBoardPass, forgetBoardPass, heldBoardPass } from "@/lib/board-pass";

/**
 * MIRRORS BUDGETED_ACTIONS in supabase/functions/job-board/anon-budget.ts (a
 * test holds the two equal): the actions the board counts, and so the ones a
 * pass is required for. A body with no action is a list.
 */
export const BOARD_COUNTED_ACTIONS: ReadonlySet<string> = new Set([
  "list", "detail", "facets", "company-suggest", "exists", "resolve", "long-open", "semantic-search", "application-questions", "verify",
]);

const actionOf = (options?: FunctionInvokeOptions): string =>
  String((options?.body as { action?: unknown } | null | undefined)?.action ?? "list");

/** The call, carrying exactly the pass it was handed (null: the caller's own options, untouched). */
function send<T>(options: FunctionInvokeOptions | undefined, pass: string | null) {
  const sent = supabase.functions.invoke<T>("job-board", pass ? { ...options, headers: { ...(options?.headers ?? {}), [BOARD_PASS_HEADER]: pass } } : options);
  return sent.then((res) => {
    if (pass && (res.error as { name?: unknown } | null)?.name === "FunctionsFetchError") forgetBoardPass(pass);
    return res;
  });
}

async function withPass<T>(options?: FunctionInvokeOptions) {
  if (!BOARD_COUNTED_ACTIONS.has(actionOf(options))) {
    void ensureBoardPass();
    return send<T>(options, heldBoardPass());
  }
  const pass = await ensureBoardPass();
  const first = await send<T>(options, pass);
  if (!first.error) return first;
  const refused = await readBoardBudgetRefusal(first.error);
  if (refused?.code !== "pass") return first;
  // THE ONE RETRY of a budget refusal: a fresh pass, then the same call again.
  const fresh = await ensureBoardPass({ fresh: true, refused: pass });
  if (!fresh) return first;
  return send<T>(options, fresh);
}

/**
 * THE RETRY A "pass" NOTICE OFFERS (S10-164): a new browser check, now. A
 * person asked for it, so it runs past the cooldown that keeps a broken check
 * from being re-run for every refused call (board-pass.ts): naming the pass
 * being replaced, or "" when none is held, is what makes ensureBoardPass start
 * a new attempt. Resolves the new pass or null; the caller then reads the
 * board again either way. Nothing happens with the feature off.
 */
export function requestFreshBoardPass(): Promise<string | null> {
  if (!boardPassEnabled()) return Promise.resolve(null);
  return ensureBoardPass({ fresh: true, refused: heldBoardPass() ?? "" });
}

/**
 * `observed.body`: what the owner's analytics record of this call, when it is
 * not the body sent: a job board widget on a named employer list records the
 * list's id, not the dozens of board tokens it asks for (src/lib/job-widget.ts
 * widgetObservedBody). Without it, the body sent.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function invokeJobBoard<T = any>(options?: FunctionInvokeOptions, observed?: { body: unknown }) {
  const call = !boardPassEnabled() ? supabase.functions.invoke<T>("job-board", options) : withPass<T>(options);
  // Seen by the owner's analytics after the caller has its answer (src/lib/analytics/board.ts).
  const seen = observed ? observed.body : options?.body;
  void Promise.resolve(call).then((res) => observeBoardCall(seen, res), () => undefined);
  return call;
}
