// deploy-stamp: 2026-10-09T14:00Z
import { Resend } from "https://esm.sh/resend@2.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isServiceRoleCaller } from "../_shared/service-caller.ts";
import { CUSTOMER_REPLY_TO } from "../_shared/customer-mail.ts";
import { purchaseLinkFor } from "../_shared/purchase-links.ts";
import { ANALYSIS_MAIL_COPY, type AnalysisMailCopy, type MailLanguage, mailLanguageIn } from "./copy.ts";
import { experienceLabel, industryLabel, jobMatchScoreOf, mailGrade, mailScoreColor, missingSectionsOf, sectionMissingLines } from "./grade.ts";

// Provable from outside without sending anything: every response, the CORS
// preflight included, carries this in x-fn-build.
// 2026-11-03.1 (audit-rest, FA-1 and S13-079): the mail speaks the buyer's
// language (the request's `language`, else the one the checkout recorded on
// the purchase's delivery row, else English; ./copy.ts), and its button is
// the buyer's own link, /success?session_id=<the purchase that redeemed this
// analysis>, which opens it with its delete button on any device. The share
// link it used to carry is the one a buyer forwards, and it opened the
// buyer's own mail as "Viewing shared analysis"; it is kept only when no
// redemption names the share id. Nothing else changed since main 21518390.
// Also 2026-11-03.1 (S13-101, the audit-rest fixer): a score is graded and
// coloured on the analysis page's bands (85 and 70; green from 70), so an 82
// is "Good" in the mail as on the page, and the industry is the label the
// page shows in the mail's language, never the fixed choice's spelling
// ("data_engineering"); ./grade.ts.
// 2026-11-12.1 (bug round of 2026-11-08, part A, full-analysis lane): the mail names the level as the page does, shows the posting's match score the analysis writes, and names a section the analysis could not write.
// 2026-12-27: re-stamped for the copy audit's shared changes (Terms version 2026-12-27
// accepted beside 2026-07-10; seller named, mail footer with the contact address).
const FN_BUILD = "send-analysis-email.2026-12-27.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "x-fn-build": FN_BUILD,
};

// HTML escape function to prevent XSS attacks
function escapeHtml(text: string | number | undefined | null): string {
  if (text === undefined || text === null) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

interface AnalysisEmailRequest {
  email: string;
  analysisData: {
    industry?: string;
    experienceLevel?: string;
    atsScore?: {
      score: number;
      breakdown?: Record<string, number>;
      improvements?: string[];
    };
    summaryRewrite?: {
      professionalSummary?: string;
      linkedInHeadline?: string;
    };
    redFlags?: string[];
    keywords?: string[];
    actionPlan?: string[];
    hasLinkedIn?: boolean;
    hasJobDescription?: boolean;
    /** What analyze-resume writes for a posting: its match score (0-100) among the comparison. */
    jobDescriptionAlignment?: { matchScore?: number } | null;
    /** The sections the analysis went out without (analyze-resume, S14X-041). */
    missingSections?: string[];
    /** An older shape nothing writes any more; read only as a fallback for the score. */
    jobMatch?: {
      score?: number;
    };
  };
  shareId?: string;
  /** The page's language (a locale code); the checkout's, then English, when absent or not one of the site's. */
  language?: string;
}

/** The share link, or the homepage when the id is not one. */
function shareLinkFor(shareId: string | undefined): string {
  // Validate shareId format before using in URL
  const safeShareId = shareId && /^[a-f0-9]{24,32}$/.test(shareId) ? shareId : null;
  return safeShareId
    ? `https://resumebooster.work/success?share=${safeShareId}`
    : 'https://resumebooster.work';
}

function generateEmailHtml(data: AnalysisEmailRequest, copy: AnalysisMailCopy, language: MailLanguage, viewResultsUrl: string, ownLink: boolean): string {
  const { analysisData } = data;
  // A NUMBER, NEVER MARKUP: this used to reach the HTML raw, so a caller
  // could put a link where the score goes. Coerced and clamped to 0-100.
  const rawScore = Math.round(Number(analysisData.atsScore?.score));
  const atsScore = Number.isFinite(rawScore) ? Math.min(100, Math.max(0, rawScore)) : 0;
  // The page's bands and colours (S13-101, ./grade.ts).
  const scoreColor = mailScoreColor(atsScore);
  
  // Escape all user-provided content to prevent XSS
  const actionPlanHtml = analysisData.actionPlan?.slice(0, 5).map((item, i) => 
    `<li style="margin-bottom: 8px; color: #374151;">${i + 1}. ${escapeHtml(item)}</li>`
  ).join('') || '';

  const redFlagsHtml = analysisData.redFlags?.slice(0, 3).map(flag => 
    `<li style="margin-bottom: 4px; color: #dc2626;">⚠️ ${escapeHtml(flag)}</li>`
  ).join('') || '';

  const keywordsHtml = analysisData.keywords?.slice(0, 8).map(kw => 
    `<span style="display: inline-block; background: #e0f2fe; color: #0369a1; padding: 4px 12px; border-radius: 16px; margin: 4px; font-size: 14px;">${escapeHtml(kw)}</span>`
  ).join('') || '';

  // The posting's match score as analyze-resume writes it
  // (jobDescriptionAlignment.matchScore; S14X-219), a number clamped 0-100,
  // shown only for an analysis made with a posting.
  const jobScore = analysisData.hasJobDescription ? jobMatchScoreOf(analysisData) : null;
  // The sections the analysis went out without, one line each (S14X-041).
  const missingHtml = sectionMissingLines(language, missingSectionsOf(analysisData)).map((line) =>
    `<p style="margin: 0 0 8px; color: #4b5563; font-size: 14px;">${escapeHtml(line)}</p>`
  ).join('');

  return `
<!DOCTYPE html>
<html lang="${escapeHtml(language)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(copy.title)}</title>
</head>
<body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f3f4f6;">
  <table role="presentation" style="width: 100%; border-collapse: collapse;">
    <tr>
      <td align="center" style="padding: 40px 20px;">
        <table role="presentation" style="width: 100%; max-width: 600px; border-collapse: collapse;">
          
          <!-- Header -->
          <tr>
            <td style="background: linear-gradient(135deg, #6366f1, #8b5cf6); padding: 32px; border-radius: 16px 16px 0 0; text-align: center;">
              <h1 style="margin: 0; color: white; font-size: 28px; font-weight: 700;">
                ✨ ${escapeHtml(copy.heading)}
              </h1>
              <p style="margin: 12px 0 0; color: rgba(255,255,255,0.9); font-size: 16px;">
                ${escapeHtml(copy.thanks)}
              </p>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="background: white; padding: 32px;">
              
              <!-- ATS Score -->
              <div style="text-align: center; margin-bottom: 32px;">
                <p style="margin: 0 0 8px; color: #6b7280; font-size: 14px; text-transform: uppercase; letter-spacing: 1px;">${escapeHtml(copy.scoreLabel)}</p>
                <div style="display: inline-block; width: 120px; height: 120px; border-radius: 50%; border: 8px solid ${scoreColor}; line-height: 104px; text-align: center;">
                  <span style="font-size: 36px; font-weight: 700; color: ${scoreColor};">${atsScore}</span>
                </div>
                <p style="margin: 12px 0 0; color: #6b7280; font-size: 14px;">
                  ${escapeHtml(copy.grade[mailGrade(atsScore)])}
                </p>
              </div>

              <!-- Industry & Level -->
              <div style="background: #f9fafb; padding: 16px; border-radius: 12px; margin-bottom: 24px; text-align: center;">
                <span style="color: #6b7280;">${escapeHtml(copy.industry)}</span>
                <strong style="color: #111827; margin-left: 4px;">${escapeHtml(industryLabel(language, analysisData.industry) ?? copy.industryDefault)}</strong>
                <span style="color: #d1d5db; margin: 0 12px;">|</span>
                <span style="color: #6b7280;">${escapeHtml(copy.level)}</span>
                <strong style="color: #111827; margin-left: 4px;">${escapeHtml(experienceLabel(language, analysisData.experienceLevel) ?? copy.levelDefault)}</strong>
              </div>

              ${missingHtml ? `
              <!-- Sections the analysis could not write -->
              <div style="background: #f3f4f6; padding: 16px 16px 8px; border-radius: 12px; margin-bottom: 24px;">
                ${missingHtml}
              </div>
              ` : ''}

              ${jobScore !== null ? `
              <!-- Job Match Score -->
              <div style="background: #fef3c7; padding: 16px; border-radius: 12px; margin-bottom: 24px; border-left: 4px solid #f59e0b;">
                <p style="margin: 0 0 8px; font-weight: 600; color: #92400e;">📋 ${escapeHtml(copy.jobMatch(jobScore))}</p>
                <p style="margin: 0; color: #78350f; font-size: 14px;">
                  ${escapeHtml(jobScore >= 70 ? copy.jobFit.good : copy.jobFit.weak)}
                </p>
              </div>
              ` : ''}

              <!-- Action Plan -->
              ${actionPlanHtml ? `
              <div style="margin-bottom: 24px;">
                <h2 style="margin: 0 0 16px; color: #111827; font-size: 18px; font-weight: 600;">
                  🎯 ${escapeHtml(copy.actionPlan)}
                </h2>
                <ol style="margin: 0; padding-left: 20px; color: #374151;">
                  ${actionPlanHtml}
                </ol>
              </div>
              ` : ''}

              <!-- Red Flags -->
              ${redFlagsHtml ? `
              <div style="background: #fef2f2; padding: 16px; border-radius: 12px; margin-bottom: 24px;">
                <h3 style="margin: 0 0 12px; color: #991b1b; font-size: 16px;">${escapeHtml(copy.issues)}</h3>
                <ul style="margin: 0; padding-left: 16px; list-style: none;">
                  ${redFlagsHtml}
                </ul>
              </div>
              ` : ''}

              <!-- Keywords to Add -->
              ${keywordsHtml ? `
              <div style="margin-bottom: 24px;">
                <h3 style="margin: 0 0 12px; color: #111827; font-size: 16px;">🔑 ${escapeHtml(copy.keywords)}</h3>
                <div>
                  ${keywordsHtml}
                </div>
              </div>
              ` : ''}

              <!-- Professional Summary -->
              ${analysisData.summaryRewrite?.professionalSummary ? `
              <div style="background: #f0fdf4; padding: 16px; border-radius: 12px; margin-bottom: 24px; border-left: 4px solid #22c55e;">
                <h3 style="margin: 0 0 8px; color: #166534; font-size: 16px;">✍️ ${escapeHtml(copy.summary)}</h3>
                <p style="margin: 0; color: #166534; font-size: 14px; line-height: 1.6;">
                  "${escapeHtml(analysisData.summaryRewrite.professionalSummary)}"
                </p>
              </div>
              ` : ''}

              <!-- CTA Button -->
              <div style="text-align: center; margin-top: 32px;">
                <a href="${escapeHtml(viewResultsUrl)}" style="display: inline-block; background: linear-gradient(135deg, #6366f1, #8b5cf6); color: white; padding: 16px 32px; border-radius: 12px; text-decoration: none; font-weight: 600; font-size: 16px;">
                  ${escapeHtml(copy.open)}
                </a>
                <p style="margin: 16px 0 0; color: #9ca3af; font-size: 12px;">
                  ${escapeHtml(copy.link)}
                </p>
                ${ownLink ? `<p style="margin: 8px 0 0; color: #9ca3af; font-size: 12px;">${escapeHtml(copy.ownerNote)}</p>` : ''}
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background: #f9fafb; padding: 24px; border-radius: 0 0 16px 16px; text-align: center;">
              <p style="margin: 0 0 8px; color: #6b7280; font-size: 14px;">
                ${escapeHtml(copy.questions)}
              </p>
              <p style="margin: 0; color: #9ca3af; font-size: 12px;">
                ${escapeHtml(copy.rights(new Date().getFullYear()))}
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `;
}

/**
 * The purchase reference that redeemed this share id, and the language the
 * checkout recorded for it. Either is null when it cannot be read; the mail
 * still goes, with the share link and the request's language or English.
 */
// deno-lint-ignore no-explicit-any
async function purchaseOf(supabase: any, shareId: string | undefined): Promise<{ sessionId: string | null; language: MailLanguage | null }> {
  const none = { sessionId: null, language: null };
  if (!shareId || !/^[a-f0-9]{24,32}$/.test(shareId)) return none;
  try {
    const { data: redemption } = await supabase
      .from("purchased_content")
      .select("stripe_session_id")
      .eq("product_type", "full_analysis")
      .eq("generated_content->>shareId", shareId)
      .limit(1)
      .maybeSingle();
    const sessionId = typeof redemption?.stripe_session_id === "string" ? redemption.stripe_session_id : null;
    if (!sessionId) return none;
    let language: MailLanguage | null = null;
    try {
      const { data: order } = await supabase
        .from("product_deliveries")
        .select("metadata")
        .eq("stripe_session_id", sessionId)
        .limit(1)
        .maybeSingle();
      language = mailLanguageIn(order?.metadata?.language);
    } catch { /* the request's language, else English */ }
    return { sessionId, language };
  } catch (e) {
    console.error("[SEND-ANALYSIS-EMAIL] Could not read the purchase behind the share id; mailing the share link:", e instanceof Error ? e.message : String(e));
    return none;
  }
}

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // INTERNAL ONLY. The one caller is analyze-resume, which sends a paid
  // analysis to the address on the Stripe session, with the service-role key.
  // Nothing in the browser calls this, yet it was open to anyone and mailed
  // whatever address the body named (defect sweep 1.15).
  if (!isServiceRoleCaller(req.headers, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "")) {
    return new Response(
      JSON.stringify({ success: false, error: "This endpoint is internal." }),
      { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  try {
    console.log("[SEND-ANALYSIS-EMAIL] Function called");

    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    if (!RESEND_API_KEY) {
      console.error("[SEND-ANALYSIS-EMAIL] RESEND_API_KEY not configured");
      return new Response(
        JSON.stringify({ success: false, error: "Email service not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const requestData: AnalysisEmailRequest = await req.json();
    
    if (!requestData.email || !requestData.analysisData) {
      console.error("[SEND-ANALYSIS-EMAIL] Missing required fields");
      return new Response(
        JSON.stringify({ success: false, error: "Missing email or analysis data" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(requestData.email)) {
      console.error("[SEND-ANALYSIS-EMAIL] Invalid email format");
      return new Response(
        JSON.stringify({ success: false, error: "Invalid email format" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`[SEND-ANALYSIS-EMAIL] Sending to: ${requestData.email}`);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // The purchase that redeemed this analysis (analyze-resume writes it
    // before it calls this function), and the language its checkout recorded.
    const purchase = await purchaseOf(supabase, requestData.shareId);
    const language: MailLanguage = mailLanguageIn(requestData.language) ?? purchase.language ?? "en";
    const copy = ANALYSIS_MAIL_COPY[language];
    const viewResultsUrl = purchase.sessionId ? purchaseLinkFor("full_analysis", purchase.sessionId) : shareLinkFor(requestData.shareId);

    const resend = new Resend(RESEND_API_KEY);
    const html = generateEmailHtml(requestData, copy, language, viewResultsUrl, !!purchase.sessionId);

    // Sanitize ATS score for subject line (ensure it's a valid number)
    const safeAtsScore = Math.min(100, Math.max(0, Math.round(Number(requestData.analysisData.atsScore?.score) || 0)));
    
    const { data, error } = await resend.emails.send({
      from: "Resume Booster <reports@resumebooster.work>",
      to: [requestData.email],
      reply_to: CUSTOMER_REPLY_TO,
      subject: copy.subject(safeAtsScore),
      html,
    });

    if (error) {
      console.error("[SEND-ANALYSIS-EMAIL] Resend error:", error);
      
      // Log failed email
      await supabase.rpc('log_email_send', {
        p_email_type: 'analysis_results',
        p_recipient: requestData.email,
        p_subject: `Resume Analysis (ATS Score: ${safeAtsScore}/100)`,
        p_status: 'failed',
        p_error_message: error.message,
      });

      return new Response(
        JSON.stringify({ success: false, error: error.message }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log("[SEND-ANALYSIS-EMAIL] Email sent successfully:", data?.id);

    // Log successful email
    await supabase.rpc('log_email_send', {
      p_email_type: 'analysis_results',
      p_recipient: requestData.email,
      p_subject: `Resume Analysis (ATS Score: ${safeAtsScore}/100)`,
      p_status: 'sent',
      p_metadata: { resend_id: data?.id },
    });

    return new Response(
      JSON.stringify({ success: true, messageId: data?.id }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    console.error("[SEND-ANALYSIS-EMAIL] Error:", error);
    return new Response(
      JSON.stringify({ success: false, error: error instanceof Error ? error.message : "Failed to send email" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
