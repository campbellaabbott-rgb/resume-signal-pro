/**
 * WHO IS SELLING, AND WHEN THE LEGAL PAGES LAST CHANGED (commercial-readiness
 * plan 2026-10-08, item 10; owner decision 2026-10-08; register L1-09).
 *
 * No legal name or postal address appeared on the site, the Terms, the
 * Privacy policy or marketing mail. California wants the seller's name and a
 * street address before payment (B&P 17538(d)), US anti-spam law an address
 * in every marketing mail (15 U.S.C. 7704(a)(5)), and EU privacy law the
 * controller named. OWNER DECISION 2026-12-27: the site is run by "Resume
 * Booster", reached at the support address (PRIVACY_EMAIL), and has NO postal
 * address to publish, so postalAddress stays EMPTY. Set here AND in
 * supabase/functions/_shared/seller-identity.ts (a test holds the two equal).
 * Never put an invented address or a placeholder here: where an address
 * would print, nothing prints (sellerParty). The mail footer therefore names
 * the seller and the contact address but NO postal address, so it does not
 * meet 15 U.S.C. 7704(a)(5) or B&P 17538(d) as they read; that is the
 * owner's open decision (copy-audit review M2), and no copy may call the
 * footer compliant.
 *
 * Once set, they show in the footer, on /terms and /privacy, beside every buy
 * and sign-up button (PurchaseTerms), in the bake's crawlable footer and legal
 * pages, and in the footer of the marketing mails (the saved-search digest,
 * the market pulse, the fix-plan drip, the agent digest).
 *
 * (Wave 3: the payments-account and seo-content groups each added this file;
 * the integration keeps one.)
 */
import { TERMS_VERSION } from "./terms";
import { PRIVACY_EMAIL } from "../lib/resume-retention";

export const SELLER: { readonly legalName: string; readonly postalAddress: string } = {
  /** The legal name: a person's for a sole proprietor, or the company's. */
  legalName: "Resume Booster",
  /** One line: street (or a registered private mailbox), city, region, postcode, country. */
  postalAddress: "",
};

/**
 * The name the site trades under, the same in every language: a brand is not
 * translated. The en-GB locale called it "CV Booster" in the comparison
 * headings, a name no receipt, notice or legal page carries (plan CP-G). This
 * is the trading name only; the legal name above stays the owner's to give.
 */
export const TRADING_NAME = "Resume Booster";

export type SellerIdentity = { legalName: string; postalAddress: string };

/**
 * The FULL identity (name and postal address), or null while either half is
 * unset. What a gate that needs an address reads (the marketing-mail gates in
 * src/lib/home/sale-gates.ts): a name alone does not satisfy it.
 */
export function sellerIdentity(s: SellerIdentity = SELLER): SellerIdentity | null {
  const legalName = String(s?.legalName ?? "").trim();
  const postalAddress = String(s?.postalAddress ?? "").trim();
  return legalName && postalAddress ? { legalName, postalAddress } : null;
}

/** The address a party line gives when there is no postal address to print. */
export const SELLER_CONTACT_EMAIL: string = PRIVACY_EMAIL;

/**
 * Who the site is run by, as the legal lines print it (owner 2026-12-27): the
 * name once it is set, with the postal address when there is one and "" when
 * there is none (the line then gives SELLER_CONTACT_EMAIL, never a
 * placeholder). Null while the name is unset.
 */
export function sellerParty(s: SellerIdentity = SELLER): SellerIdentity | null {
  const legalName = String(s?.legalName ?? "").trim();
  const postalAddress = String(s?.postalAddress ?? "").trim();
  return legalName ? { legalName, postalAddress } : null;
}

/**
 * The day each legal page's text last changed, as a literal. Both pages
 * printed `new Date()`, so "Last updated" was always today (L1-09). The Terms
 * date IS the Terms version every "By continuing you agree" line records
 * (src/config/terms.ts), so it is read from there, never typed twice. Bump the
 * date in the same commit that changes the page's words.
 */
export const TERMS_LAST_UPDATED: string = TERMS_VERSION;
// The one deploy from land/all publishes the Privacy page's AI table, whose
// search row names the day the connector log changes (mcp-privacy.ts), so this
// is that deploy's day too: set at the merge into main, and the ledger refuses
// a deploy message otherwise (docs/deploy-ledger.json datedAtDeploy). Audit-rest's
// publish moves it again: the page stops naming Google Fonts as a processor.
export const PRIVACY_LAST_UPDATED = "2026-12-30";
