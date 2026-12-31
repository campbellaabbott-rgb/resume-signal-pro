/**
 * THE POST EDITOR WITH POSTING OPEN (round R5, design 2026-12-31 §2.2-§2.4, §12).
 *
 * The switches are forced on here (they ship off; see
 * self-post-r5-pages-ship-dark). A fake self-post function answers. Checked:
 * the function absent still means "opens soon"; an individual is never
 * offered for a role; Preview with an empty form saves nothing and moves the
 * focus to the error summary; a complete post reaches each "what happens
 * next" state (live with a safe link, waiting for review, refused with the
 * rule and, when every refusal is reviewable, the ask-for-review box).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18n from "@/i18n";
import { MOUNT_TEST_BUDGET } from "./helpers/mount-budget";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: vi.fn() } } }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/seo/SEO", () => ({ SEO: () => null }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" }, session: { access_token: "x" }, loading: false }) }));
vi.mock("@/config/self-post", async (orig) => ({ ...(await orig<typeof import("@/config/self-post")>()), SELF_POST_OPEN: true, SELF_POST_PROJECTS_OPEN: true }));

import PostEditor from "@/pages/employer/PostEditor";
import EmployerDashboard from "@/pages/employer/EmployerDashboard";
import { setSelfPostTransport, type SelfPostTransport } from "@/lib/self-post/api";

const POSTER = { termsAccepted: true, termsVersion: "v1", currentTermsVersion: "v1", status: "active" };
const DOMAIN = { domain: "acme.com", workEmailMasked: "j***@acme.com", status: "verified", displayName: "Acme", isAgency: false, agencyBasis: "declared", verifiedAt: "2026-12-01T00:00:00Z", proofExpiresAt: "2099-01-01T00:00:00Z", employerStatus: "active" };
const INDIVIDUAL = { displayName: "Jane D.", provenEmailMasked: "j***@gmail.com", status: "active", liveProjects: 0, projectsThisMonth: 0 };
const POST = { id: "p1", key: "K000000001", kind: "role", posterKind: "company", domain: "acme.com", displayName: "Acme", title: "Robotics Engineer", status: "draft", pendingKind: null, postedAt: null, firstPostedAt: null, expiresAt: "2027-01-30T00:00:00Z", renewals: 0, byMe: true, updatedAt: "2026-12-31T00:00:00Z" };
const FIELDS = {
  kind: "role", title: "Robotics Software Engineer", workMode: "onsite", country: "US", regionCode: "TX", city: "Austin", employmentType: "full_time",
  description: "Acme is hiring a robotics software engineer for our Austin team.\nWhat you will do:\n- Write motion-planning code for warehouse robots\n- Review pull requests with the hardware team\nWhat we offer: medical cover, a 401(k) match and four weeks of paid leave.\nYou will join a team of eight engineers and report to our head of autonomy, with a hardware lab on site.",
  pay: { min: 120000, max: 150000, currency: "USD", period: "year" }, apply: { url: "https://acme.com/careers/1" }, expiryDays: 30,
};

function fake(me: unknown, submit?: unknown): { calls: string[]; t: SelfPostTransport } {
  const calls: string[] = [];
  const t: SelfPostTransport = async (action) => {
    calls.push(action);
    switch (action) {
      case "status": return { status: 200, body: { open: true, projectsOpen: true, termsVersion: "v1" } };
      case "me": return { status: 200, body: me };
      case "get-post": return { status: 200, body: { post: POST, fields: FIELDS } };
      case "draft-save": return { status: 200, body: { postId: "p1", savedAt: "2026-12-31T12:00:00Z" } };
      case "submit": return { status: 200, body: submit };
      case "my-posts": return { status: 200, body: { posts: [POST] } };
      default: return { status: 400, body: { code: "bad_request" } };
    }
  };
  return { calls, t };
}
const mount = (path: string, el = <PostEditor />) => render(<MemoryRouter initialEntries={[path]}>{el}</MemoryRouter>);

afterEach(() => { cleanup(); setSelfPostTransport(null); });

describe("the editor with posting open", { timeout: MOUNT_TEST_BUDGET.testTimeout }, () => {
  it("with the function not deployed, it still says posting opens soon", async () => {
    await i18n.changeLanguage("en");
    setSelfPostTransport(async () => ({ status: 404, body: null }));
    const { container } = mount("/employer/post?kind=role");
    await waitFor(() => expect(container.querySelector("[data-self-post-opens-soon]")).not.toBeNull());
    expect(container.querySelector("input")).toBeNull();
  });

  it("a role never offers the individual identity", async () => {
    setSelfPostTransport(fake({ poster: POSTER, domains: [], individual: INDIVIDUAL }).t);
    const { container } = mount("/employer/post?kind=role");
    await waitFor(() => expect(container.querySelector('[data-step="who"]')).not.toBeNull());
    expect(container.querySelector('[data-identity-choice="individual"]')).toBeNull();
    expect(container.querySelector("[data-individual-role-note]")).not.toBeNull();
  });

  it("a project offers the individual identity", async () => {
    setSelfPostTransport(fake({ poster: POSTER, domains: [DOMAIN], individual: INDIVIDUAL }).t);
    const { container } = mount("/employer/post?kind=project");
    await waitFor(() => expect(container.querySelector('[data-identity-choice="individual"]')).not.toBeNull());
    expect(container.querySelector('[data-identity-choice="acme.com"]')).not.toBeNull();
  });

  it("Preview on an empty role saves nothing and focuses the error summary", async () => {
    const f = fake({ poster: POSTER, domains: [DOMAIN], individual: null });
    setSelfPostTransport(f.t);
    const { container } = mount("/employer/post?kind=role");
    await waitFor(() => expect(container.querySelector('[data-step="form"]')).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: /^Preview/ }));
    await waitFor(() => expect(document.activeElement?.getAttribute("role")).toBe("alert"));
    expect(f.calls).not.toContain("draft-save");
    expect(container.querySelectorAll('[aria-invalid="true"]').length).toBeGreaterThan(0);
  });

  it("terms not accepted: the tick box comes first", async () => {
    setSelfPostTransport(fake({ poster: { ...POSTER, termsAccepted: false, termsVersion: null }, domains: [DOMAIN], individual: null }).t);
    const { container } = mount("/employer/post?kind=role");
    await waitFor(() => expect(container.querySelector('input[type="checkbox"]')).not.toBeNull());
    expect(container.querySelector('[data-step]')).toBeNull();
  });

  const toSubmit = async (answer: unknown) => {
    const f = fake({ poster: POSTER, domains: [DOMAIN], individual: null }, answer);
    setSelfPostTransport(f.t);
    const view = mount("/employer/post?edit=p1");
    await waitFor(() => expect(view.container.querySelector('[data-step="form"]')).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: /^Preview/ }));
    await waitFor(() => expect(view.container.querySelector('[data-step="preview"]')).not.toBeNull());
    fireEvent.click(view.container.querySelector("[data-submit]")!);
    return { ...view, calls: f.calls };
  };

  it("a live answer shows the live state with a link to the post", async () => {
    const { container, calls } = await toSubmit({ post: { ...POST, status: "live", publicPath: "/jobs/posting/rb/rb~acme-com/K000000001" }, outcome: "live", refusals: [] });
    await waitFor(() => expect(container.querySelector('[data-outcome="live"]')).not.toBeNull());
    expect(container.querySelector('a[href="/jobs/posting/rb/rb~acme-com/K000000001"]')).not.toBeNull();
    expect(calls).toContain("draft-save");
    expect(calls).toContain("submit");
  });

  it("a live answer with an unsafe path links nothing", async () => {
    const { container } = await toSubmit({ post: { ...POST, status: "live", publicPath: "javascript:alert(1)" }, outcome: "live", refusals: [] });
    await waitFor(() => expect(container.querySelector('[data-outcome="live"]')).not.toBeNull());
    expect(container.querySelector('a[href^="javascript"]')).toBeNull();
  });

  it("a waiting answer says a person will look", async () => {
    const { container } = await toSubmit({ post: { ...POST, status: "waiting_review" }, outcome: "waiting_review", refusals: [] });
    await waitFor(() => expect(container.querySelector('[data-outcome="waiting_review"]')).not.toBeNull());
  });

  it("a reviewable refusal names the rule and offers a review", async () => {
    const { container } = await toSubmit({ post: POST, outcome: "refused", refusals: [{ rule: "M1", reviewable: true, evidence: [{ detail: "fee", match: "registration fee" }] }] });
    await waitFor(() => expect(container.querySelector('[data-refusal="M1"]')).not.toBeNull());
    expect(container.querySelector("[data-ask-review]")).not.toBeNull();
    expect(container.textContent).toContain("registration fee");
  });

  it("a refusal that is not reviewable offers no review", async () => {
    const { container } = await toSubmit({ post: POST, outcome: "refused", refusals: [{ rule: "A2", reviewable: false, evidence: [{ detail: "shortener" }] }] });
    await waitFor(() => expect(container.querySelector('[data-refusal="A2"]')).not.toBeNull());
    expect(container.querySelector("[data-ask-review]")).toBeNull();
  });

  it("the dashboard lists the poster's posts and identities", async () => {
    setSelfPostTransport(fake({ poster: POSTER, domains: [DOMAIN], individual: INDIVIDUAL }).t);
    const { container } = mount("/employer", <EmployerDashboard />);
    await waitFor(() => expect(container.textContent).toContain("Robotics Engineer"));
    expect(container.querySelector('[data-identity="acme.com"]')).not.toBeNull();
    expect(container.querySelector('[data-identity="individual"]')).not.toBeNull();
  });
});
