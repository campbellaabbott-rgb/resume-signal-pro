/**
 * WHO IS SELLING, FOR THE MAIL (commercial-readiness plan item 10). The two
 * strings live in _shared/seller-identity.ts, equal to src/config/seller.ts (a
 * test holds them equal). Imported by that path so a test can stand in.
 */
import { SELLER_IDENTITY } from "../_shared/seller-identity.ts";
import { CUSTOMER_REPLY_TO } from "../_shared/customer-mail.ts";

export const SELLER: { readonly legalName: string; readonly postalAddress: string } = SELLER_IDENTITY;

export type SellerIdentity = { legalName: string; postalAddress: string };

const esc = (v: string) => v.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" }[c]!));

/** The identity, or null while either half is unset. */
export function sellerIdentity(s: SellerIdentity = SELLER): SellerIdentity | null {
  const legalName = s.legalName.trim();
  const postalAddress = s.postalAddress.trim();
  return legalName && postalAddress ? { legalName, postalAddress } : null;
}

/** The sender line: the name, then the postal address or (none) the support address; "" while the name is unset. */
export function sellerFooterText(s: SellerIdentity = SELLER): string {
  const n = s.legalName.trim();
  return n ? `${n} · ${s.postalAddress.trim() || CUSTOMER_REPLY_TO}` : "";
}

/** The same line for the HTML part, escaped. */
export function sellerFooterHtml(s: SellerIdentity = SELLER): string {
  const line = sellerFooterText(s);
  return line ? `<p style="font-size:11px;color:#94a3b8;text-align:center;margin:8px 0 0">${esc(line)}</p>` : "";
}
