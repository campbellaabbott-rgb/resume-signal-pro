// @vitest-environment node
/**
 * THE LLMS.TXT /roles LINE SAYS WHAT A ROLE PAGE PRINTS (SEO audit
 * 2026-12-22, S22-03; carried from 2026-12-08, S08-18 and 2026-11-28).
 *
 * public/llms.txt told answer engines each /roles page carried "adjacent
 * titles". Read live on 2026-12-22 (/roles/software-developer, Googlebot UA),
 * a role page's sections are "Core skills per the U.S. Department of Labor",
 * "Keywords from the <industry> tables", "Certifications in the <industry>
 * tables" and "Other titles in the <industry> tables": the other titles are
 * the industry table's, not titles judged adjacent to this one. The line now
 * names those four sections, and this test ties it to the copy the pages
 * print (src/lib/role-page-copy.ts, the bake's O*NET heading).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { roleListCopy } from "@/lib/role-page-copy";

const root = join(__dirname, "../../..");
const line = readFileSync(join(root, "public/llms.txt"), "utf8").split("\n").find((l) => l.startsWith("- Role keyword pages"))!;

describe("the /roles line of llms.txt", () => {
  it("exists", () => {
    expect(line).toBeTruthy();
  });

  it("claims no 'adjacent titles', which no role page prints", () => {
    expect(line).not.toMatch(/adjacent/i);
  });

  it("names each section a role page prints, in the pages' own terms", () => {
    const copy = roleListCopy("Software Developer", "Technology");
    expect(copy.keywordsHeading).toMatch(/^Keywords from the .* tables$/);
    expect(copy.certsHeading).toMatch(/^Certifications in the .* tables$/);
    expect(copy.relatedHeading).toMatch(/^Other titles in the .* tables$/);
    expect(readFileSync(join(root, "scripts/prerender-seo.mjs"), "utf8")).toContain('"Core skills per the U.S. Department of Labor"');
    expect(line).toMatch(/core skills from O\*NET \(U\.S\. Dept\. of Labor\)/);
    expect(line).toMatch(/keywords and certifications in its industry's detection tables/);
    expect(line).toMatch(/the other titles in those tables/);
  });
});
