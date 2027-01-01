/**
 * THE OWNER'S QUEUE PAGE (self-post R7): /admin/self-posts asks only the
 * function, with the owner's key, and decides only what the owner pressed.
 *   - the route is the owner's: inside ForceDark + OwnerOnly (noindex), behind
 *     AdminAuthGate, under robots' /admin/ disallow, never in the sitemap;
 *   - approve sends the revision on screen; reject without a reason sends
 *     nothing;
 *   - a poster's text is text: markup in a title or description is never
 *     rendered as markup, and the apply URL is never a link.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SelfPostQueue } from "@/pages/admin/SelfPosts";
import { setSelfPostAdminTransport } from "@/lib/self-post/admin-api";
import { OWNER_ROUTES } from "@/pages/admin/OwnerOnly";

const ROOT = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

const ITEM = {
  post: { id: "11111111-1111-4111-8111-111111111111", kind: "role", posterKind: "company", status: "waiting_review", domain: "acme.com", pendingRev: 3, liveRev: null, pendingKind: "submit", title: "<b>Engineer</b>", publicPath: null },
  pending: {
    rev: 3, outcome: "flagged",
    fields: { title: "<b>Engineer</b>", description: "Great role. <script>window.__pwned = 1</script> Pay a deposit to start.", workMode: "remote", remoteCountries: ["US"], employmentType: "full_time", apply: { url: "https://evil.example/phish" } },
    pay: { min: 100000, max: 120000, currency: "USD", period: "year" },
    checks: [{ rule: "F1", outcome: "flag", evidence: [{ detail: "asks for a payment", match: "deposit" }] }],
    plainTextLinks: [], applyFinalHost: "evil.example", reviewRequest: null, reviewNote: null,
  },
  live: null, diff: [],
  employer: { domain: "acme.com", displayName: "Acme", isAgency: false, agencyBasis: "declared", carriedTokens: [], status: "active", posts: { total: 1 }, posters: 1, mxOk: true, rdapCreated: "2009-01-01" },
  poster: { userId: "u1", status: "active", anonymised: false, workEmail: "jo@acme.com", posts: { total: 1 } },
  reports: [], waitingSince: new Date().toISOString(),
};

afterEach(() => { cleanup(); setSelfPostAdminTransport(null); vi.restoreAllMocks(); });

function mount() {
  const sent: Array<{ action: string; body: Record<string, unknown> }> = [];
  setSelfPostAdminTransport(async (action, body) => {
    sent.push({ action, body });
    if (action === "admin-list") return { status: 200, data: { tab: "waiting", items: [ITEM], counts: { waiting: 1, openReports: 0, suspended: 0 } } };
    return { status: 200, data: { status: "live" } };
  });
  render(<SelfPostQueue />);
  return sent;
}

describe("the owner's self-post queue", () => {
  it("is an owner route: noindex, gated, disallowed, not in the sitemap", () => {
    expect(OWNER_ROUTES).toContain("/admin/self-posts");
    expect(read("src/App.tsx")).toMatch(/<Route path="\/admin\/self-posts" element=\{<ForceDark><OwnerOnly><AdminSelfPosts \/><\/OwnerOnly><\/ForceDark>\} \/>/);
    const page = read("src/pages/admin/SelfPosts.tsx");
    expect(page).toMatch(/<AdminAuthGate>\s*<SelfPostQueue \/>\s*<\/AdminAuthGate>/);
    expect(page).toContain("noIndex");
    expect(page).not.toContain("dangerouslySetInnerHTML");
    expect(read("public/robots.txt")).toMatch(/^Disallow: \/admin\/$/m);
    expect(read("public/sitemap.xml")).not.toContain("/admin/self-posts");
    expect(read("src/lib/self-post/admin-api.ts")).toContain("adminAuthHeaders()");
  });

  it("shows the poster's text as text and the apply URL as text", async () => {
    mount();
    await screen.findByTestId("waiting-item");
    const item = screen.getByTestId("waiting-item");
    expect(item.querySelector("script")).toBeNull();
    expect(item.querySelector("b")).toBeNull();
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
    expect(item.textContent).toContain("<b>Engineer</b>");
    expect([...item.querySelectorAll("a")].map((a) => a.getAttribute("href"))).not.toContain("https://evil.example/phish");
    expect(item.querySelector("mark")?.textContent).toBe("deposit");
  });

  it("approve sends the revision on screen; reject without a reason sends nothing", async () => {
    const sent = mount();
    await screen.findByTestId("waiting-item");
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(sent.filter((s) => s.action === "admin-decide")).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(sent.filter((s) => s.action === "admin-decide")).toHaveLength(1));
    expect(sent.find((s) => s.action === "admin-decide")!.body).toEqual({ postId: ITEM.post.id, rev: 3, decision: "approve" });
  });

  it("approve the owner cancels at the confirm sends nothing", async () => {
    const sent = mount();
    await screen.findByTestId("waiting-item");
    vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await new Promise((r) => setTimeout(r, 20));
    expect(sent.filter((s) => s.action === "admin-decide")).toEqual([]);
  });
});
