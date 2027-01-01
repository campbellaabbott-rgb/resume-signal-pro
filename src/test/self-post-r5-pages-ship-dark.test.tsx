/**
 * THE POSTER PAGES SHIP DARK (round R5, design 2026-12-31 §2.1).
 *
 * With SELF_POST_OPEN false (as it ships) every poster page shows the
 * "posting opens soon" state, never a form, and makes no call at all; the
 * entry link renders nothing. The preview prints a poster's text as text.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18n from "@/i18n";
import { MOUNT_TEST_BUDGET } from "./helpers/mount-budget";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke: vi.fn() } } }));
vi.mock("@/components/Header", () => ({ Header: () => null }));
vi.mock("@/components/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/seo/SEO", () => ({ SEO: () => null }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" }, session: { access_token: "x" }, loading: false }) }));

import PostAJob from "@/pages/PostAJob";
import EmployerDashboard from "@/pages/employer/EmployerDashboard";
import PostEditor from "@/pages/employer/PostEditor";
import { PostAJobLink } from "@/components/self-post/PostAJobLink";
import { PostPreview } from "@/components/self-post/PostPreview";
import { SELF_POST_OPEN, SELF_POST_PROJECTS_OPEN } from "@/config/self-post";
import { setSelfPostTransport } from "@/lib/self-post/api";
import { emptyDraft } from "@/lib/self-post/form";

afterEach(() => { cleanup(); setSelfPostTransport(null); });

describe("the poster pages ship dark", { timeout: MOUNT_TEST_BUDGET.testTimeout }, () => {
  it("both switches ship off", () => {
    expect(SELF_POST_OPEN).toBe(false);
    expect(SELF_POST_PROJECTS_OPEN).toBe(false);
  });

  for (const [name, Page, path] of [["/post-a-job", PostAJob, "/post-a-job"], ["/employer", EmployerDashboard, "/employer"], ["/employer/post", PostEditor, "/employer/post?kind=role"]] as const) {
    it(`${name} shows "posting opens soon", no form, and calls nothing`, async () => {
      await i18n.changeLanguage("en");
      const calls: string[] = [];
      setSelfPostTransport(async (action) => { calls.push(action); return { status: 200, body: {} }; });
      const { container } = render(<MemoryRouter initialEntries={[path]}><Page /></MemoryRouter>);
      expect(container.querySelector("[data-self-post-opens-soon]")).not.toBeNull();
      expect(container.querySelector("form")).toBeNull();
      expect(container.querySelector("input, textarea, select")).toBeNull();
      expect(screen.getByRole("heading", { name: "Posting opens soon" })).toBeTruthy();
      await new Promise((r) => setTimeout(r, 30));
      expect(calls).toEqual([]);
    });
  }

  it("the explainer offers no post button while closed", () => {
    render(<MemoryRouter><PostAJob /></MemoryRouter>);
    expect(document.querySelector('a[href^="/employer/post"]')).toBeNull();
  });

  it("the entry link renders nothing while closed", () => {
    const { container } = render(<MemoryRouter><PostAJobLink /><PostAJobLink variant="hiring" company="Acme" /></MemoryRouter>);
    expect(container.innerHTML).toBe("");
  });
});

describe("the preview prints the poster's words as text", () => {
  it("markup in a title or description is shown, never run", () => {
    const d = { ...emptyDraft("role"), title: '<img src=x onerror="alert(1)">Engineer', description: "<script>alert(1)</script>\n- <a href=\"javascript:alert(1)\">click</a>", applyUrl: "javascript:alert(1)", country: "US", workMode: "remote" as const, payCurrency: "USD", payPeriod: "year" as const };
    const { container } = render(<MemoryRouter><PostPreview draft={d} poster={{ kind: "company", domain: "acme.com", displayName: "<b>Acme</b>" }} parsed={{ min: 1, max: 2 }} /></MemoryRouter>);
    expect(container.querySelector("script, img, b")).toBeNull();
    expect(container.querySelector('a[href^="javascript"]')).toBeNull();
    expect(container.textContent).toContain("<script>alert(1)</script>");
    expect(container.textContent).toContain("<b>Acme</b>");
  });
});
