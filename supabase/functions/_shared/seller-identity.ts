/**
 * WHO IS SELLING: THE ONE PLACE THE SELLER'S LEGAL NAME AND POSTAL ADDRESS
 * LIVE FOR THE MAILERS.
 *
 * US anti-spam law asks for a postal address in every marketing mail, and
 * California and the EU ask who the seller is (commercial-readiness
 * 2026-10-08, item 10). Owner 2026-12-27: "Resume Booster", and no postal
 * address, so that stays EMPTY (never invented) and the footer gives the
 * support address instead. The site reads the frontend's copy; keep equal.
 *
 * Data only (no imports, no logic): a test replaces this module to fill it.
 */
export const SELLER_IDENTITY: { readonly legalName: string; readonly postalAddress: string } = {
  legalName: "Resume Booster",
  postalAddress: "",
};
