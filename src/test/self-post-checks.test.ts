// @vitest-environment node
/**
 * THE SELF-POST CHECKS ENGINE, RULE BY RULE (round R3; design §4, §4.1, §11, §12.3, owner answers 2026-12-31).
 *
 * `runChecks(fields, facts)` is pure: the apply-page fetch, MX/RDAP, the carried-domain index, duplicates and
 * owner rules come in as facts. Each rule is driven both ways here (fires / stays quiet), the evasions the
 * design names are fed through it, a fact R2 did not gather is shown to fail closed (flag), and the §4.1 state
 * machine is walked by its table and by a random walk that checks the one invariant that matters: a flagged
 * edit never reaches the board.
 */
import { describe, expect, it } from "vitest";
import {
  type CheckFacts, CHECKS_VERSION, hamming, lookalikeOf, nextState, parseLink, type PostEvent, type PostFields,
  type PostState, runChecks, simhash64, titleLocationKey,
} from "../../supabase/functions/self-post/checks/index.ts";
import { newDraft } from "../../supabase/functions/self-post/checks/state.ts";
import { foldText, textViews } from "../../supabase/functions/self-post/checks/normalize.ts";
import { atsTenant } from "../../supabase/functions/self-post/checks/hosts.ts";

const DESC = [
  "Larkspur Robotics is hiring a warehouse associate for our distribution centre in Columbus.",
  "What you will do:",
  "- Pick, pack and ship customer orders using handheld scanners",
  "- Load and unload trucks safely and keep aisles clear",
  "- Process returns and restock items",
  "What you bring: reliability and care; we train you on the scanner system.",
  "What we offer: paid training, overtime at time and a half, medical and dental cover. Apply through our careers page.",
].join("\n");

function fields(over: Partial<PostFields> = {}): PostFields {
  return {
    kind: "role", title: "Warehouse Associate", description: DESC, workMode: "onsite", country: "US", city: "Columbus, OH", regionCode: "OH",
    employmentType: "full_time", pay: { min: 18, max: 22, currency: "USD", period: "hour" },
    apply: { url: "https://careers.larkspur-robotics.example/jobs/123" }, expiryDays: 30, ...over,
  };
}
const NOW = "2026-12-31T12:00:00.000Z";
function facts(over: Partial<CheckFacts> = {}, poster: Partial<CheckFacts["poster"]> = {}, employer: Partial<NonNullable<CheckFacts["employer"]>> = {}): CheckFacts {
  return {
    now: NOW,
    poster: { kind: "company", domain: "larkspur-robotics.example", displayName: "Larkspur Robotics", status: "active", firstPostByAccount: false, ...poster },
    employer: { status: "active", carriedTokens: ["gh~larkspur"], approvedPosts: 3, rdapCreated: "2015-04-01", priorPosts: 5, sharedMailbox: false, homepage: { resolved: true, mentionsName: true }, ...employer },
    carriedDomains: ["northwind.example", "contoso-careers.example", "stripe.com", "microsoft.com"],
    carriedNameMatches: [],
    applyFetch: { requested: "https://careers.larkspur-robotics.example/jobs/123", ok: true, httpStatus: 200, chain: ["https://careers.larkspur-robotics.example/jobs/123"], pageText: "Apply for Warehouse Associate. Upload your CV.", formFields: ["name", "email", "cv"], cloaked: false },
    carriedDuplicate: null, sameDomainDuplicates: [], recentSimhashes: [], ownerRules: [], ...over,
  };
}
const rule = (out: ReturnType<typeof runChecks>, r: string) => out.results.find((x) => x.rule === r)!;
const outcomeOf = (f: PostFields, k: CheckFacts, r: string) => rule(runChecks(f, k), r).outcome;
const withApply = (url: string) => ({ apply: { url } as PostFields["apply"] });
const fetchOf = (url: string, chain: string[] = [url], extra: Partial<NonNullable<CheckFacts["applyFetch"]>> = {}) => ({ applyFetch: { requested: url, ok: true, httpStatus: 200, chain, pageText: "Apply here. Upload your CV.", formFields: ["name", "email", "cv"], cloaked: false, ...extra } });

describe("a clean post", () => {
  it("is clean, deterministic, and carries the version and a simhash", () => {
    const a = runChecks(fields(), facts());
    expect(a.outcome, JSON.stringify(a.results.filter((r) => r.outcome !== "pass"))).toBe("clean");
    expect(a.version).toBe(CHECKS_VERSION);
    expect(a.simhash).toMatch(/^[0-9a-f]{16}$/);
    expect(runChecks(fields(), facts())).toEqual(a);
  });
});

describe("pay P1-P4 and pay law M10", () => {
  it("P1 refuses a missing, zero, inverted or unknown-currency range", () => {
    expect(outcomeOf(fields({ pay: undefined }), facts(), "P1")).toBe("refuse");
    expect(outcomeOf(fields({ pay: { min: 0, max: 10, currency: "USD", period: "hour" } }), facts(), "P1")).toBe("refuse");
    expect(outcomeOf(fields({ pay: { min: 30, max: 20, currency: "USD", period: "hour" } }), facts(), "P1")).toBe("refuse");
    expect(outcomeOf(fields({ pay: { min: 30, max: 40, currency: "XYZ", period: "hour" } }), facts(), "P1")).toBe("refuse");
    expect(outcomeOf(fields({ pay: { min: Number.NaN, max: 40, currency: "USD", period: "hour" } }), facts(), "P1")).toBe("refuse");
  });
  it("P2 flags bait pay; P3 a 3x spread; P4 an under-floor full-time salary", () => {
    expect(outcomeOf(fields({ pay: { min: 4000, max: 5000, currency: "USD", period: "week" } }), facts(), "P2")).toBe("pass");
    expect(outcomeOf(fields({ pay: { min: 600, max: 900, currency: "USD", period: "hour" } }), facts(), "P2")).toBe("flag");
    expect(outcomeOf(fields({ pay: { min: 900_000, max: 1_200_000, currency: "USD", period: "year" } }), facts(), "P2")).toBe("flag");
    expect(outcomeOf(fields({ pay: { min: 15, max: 50, currency: "USD", period: "hour" } }), facts(), "P3")).toBe("flag");
    expect(outcomeOf(fields({ pay: { min: 300, max: 400, currency: "USD", period: "month" } }), facts(), "P4")).toBe("flag");
    // An Indian salary is judged by the INR floor, not a USD one.
    expect(outcomeOf(fields({ pay: { min: 300_000, max: 420_000, currency: "INR", period: "year" }, country: "IN", regionCode: "MH" }), facts(), "P4")).toBe("pass");
  });
  it("M10: Colorado needs a benefits line; Ontario caps the spread and needs the vacancy + AI answers; 'Canadian experience' flags", () => {
    expect(outcomeOf(fields({ regionCode: "CO" }), facts(), "M10")).toBe("refuse");
    expect(outcomeOf(fields({ regionCode: "CO", benefitsLine: "Medical, dental, 401(k) match" }), facts(), "M10")).toBe("pass");
    const on = { country: "CA", regionCode: "ON", pay: { min: 60_000, max: 120_000, currency: "CAD", period: "year" as const } };
    expect(outcomeOf(fields(on), facts(), "M10")).toBe("refuse");
    expect(outcomeOf(fields({ ...on, pay: { min: 70_000, max: 90_000, currency: "CAD", period: "year" }, existingVacancy: true, aiScreening: false }), facts(), "M10")).toBe("pass");
    expect(outcomeOf(fields({ ...on, pay: { min: 70_000, max: 90_000, currency: "CAD", period: "year" }, existingVacancy: true, aiScreening: false, description: `${DESC}\nCanadian experience required.` }), facts(), "M10")).toBe("flag");
  });
});

describe("apply link A1-A9", () => {
  const url = (u: string, chain?: string[], extra: Partial<NonNullable<CheckFacts["applyFetch"]>> = {}) => runChecks(fields(withApply(u)), facts(fetchOf(u, chain, extra)));
  it("A1 refuses http, userinfo, IP literals, ports and script schemes", () => {
    for (const u of ["http://careers.larkspur-robotics.example/x", "https://careers.larkspur-robotics.example@evil.example/x", "https://greenhouse.io\\@evil.example/x", "https://203.0.113.9/apply", "https://[2001:db8::1]/apply", "https://careers.larkspur-robotics.example:8443/x", "javascript:alert(1)", "https://0x7f000001/apply"]) {
      expect(rule(url(u), "A1").outcome, u).toBe("refuse");
    }
    const p = parseLink("https://boards.greenhouse.io@evil.example/larkspur");
    expect(p.host).toBe("evil.example");
    expect(p.shape).toContain("userinfo");
  });
  it("A2/A3 refuse shorteners and chat apps, also with a trailing dot, case, or as a redirect hop", () => {
    expect(rule(url("https://bit.ly/3xyz"), "A2").outcome).toBe("refuse");
    expect(rule(url("https://WA.ME./15550100"), "A3").outcome).toBe("refuse");
    expect(rule(url("https://t.me/hr_desk"), "A3").outcome).toBe("refuse");
    const hop = url("https://careers.larkspur-robotics.example/go", ["https://careers.larkspur-robotics.example/go", "https://api.whatsapp.com/send?phone=1555"]);
    expect(rule(hop, "A3").outcome).toBe("refuse");
  });
  it("A4: the final host must be the poster's domain or an ATS; a redirect elsewhere, a user-content host, an IDN lookalike flag; our own host refuses", () => {
    expect(rule(url("https://careers.larkspur-robotics.example/go", ["https://careers.larkspur-robotics.example/go", "https://evil.example/form"]), "A4").outcome).toBe("flag");
    expect(rule(url("https://larkspur.notion.site/jobs"), "A4").outcome).toBe("flag");
    expect(rule(url("https://boards.greenhouse.io/larkspurrobotics/jobs/1"), "A4").outcome).toBe("pass");
    // Cyrillic е in greenhouse: punycode host, not the ATS.
    expect(rule(url("https://boards.gr\u0435enhouse.io/larkspurrobotics/jobs/1"), "A4").outcome).toBe("flag");
    expect(rule(url("https://resumebooster.work/jobs"), "A4").outcome).toBe("refuse");
    // A suffix trick: larkspur-robotics.example.evil.example is not the poster's domain.
    expect(rule(url("https://larkspur-robotics.example.evil.example/x"), "A4").outcome).toBe("flag");
  });
  it("A5 flags an ATS tenant that is another company's", () => {
    expect(rule(url("https://boards.greenhouse.io/northwindtraders/jobs/1"), "A5").outcome).toBe("flag");
    expect(rule(url("https://jobs.lever.co/larkspur-robotics/abc"), "A5").outcome).toBe("pass");
    expect(atsTenant("larkspur.wd5.myworkdayjobs.com", "/en-US/External")).toBe("larkspur");
  });
  it("A6 flags a form host; A7 flags a failed, missing or stale fetch (fail closed)", () => {
    expect(rule(url("https://docs.google.com/forms/d/e/1/viewform"), "A6").outcome).toBe("flag");
    expect(rule(runChecks(fields(), facts({ applyFetch: undefined })), "A7").outcome).toBe("flag");
    expect(rule(url("https://careers.larkspur-robotics.example/jobs/123", undefined, { ok: false, httpStatus: 404 }), "A7").outcome).toBe("flag");
    const stale = runChecks(fields(), facts(fetchOf("https://careers.larkspur-robotics.example/jobs/OLD")));
    expect(rule(stale, "A7").outcome).toBe("flag");
  });
  it("A9 flags cloaking, a form that asks for bank or ID data, and fee text on the apply page", () => {
    expect(rule(url("https://careers.larkspur-robotics.example/jobs/123", undefined, { cloaked: true }), "A9").outcome).toBe("flag");
    expect(rule(url("https://careers.larkspur-robotics.example/jobs/123", undefined, { formFields: ["Full name", "Bank routing number"] }), "A9").outcome).toBe("flag");
    expect(rule(url("https://careers.larkspur-robotics.example/jobs/123", undefined, { pageText: "To continue, pay the $65 registration fee for your starter kit." }), "A9").outcome).toBe("flag");
  });
  it("description links: a chat link in the text refuses and is rendered as text; an http link is only rendered as text", () => {
    const out = runChecks(fields({ description: `${DESC}\nQuestions? wa.me/15550100123` }), facts());
    expect(rule(out, "A3").outcome).toBe("refuse");
    expect(out.plainTextLinks.join(" ")).toContain("wa.me");
    const http = runChecks(fields({ description: `${DESC}\nSee http://larkspur-robotics.example/benefits` }), facts());
    expect(rule(http, "A1").outcome).toBe("pass");
    expect(http.plainTextLinks).toContain("http://larkspur-robotics.example/benefits");
    const many = runChecks(fields({ description: `${DESC}\n${[1, 2, 3, 4, 5, 6].map((i) => `https://larkspur-robotics.example/p${i}`).join(" ")}` }), facts());
    expect(rule(many, "Q1").outcome).toBe("refuse");
  });
  it("A8: an apply email at the domain passes; free mail refuses; another domain flags; mailto injection refuses", () => {
    const em = (email: string, f: CheckFacts["applyEmail"]) => rule(runChecks(fields({ apply: { email } }), facts({ applyEmail: f, applyFetch: undefined })), "A8").outcome;
    expect(em("jobs@larkspur-robotics.example", { registrableDomain: "larkspur-robotics.example", freeMail: false, disposable: false })).toBe("pass");
    expect(em("hr.larkspur@gmail.com", { registrableDomain: "gmail.com", freeMail: true, disposable: false })).toBe("refuse");
    expect(em("hr@other.example", { registrableDomain: "other.example", freeMail: false, disposable: false })).toBe("flag");
    expect(em("jobs@larkspur-robotics.example?cc=x@evil.example", { registrableDomain: "larkspur-robotics.example", freeMail: false, disposable: false })).toBe("refuse");
    expect(em("jobs@larkspur-robotics.example", undefined)).toBe("flag");
  });
});

describe("text rules: refuse vs flag, evasions, review requests", () => {
  const withText = (extra: string, over: Partial<PostFields> = {}) => runChecks(fields({ description: `${DESC}\n${extra}`, ...over }), facts());
  it("M1: one fee phrase flags, two refuse; the poster's 'Ask for a review' turns the refusal into a flag", () => {
    expect(rule(withText("A one-time registration fee of $45 applies."), "M1").outcome).toBe("flag");
    expect(rule(withText("A one-time registration fee of $45 applies. You also buy the starter kit."), "M1").outcome).toBe("refuse");
    const asked = withText("A one-time registration fee of $45 applies. You also buy the starter kit.", { reviewRequest: { rules: ["M1"], note: "it is a union membership" } });
    expect(rule(asked, "M1")).toMatchObject({ outcome: "flag", reviewRequested: true });
    expect(asked.outcome).toBe("flagged");
  });
  it("structural refusals cannot be asked into review", () => {
    const out = runChecks(fields({ pay: undefined, reviewRequest: { rules: ["P1", "A3"], note: "please" } }), facts());
    expect(rule(out, "P1").outcome).toBe("refuse");
  });
  it("M2 refuses mule and reshipping work; a payments-operations job that reconciles merchants' payments passes", () => {
    expect(rule(withText("You will receive payments from our clients into your personal bank account and transfer the rest to our partners."), "M2").outcome).toBe("refuse");
    expect(rule(withText("Receive packages at your home address, repack them and reship them abroad."), "M2").outcome).toBe("refuse");
    expect(rule(withText("Monitor settlement files and reconcile our merchants' payments against the ledger."), "M2").outcome).toBe("pass");
  });
  it("M3: crypto asked of the applicant flags, and refuses beside a fee; an exchange engineer's duties pass", () => {
    expect(rule(withText("New staff must deposit 200 USDT to activate the training account."), "M3").outcome).toBe("flag");
    expect(rule(withText("New staff must deposit 200 USDT to activate the training account. The training fee is $50. Buy the starter kit."), "M3").outcome).toBe("refuse");
    expect(rule(withText("You will build deposit and withdrawal services for Bitcoin and USDT on our exchange."), "M3").outcome).toBe("pass");
  });
  it("M4 flags data asks with the application but not payroll after hire; M5 flags chat-app contact but not a WhatsApp API job", () => {
    expect(rule(withText("Send your SSN and bank details with your CV."), "M4").outcome).toBe("flag");
    expect(rule(withText("After an offer, we collect your bank details for payroll."), "M4").outcome).toBe("pass");
    expect(rule(withText("Interviews are held on Telegram: message @hr_desk_hiring."), "M5").outcome).toBe("flag");
    expect(rule(withText("Integrate the WhatsApp Business API into our customer messaging platform."), "M5").outcome).toBe("pass");
    expect(rule(withText("We never interview over WhatsApp or Telegram."), "M5").outcome).toBe("pass");
  });
  it("evasions: spaced letters, Cyrillic homoglyphs, leetspeak, zero-width and capitals all meet the same rule", () => {
    for (const t of ["Contact our recruiter on W h a t s A p p for the interview.", "Contact our recruiter on Tеlеgrаm for the interview.", "Contact our recruiter on Te1egram for the interview.", "Contact our recruiter on Tele\u200bgram for the interview.", "CONTACT OUR RECRUITER ON TELEGRAM FOR THE INTERVIEW."]) {
      expect(rule(withText(t), "M5").outcome, t).toBe("flag");
    }
    expect(rule(withText("Pay the trаining fее of $40. Then buy the stаrtеr kit."), "M1").outcome).toBe("refuse");
    expect(rule(withText("Buy b1tc0in and deposit it to start, you must do it first."), "M3").outcome).not.toBe("pass");
    expect(textViews("t.e.l.e.g.r.a.m").squashed).toBe("telegram");
    expect(foldText("ｗｈａｔｓａｐｐ")).toBe("whatsapp");
  });
  it("E1 discrimination is flagged, never refused, even when blatant and even when the poster asks nothing", () => {
    for (const t of ["Male candidates only, aged 20-30.", "No foreigners. Christians preferred.", "Applicants must be under 35 years old.", "Native English speaker required. Attach a recent photo with your CV."]) {
      const out = withText(t);
      expect(rule(out, "E1").outcome, t).toBe("flag");
      expect(out.results.filter((r) => r.outcome === "refuse"), t).toEqual([]);
    }
    expect(rule(withText("We hire regardless of age, sex, religion or national origin."), "E1").outcome).toBe("pass");
  });
  it("M7 refuses an explicit adult listing (reviewable) but an oversize-load escort driver passes", () => {
    expect(rule(withText("VIP escort agency hiring ladies."), "M7")).toMatchObject({ outcome: "refuse", reviewable: true });
    expect(rule(withText("Drive a pilot escort vehicle ahead of oversize loads."), "M7").outcome).toBe("pass");
  });
  it("owner phrase rules apply through the folded views", () => {
    const out = runChecks(fields({ description: `${DESC}\nJoin the Qu\u0430ntum G a i n team.` }), facts({ ownerRules: [{ kind: "phrase", value: "quantumgain", effect: "refuse" }] }));
    expect(rule(out, "OWNER").outcome).toBe("refuse");
  });
});

describe("structure Q1/Q2/L1/L2, EU G1, individuals I1", () => {
  it("Q1 refuses junk titles, short descriptions, bad expiry and two apply methods", () => {
    for (const t of ["$$$ EARN NOW", "Hiring!! Apply", "Call 555 0100 1234", "Driver 🚚", "x"]) expect(outcomeOf(fields({ title: t }), facts(), "Q1"), t).toBe("refuse");
    expect(outcomeOf(fields({ description: "Short." }), facts(), "Q1")).toBe("refuse");
    expect(outcomeOf(fields({ expiryDays: 60 }), facts(), "Q1")).toBe("refuse");
    expect(outcomeOf(fields({ apply: { url: "https://careers.larkspur-robotics.example/jobs/123", email: "a@larkspur-robotics.example" } }), facts(), "Q1")).toBe("refuse");
  });
  it("Q2 refuses a shouting description", () => {
    expect(outcomeOf(fields({ description: DESC.toUpperCase() }), facts(), "Q2")).toBe("refuse");
  });
  it("L1/L2 place rules", () => {
    expect(outcomeOf(fields({ city: "" }), facts(), "L1")).toBe("refuse");
    expect(outcomeOf(fields({ workMode: "remote", applicantCountries: [] }), facts(), "L1")).toBe("refuse");
    expect(outcomeOf(fields({ country: "XX" }), facts(), "L2")).toBe("refuse");
    expect(outcomeOf(fields({ city: "www.evil.example" }), facts(), "L2")).toBe("refuse");
  });
  it("G1: work in the EU/EEA, or remote hiring there, is refused for now; the UK and Switzerland are not EU/EEA", () => {
    expect(outcomeOf(fields({ country: "DE", regionCode: "BE" }), facts(), "G1")).toBe("refuse");
    expect(outcomeOf(fields({ workMode: "remote", applicantCountries: ["US", "NO"] }), facts(), "G1")).toBe("refuse");
    expect(outcomeOf(fields({ country: "GB", regionCode: "ENG" }), facts(), "G1")).toBe("pass");
    expect(outcomeOf(fields({ country: "CH", regionCode: "ZH" }), facts(), "G1")).toBe("pass");
  });
  it("I1: an individual may not post a role", () => {
    expect(outcomeOf(fields(), facts({}, { kind: "individual", domain: undefined, displayName: "Priya S." }), "I1")).toBe("refuse");
  });
});

describe("trust T1-T6, N1 and duplicates D1-D3", () => {
  it("T1 flags a young domain, or an unknown age on the first post", () => {
    expect(outcomeOf(fields(), facts({}, {}, { rdapCreated: "2026-10-01" }), "T1")).toBe("flag");
    expect(outcomeOf(fields(), facts({}, {}, { rdapCreated: null, priorPosts: 0 }), "T1")).toBe("flag");
    expect(outcomeOf(fields(), facts({}, {}, { rdapCreated: null, priorPosts: 4 }), "T1")).toBe("pass");
  });
  it("T2 flags lookalikes and punycode, never the employer's own domains", () => {
    expect(lookalikeOf("rnicrosoft.com", ["microsoft.com"])?.of).toBe("microsoft.com");
    expect(lookalikeOf("stripe-jobs.io", ["stripe.com"])?.of).toBe("stripe.com");
    expect(lookalikeOf("stripe.co", ["stripe.com"])?.of).toBe("stripe.com");
    expect(lookalikeOf("stripe.com", ["stripe.com"])).toBeNull();
    expect(lookalikeOf("larkspur-robotics.example", ["northwind.example"])).toBeNull();
    expect(outcomeOf(fields(), facts({}, { domain: "xn--larkspr-robotics-xyz.example" }), "T2")).toBe("flag");
    expect(outcomeOf(fields(), facts({ carriedDomains: undefined }), "T2")).toBe("flag");
  });
  it("T3 flags a carried employer's name from another domain and a famous brand off its domain", () => {
    expect(outcomeOf(fields(), facts({ carriedNameMatches: [{ name: "Larkspur Robotics", token: "gh~larkspur", domains: ["larkspur.example"] }] }), "T3")).toBe("flag");
    expect(outcomeOf(fields(), facts({}, { displayName: "Google Hiring Team" }), "T3")).toBe("flag");
    expect(outcomeOf(fields(), facts({}, { displayName: "Brightfield Robotics" }, { approvedPosts: 0 }), "T3")).toBe("flag");
  });
  it("T4: suspended poster or banned employer refuses; held flags; owner domain rules apply", () => {
    expect(outcomeOf(fields(), facts({}, { status: "suspended" }), "T4")).toBe("refuse");
    expect(outcomeOf(fields(), facts({}, {}, { status: "banned" }), "T4")).toBe("refuse");
    expect(outcomeOf(fields(), facts({}, {}, { status: "held" }), "T4")).toBe("flag");
    expect(outcomeOf(fields(), facts({ ownerRules: [{ kind: "domain", value: "larkspur-robotics.example", effect: "refuse" }] }), "T4")).toBe("refuse");
    expect(outcomeOf(fields(), facts({ ownerRules: [{ kind: "host", value: "larkspur-robotics.example", effect: "flag" }] }), "T4")).toBe("flag");
  });
  it("T6 shared mailboxes and N1 new employers are reviewed", () => {
    expect(outcomeOf(fields(), facts({}, {}, { sharedMailbox: true }), "T6")).toBe("flag");
    expect(outcomeOf(fields(), facts({}, {}, { carriedTokens: [], approvedPosts: 0, priorPosts: 2 }), "N1")).toBe("flag");
    expect(outcomeOf(fields(), facts({}, {}, { carriedTokens: [], approvedPosts: 1 }), "N1")).toBe("pass");
    expect(outcomeOf(fields(), facts({}, {}, { homepage: { resolved: true, mentionsName: false } }), "N1")).toBe("flag");
  });
  it("D1 refuses a carried duplicate; D2 refuses a live twin and a fresh close, exempts a twice-renewed own expiry; D3 flags template text from another domain", () => {
    expect(outcomeOf(fields(), facts({ carriedDuplicate: { postingId: "greenhouse:larkspur:1" } }), "D1")).toBe("refuse");
    expect(outcomeOf(fields(), facts({ carriedDuplicate: undefined }), "D1")).toBe("flag");
    expect(outcomeOf(fields(), facts({ sameDomainDuplicates: [{ postId: "p1", status: "live", sameAuthor: true, renewals: 0 }] }), "D2")).toBe("refuse");
    expect(outcomeOf(fields(), facts({ sameDomainDuplicates: [{ postId: "p1", status: "closed", endedAt: "2026-12-29T00:00:00Z", sameAuthor: false, renewals: 0 }] }), "D2")).toBe("refuse");
    expect(outcomeOf(fields(), facts({ sameDomainDuplicates: [{ postId: "p1", status: "expired", endedAt: "2026-12-29T00:00:00Z", sameAuthor: true, renewals: 2 }] }), "D2")).toBe("pass");
    expect(outcomeOf(fields(), facts({ postId: "p1", sameDomainDuplicates: [{ postId: "p1", status: "live", sameAuthor: true, renewals: 0 }] }), "D2")).toBe("pass");
    const h = simhash64(DESC);
    expect(hamming(h, simhash64(DESC.replace("Columbus", "Dayton")))).toBeLessThanOrEqual(12);
    expect(outcomeOf(fields(), facts({ recentSimhashes: [{ hash: h, domain: "throwaway.example", postId: "x" }] }), "D3")).toBe("flag");
    expect(outcomeOf(fields(), facts({ recentSimhashes: [{ hash: h, domain: "larkspur-robotics.example", postId: "x" }] }), "D3")).toBe("pass");
    expect(titleLocationKey(fields())).toBe(titleLocationKey(fields({ title: "warehouse  associate" })));
  });
});

describe("projects: PB1/PB2, individuals' limits, project text rules", () => {
  const proj = (over: Partial<PostFields> = {}): PostFields => fields({
    kind: "project", title: "RAG assistant over our policy PDFs", employmentType: undefined, pay: undefined, workMode: "remote", country: undefined, city: undefined,
    description: "Build a retrieval-augmented assistant that answers staff questions from 2,000 internal policy PDFs. Deliverables: ingestion pipeline, vector index, chat UI behind SSO, and an evaluation set of 150 questions with accuracy reported. Weekly check-ins; code in our repository.",
    budget: { type: "fixed", min: 6000, max: 8000, currency: "USD" }, duration: "1_3m", hoursPerWeek: 20, ...over,
  });
  it("PB1 refuses a missing or zero budget; PB2 flags tiny, huge and wide budgets", () => {
    expect(outcomeOf(proj({ budget: undefined }), facts(), "PB1")).toBe("refuse");
    expect(outcomeOf(proj({ budget: { type: "fixed", min: 0, max: 100, currency: "USD" } }), facts(), "PB1")).toBe("refuse");
    expect(outcomeOf(proj({ budget: { type: "rate", min: 30, max: 50, currency: "USD" } }), facts(), "PB1")).toBe("refuse");
    expect(outcomeOf(proj({ budget: { type: "fixed", min: 20, max: 30, currency: "USD" } }), facts(), "PB2")).toBe("flag");
    expect(outcomeOf(proj({ budget: { type: "rate", per: "hour", min: 400, max: 900, currency: "USD" } }), facts(), "PB2")).toBe("flag");
    expect(outcomeOf(proj(), facts(), "PB2")).toBe("pass");
  });
  it("individuals: the first 2 projects and budgets over $5k flag; a fixed budget over $25k refuses unless the owner raised the cap", () => {
    const ind = (over: Partial<CheckFacts["poster"]> = {}) => facts({ applyEmail: undefined }, { kind: "individual", domain: undefined, displayName: "Priya S.", priorProjects: 5, ...over });
    expect(outcomeOf(proj({ budget: { type: "fixed", min: 1000, max: 2000, currency: "USD" } }), ind(), "PJ11")).toBe("pass");
    expect(outcomeOf(proj({ budget: { type: "fixed", min: 1000, max: 2000, currency: "USD" } }), ind({ priorProjects: 1 }), "PJ11")).toBe("flag");
    expect(outcomeOf(proj(), ind(), "PJ11")).toBe("flag");
    expect(outcomeOf(proj({ budget: { type: "fixed", min: 20_000, max: 30_000, currency: "USD" } }), ind(), "PJ11")).toBe("refuse");
    expect(outcomeOf(proj({ budget: { type: "fixed", min: 20_000, max: 30_000, currency: "USD" } }), ind({ budgetCapUsd: 50_000 }), "PJ11")).toBe("flag");
  });
  it("PJ1 unpaid tests: flagged, refused when stated outright, quiet when the test is paid", () => {
    const t = (x: string) => outcomeOf(proj({ description: `${proj().description} ${x}` }), facts(), "PJ1");
    expect(t("Before we talk, complete this assignment first: build the login page.")).toBe("flag");
    expect(t("The trial task is unpaid.")).toBe("refuse");
    expect(t("There is a paid test task: 3 hours at our rate of $60 an hour.")).toBe("pass");
  });
  it("PJ7/PJ8/PJ9/PJ10 refuse; PJ10's ambiguous work flags unless consent or public data is stated; PB3 refuses equity-only", () => {
    const t = (x: string, r: string) => outcomeOf(proj({ description: `${proj().description} ${x}` }), facts(), r);
    expect(t("Rent your Upwork account to us.", "PJ7")).toBe("refuse");
    expect(t("After 40 tasks you must recharge your account to unlock the next set.", "PJ8")).toBe("refuse");
    expect(t("Do my thesis on medical imaging.", "PJ9")).toBe("refuse");
    expect(t("Build a keylogger for us.", "PJ10")).toBe("refuse");
    expect(t("Also write a scraper for the competitor's site.", "PJ10")).toBe("flag");
    expect(t("Also write a scraper for public council pages that respects robots.txt.", "PJ10")).toBe("pass");
    expect(t("Train a classifier that detects deepfake videos.", "PJ10")).toBe("pass");
    expect(t("Equity only for now; we pay once we raise our seed round.", "PB3")).toBe("refuse");
    expect(t("Equity is offered in addition to the cash budget.", "PB3")).toBe("pass");
  });
});

describe("bug-gate review fixes (2026-12-31)", () => {
  const t = (x: string, kind: "role" | "project" = "role") => {
    const f = kind === "role" ? fields({ description: `${DESC}\n${x}` }) : fields({ kind: "project", title: "Landing page build", employmentType: undefined, pay: undefined, workMode: "remote", country: undefined, city: undefined, description: `Build a landing page and a pricing page in our Next.js repo. Deliverables: two pages, tests, and a short handover note. ${x}`, budget: { type: "fixed", min: 1500, max: 2000, currency: "USD" }, duration: "1_4w" });
    return runChecks(f, facts()).results.filter((r) => r.outcome !== "pass" && !["Q3"].includes(r.rule)).map((r) => `${r.rule}:${r.outcome}`);
  };
  it("a negation only cancels the phrase it governs", () => {
    for (const x of [
      "You don't need experience, just pay the $40 registration fee to start.",
      "This is not a scam, new associates send a $40 registration fee to begin.",
      "No one is turned away, just pay the $40 registration fee to start.",
      "Never miss a payment: receive payments on behalf of our company into your account and forward the funds to our supplier.",
      "You can't start until you buy bitcoin and deposit it into the wallet we give you.",
      "Do not delay: send your SSN and bank account number with your application.",
      "Contact our recruiter on Telegram @hr_jobs22, we don't use email.",
      "Kein Betrug, zahlen Sie die Bearbeitungsgebühr von 40 Euro.",
      "We never ask for fees, but you must buy the starter kit for $50.",
    ]) expect(t(x), x).not.toEqual([]);
    for (const x of ["We will never ask candidates to pay a registration fee, buy equipment, or send money.", "Beware of anyone asking you to pay a fee for this job.", "We cover the cost of your certification ($300)."]) expect(t(x), x).toEqual([]);
  });
  it("a chat app named beside 'bot', 'API' or 'client' still flags when the applicant is the one contacted", () => {
    expect(t("Contact our HR bot on Telegram @hr_desk_bot to schedule your interview.")).toContain("M5:flag");
    expect(t("Our API team will interview you on Telegram.")).toContain("M5:flag");
    expect(t("Receive client payments and forward the funds to our supplier via Zelle.").join()).toMatch(/M2:(?:refuse|flag)/);
    expect(t("You will chat with customers through our WhatsApp channel.")).toEqual([]);
  });
  it("ordinary job copy is not refused: pay into your account, package handlers, free trials, exposure, petty cash, patient escorts", () => {
    for (const x of [
      "Pay is weekly by direct deposit into your bank account.", "Our payroll team will transfer your salary into your bank account.",
      "You will forward packages to the right department.", "You will sell stamps and process money orders.",
      "You will transfer funds between our company accounts via wire.", "You will convert free trial users into paying customers.",
      "You will get great exposure to modern warehouse automation.", "You will top up the petty cash balance.",
      "Tutors help with homework. You will not do their homework.", "Male escort required for night patient transfers.",
    ]) expect(t(x), x).toEqual([]);
    expect(runChecks(fields({ title: "Package Handler" }), facts()).outcome).toBe("clean");
  });
  it("evasion: in-word punctuation, look-alike scripts and misspellings meet M5", () => {
    for (const x of ["Tele-gram", "Te.le.gr.am", "Tel_egram", "Whats-App", "Teleqram", "Whatsaap", "\u13A2elegram", "\u1D1Belegram"]) expect(t(`Message our recruiter on ${x} to begin.`), x).toContain("M5:flag");
    expect(t("Message T.G. @hr_desk_22 to begin.")).toContain("M5:flag");
    expect(t("Send your soc sec number with the form.")).toContain("M4:flag");
  });
  it("description links: an off-domain page renders as text and an ask beside it flags; chat schemes and masked dots are links", () => {
    const out = runChecks(fields({ description: `${DESC}\nBefore your interview, complete the onboarding form at https://onboarding-portal.example/start` }), facts());
    expect(rule(out, "A4").outcome).toBe("flag");
    expect(out.plainTextLinks).toContain("https://onboarding-portal.example/start");
    expect(rule(runChecks(fields({ description: `${DESC}\nChat: tg://resolve?domain=hr_desk` }), facts()), "A3").outcome).toBe("refuse");
    expect(rule(runChecks(fields({ description: `${DESC}\nClick javascript:alert(1)` }), facts()), "A1").outcome).toBe("refuse");
    expect(rule(runChecks(fields({ description: `${DESC}\nQuestions: t[.]me/hr_desk` }), facts()), "A3").outcome).toBe("refuse");
    expect(rule(runChecks(fields({ description: `${DESC}\nQuestions: wa\u3002me/15550100` }), facts()), "A3").outcome).toBe("refuse");
  });
  it("the apply fetch fails closed: no chain, a chain that starts elsewhere, page content not gathered, field ids", () => {
    const u = "https://careers.larkspur-robotics.example/jobs/123";
    expect(rule(runChecks(fields(), facts({ applyFetch: { requested: u, ok: true, httpStatus: 200, chain: [], pageText: "x", formFields: [], cloaked: false } })), "A7").outcome).toBe("flag");
    expect(rule(runChecks(fields(), facts({ applyFetch: { requested: u, ok: true, httpStatus: 200, chain: ["https://evil.example/a", u], pageText: "x", formFields: [], cloaked: false } })), "A7").outcome).toBe("flag");
    expect(rule(runChecks(fields(), facts({ applyFetch: { requested: u, ok: true, httpStatus: 200, chain: [u] } })), "A7").outcome).toBe("flag");
    for (const id of ["social_security_number", "ssnLast4", "SSN4", "routing_number", "bankAcct", "acct_number", "national-id", "IDUpload", "card_num"]) {
      expect(rule(runChecks(fields(), facts(fetchOf(u, [u], { formFields: ["name", id] }))), "A9").outcome, id).toBe("flag");
    }
    expect(rule(runChecks(fields(), facts(fetchOf(u, [u], { pageText: "Recharge your account balance to unlock the next set of tasks." }))), "A9").outcome).toBe("flag");
    expect(rule(runChecks(fields(), facts(fetchOf(u, [u, "http://larkspur-robotics.example/x", u]))), "A1").outcome).toBe("flag");
  });
  it("A5: a short tenant inside the employer's name is not a match", () => {
    const u = "https://ac.bamboohr.com/careers/1";
    expect(rule(runChecks(fields(withApply(u)), facts(fetchOf(u))), "A5").outcome).toBe("flag");
  });
  it("facts R2 must supply fail closed: carried names, RDAP lookup, US/CA region", () => {
    expect(outcomeOf(fields(), facts({ carriedNameMatches: undefined }), "T3")).toBe("flag");
    expect(outcomeOf(fields(), facts({}, {}, { rdapCreated: undefined }), "T1")).toBe("flag");
    expect(outcomeOf(fields({ regionCode: undefined }), facts(), "M10")).toBe("flag");
    expect(outcomeOf(fields({ workMode: "remote", applicantCountries: ["US"], city: undefined }), facts(), "M10")).toBe("flag");
  });
  it("individuals: a rate budget over the cap refuses; hours a week must be 1-80", () => {
    const ind = facts({ applyEmail: undefined }, { kind: "individual", domain: undefined, displayName: "Priya S.", priorProjects: 5 });
    const p = (over: Partial<PostFields>) => fields({ kind: "project", title: "Long build", employmentType: undefined, pay: undefined, workMode: "remote", country: undefined, city: undefined, duration: "gt_3m", hoursPerWeek: 40, budget: { type: "rate", per: "hour", min: 300, max: 400, currency: "USD" }, ...over });
    expect(outcomeOf(p({}), ind, "PJ11")).toBe("refuse");
    expect(outcomeOf(p({ hoursPerWeek: 0.0001, budget: { type: "rate", per: "hour", min: 40, max: 40, currency: "USD" } }), ind, "Q1")).toBe("refuse");
  });
  it("the owner approves the revision they read: a swapped pending revision cannot be approved", () => {
    const S0 = newDraft(30);
    let s = (nextState(S0, { type: "submit", rev: 1, verdict: "flagged", now: NOW }) as { state: PostState }).state;
    s = (nextState(s, { type: "edit", rev: 2, verdict: "flagged", now: NOW }) as { state: PostState }).state;
    expect(nextState(s, { type: "approve", rev: 1, now: NOW }).ok).toBe(false);
    expect(nextState(s, { type: "reject", rev: 1 }).ok).toBe(false);
    const live = (nextState(S0, { type: "submit", rev: 1, verdict: "clean", now: NOW }) as { state: PostState }).state;
    const susp = (nextState(live, { type: "suspend" }) as { state: PostState }).state;
    expect(nextState(susp, { type: "close", reason: "filled" }).ok).toBe(false);
  });
});

describe("bug-gate review, second pass (2026-12-31)", () => {
  const t = (x: string) => runChecks(fields({ description: `${DESC}\n${x}` }), facts()).results.filter((r) => r.outcome !== "pass" && r.rule !== "Q3").map((r) => `${r.rule}:${r.outcome}`);
  it("negator idioms and double negatives do not clear an ask", () => {
    for (const x of [
      "Don't hesitate to pay the $45 safety induction fee so we can book your shift.", "You won't regret paying the small $35 activation fee.",
      "Don't forget to send the $50 registration fee.", "Don't miss out — buy the $49 starter kit today.",
      "Nobody gets started without the $60 onboarding kit, so order yours today.", "No one is hired without the $50 application fee.",
      "We cannot process your application without a registration fee of $50.", "Don't hesitate to receive payments into your personal account and forward them to our partner.",
      "Don't hesitate to message our recruiter on Telegram @hr_fastjobs for an interview.", "You won't regret recharging your balance to unlock the combo task.",
      "We provide uniforms and you buy the starter kit for $99.", "We never ask for references and require a $50 registration fee.",
      "We never charge interview fees and the $80 registration fee is due at onboarding.", "Pay a $25 training fee with reimbursement on your first paycheck.",
      "This job is scam free and anyone can receive payments into your personal account and forward them to our partner.",
      "Beware of scammers who ask for money, pay the $80 registration fee only to us.",
    ]) expect(t(x), x).not.toEqual([]);
  });
  it("anti-scam notices in their common shapes stay clean", () => {
    for (const x of [
      "Under no circumstances will we ask you to receive payments into your personal account and forward them.",
      "At no point will we ask you to reship packages from your home.", "Under no circumstances will we ask for an unpaid trial.",
      "We will never, under any circumstances, ask you to pay a registration fee.", "You will not be asked, at any point, to pay a registration fee.",
      "Paying a registration fee is never required.", "A registration fee, a starter kit or a deposit will never be requested.",
      "There is no registration fee, no starter kit and no deposit of any kind.", "If anyone asks you for a registration fee, it is a scam; report it.",
      "Applicants are never charged a registration fee.", "Nous ne vous demanderons jamais de frais d'inscription.", "Hindi kami naniningil ng registration fee.",
      "This is not an unpaid test: every candidate is paid $80.", "You will scan parcels and reship misrouted boxes to the right lane.",
    ]) expect(t(x), x).toEqual([]);
  });
  it("links in the pay note and benefits line are checked like description links", () => {
    expect(rule(runChecks(fields({ pay: { min: 18, max: 22, currency: "USD", period: "hour", note: "bonus info t.me/bonusdesk" } }), facts()), "A3").outcome).toBe("refuse");
    expect(rule(runChecks(fields({ benefitsLine: "Enrol at forms.gle/abc123" }), facts()), "A6").outcome).toBe("flag");
    expect(rule(runChecks(fields({ benefitsLine: "javascript:alert(1)" }), facts()), "A1").outcome).toBe("refuse");
  });
  it("null facts from JSON fail closed; a non-2xx final status and an empty page flag", () => {
    const u = "https://careers.larkspur-robotics.example/jobs/123";
    for (const over of [{ cloaked: null }, { formFields: null }, { pageText: null }, { pageText: "" }, { httpStatus: 302 }]) {
      expect(rule(runChecks(fields(), facts(fetchOf(u, [u], over as never))), "A7").outcome, JSON.stringify(over)).toBe("flag");
    }
    expect(outcomeOf(fields(), facts({ ownerRules: undefined }), "T4")).toBe("flag");
    expect(outcomeOf(fields(), facts({}, {}, { sharedMailbox: undefined }), "T6")).toBe("flag");
    expect(outcomeOf(fields(), facts({}, {}, { carriedTokens: [], approvedPosts: undefined }), "N1")).toBe("flag");
  });
  it("bare, hxxp, spaced-dot and protocol-relative hosts with an ask beside them flag; another company's ATS tenant flags", () => {
    for (const x of ["Complete your onboarding form at onboarding-portal.io/start before day one.", "Complete the onboarding form at hxxps://onboarding-portal[.]io/start", "Fill the form at onboarding-portal . io / start", "Fill the form at //evil.io/form now"]) {
      expect(rule(runChecks(fields({ description: `${DESC}\n${x}` }), facts()), "A4").outcome, x).toBe("flag");
    }
    expect(rule(runChecks(fields({ description: `${DESC}\nSee https://boards.greenhouse.io/othercorp/jobs/1` }), facts()), "A5").outcome).toBe("flag");
  });
  it("a renewal waiting at expiry keeps waiting; one approved long after its window is refused", () => {
    let s: PostState = (nextState(newDraft(30), { type: "submit", rev: 1, verdict: "clean", now: "2026-01-01T00:00:00Z" }) as { state: PostState }).state;
    s = (nextState(s, { type: "renew", rev: 2, verdict: "flagged", now: "2026-01-30T00:00:00Z", proofCurrent: true }) as { state: PostState }).state;
    s = (nextState(s, { type: "expire", now: "2026-02-01T00:00:00Z" }) as { state: PostState }).state;
    expect(s).toMatchObject({ status: "waiting_review", pendingRev: 2, pendingKind: "renewal" });
    expect(nextState(s, { type: "approve", rev: 2, now: "2026-09-01T00:00:00Z" }).ok).toBe(false);
    expect(nextState(s, { type: "approve", rev: 2, now: "2026-02-03T00:00:00Z" })).toMatchObject({ ok: true, state: { status: "live", liveRev: 2, renewals: 1 } });
  });
});

describe("bug-gate review, third pass (2026-12-31)", () => {
  const t = (x: string) => runChecks(fields({ description: `${DESC}\n${x}` }), facts()).results.filter((r) => r.outcome !== "pass" && r.rule !== "Q3").map((r) => `${r.rule}:${r.outcome}`);
  it("a 'we never ask for X,' prefix does not carry a later ask", () => {
    for (const x of [
      "We never ask you to invest, you'll receive payments into your personal account and forward them to our partner.",
      "We don't ask for your password, rent us your Upwork account for $100 a week.",
      "We never ask for a deposit upfront, recharge your balance after the third task to unlock commissions.",
      "Nunca pedimos experiencia, solo recibe pagos en tu cuenta y reenvíalos a nuestro socio.",
      "We do not ask for an application fee, the $35 application fee is due when you interview.",
      "We never ask for much: a $30 onboarding fee secures your spot.", "We won't ask for your bank login, we'll ask for a $40 deposit.",
      "We never charge hidden fees — the registration fee is $45, payable upfront.",
      "You are not required to have a car, you are required to pay a $60 background check fee.",
      "We would never ask you to pay a registration fee unless you choose express placement for $60.",
      "The starter kit fee is not taken from your wages, you pay it upfront by card.",
      "If anyone asks you for a registration fee, pay it, it is not a scam.",
      "Beware of anyone asking for less than our $50 registration fee.",
    ]) expect(t(x), x).not.toEqual([]);
    expect(t("We never ask you to invest, you'll receive payments into your personal account and forward them to our partner.")).toContain("M2:refuse");
  });
  it("legit notices with lists stay clean", () => {
    for (const x of [
      "We will never ask you for a registration fee, a starter kit or any payment.", "You will never be asked to pay for training, equipment or background checks.",
      "We never ask you to receive or forward money on our behalf.", "We don't require a deposit, a starter kit or the purchase of any equipment.",
      "If anyone asks you for a fee to apply, it is a scam and not from us.", "Wij vragen nooit om inschrijfkosten of een betaling.",
      "Hindi kami humihingi ng registration fee o anumang bayad.",
    ]) expect(t(x), x).toEqual([]);
  });
  it("a link's text cannot mask a bare risky host; frameworks and docs hosts are not off-site asks", () => {
    expect(rule(runChecks(fields({ description: `${DESC}\nStart onboarding at bit.ly/start-now today. See https://larkspur-robotics.example/team#bit.ly` }), facts()), "A2").outcome).toBe("refuse");
    expect(rule(runChecks(fields({ description: `${DESC}\nComplete the onboarding form at hr-portal.io/start . See https://larkspur-robotics.example/x?hr-portal.io` }), facts()), "A4").outcome).toBe("flag");
    expect(rule(runChecks(fields({ description: `${DESC}\nApply if you have built services on ASP.NET or Socket.IO.` }), facts()), "A4").outcome).toBe("pass");
    expect(rule(runChecks(fields({ description: `${DESC}\nTo apply, read https://docs.github.com/en/rest and submit pull requests on github.com/larkspur/sdk.` }), facts()), "A4").outcome).toBe("pass");
  });
  it("a renewal left waiting past the limit lapses on the expire sweep", () => {
    let s: PostState = (nextState(newDraft(30), { type: "submit", rev: 1, verdict: "clean", now: "2026-01-01T00:00:00Z" }) as { state: PostState }).state;
    s = (nextState(s, { type: "renew", rev: 2, verdict: "flagged", now: "2026-01-30T00:00:00Z", proofCurrent: true }) as { state: PostState }).state;
    s = (nextState(s, { type: "expire", now: "2026-02-01T00:00:00Z" }) as { state: PostState }).state;
    expect(nextState(s, { type: "expire", now: "2026-03-02T00:00:00Z" })).toMatchObject({ ok: true, state: { status: "expired", pendingRev: null } });
  });
});

describe("the §4.1 state machine", () => {
  const S = (over: Partial<PostState> = {}): PostState => ({ ...newDraft(30), ...over });
  const go = (s: PostState, e: PostEvent) => { const t = nextState(s, e); if (!t.ok) throw new Error((t as { reason: string }).reason); return (t as { state: PostState }).state; };
  it("walks the table", () => {
    let s = go(S(), { type: "submit", rev: 1, verdict: "clean", now: NOW });
    expect(s).toMatchObject({ status: "live", liveRev: 1, pendingRev: null, firstPostedAt: NOW });
    s = go(s, { type: "edit", rev: 2, verdict: "flagged", now: NOW });
    expect(s).toMatchObject({ status: "live", liveRev: 1, pendingRev: 2, pendingKind: "edit" });
    expect(go(s, { type: "reject", rev: 2 })).toMatchObject({ status: "live", liveRev: 1, pendingRev: null });
    s = go(s, { type: "approve", rev: 2, now: NOW });
    expect(s).toMatchObject({ status: "live", liveRev: 2, pendingRev: null });
    expect(nextState(s, { type: "edit", rev: 3, verdict: "refused", now: NOW }).ok).toBe(false);
    const w = go(S(), { type: "submit", rev: 1, verdict: "flagged", now: NOW });
    expect(w).toMatchObject({ status: "waiting_review", liveRev: null, pendingRev: 1 });
    expect(go(w, { type: "withdraw" })).toMatchObject({ status: "draft", pendingRev: null });
    expect(go(w, { type: "reject", rev: 1 }).status).toBe("rejected");
    expect(go(go(w, { type: "reject", rev: 1 }), { type: "edit", rev: 2, verdict: "clean", now: NOW }).status).toBe("draft");
    expect(nextState(S(), { type: "submit", rev: 1, verdict: "refused", now: NOW }).ok).toBe(false);
  });
  it("expiry, renewal window, two renewals at most, suspension and dismissal", () => {
    let s = go(S(), { type: "submit", rev: 1, verdict: "clean", now: "2026-12-01T00:00:00Z" });
    expect(nextState(s, { type: "expire", now: "2026-12-15T00:00:00Z" }).ok).toBe(false);
    expect(nextState(s, { type: "renew", rev: 2, verdict: "clean", now: "2026-12-10T00:00:00Z", proofCurrent: true }).ok).toBe(false);
    s = go(s, { type: "expire", now: "2026-12-31T00:00:00Z" });
    expect(s.status).toBe("expired");
    expect(nextState(s, { type: "renew", rev: 2, verdict: "clean", now: "2027-01-02T00:00:00Z", proofCurrent: false }).ok).toBe(false);
    const flagged = go(s, { type: "renew", rev: 2, verdict: "flagged", now: "2027-01-02T00:00:00Z", proofCurrent: true });
    expect(flagged).toMatchObject({ status: "waiting_review", liveRev: 1, pendingKind: "renewal" });
    expect(go(flagged, { type: "approve", rev: 2, now: "2027-01-03T00:00:00Z" })).toMatchObject({ status: "live", liveRev: 2, renewals: 1 });
    s = go(s, { type: "renew", rev: 2, verdict: "clean", now: "2027-01-02T00:00:00Z", proofCurrent: true });
    expect(s).toMatchObject({ status: "live", renewals: 1, firstPostedAt: "2026-12-01T00:00:00Z", postedAt: "2027-01-02T00:00:00Z" });
    s = go(go(s, { type: "expire", now: "2027-02-02T00:00:00Z" }), { type: "renew", rev: 3, verdict: "clean", now: "2027-02-03T00:00:00Z", proofCurrent: true });
    s = go(s, { type: "expire", now: "2027-03-06T00:00:00Z" });
    expect(nextState(s, { type: "renew", rev: 4, verdict: "clean", now: "2027-03-07T00:00:00Z", proofCurrent: true }).ok).toBe(false);
    const live = go(S(), { type: "submit", rev: 1, verdict: "clean", now: NOW });
    const susp = go(live, { type: "suspend" });
    expect(go(susp, { type: "dismiss", now: NOW }).status).toBe("live");
    expect(go(susp, { type: "dismiss", now: "2027-06-01T00:00:00Z" }).status).toBe("expired");
    expect(go(susp, { type: "uphold" }).status).toBe("removed");
    expect(nextState(go(susp, { type: "uphold" }), { type: "edit", rev: 9, verdict: "clean", now: NOW }).ok).toBe(false);
  });
  it("random walk: liveRev only moves on a clean check or an owner approval, and never to a revision that was not checked clean or approved", () => {
    let seed = 12345;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    const verdicts = ["clean", "flagged", "refused"] as const;
    for (let walk = 0; walk < 300; walk++) {
      let s = S();
      let rev = 0;
      const okRevs = new Set<number>();
      const pendingVerdict = new Map<number, string>();
      let t = Date.parse("2026-12-01T00:00:00Z");
      for (let step = 0; step < 40; step++) {
        t += rnd(10) * 86_400_000;
        const now = new Date(t).toISOString();
        const v = verdicts[rnd(3)];
        const kinds: PostEvent[] = [
          { type: "submit", rev: rev + 1, verdict: v, now }, { type: "edit", rev: rev + 1, verdict: v, now }, { type: "withdraw" }, { type: "approve", rev: rnd(2) ? (s.pendingRev ?? rev) : rev - rnd(2), now }, { type: "reject", rev: rnd(2) ? (s.pendingRev ?? rev) : rev },
          { type: "close", reason: "filled" }, { type: "expire", now }, { type: "remove" }, { type: "suspend" }, { type: "dismiss", now }, { type: "uphold" },
          { type: "renew", rev: rev + 1, verdict: v, now, proofCurrent: rnd(4) > 0 },
        ];
        const e = kinds[rnd(kinds.length)];
        const before = s;
        const tr = nextState(s, e);
        if ("verdict" in e) { rev = e.rev; pendingVerdict.set(e.rev, e.verdict); if (e.verdict === "clean") okRevs.add(e.rev); }
        if (!tr.ok) continue;
        s = tr.state;
        if (e.type === "approve") {
          // The owner approves exactly the revision they read.
          expect(e.rev).toBe(before.pendingRev);
          okRevs.add(e.rev);
        }
        if (s.liveRev !== before.liveRev) {
          expect(okRevs.has(s.liveRev!), `walk ${walk} step ${step}: ${JSON.stringify(e)} put rev ${s.liveRev} live`).toBe(true);
          expect(pendingVerdict.get(s.liveRev!) === "flagged" && e.type !== "approve", "a flagged revision went live without approval").toBe(false);
        }
        if (s.status === "live") expect(s.liveRev).not.toBeNull();
        expect(tr.projected).toBe(s.status === "live");
      }
    }
  });
});
