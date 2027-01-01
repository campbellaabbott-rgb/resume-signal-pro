/**
 * THE DEV-ONLY DEMO OF THE self-post FUNCTION (round R5). Loaded only by
 * use-self-post-access.ts behind import.meta.env.DEV and a localStorage key,
 * so production bundles never reach it. In memory, made-up data, no network:
 * it lets every page state be seen before R2 builds the real function.
 *
 *   code 123456 confirms any address; a gmail.com address is refused as free mail
 *   a title containing "fee" is refused (M1, reviewable); asking for a review sends it to waiting
 *   a title containing "review" waits for review; anything else goes live
 */
import type { SelfPostTransport, PostSummary, DomainClaim } from "./api";

const DAY = 86_400_000;
const DEMO_DESCRIPTION = [
  "Acme Robotics builds the robots that run our customers' warehouses, and our Denver field team keeps them working.",
  "What you will do:",
  "- Install, test and repair robots on customer sites across Colorado",
  "- Find faults with our diagnostic tools and fix them the same day",
  "- Train customer staff to run the robots safely",
  "What we offer: medical and dental cover, a 401(k) match, a company van and four weeks of paid leave a year.",
].join("\n");
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY).toISOString();

export function demoTransport(): SelfPostTransport {
  const domains: DomainClaim[] = [
    { domain: "acmerobotics.com", workEmailMasked: "j***@acmerobotics.com", status: "verified", displayName: "Acme Robotics", isAgency: false, agencyBasis: "declared", verifiedAt: iso(-20), proofExpiresAt: iso(160), employerStatus: "active" },
  ];
  let accepted = true;
  let seq = 0;
  const key = () => `K${(++seq).toString().padStart(9, "0")}`;
  const base = (over: Partial<PostSummary>): PostSummary => ({
    id: `demo-${seq + 1}`, key: key(), kind: "role", posterKind: "company", domain: "acmerobotics.com", displayName: "Acme Robotics",
    title: "", status: "draft", pendingKind: null, postedAt: null, firstPostedAt: null, expiresAt: null, renewals: 0, byMe: true, updatedAt: iso(0), ...over,
  });
  const posts: PostSummary[] = [
    base({ title: "Senior Robotics Software Engineer", status: "live", postedAt: iso(-28), firstPostedAt: iso(-28), expiresAt: iso(2), publicPath: "/jobs/posting/rb/rb~acmerobotics-com/K000000001" }),
    base({ title: "Warehouse Automation Technician", status: "waiting_review", updatedAt: iso(-1) }),
    base({ kind: "project", title: "Build a support chatbot on our product docs", status: "draft", updatedAt: iso(-2) }),
    base({ title: "Field Service Engineer (Denver)", status: "expired", postedAt: iso(-34), firstPostedAt: iso(-64), expiresAt: iso(-4), renewals: 1 }),
    base({ title: "Data Entry Assistant (registration fee)", status: "rejected", decisionReason: "fees", updatedAt: iso(-6) }),
  ];
  posts.forEach((p, i) => { p.id = `demo-${i + 1}`; });
  const drafts = new Map<string, unknown>();
  const ok = (body: unknown) => ({ status: 200, body });
  const no = (status: number, code: string) => ({ status, body: { error: code, code } });

  return async (action, body) => {
    await new Promise((r) => setTimeout(r, 250));
    switch (action) {
      case "status": return ok({ open: true, projectsOpen: true, termsVersion: "2026-12-31" });
      case "me": return ok({ poster: { termsAccepted: accepted, termsVersion: accepted ? "2026-12-31" : null, currentTermsVersion: "2026-12-31", status: "active" }, domains, individual: null });
      case "accept-terms": accepted = true; return ok({ poster: { termsAccepted: true, termsVersion: "2026-12-31", currentTermsVersion: "2026-12-31", status: "active" } });
      case "verify-request": {
        if (body.purpose === "individual") return ok({ sent: true, resendAfterSec: 60, codeExpiresInMin: 30, emailMasked: "j***@gmail.com" });
        const email = String(body.email ?? "");
        if (/@gmail\.com$/.test(email)) return no(400, "free_mail");
        return ok({ sent: true, domain: email.split("@")[1], resendAfterSec: 60, codeExpiresInMin: 30 });
      }
      case "verify-confirm": {
        if (body.code !== "123456") return no(400, "code_wrong");
        if (body.purpose === "individual") return ok({ individual: { displayName: "Jane D.", provenEmailMasked: "j***@gmail.com", status: "active", liveProjects: 0, projectsThisMonth: 0 } });
        const d: DomainClaim = { domain: String(body.domain), workEmailMasked: "n***@" + String(body.domain), status: "verified", displayName: "New Employer", isAgency: false, agencyBasis: "declared", verifiedAt: iso(0), proofExpiresAt: iso(180), employerStatus: "active" };
        domains.push(d);
        return ok({ domain: d });
      }
      case "my-posts": return ok({ posts });
      case "get-post": {
        const p = posts.find((x) => x.id === body.postId);
        if (!p) return no(404, "not_found");
        return ok({ post: p, fields: drafts.get(p.id) ?? { kind: p.kind, title: p.title, description: DEMO_DESCRIPTION, workMode: "onsite", country: "US", regionCode: "CO", city: "Denver", employmentType: "full_time", pay: { min: 90000, max: 120000, currency: "USD", period: "year" }, benefitsLine: "Medical and dental cover, 401(k) match, four weeks of paid leave.", apply: { url: "https://acmerobotics.com/careers/123" }, expiryDays: 30 } });
      }
      case "draft-save": {
        const id = typeof body.postId === "string" ? body.postId : `demo-${posts.length + 1}`;
        drafts.set(id, body.fields);
        const f = body.fields as { title?: string; kind?: "role" | "project" };
        if (!posts.some((p) => p.id === id)) posts.unshift({ ...base({ kind: f.kind ?? "role", title: f.title ?? "" }), id });
        return ok({ postId: id, savedAt: iso(0) });
      }
      case "submit": {
        const f = body.fields as { title?: string; reviewRequest?: unknown };
        const p = posts.find((x) => x.id === body.postId)!;
        p.title = f.title ?? p.title;
        if (/fee/i.test(p.title) && !f.reviewRequest) return ok({ post: p, outcome: "refused", refusals: [{ rule: "M1", reviewable: true, evidence: [{ detail: "fee asked", match: "registration fee" }] }] });
        if (f.reviewRequest || /review/i.test(p.title)) { p.status = "waiting_review"; return ok({ post: p, outcome: "waiting_review", refusals: [] }); }
        Object.assign(p, { status: "live", postedAt: iso(0), firstPostedAt: iso(0), expiresAt: iso(30), publicPath: `/jobs/posting/rb/rb~acmerobotics-com/${p.key}` });
        return ok({ post: p, outcome: "live", refusals: [] });
      }
      case "renew": {
        const p = posts.find((x) => x.id === body.postId)!;
        Object.assign(p, { status: "live", renewals: p.renewals + 1, postedAt: iso(0), expiresAt: iso(30) });
        return ok({ post: p, outcome: "live", refusals: [] });
      }
      case "close": {
        const p = posts.find((x) => x.id === body.postId)!;
        Object.assign(p, { status: "closed", closedAt: iso(0), closeReason: body.reason });
        return ok({ post: p });
      }
      case "withdraw": {
        const p = posts.find((x) => x.id === body.postId)!;
        if (p.status === "waiting_review") p.status = "draft"; else p.pendingKind = null;
        return ok({ post: p });
      }
      default: return no(400, "bad_request");
    }
  };
}
