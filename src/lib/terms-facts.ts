/**
 * EVERY NUMBER THE TERMS OF SERVICE STATE, FROM THE CONFIG THAT DECIDES IT
 * (copy audit 2026-12-27, round 2).
 *
 * The Terms said "The Service costs $5.00 USD per analysis" while Pro was sold
 * at $45 a month with automatic renewal and most of the site is free. The
 * Terms now describe what is sold today, and every figure in them is read
 * here, never typed into the page. src/pages/Terms.tsx renders these values as
 * bare identifiers, and scripts/prerender-seo.mjs hands the same object to the
 * bake's legal-text converter (scripts/prerender-legal.mjs), so the crawlable
 * /terms says what the browser says.
 *
 * Pure data, no import.meta.env (the bake imports it in Node).
 */
import { PRODUCTS, SUBSCRIPTIONS } from "@/config/products";
import { FREE_SCANS_PER_DAY, SIGNED_IN_SCANS_PER_DAY } from "@/config/scan-allowance";
import { WRITING_ALLOWANCE } from "@/config/writing-allowance";
import { WITHDRAWAL_DAYS } from "@/config/withdrawal";
import { PRIVACY_EMAIL, REPORT_CACHE_DAYS, SHARED_ANALYSIS_DAYS } from "@/lib/resume-retention";
import { PRO_GRANTS_PER_DAY, PRO_GRANTS_PER_MONTH } from "../../supabase/functions/_shared/pro-perks";

export type TermsFacts = Readonly<Record<
  | "fullAnalysisPrice" | "proPrice" | "freeScansPerDay" | "signedInScansPerDay" | "writingPerDay"
  | "proPackagesPerDay" | "proPackagesPerMonth" | "proAnalysesPerDay" | "proAnalysesPerMonth"
  | "freeReportDays" | "paidReportDays" | "withdrawalDays" | "supportEmail",
  string
>>;

export function termsFacts(): TermsFacts {
  return Object.freeze({
    fullAnalysisPrice: `$${PRODUCTS.fullAnalysis.priceUsd.toFixed(2)} USD`,
    proPrice: `$${SUBSCRIPTIONS.pro.priceUsd.toFixed(2)} USD`,
    freeScansPerDay: String(FREE_SCANS_PER_DAY),
    signedInScansPerDay: String(SIGNED_IN_SCANS_PER_DAY),
    writingPerDay: String(WRITING_ALLOWANCE.freePerToolPerDay),
    proPackagesPerDay: String(WRITING_ALLOWANCE.proPackagesPerDay),
    proPackagesPerMonth: String(WRITING_ALLOWANCE.proPackagesPerMonth),
    proAnalysesPerDay: String(PRO_GRANTS_PER_DAY),
    proAnalysesPerMonth: String(PRO_GRANTS_PER_MONTH),
    freeReportDays: String(REPORT_CACHE_DAYS),
    paidReportDays: String(SHARED_ANALYSIS_DAYS),
    withdrawalDays: String(WITHDRAWAL_DAYS),
    supportEmail: PRIVACY_EMAIL,
  });
}
