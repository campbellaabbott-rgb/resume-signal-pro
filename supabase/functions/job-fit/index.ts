// THE SCORER, IN ITS OWN ISOLATE.
//
// fit-terms and fit-batch lived inside job-board, the 13k-line function that
// also runs the ingest rotation. They shared its worker pool. Measured
// 2026-09-03 with a request hook in a real browser: a reader dropped a résumé,
// the parse and the search both answered 200, and fit-batch answered 546
// WORKER_RESOURCE_LIMIT — the same limit that had been killing ingest slices
// all week. At the client's batch of sixty, two of four calls died; at
// twenty, none. The batch was cut to twenty as a mitigation and it held, but
// a reader's score was still competing with the rotation for a worker, and
// the only reason it won was that the rotation happened to be between slices.
//
// So the two actions move here, byte-for-byte in semantics, and job-board
// keeps its copies so an older bundle still works. Nothing else changes: the
// same rate-limit RPC and window, the same twenty-id cap, the same
// description bound, the same honest null for a posting without a description.
//
// ONE ALLOWANCE PER CALLER, NOT ONE PER EGRESS ADDRESS. The daily bucket was
// keyed on x-forwarded-for, which is the reader's own address when the site
// calls in — and the edge runtime's egress address (or the literal "unknown")
// when public-api's POST /v1/fit or agent-mcp's fit_resume calls in on a
// customer's behalf. Every paying API customer and every MCP agent therefore
// drew from ONE 120/day row, and the 121st call of the day across all of them
// was refused — reported upstream as a 502 "retry shortly" that could not
// succeed for up to 24 hours. A keyed caller now names its bucket
// (x-rb-bucket: key:<api_key_id>), and the scorer honours that name only when
// the request also carries the service-role key as its bearer: the anon key
// is in every browser bundle, so a header alone would let a curl user pick
// any bucket they liked and walk out of the IP allowance.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { scoreBoardPosting } from "../_shared/board-fit.ts";
import { resumeYears, scanResume, skillsToName } from "../_shared/fit-score.ts";
import { placeSearch, readResumePlace } from "./resume-place.ts";
import { searchTerms } from "./search-terms.ts";
import { postingMinYears } from "./min-years.ts";
import { spendAddressKey } from "../_shared/model-spend-gate.ts";
import { unscoredReason, type UnscoredReason } from "./score-rows.ts";
import { chipsWorthShowing } from "./chip-filter.ts";

// 2026-10-09.1: a reader's allowance is keyed on the platform's address, hourly (S8-062).
// 2026-10-09.1 (wave3/board-data-ingest): the fit score is capped at 100 (_shared/fit-score.ts, L8-13).
// Provable from outside: every response, the preflight included, carries it.
// 2026-11-09.1 (cost wave, lane ci-edge, cost audit 2026-11-08 Do first #10): the CORS answer says Access-Control-Max-Age 7200, so a browser asks the preflight once per two hours instead of before every call.
// 2026-11-12.1 (bug round of 2026-11-08, part A, board-ui lane, S14X-052): each posting left unscored carries the reason it was not scored.
// 2026-11-12.2 (the round's integration, S14X-052): a résumé the scan recognised no term in scores every held description null with no_resume_terms, not 0%.
// 2026-11-21.1 (reconcile lane fit-digest, MATCH-04): a posting is scored by _shared/board-fit.ts, the one scorer the tracker shares. The score is the one this function gave before; its chips name only terms the posting states outside its equal-opportunity and benefits sentences, so "veteran", "dental" or "life insurance" is never a skill to add.
// 2026-12-19.1 (match lane match1219-place, match bench 2026-12-19): fit-terms returns the résumé's own place (`place`, read off its header by _shared/resume-place.ts), the board filter it becomes (`placeSearch`) and the years its employment dates evidence (`years`) beside `terms`, so the site searches where the reader can work; resumeYears no longer counts a degree's date range, and the title vocabulary carries warehouse/shift leads and supervisors. `terms` is unchanged for a caller that reads nothing else.
// 2026-12-21.1: a cold batch of twenty spends about a quarter of the CPU (_shared/fit-score.ts lists a posting's words before it runs a pattern); every score is unchanged.
// 2026-12-22.2 (Check fit round 2, fix/1222-checkfit-r2): fit-batch's chips go through _shared/fit-score.ts skillsToName: never the ad's headings, hiring steps, pay, benefits or location line ("job description", "requirements", "retail" from a "Location:" line), specific terms first; the score is unchanged. fit-terms' years read month ranges and merge overlapping roles.
// 2026-12-23.1 (Check fit round 6, fix/1223-checkfit-r6): a reader's own Check fit (one id, not marked `rank: true`) spends from its own hourly row (own:<address>, FIT_OWN_CLICK_HOUR), so the board's background ranking can no longer use up the click; the ranking's row and cap are unchanged.
// 2026-12-24.1 (résumé matching accuracy, fix/1224-match-accuracy, fit-accuracy report 2026-12-24): fit-terms reads the place on far more headers (resume-place.ts 2026-12-24.1: "Leeds LS11", "Bristol |", "Co. Cork", "Joondalup WA 6027", "10115 Berlin", "detroit mi 48205"; "Perth, WA" is Australia), puts a stated objective's role first and, when no term is found, searches the résumé's own title line (search-terms.ts), and says which (`termsSource`, additive). fit-batch reads a posting's minimum years from its description when the stored column is null (min-years.ts). Corpora: src/test/match-1224/.
// 2026-12-26.1 (Check fit round 11, fix/1226-checkfit-r11): fit-batch's chips leave out generic words ("development", "client", "reporting", "portfolio") and names of jobs ("accountant", "controller", the posting's own title) before the four and six are cut (chip-filter.ts, corpus src/test/fit-1226-r11/chip-corpus.json: 2,514 chips on 131 postings, no skill dropped); the score is unchanged. The select reads the title for it.
const FN_BUILD = "job-fit.2027-01-01.1";

// x-rb-bucket is deliberately NOT in Allow-Headers: a browser cannot send it,
// and a server caller does not preflight.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Max-Age": "7200",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Expose-Headers": "x-fn-build",
  "x-fn-build": FN_BUILD,
};
const json = (b: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json", ...cors, ...extra } });

/** Mirrors job-board: twenty survives a shared worker pool where sixty did not. */
const FIT_BATCH_MAX = 20;
// The description bound (20,000 characters, job-board's) and the 40 terms
// now live in _shared/board-fit.ts, beside the chips' boilerplate filter, so
// the tracker cannot drift from them.
/**
 * The site's allowance per reader address, per HOUR: job-board's
 * FIT_PER_ADDRESS_HOUR (abuse-guards.ts; a test holds the two equal). Hourly
 * because check_rate_limit sweeps rows older than the shortest caller's window
 * (60 minutes), so a 1,440-minute row was an hourly one that could be reset.
 */
const FIT_PER_ADDRESS_HOUR = 60;
/**
 * A keyed caller's allowance per API key. The key is already metered by
 * api_key_check (its own per-minute rate and daily quota, both printed on
 * every response), so this is a backstop for the scorer's CPU, not a second
 * quota the customer was never told about. 1,000 is check_rate_limit's own
 * ceiling for p_max_requests and equals a key's default daily quota, so a
 * default key can never hit this before its published limit.
 */
const FIT_KEY_MAX = 1000;
/**
 * A READER'S OWN CHECK FIT HAS ITS OWN ROW (Check fit round 6). The board
 * ranks every page it shows (about three batches per sixty cards, again on
 * every search), and that spent the same sixty an hour a reader's own click
 * on Check fit drew from, so after some browsing the click was refused. A
 * call that names one posting and is not the board's ranking (which says
 * `rank: true`) now spends from "own:<address>" instead, with its own hourly cap: ranking can never use it
 * up, and a script sending one id at a time still gets at most this many
 * scores an hour on top of the ranking's sixty.
 */
const FIT_OWN_CLICK_HOUR = 60;
/** check_rate_limit refuses p_ip longer than 45; "key:" + a uuid is 40. */
const BUCKET_SHAPE = /^key:[A-Za-z0-9-]{1,41}$/;

/**
 * Which row this request spends from, how deep it is and over what window. A
 * reader's row is the address the PLATFORM states (cf-connecting-ip, else the
 * last x-forwarded-for hop), normalised like the board meter (IPv6 by /64),
 * never the first hop, which the caller writes: each forged hop was a fresh
 * bucket, and one past 45 characters made the limiter raise (S8-062).
 */
function bucketFor(req: Request): { id: string; max: number; scope: "key" | "ip"; windowMinutes: number } {
  const auth = req.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const named = req.headers.get("x-rb-bucket")?.trim() ?? "";
  if (named && service && bearer === service && BUCKET_SHAPE.test(named)) {
    return { id: named, max: FIT_KEY_MAX, scope: "key", windowMinutes: 1440 };
  }
  return { id: spendAddressKey(req.headers), max: FIT_PER_ADDRESS_HOUR, scope: "ip", windowMinutes: 60 };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "POST { action: \"fit-terms\" | \"fit-batch\", ... }" }, 405);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "invalid JSON" }, 400); }
  // JSON null parsed fine and then threw on body.action OUTSIDE the try below:
  // a bare 500 with no CORS the page could not read (D7-05). A number or an
  // array did not throw, but is no request either.
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "body must be a JSON object" }, 400);
  const action = String(body.action ?? "");
  const resumeText = typeof body.resumeText === "string" ? body.resumeText.slice(0, 50000) : "";

  try {
    if (action === "fit-terms") {
      // Pure CPU, nothing read or written, the résumé does not outlive the
      // isolate — and therefore no rate-limit round trip.
      if (resumeText.trim().length < 100) return json({ error: "resumeText (100+ chars) is required" }, 400);
      // `place` and `placeSearch` are ADDITIVE: a bundle that reads only
      // `terms` sees the answer it always had. A header naming no place
      // answers source "none" and placeSearch null, never a guess.
      const place = readResumePlace(resumeText);
      // `termsSource` is additive too: "roles" is the answer `terms` always gave.
      const found = searchTerms(resumeText, 4);
      return json({ terms: found.terms, termsSource: found.source, place, placeSearch: placeSearch(place), years: resumeYears(resumeText) });
    }

    if (action === "fit-batch") {
      const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === "string").slice(0, FIT_BATCH_MAX) : [];
      if (resumeText.trim().length < 100 || ids.length === 0) {
        return json({ error: "resumeText (100+ chars) and ids are required" }, 400);
      }
      const client = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
      const shared = bucketFor(req);
      // The reader's own click (one posting, not the board's ranking) from a reader's address; never a keyed caller's.
      const bucket = shared.scope === "ip" && body.rank !== true && ids.length === 1
        ? { ...shared, id: `own:${shared.id}`.slice(0, 45), max: FIT_OWN_CLICK_HOUR }
        : shared;
      // Same bucket name, window and key as job-board's copy (addressAllowance),
      // so a reader's allowance is one allowance however the client reaches the scorer.
      const { data: allowed, error: limitErr } = await client.rpc("check_rate_limit", {
        p_function: "job-board-fit", p_ip: bucket.id, p_max_requests: bucket.max, p_window_minutes: bucket.windowMinutes,
      });
      // A limiter that cannot answer is a refusal, never a pass (S8-062).
      if (limitErr || typeof allowed !== "boolean") {
        return json({ error: "limiter_unavailable", message: "Fit scoring is temporarily unavailable. Please try again in a minute." }, 503, { "Retry-After": "60" });
      }
      if (allowed === false) {
        // The window runs from the bucket's first call; the RPC does not say how
        // much of it is left, so the hint is an hour, like the API's own
        // daily-quota refusal. `rateLimited` stays for bundles that read it.
        const hourly = bucket.windowMinutes === 60;
        return json({
          error: "rate_limited",
          message: hourly
            ? `Hourly fit-scoring allowance of ${bucket.max} reached; it resets an hour after the first scored call.`
            : `Daily fit-scoring allowance of ${bucket.max} reached; it resets 24 hours after the first scored call.`,
          limit: bucket.max, window: hourly ? "1h" : "24h", scope: bucket.scope, rateLimited: true,
        }, 429, { "Retry-After": "3600" });
      }

      // min_years JOINS THE SELECT, AND IT IS THE ONLY NEW COLUMN.
      //
      // The scorer read every word of a posting except the one that decides
      // whether the reader can have it. `min_years` is already stored, already
      // honest — job-board/experience.ts pulls it from the posting's own text
      // and leaves it null when the posting does not say — and costs nothing
      // extra to fetch alongside the description we already read.
      //
      // Deliberately NOT experience_band. The band is partly inferred from the
      // TITLE ("Senior…" ⇒ senior), which is a guess about the employer's
      // wording, while min_years is a number the posting printed. A demotion
      // has to be able to point at the sentence it came from.
      const { data: rows, error } = await client.from("job_board_postings").select("id, title, description, min_years").in("id", ids);
      if (error) throw error;
      const fits: Record<string, number | null> = {};
      // Beside each null, why (S14X-052): an additive key, so a bundle that
      // never reads it, /v1/fit and fit_resume see the same answer as before.
      const unscored: Record<string, UnscoredReason> = {};
      const missing: Record<string, string[]> = {};
      const matched: Record<string, string[]> = {};
      let scored = 0;
      const resumeScan = scanResume(resumeText);
      for (const r of rows ?? []) {
        if (r.description && r.description.length > 150) {
          const stored = typeof r.min_years === "number" ? r.min_years : null;
          // A null column is read from the description (min-years.ts); a stored number is never replaced.
          const minYears = postingMinYears(stored, r.description);
          // The first 20,000 characters, 40 terms and the stated minimum, as
          // before; the chips leave out equal-opportunity and benefits words.
          // The tracker's call too.
          const f = scoreBoardPosting(r.description, resumeScan, minYears);
          // A résumé the scan recognised nothing in is no measurement, not a 0%.
          const why = unscoredReason(r.description, f.pct, resumeScan.terms.length);
          fits[r.id] = why === "no_resume_terms" ? null : f.pct;
          if (why) unscored[r.id] = why;
          // Generic words and names of jobs are left out before the cut, so a real skill fills the place (round 11).
          const lack = chipsWorthShowing(skillsToName(r.description, f.missing), r.title), have = chipsWorthShowing(skillsToName(r.description, f.matched), r.title);
          if (lack.length > 0) missing[r.id] = lack.slice(0, 4);
          if (have.length > 0) matched[r.id] = have.slice(0, 6);
          scored++;
        } else {
          fits[r.id] = null; // no stored description — honest null
          unscored[r.id] = "no_description";
        }
      }
      return json({ fits, unscored, missing, matched, scored, of: ids.length });
    }

    return json({ error: `unknown action "${action}"` }, 400);
  } catch (e) {
    console.error("[JOB-FIT]", e instanceof Error ? e.message.slice(0, 200) : String(e));
    return json({ error: "Fit scoring is temporarily unavailable." }, 500);
  }
});
