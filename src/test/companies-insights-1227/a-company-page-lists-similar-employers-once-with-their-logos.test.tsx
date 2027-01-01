// @vitest-environment jsdom
/**
 * COMPANIES ROUND 17 (2027-01-01): SIMILAR EMPLOYERS ON THE COMPANY PAGE.
 *
 * WHAT WAS WRONG.
 *  1. The same six employers were drawn twice on every employer page: in the
 *     desktop rail (or after the first page of results on a phone) and again
 *     full width at the page's foot, under the older roles (Jobs.tsx mounted
 *     <SimilarCompanies> unconditionally beside the lander's own placements).
 *     Measured on dev 2027-01-01, /jobs/company/anthropic: rail 362 px + foot
 *     198 px at 1024; inline 336 px + foot 392 px at 375.
 *  2. A row was a bare name: no logo, where the directory shows the same
 *     employer's own logo or tinted initials.
 *  3. The list led nowhere past its six rows: no way to the field's own page
 *     (/jobs/field/<slug>), where every employer hiring in the field is.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import "@/i18n";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn(async () => ({ data: [], error: null })), from: vi.fn(), functions: { invoke: vi.fn() } } }));

import { SimilarCompaniesView, similarFootPlacement, type SimilarRow } from "@/components/jobs/SimilarCompanies";
import { buildLanderModel, type LanderInput } from "@/lib/company/lander-model";

afterEach(() => cleanup());

const ROOT = resolve(__dirname, "../../..");
const row = (company: string, token: string, category = "engineering"): SimilarRow => ({
  company, company_token: token, open_roles: 40, employees: null, employee_basis: null, category,
});
const minsAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
const input = (o: Partial<LanderInput> = {}): LanderInput => ({
  token: "anthropic", storedName: "Anthropic", bakedName: null, cachedName: null,
  listTotal: 216, listFloor: false, feedTotal: 216, feedFloor: false, feedAsOf: minsAgo(30),
  boardReadAt: minsAgo(46), source: "greenhouse", agency: false, collision: null, isUsajobs: false,
  loading: false, error: false, budgetRefusal: false, gated: { verdict: "no-pattern", withheld: null },
  verdict: "positive", growth: "grew", layoffRows: 0, visitorFilters: [], ...o,
});

describe("the company page draws its similar employers once", () => {
  const list = { postingOpen: false, results: "list" as const };
  it("an employer page with results places them itself (rail, phone list after page one): the foot draws none", () => {
    const model = buildLanderModel(input());
    expect(model.sections.similar).toBe(true);
    expect(similarFootPlacement(model, list)).toBeNull();
  });

  it("a board with no open roles shows them in its empty state: the foot draws none, in any state", () => {
    const model = buildLanderModel(input({ listTotal: 0, feedTotal: 0 }));
    expect(model.variant).toBe("zero");
    for (const results of ["loading", "list", "none"] as const) {
      expect(similarFootPlacement(model, { postingOpen: false, results })).toBeNull();
      expect(similarFootPlacement(model, { postingOpen: true, results })).toBeNull();
    }
  });

  it("an opened posting takes the desktop rail's place: the foot carries them on a desktop only", () => {
    expect(similarFootPlacement(buildLanderModel(input()), { postingOpen: true, results: "list" })).toBe("desktop");
  });

  it("no results list (a filter that matched nothing, an error): the phone loses its list after page one, so the foot carries them on a phone only (review M1)", () => {
    const filtered = buildLanderModel(input({ listTotal: 0, visitorFilters: ["remote"] as never }));
    expect(filtered.variant).not.toBe("zero");
    expect(similarFootPlacement(filtered, { postingOpen: false, results: "none" })).toBe("phone");
    expect(similarFootPlacement(buildLanderModel(input({ agency: true })), { postingOpen: false, results: "none" })).toBe("phone");
  });

  it("nothing while the list is loading, and nothing where the model has no similar section (uncarried, review L1)", () => {
    expect(similarFootPlacement(buildLanderModel(input()), { postingOpen: false, results: "loading" })).toBeNull();
    expect(similarFootPlacement({ sections: { similar: false }, variant: "uncarried" } as never, { postingOpen: false, results: "none" })).toBeNull();
    expect(similarFootPlacement(null, { postingOpen: false, results: "none" })).toBeNull();
  });

  it("Jobs.tsx mounts the foot's <SimilarCompanies> only through that placement, with the list chain's own state", () => {
    const code = readFileSync(resolve(ROOT, "src/pages/Jobs.tsx"), "utf8");
    const mounts = [...code.matchAll(/<SimilarCompanies companyToken=/g)];
    expect(mounts).toHaveLength(1);
    const before = code.slice(Math.max(0, mounts[0].index! - 500), mounts[0].index);
    expect(before).toMatch(/const similarFoot = similarFootPlacement\(landerModel, \{ postingOpen: !!detailJob, results: loading \? "loading" : error \|\| jobs\.length === 0 \? "none" : "list" \}\)/);
    expect(before).toMatch(/similarFoot === "desktop" \? "hidden lg:block" : "lg:hidden"/);
  });
});

describe("a similar employer's row shows its logo or its initials", () => {
  it("a well-known employer with a logo on our host shows it; any other board shows its tinted initials", async () => {
    render(<MemoryRouter><SimilarCompaniesView rows={[row("OpenAI", "openai"), row("Initech Systems", "initech")]} variant="rail" /></MemoryRouter>);
    await waitFor(() => expect(document.querySelector("img[data-company-logo]")).not.toBeNull());
    const img = document.querySelector("img[data-company-logo]")!;
    expect(img.getAttribute("src")).toBe("/logos/openai.png");
    // Decorative: the name is printed beside it.
    expect(img.getAttribute("alt")).toBe("");
    const rows = [...document.querySelectorAll("[data-similar-list] > li")];
    expect(rows).toHaveLength(2);
    expect(rows[1].querySelector("[data-company-mark]")?.textContent).toBe("IS");
    expect(rows[1].querySelector("img")).toBeNull();
    // The link's name is still the employer's name alone.
    expect(screen.getByRole("link", { name: "OpenAI" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Initech Systems" })).toBeTruthy();
  });

  it("the logo and the initials stand in the same 32 px box, so a late logo moves nothing", async () => {
    render(<MemoryRouter><SimilarCompaniesView rows={[row("OpenAI", "openai"), row("Initech Systems", "initech")]} variant="rail" /></MemoryRouter>);
    await waitFor(() => expect(document.querySelector("img[data-company-logo]")).not.toBeNull());
    for (const el of [document.querySelector("img[data-company-logo]")!, document.querySelector("[data-company-mark]")!]) {
      expect(el.className).toMatch(/\bh-8\b/);
      expect(el.className).toMatch(/\bw-8\b/);
    }
  });

  it("a logo chunk that fails to load leaves the initials, never an error in the page (review L2)", () => {
    const code = readFileSync(resolve(ROOT, "src/components/jobs/SimilarCompanies.tsx"), "utf8");
    expect(code).toMatch(/import\("@\/components\/companies\/CompanyLogo"\)[\s\S]{0,120}\.catch\(\(\) => \(\{ default: [\s\S]{0,120}<CompanyMark/);
  });

  it("the module does not import the well-known list itself (the logo map stays in the directory's lazy chunk)", () => {
    const code = readFileSync(resolve(ROOT, "src/components/jobs/SimilarCompanies.tsx"), "utf8");
    expect(code).not.toMatch(/^import[^;]*from "@\/components\/companies\/(CompanyLogo|well-known|logo-slugs)"/m);
    expect(code).toMatch(/lazy\(\(\) => import\("@\/components\/companies\/CompanyLogo"\)/);
  });
});

describe("the list ends with a link to the field's own page", () => {
  it("a board category links /jobs/field/<slug> under its own label", () => {
    render(<MemoryRouter><SimilarCompaniesView rows={[row("Accenture", "accenture~wd103~AccentureCareers"), row("Leidos", "leidos")]} variant="inline" /></MemoryRouter>);
    const link = document.querySelector("a[data-similar-field-link]")!;
    expect(link.getAttribute("href")).toBe("/jobs/field/engineering");
    expect(link.textContent).toBe("See all Engineering & IT jobs");
  });

  it("a category with no field page of its own (other) prints no link", () => {
    render(<MemoryRouter><SimilarCompaniesView rows={[row("Acme", "acme", "other")]} variant="inline" /></MemoryRouter>);
    expect(document.querySelector("a[data-similar-field-link]")).toBeNull();
  });

  it("the phone list puts two names side by side from 420 px", () => {
    render(<MemoryRouter><SimilarCompaniesView rows={[row("Accenture", "accenture~wd103~AccentureCareers"), row("Leidos", "leidos")]} variant="inline" /></MemoryRouter>);
    expect(document.querySelector("[data-similar-list]")!.className).toMatch(/min-\[420px\]:grid-cols-2/);
  });

  it("every locale's company shard says the link with the field in it", () => {
    for (const lng of ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"]) {
      const shard = JSON.parse(readFileSync(resolve(ROOT, `src/i18n/shards/company/${lng}.json`), "utf8"));
      const v = shard.companyProfile?.similar?.fieldLink;
      expect(typeof v, lng).toBe("string");
      expect(v, lng).toContain("{{field}}");
    }
  });
});
