// Per-application job-posting fit: which recognized keywords from a posting
// appear in the resume version that was sent. Fully deterministic — the
// "dictionary" is the scanner's own detection tables, so a term only counts
// when it's both (a) in the posting and (b) a term the engine actually knows.
// No AI call, so it's fast, free, and always explainable.

import { scoreBoardPosting } from "../_shared/board-fit.ts";
import { skillsToName } from "../_shared/fit-score.ts";
import { spendAddressKey } from "../_shared/model-spend-gate.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// 2026-10-09.1: the limit is keyed on the platform's address, hourly, and a limiter error refuses (S8-062).
// 2026-10-09.1 (wave3/board-data-ingest): the fit score is capped at 100 (_shared/fit-score.ts, L8-13).
// Provable from outside: every response, the preflight included, carries it.
// 2026-11-09.1 (cost wave, lane ci-edge, cost audit 2026-11-08 Do first #10): the CORS answer says Access-Control-Max-Age 7200, so a browser asks the preflight once per two hours instead of before every call.
// 2026-11-21.1 (reconcile lane fit-digest, MATCH-11 and MATCH-04): the posting is scored by _shared/board-fit.ts, the board's own scorer (40 terms, the stated minimum years of a board posting named by jobId), so the tracker's tier is the board badge's; the gap list leaves out terms the posting states only in its equal-opportunity and benefits sentences.
// 2026-12-19.1: re-stamp only, so a deploy of what changed since 2026-11-21.1 (_shared/board-fit.ts, _shared/fit-score.ts, this file) can be told from the live build.
// 2026-12-22.2 (Check fit round 2, fix/1222-checkfit-r2): the gap list goes through skillsToName, as the board's chips do; the score is unchanged.
const FN_BUILD = "application-fit.2026-12-22.2";

/** A board posting id, as the board and the tracker name a posting ("greenhouse:stripe:123"): one word of at most 300 characters. */
const JOB_ID_SHAPE = /^\S{1,300}$/;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Max-Age": "7200",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Expose-Headers": "x-fn-build",
  "x-fn-build": FN_BUILD,
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const body = await req.json();
    const jobPosting = typeof body.jobPosting === "string" ? body.jobPosting.slice(0, 20000) : "";
    const resumeText = typeof body.resumeText === "string" ? body.resumeText.slice(0, 50000) : "";
    if (jobPosting.trim().length < 100 || resumeText.trim().length < 100) {
      return new Response(JSON.stringify({ error: "jobPosting and resumeText (each 100+ chars) are required" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Cheap but real rate limit — deterministic compute, still not a free-for-all.
    // Keyed on the address the platform states, never the caller-written first
    // x-forwarded-for hop (each forged hop was a fresh bucket, and one past 45
    // characters made the limiter raise, which read as allowed). Hourly: the
    // limiter sweeps rows older than an hour, so a 1,440-minute row never held.
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { data: allowed, error: limitErr } = await supabase.rpc("check_rate_limit", {
      p_function: "application-fit", p_ip: spendAddressKey(req.headers), p_max_requests: 60, p_window_minutes: 60,
    });
    if (limitErr || typeof allowed !== "boolean") {
      return new Response(JSON.stringify({ error: "Fit check is temporarily unavailable. Please try again in a minute." }), {
        status: 503, headers: { ...corsHeaders, "Content-Type": "application/json", "Retry-After": "60" },
      });
    }
    if (allowed === false) {
      return new Response(JSON.stringify({ error: "Hourly fit-check limit reached.", rateLimited: true }), {
        status: 429, headers: { ...corsHeaders, "Content-Type": "application/json", "Retry-After": "3600" },
      });
    }

    // THE BOARD'S SCORE, NOT A SECOND ONE (MATCH-11). This read 60 terms and
    // no minimum years, so a posting asking fifteen years that the board had
    // demoted to Possible came back a Strong match in the tracker. A caller
    // that names the board posting (jobId) gets its stated minimum, read here
    // with the service role exactly as job-fit reads it; a pasted posting, an
    // unknown id or a failed read is no demotion, which is the board's own rule
    // for a posting that states none. The fit check never fails for want of it.
    const jobId = typeof body.jobId === "string" && JOB_ID_SHAPE.test(body.jobId) ? body.jobId : null;
    let minYears: number | null = null;
    if (jobId) {
      try {
        const { data: row, error: rowErr } = await supabase.from("job_board_postings").select("min_years").eq("id", jobId).maybeSingle();
        const stated = !rowErr && row ? (row as { min_years?: unknown }).min_years : null;
        minYears = typeof stated === "number" && Number.isFinite(stated) ? stated : null;
      } catch { minYears = null; }
    }

    const { pct, matched, missing, totalRecognized } = scoreBoardPosting(jobPosting, resumeText, minYears);

    return new Response(JSON.stringify({
      success: true,
      data: {
        pct,
        matched: skillsToName(jobPosting, matched),
        missing: skillsToName(jobPosting, missing),
        totalRecognized,
        method: "Deterministic: terms from the posting that our detection engine recognizes, checked verbatim against the resume version. No AI, fully reproducible.",
      },
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    console.error("[APPLICATION-FIT] Error:", error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
