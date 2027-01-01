// deploy-stamp: 2026-10-04T13:00Z
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { checkAiGatewayResponse } from "../_shared/ai-gateway-response.ts";
import { callAIWithModelFallback, chainFrom, logAiUsage } from "../_shared/ai-fallback.ts";
import { buildLanguageInstruction } from "../_shared/language-instruction.ts";
import { checkInputLimits, MAX_JOB_DESCRIPTION_LENGTH } from "../_shared/input-limits.ts";
import { assertPaidSession } from "../_shared/paid-session.ts";
import { keepPastBuyerCopy } from "../_shared/past-buyer-copy.ts";
import { clipField, clipText, isServiceCaller, modelSpendGate } from "../_shared/model-spend-gate.ts";

// Provable from outside without a model call: every response, the CORS
// preflight included, carries this in x-fn-build.
// 2026-10-28.1 (S13-001, fix/full-analysis-timeout): _shared/ai-fallback.ts no
// longer asks a model that timed out again: this function's chain moves to the
// next model, which keeps at least 40 s of the 125 s budget when the first
// model times out (what else the module gained, the optional caller signal,
// the walk that refuses a cut-off or empty reply, the completion-token
// option, the reply describer and the error describer, rides in the bundle
// unused here).
// Nothing else in this bundle changed since main's f8d72a9b, the build the
// 2026-10-31 deploy put live (docs/deploy-ledger.json, verifiedDeploys).
// 2026-11-10.1 (S14 hotfix, lane spend, M-S14-057): _shared/paid-session.ts
// refuses a claim that names no product unless it may be an older buyer's
// (no address beside it, written before 2026-08-27 18:00 UTC, not test
// mode); migration 20261110140000 names the rest from the order, content,
// checkout and grant records. Nothing else in this bundle changed.
// 2026-11-10.2 (cost audit 2026-11-08, lane ai): this lane changes no line of this file. The shared
// model-call helper it imports (_shared/ai-fallback.ts) gained the free-tool
// chain and a numbers-only usage line, so the build moves with it.
// 2026-11-10.2 (cost wave, lane ci-edge, cost audit 2026-11-08 Do first #10): the CORS answer says Access-Control-Max-Age 7200, so a browser asks the preflight once per two hours instead of before every call.
// 2026-11-10.3 (fix/cost-wave, the integration): both lanes' changes above together.
// cost/ai and cost/ci-edge each stamped 2026-11-10.2 on code of its own, so the merged code
// takes the next sequence (DEPLOY-LEDGER §3).
// 2026-11-12.1 (bug round of 2026-11-08, part A, past-buyers lane, RC-S12-007; writing-tools lane, S14X-109): the recovery form's copy is kept, recorded and mailed once, and a gateway out of credits is a retryable 503.
const FN_BUILD = "generate-keyword-fix.2027-01-01.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Max-Age": "7200",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "x-fn-build": FN_BUILD,
};

const logStep = (step: string, details?: Record<string, unknown>) => {
  console.log(`[GENERATE-KEYWORD-FIX] ${step}`, details ? JSON.stringify(details) : '');
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabase = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
  try {
    // A body that is no JSON object is the caller's mistake: 400, never the
    // catch-all 500 (D7-06).
    let parsedBody: unknown;
    try { parsedBody = await req.json(); } catch { parsedBody = null; }
    if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
      return new Response(JSON.stringify({ error: "Request body must be a JSON object" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    // deno-lint-ignore no-explicit-any
    const { resumeText, jobDescription: rawJobDescription, jobTitle: rawJobTitle, jobCompany: rawJobCompany, personalizationContext: rawPersonalizationContext, language, sessionId } = parsedBody as Record<string, any>;
    // Short fields reach the prompt cut to a line (defect sweep 1.64).
    const jobTitle = clipField(rawJobTitle, 200);
    const jobCompany = clipField(rawJobCompany, 200);
    const personalizationContext = clipText(rawPersonalizationContext, 2_000);
    // A BUYER IS NEVER REFUSED FOR THE LENGTH OF THE JOB (D7-04). The webhook,
    // the retry sweep and verify-product-purchase pass the stored posting
    // whole (store_temp_resume takes up to 50,000), and refusing anything over
    // 20,000 with a 400 failed that order on every attempt. The posting is cut
    // to the cap, as the other paid writers do; the résumé cap still refuses.
    const jobDescription = clipText(rawJobDescription, MAX_JOB_DESCRIPTION_LENGTH);

    const limitError = checkInputLimits({ resumeText, jobDescription });
    if (limitError) return new Response(JSON.stringify({ error: limitError }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    // Paid content: confirm the caller actually purchased (see paid-session.ts).
    // Safe on the recovery/regenerate path this endpoint serves — ProductSuccess
    // always awaits verify-product-purchase (which claims the session) first, so a
    // real buyer's session is already present; assertPaidSession only checks it exists.
    // Gated on WHAT was bought, not merely that something was. Without the
    // product list a $2 scan-pack session opened every paid generator forever.
    const paidError = await assertPaidSession(supabase, sessionId, ["basic_keyword_fix"]);
    if (paidError) return new Response(JSON.stringify({ error: paidError, retryable: true }), { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    if (!resumeText) {
      return new Response(
        JSON.stringify({ error: "Resume text is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // COUNTED ONLY NOW, when the call is about to reach the model. A warm-up
    // ping, an unpaid stranger and a malformed body are refused above without
    // spending a slot -- warm-up posts from our own egress address, and anyone
    // can make it -- and one purchase spends a daily allowance of its own, so
    // a single session cannot feed an address pool. See _shared/model-spend-gate.ts.
    const refused = await modelSpendGate(supabase, req, "generate-keyword-fix", { perAddress: 20 }, corsHeaders, { session: sessionId });
    if (refused) return refused;

    logStep("Starting keyword analysis", { 
      hasJobDescription: !!jobDescription,
      hasPersonalization: !!personalizationContext,
      resumeLength: resumeText?.length 
    });

    const apiKey = Deno.env.get("LOVABLE_API_KEY");
    if (!apiKey) {
      throw new Error("LOVABLE_API_KEY not configured");
    }

    const systemPrompt = `You are an expert ATS (Applicant Tracking System) keyword analyst. 
Your job is to analyze resumes and identify missing keywords that would improve ATS matching scores.

${personalizationContext ? `CANDIDATE CONTEXT (use this to personalize your analysis):
${personalizationContext}

Tailor your keyword suggestions specifically for this candidate's industry, experience level, and career stage.` : ''}

You MUST respond with a valid JSON object containing:
{
  "missingKeywords": [
    { "keyword": "string", "importance": "critical|high|medium", "category": "string", "suggestion": "string" }
  ],
  "industryKeywords": [
    { "keyword": "string", "relevance": "string" }
  ],
  "actionVerbs": [
    { "current": "string or null", "suggested": "string", "context": "string" }
  ],
  "skillGaps": [
    { "skill": "string", "reason": "string", "howToAdd": "string" }
  ],
  "overallScore": number (0-100),
  "summary": "string (2-3 sentences about the resume's keyword optimization status)"
}

Focus on:
1. Keywords commonly used in ATS systems for the relevant industry
2. Action verbs that demonstrate impact
3. Technical skills and certifications relevant to their experience level
4. Industry-specific terminology for their target role
5. Soft skills keywords that ATS systems look for${buildLanguageInstruction(language)}`;

    const userPrompt = `Analyze this resume for missing ATS keywords:

RESUME:
${resumeText}

${jobDescription ? `TARGET JOB DESCRIPTION:
${jobDescription}

JOB TITLE: ${jobTitle || 'Not specified'}
COMPANY: ${jobCompany || 'Not specified'}` : 'No specific job description provided - provide general industry keywords.'}

Provide a comprehensive keyword analysis with actionable suggestions.`;

    logStep("Calling AI API");

    const { response, modelUsed } = await callAIWithModelFallback(apiKey, {
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ],
      maxTokens: 4000,
      temperature: 0.3,
      models: chainFrom("google/gemini-2.5-flash-lite"), // lite primary for fast keyword analysis
      context: "KEYWORD-FIX",
    });

    const rateLimitResponse = await checkAiGatewayResponse(response, corsHeaders);
    if (rateLimitResponse) return rateLimitResponse;

    const aiResponse = await response.json();
    logAiUsage("generate-keyword-fix", modelUsed, aiResponse);
    logStep("AI response received");

    const content = aiResponse.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("No content in AI response");
    }

    // Parse JSON from response
    let result;
    try {
      // Try to extract JSON from the response
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        result = JSON.parse(jsonMatch[0]);
      } else {
        throw new Error("No JSON found in response");
      }
    } catch (parseError) {
      // NO SYNTHESISED DELIVERY (register L5-12). This used to answer 200 with
      // an empty analysis and an invented "overallScore: 50", which the
      // webhook saved and marked delivered. A retryable failure keeps the
      // delivery open for the retry sweep and tells the success page to retry.
      logStep("JSON parse error: the analysis is unusable", { error: String(parseError) });
      return new Response(
        JSON.stringify({ error: "The AI returned an unreadable analysis. Please try again.", retryable: true }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    logStep("Keyword analysis complete", { 
      keywordCount: result.missingKeywords?.length,
      score: result.overallScore 
    });

    // A COPY MADE FOR A BROWSER IS KEPT (RC-S12-007): the recovery form is the
    // only maker of a sale with no résumé bound, and its copy was never saved,
    // recorded or mailed. Our own servers keep what they make themselves.
    if (!isServiceCaller(req.headers, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"))) {
      await keepPastBuyerCopy(supabase, { sessionId, productType: "basic_keyword_fix", productName: "Keyword Fix", content: result });
    }

    return new Response(
      JSON.stringify({ success: true, data: result }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("[GENERATE-KEYWORD-FIX] Error:", errorMessage);
    
    return new Response(
      JSON.stringify({ error: "Failed to generate keyword analysis", details: errorMessage }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
