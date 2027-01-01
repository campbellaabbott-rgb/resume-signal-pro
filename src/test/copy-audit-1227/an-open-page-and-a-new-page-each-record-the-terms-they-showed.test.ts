/**
 * A PAGE STILL OPEN ON THE OLD TERMS RECORDS THE OLD TERMS (copy-audit review
 * H1, 2026-12-27).
 *
 * TERMS_VERSION moved from 2026-07-10 to 2026-12-31 (the copy audit's Terms, dated the day it is deployed; 2026-12-27 to 2026-12-30 were never served). termsVersionOf() used to
 * accept only the current version, so a buyer whose tab was opened before the
 * deploy (and sends "2026-07-10") would be recorded as shown no Terms at all,
 * and a new page sent to a checkout not yet redeployed would be recorded as
 * nothing too. Every version a live page may send is in KNOWN_TERMS_VERSIONS,
 * and the checkout records exactly the one the buyer sent; anything else is
 * recorded as not shown (null), never refused.
 */
import { describe, expect, it } from "vitest";
import { KNOWN_TERMS_VERSIONS, TERMS_VERSION, policyMetadata, termsVersionOf } from "../../../supabase/functions/_shared/checkout-policy";
import { TERMS_VERSION as PAGE_TERMS_VERSION } from "@/config/terms";

describe("termsVersionOf records the version the buyer was shown", () => {
  it("knows the previous live version and the current one, and the page sends the current one", () => {
    expect(KNOWN_TERMS_VERSIONS).toEqual(["2026-07-10", "2026-12-31"]);
    expect(TERMS_VERSION).toBe("2026-12-31");
    expect(PAGE_TERMS_VERSION).toBe(TERMS_VERSION);
  });

  it("an old open page records the old version, a new page the new one", () => {
    expect(termsVersionOf({ termsVersion: "2026-07-10" })).toBe("2026-07-10");
    expect(termsVersionOf({ termsVersion: "2026-12-31" })).toBe("2026-12-31");
    expect(policyMetadata({ termsVersion: "2026-07-10" }).terms_version).toBe("2026-07-10");
    expect(policyMetadata({ termsVersion: "2026-12-31" }).terms_version).toBe("2026-12-31");
  });

  it("anything else is recorded as not shown", () => {
    for (const v of ["1999-01-01", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "", " 2026-12-31", "2026-07-10 ", 20261228, null, undefined, ["2026-12-29"], { v: "2026-12-29" }]) {
      expect(termsVersionOf({ termsVersion: v }), JSON.stringify(v)).toBeNull();
    }
    expect(termsVersionOf(null)).toBeNull();
    expect(termsVersionOf("2026-12-31")).toBeNull();
    expect(policyMetadata({ termsVersion: "1999-01-01" })).not.toHaveProperty("terms_version");
  });
});
