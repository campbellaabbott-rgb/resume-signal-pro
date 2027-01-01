/**
 * COPY AUDIT 2026-12-27, ROUND 2: THE NUMBERS IN THE FIXED COPY COME FROM
 * THE CONFIG THAT DECIDES THEM.
 *
 * The register's false rows were mostly numbers typed into copy that the
 * product had moved past: "$5.00 USD per analysis" in the Terms while Pro sold
 * at $45 a month, "14 industry templates" beside 58 detected industries, "24+
 * other checks" on the /ats pages beside the scanner's own grid, "50+ ATS"
 * beside four vendor checks. Each fixed sentence now reads its figure, and
 * this file holds the figure to its source.
 */
import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: vi.fn(async () => ({ data: null, error: null })),
    functions: { invoke: vi.fn(async () => ({ data: null, error: null })) },
    auth: { getSession: async () => ({ data: { session: null } }) },
  },
}));

import { legalBodyFromTsx, legalText } from "../../../scripts/prerender-legal.mjs";
import EN from "@/i18n/locales/en.json";
import { termsFacts } from "@/lib/terms-facts";
import { PRODUCTS, SUBSCRIPTIONS } from "@/config/products";
import { FREE_SCANS_PER_DAY, SIGNED_IN_SCANS_PER_DAY } from "@/config/scan-allowance";
import { WRITING_ALLOWANCE } from "@/config/writing-allowance";
import { WITHDRAWAL_DAYS } from "@/config/withdrawal";
import { WITHDRAWAL_DAYS as EU_WITHDRAWAL_DAYS } from "@/config/eu-consumer";
import { PRIVACY_EMAIL, REPORT_CACHE_DAYS, SHARED_ANALYSIS_DAYS } from "@/lib/resume-retention";
import { PRO_GRANTS_PER_DAY, PRO_GRANTS_PER_MONTH } from "../../../supabase/functions/_shared/pro-perks";
import { VENDOR_CHECK_SYSTEMS } from "@/config/score-method";
import { computeVendorChecks } from "@/components/ReportInsightCards";
import { DETECTED_INDUSTRY_COUNT } from "@/config/scan-coverage";
import { SCAN_CHECK_COUNT } from "@/config/scan-checks";
import { SELLER, SELLER_CONTACT_EMAIL, sellerParty, sellerIdentity } from "@/config/seller";
import { ComparisonTable } from "@/components/ComparisonTable";
import { HowItWorks } from "@/components/HowItWorks";

const ROOT = resolve(__dirname, "../../..");
const esc = (s: string) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

describe("the Terms state what is sold today, every figure from config", () => {
  const f = termsFacts();
  const terms = legalText(legalBodyFromTsx(readFileSync(resolve(ROOT, "src/pages/Terms.tsx"), "utf8"), { locale: EN, vars: { ...f }, esc }));

  it("each fact is the config's value", () => {
    expect(f.fullAnalysisPrice).toBe(`$${PRODUCTS.fullAnalysis.priceUsd.toFixed(2)} USD`);
    expect(f.proPrice).toBe(`$${SUBSCRIPTIONS.pro.priceUsd.toFixed(2)} USD`);
    expect(f.freeScansPerDay).toBe(String(FREE_SCANS_PER_DAY));
    expect(f.signedInScansPerDay).toBe(String(SIGNED_IN_SCANS_PER_DAY));
    expect(f.writingPerDay).toBe(String(WRITING_ALLOWANCE.freePerToolPerDay));
    expect(f.proPackagesPerDay).toBe(String(WRITING_ALLOWANCE.proPackagesPerDay));
    expect(f.proPackagesPerMonth).toBe(String(WRITING_ALLOWANCE.proPackagesPerMonth));
    expect(f.proAnalysesPerDay).toBe(String(PRO_GRANTS_PER_DAY));
    expect(f.proAnalysesPerMonth).toBe(String(PRO_GRANTS_PER_MONTH));
    expect(f.freeReportDays).toBe(String(REPORT_CACHE_DAYS));
    expect(f.paidReportDays).toBe(String(SHARED_ANALYSIS_DAYS));
    expect(f.withdrawalDays).toBe(String(WITHDRAWAL_DAYS));
    expect(WITHDRAWAL_DAYS).toBe(EU_WITHDRAWAL_DAYS);
    expect(f.supportEmail).toBe("resumeboostersupp@gmail.com");
    expect(f.supportEmail).toBe(PRIVACY_EMAIL);
  });

  it("the converted Terms print every fact, and no longer the per-analysis price", () => {
    for (const [k, v] of Object.entries(f)) expect(terms, k).toContain(v);
    expect(terms).not.toMatch(/per analysis/);
    expect(terms).toMatch(/All sales are final/i);
    expect(terms).toMatch(/renews automatically every month/);
  });
});

describe("the seller is named with the one contact email and no address", () => {
  it("names Resume Booster, holds no invented address, and keeps the full identity gate shut", () => {
    expect(SELLER.legalName).toBe("Resume Booster");
    expect(SELLER.postalAddress).toBe("");
    expect(SELLER_CONTACT_EMAIL).toBe("resumeboostersupp@gmail.com");
    expect(sellerParty()).toEqual({ legalName: "Resume Booster", postalAddress: "" });
    expect(sellerIdentity()).toBeNull();
  });
});

describe("the scanner's counts", () => {
  it("the vendors the copy names are the vendors the report checks", () => {
    const checked = computeVendorChecks({ resumeText: "Experience\nEducation\n" }).map((v) => v.vendor);
    expect(checked).toEqual([...VENDOR_CHECK_SYSTEMS]);
  });

  it("the comparison table prints the detected-industry count, not 14", () => {
    const text = render(<MemoryRouter><ComparisonTable /></MemoryRouter>).container.textContent ?? "";
    expect(text).toContain(`Checks for ${DETECTED_INDUSTRY_COUNT} Industries`);
    expect(text).toContain("Four-Part Score");
    expect(text).not.toMatch(/\b14 Industr/i);
  });

  it("How it works says how long the report is kept, from config", () => {
    const text = render(<MemoryRouter><HowItWorks /></MemoryRouter>).container.textContent ?? "";
    expect(text).toContain(`deleted within ${REPORT_CACHE_DAYS} days`);
    expect(text).not.toMatch(/100\s?% private/i);
  });

  it("the crawlable /ats pages print the scanner's own check count and vendor list", () => {
    const bake = readFileSync(resolve(ROOT, "scripts/prerender-seo.mjs"), "utf8");
    expect(bake).toMatch(/export \{ SCAN_CHECK_COUNT \} from "\.\.\/src\/config\/scan-checks"/);
    expect(bake).toMatch(/VENDOR_CHECK_SYSTEMS \} from "\.\.\/src\/config\/score-method"/);
    expect(SCAN_CHECK_COUNT).toBeGreaterThan(10);
    const page = readFileSync(resolve(ROOT, "src/pages/AtsVendorGuide.tsx"), "utf8");
    expect(page).toMatch(/\{SCAN_CHECK_COUNT\}-point scan/);
    expect(page).toMatch(/andList\(VENDOR_CHECK_SYSTEMS, "en"\)/);
    expect(page).toMatch(/deleted within \{REPORT_CACHE_DAYS\} days/);
  });
});
