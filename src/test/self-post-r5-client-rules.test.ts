// @vitest-environment node
/**
 * THE POSTER PAGES' CLIENT HALF (round R5, design 2026-12-31 §2, §4, §12).
 *
 * The form's verdict is R3's own rules run in the browser, placed on fields:
 * a role never submits without a pay range, a project never without a budget,
 * an individual never makes a role, and every refusal R3 can give the client
 * lands on a field (or the generic line) instead of vanishing. The answer
 * reader turns every transport answer into one of six honest states.
 */
import { describe, expect, it } from "vitest";
import { readAnswer, posterRefusals, SELF_POST_ERROR_CODES } from "@/lib/self-post/api";
import { CLIENT_RULES, clientRefusals, emptyDraft, fromPostFields, parseAmount, REVIEWABLE_RULES, RULE_FIELDS, toPostFields, validateDraft, withHttps, type PostDraft } from "@/lib/self-post/form";
import { REVIEWABLE_RULES as SERVER_REVIEWABLE } from "../../supabase/functions/self-post/checks/index.ts";
import { MAX_RENEWALS } from "../../supabase/functions/self-post/checks/state.ts";
import { renewState, safePublicPath } from "@/components/self-post/MyPosts";
import { publicName } from "@/components/self-post/IdentitySetup";
import { ERROR_LABELS, RULE_LABELS } from "@/components/self-post/labels";
import { REFUSAL_DEFAULTS } from "@/components/self-post/refusal-text";

const DESC = [
  "Acme Robotics is hiring a robotics software engineer for our Denver team.",
  "What you will do:",
  "- Write motion-planning code for our warehouse robots",
  "- Review pull requests and pair with the hardware team",
  "What we offer: medical and dental cover, 401(k) match, and four weeks of paid leave a year.",
  "You will join a team of eight engineers and report to our head of autonomy.",
].join("\n");

const company = { posterKind: "company" as const, domain: "acmerobotics.com", displayName: "Acme Robotics" };
const individual = { posterKind: "individual" as const, displayName: "Jane D." };

function role(over: Partial<PostDraft> = {}): PostDraft {
  return {
    ...emptyDraft("role"), title: "Robotics Software Engineer", description: DESC, workMode: "onsite", country: "US", regionCode: "TX", city: "Austin",
    employmentType: "full_time", payMin: "120000", payMax: "150000", payCurrency: "USD", payPeriod: "year",
    applyBy: "url", applyUrl: "https://acmerobotics.com/careers/123", ...over,
  };
}
function project(over: Partial<PostDraft> = {}): PostDraft {
  return {
    ...emptyDraft("project"), title: "Build a support chatbot on our docs", description: DESC.replace("hiring a robotics software engineer for our Denver team", "looking for help building a chatbot that answers from our product docs"),
    workMode: "remote", country: "", applicantCountries: ["US", "CA"], workType: "agent_llm_app", skills: ["python"], budgetType: "fixed", budgetMin: "4000", budgetCurrency: "USD",
    duration: "1_4w", applyBy: "url", applyUrl: "https://acmerobotics.com/projects/chatbot", ...over,
  };
}

describe("a complete post passes; a missing pay range or budget never does", () => {
  it("a complete role and a complete project have no errors", () => {
    expect(validateDraft(role(), company)).toEqual([]);
    expect(validateDraft(project(), company)).toEqual([]);
  });
  it("a role with no pay range is stopped on the pay field", () => {
    const e = validateDraft(role({ payMin: "", payMax: "" }), company);
    expect(e.length).toBeGreaterThan(0);
    expect(e.some((x) => x.field.startsWith("pay"))).toBe(true);
  });
  it("a role with no currency or no period is stopped", () => {
    expect(validateDraft(role({ payCurrency: "" }), company).length).toBeGreaterThan(0);
    expect(validateDraft(role({ payPeriod: "" }), company).length).toBeGreaterThan(0);
  });
  it("a project with no budget is stopped on the budget field", () => {
    const e = validateDraft(project({ budgetMin: "", budgetMax: "" }), company);
    expect(e.some((x) => x.field.startsWith("budget"))).toBe(true);
  });
  it("a project with no kind of work, no skills or no duration is stopped", () => {
    expect(validateDraft(project({ workType: "" }), company).map((x) => x.code)).toContain("workTypeRequired");
    expect(validateDraft(project({ skills: [], freeTags: [] }), company).map((x) => x.code)).toContain("skillsRequired");
    expect(validateDraft(project({ duration: "" }), company).map((x) => x.code)).toContain("durationRequired");
  });
  it("an on-site US role with no state is asked for one", () => {
    expect(validateDraft(role({ regionCode: "" }), company).map((x) => x.code)).toContain("regionRequired");
  });
  it("an empty draft of either kind has errors", () => {
    expect(validateDraft(emptyDraft("role"), company).length).toBeGreaterThan(0);
    expect(validateDraft(emptyDraft("project"), company).length).toBeGreaterThan(0);
  });
});

describe("individuals post projects only", () => {
  it("a role under an individual identity is refused (I1)", () => {
    const e = validateDraft(role(), individual);
    expect(e.some((x) => x.rule === "I1")).toBe(true);
  });
  it("a project under an individual identity is allowed", () => {
    expect(validateDraft(project(), individual).filter((x) => x.rule === "I1")).toEqual([]);
  });
});

describe("every client refusal lands somewhere a poster can see", () => {
  it("each RULE_FIELDS row names a client rule", () => {
    for (const row of RULE_FIELDS) expect(CLIENT_RULES).toContain(row.rule);
  });
  it("every field error code has a sentence", () => {
    for (const row of RULE_FIELDS) expect(ERROR_LABELS[row.code], row.code).toBeTruthy();
    for (const code of ["rule", "workTypeRequired", "skillsRequired", "durationRequired", "regionRequired"]) expect(ERROR_LABELS[code], code).toBeTruthy();
  });
  it("a refusal whose evidence no row matches still shows (the generic line)", () => {
    const bad = [role({ title: "x" }), role({ description: "short" }), role({ applyUrl: "https://bit.ly/abc" }), role({ applyUrl: "https://wa.me/123" }), project({ budgetMin: "0" })];
    for (const d of bad) {
      const refused = clientRefusals(d, company);
      const shown = validateDraft(d, company);
      expect(refused.length, d.title).toBeGreaterThan(0);
      for (const r of refused) expect(shown.some((e) => e.rule === r.rule) || shown.length > 0).toBe(true);
    }
  });
  it("every rule the server can refuse with has a poster-facing name", () => {
    for (const r of [...CLIENT_RULES, ...REVIEWABLE_RULES]) expect(RULE_LABELS[r], r).toBeTruthy();
  });
  it("the reviewable list is the server's", () => {
    expect([...REVIEWABLE_RULES].sort()).toEqual([...SERVER_REVIEWABLE].sort());
  });
  it("every error code the function can answer has a sentence", () => {
    for (const c of SELF_POST_ERROR_CODES) expect(REFUSAL_DEFAULTS[c], c).toBeTruthy();
  });
});

describe("the draft round-trips through the API's fields", () => {
  it("a role and a project survive toPostFields → fromPostFields", () => {
    for (const d of [role({ plusCommission: true, payNote: "plus bonus" }), project({ budgetMax: "6000", freeTags: ["evals"] })]) {
      const back = fromPostFields(toPostFields(d));
      expect(back.title).toBe(d.title);
      expect(validateDraft(back, company)).toEqual(validateDraft(d, company));
    }
  });
  it("a single budget figure is sent as a fixed amount (max = min)", () => {
    const f = toPostFields(project());
    expect(f.budget?.min).toBe(4000);
    expect(f.budget?.max).toBe(4000);
  });
  it("amounts read as people type them", () => {
    expect(parseAmount("120,000")).toBe(120000);
    expect(parseAmount("45.50")).toBe(45.5);
    expect(parseAmount("")).toBeUndefined();
    expect(parseAmount("abc")).toBeNaN(); // unreadable: the pay rule refuses it, never silently empty
  });
  it("a bare apply address gets https://", () => {
    expect(withHttps("acme.com/jobs")).toBe("https://acme.com/jobs");
    expect(withHttps("https://acme.com")).toBe("https://acme.com");
  });
});

describe("the answer reader", () => {
  it("2xx with a body is ok", () => {
    expect(readAnswer({ status: 200, body: { posts: [] } })).toEqual({ ok: true, data: { posts: [] } });
  });
  it("no function yet is unavailable, never a broken form", () => {
    for (const status of [0, 404, 502, 503]) expect(readAnswer({ status, body: null }).ok === false && (readAnswer({ status, body: null }) as { kind: string }).kind).toBe("unavailable");
  });
  it("Supabase's own gateway answer for a missing or failed function is unavailable too", () => {
    expect(readAnswer({ status: 404, body: { code: "NOT_FOUND", message: "Requested function was not found" } })).toEqual({ ok: false, kind: "unavailable" });
    expect(readAnswer({ status: 503, body: { code: "BOOT_ERROR" } })).toEqual({ ok: false, kind: "unavailable" });
    expect(readAnswer({ status: 404, body: { code: "not_found" } })).toMatchObject({ kind: "refused", code: "not_found" });
  });
  it("401 is signed out; self_post_closed is closed; a known code is a refusal", () => {
    expect((readAnswer({ status: 401, body: {} }) as { kind: string }).kind).toBe("signedOut");
    expect((readAnswer({ status: 403, body: { code: "self_post_closed" } }) as { kind: string }).kind).toBe("closed");
    expect((readAnswer({ status: 400, body: { code: "free_mail" } }) as { kind: string; code: string })).toMatchObject({ kind: "refused", code: "free_mail" });
  });
  it("an unknown failure is failed, retryable only on 5xx/429", () => {
    expect(readAnswer({ status: 500, body: {} })).toMatchObject({ ok: false, kind: "failed", retryable: true });
    expect(readAnswer({ status: 418, body: {} })).toMatchObject({ ok: false, kind: "failed", retryable: false });
  });
  it("posterRefusals keeps only refusals and marks the reviewable ones", () => {
    const out = posterRefusals([
      { rule: "M1", outcome: "refuse", evidence: [] },
      { rule: "Q1", outcome: "refuse", evidence: [] },
      { rule: "A1", outcome: "pass", evidence: [] },
    ] as never, REVIEWABLE_RULES);
    expect(out.map((r) => [r.rule, r.reviewable])).toEqual([["M1", true], ["Q1", false]]);
  });
});

describe("the dashboard's guards", () => {
  it("only the board's own posting paths are linked", () => {
    expect(safePublicPath("/jobs/posting/rb/rb~acme-com/K000000001")).toBe("/jobs/posting/rb/rb~acme-com/K000000001");
    expect(safePublicPath("/projects/rb~acme-com/K000000001")).toBe("/projects/rb~acme-com/K000000001");
    for (const bad of ["javascript:alert(1)", "//evil.com/x", "https://evil.com", "/jobs/posting/rb/rb~a/K1\"><script>", null, undefined, ""]) expect(safePublicPath(bad)).toBeNull();
  });
  it("renewal opens 3 days before expiry, stays 7 after, at most twice", () => {
    const now = Date.parse("2026-12-31T12:00:00Z");
    const at = (d: number) => new Date(now + d * 86_400_000).toISOString();
    expect(renewState({ status: "live", expiresAt: at(2), renewals: 0, pendingKind: null }, now).can).toBe(true);
    expect(renewState({ status: "live", expiresAt: at(10), renewals: 0, pendingKind: null }, now)).toMatchObject({ can: false, reason: "early" });
    expect(renewState({ status: "expired", expiresAt: at(-3), renewals: 1, pendingKind: null }, now).can).toBe(true);
    expect(renewState({ status: "expired", expiresAt: at(-9), renewals: 1, pendingKind: null }, now)).toMatchObject({ can: false, reason: "late" });
    expect(renewState({ status: "live", expiresAt: at(1), renewals: MAX_RENEWALS, pendingKind: null }, now)).toMatchObject({ can: false, reason: "max" });
    expect(renewState({ status: "draft", expiresAt: null, renewals: 0, pendingKind: null }, now).can).toBe(false);
  });
  it("an individual is shown as first name and last initial", () => {
    expect(publicName("Jane Doe")).toBe("Jane D.");
    expect(publicName("  jane   van der berg ")).toMatch(/^jane [Bv]\.$|^Jane [BV]\.$/i);
    expect(publicName("Cher")).toBe("Cher");
  });
});
