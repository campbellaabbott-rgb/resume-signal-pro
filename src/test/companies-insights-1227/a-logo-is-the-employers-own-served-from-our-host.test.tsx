/**
 * A LOGO IS THE EMPLOYER'S OWN, SERVED FROM OUR HOST
 * (public/logos/, src/components/companies/CompanyLogo.tsx).
 *
 * Each logo file was fetched once from the employer's own domain and is
 * recorded in public/logos/manifest.json with the address it came from and
 * the date. The list the component reads, the files and the manifest agree;
 * every file is a 64 px square PNG; every logo belongs to a well-known
 * employer. On the page a logo is decorative (alt=""), sized up front (no
 * layout shift), lazy unless asked otherwise, and an employer without one,
 * or a file that fails to load, shows the initials mark.
 */
import { describe, expect, it } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { CompanyLogo, logoFor, logoSlug } from "@/components/companies/CompanyLogo";
import { companyInitials, markTint } from "@/components/companies/CompanyMark";
import { LOGO_SLUGS } from "@/components/companies/logo-slugs";
import { WELL_KNOWN } from "@/components/companies/well-known";

const DIR = resolve(__dirname, "../../../public/logos");
const MANIFEST = JSON.parse(readFileSync(resolve(DIR, "manifest.json"), "utf8")) as {
  fetched: string;
  logos: Record<string, { employer: string; file: string; source: string; requested: string; found: string; fetched: string }>;
};

describe("the logo files", () => {
  const files = readdirSync(DIR).filter((f) => f !== "manifest.json");

  it("are exactly the list the component reads, each with a manifest entry", () => {
    expect(LOGO_SLUGS.size).toBeGreaterThan(0);
    expect(files.map((f) => f.replace(/\.png$/, "")).sort()).toEqual([...LOGO_SLUGS].sort());
    expect(Object.keys(MANIFEST.logos).sort()).toEqual([...LOGO_SLUGS].sort());
  });

  it("cover most of the well-known list", () => {
    expect(LOGO_SLUGS.size).toBeGreaterThanOrEqual(120);
  });

  it("are each a 64 px square PNG", () => {
    for (const f of files) {
      const b = readFileSync(resolve(DIR, f));
      expect(b.subarray(0, 8).toString("hex"), f).toBe("89504e470d0a1a0a");
      expect([b.readUInt32BE(16), b.readUInt32BE(20)], f).toEqual([64, 64]);
      expect(b.length, f).toBeLessThan(16_000);
    }
  });

  it("each belong to a well-known employer and record where and when they were fetched", () => {
    const names = new Map(WELL_KNOWN.map((e) => [logoSlug(e.name), e.name]));
    for (const [slug, m] of Object.entries(MANIFEST.logos)) {
      expect(names.get(slug), slug).toBe(m.employer);
      expect(m.file).toBe(`/logos/${slug}.png`);
      expect(m.source, slug).toMatch(/^https:\/\/[^/]+\//);
      expect(m.requested, slug).toMatch(/^https:\/\/[^/]+\//);
      expect(m.found, slug).toMatch(/apple-touch-icon|icon|favicon/);
      expect(m.fetched).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe("the logo on the page", () => {
  const withLogo = WELL_KNOWN.find((e) => LOGO_SLUGS.has(logoSlug(e.name)))!;

  it("names the slug the way the files do", () => {
    expect(logoSlug("The Home Depot")).toBe("the-home-depot");
    expect(logoSlug("Johnson & Johnson")).toBe("johnson-and-johnson");
    expect(logoSlug("Macy's")).toBe("macys");
    expect(logoSlug("Mondelēz International")).toBe("mondelez-international");
  });

  it("is found by any of the employer's boards, and by no other board", () => {
    expect(logoFor(withLogo.tokens)).toBe(`/logos/${logoSlug(withLogo.name)}.png`);
    expect(logoFor(["some-other-board"])).toBeNull();
  });

  it("is decorative, sized up front and lazy unless asked otherwise", () => {
    const { container, rerender } = render(<CompanyLogo name={withLogo.name} tokens={withLogo.tokens} />);
    const img = container.querySelector("img[data-company-logo]")!;
    expect(img.getAttribute("alt")).toBe("");
    expect(img.getAttribute("width")).toBe("44");
    expect(img.getAttribute("height")).toBe("44");
    expect(img.getAttribute("loading")).toBe("lazy");
    rerender(<CompanyLogo name={withLogo.name} tokens={withLogo.tokens} eager />);
    expect(container.querySelector("img")!.getAttribute("loading")).toBe("eager");
  });

  it("falls back to the initials mark without a logo, and when the file fails", () => {
    const none = render(<CompanyLogo name="Acme Rockets" tokens={["acme"]} />);
    expect(none.container.querySelector("img")).toBeNull();
    expect(none.container.querySelector("[data-company-mark]")?.textContent).toBe("AR");
    const broken = render(<CompanyLogo name={withLogo.name} tokens={withLogo.tokens} />);
    fireEvent.error(broken.container.querySelector("img")!);
    expect(broken.container.querySelector("img")).toBeNull();
    expect(broken.container.querySelector("[data-company-mark]")).not.toBeNull();
  });
});

describe("the initials mark, while no logo stands in", () => {
  it("takes one letter from a one-word name and two from a longer one", () => {
    expect(companyInitials("NVIDIA")).toBe("N");
    expect(companyInitials("Stripe")).toBe("S");
    expect(companyInitials("The Home Depot")).toBe("HD");
    expect(companyInitials("Johnson & Johnson")).toBe("JJ");
    expect(companyInitials("")).toBe("·");
  });

  it("wears a theme tint chosen by the name, the same every time, and not all the same", () => {
    const names = ["Acme", "Bolt", "Cora", "Dune", "Echo", "Fern", "Gale", "Hive"];
    for (const n of names) {
      expect(markTint(n)).toBe(markTint(n));
      expect(markTint(n)).toMatch(/^bg-(primary|signal|success|warning)-tint$/);
    }
    expect(new Set(names.map(markTint)).size).toBeGreaterThan(1);
    const { container } = render(<CompanyLogo name="Acme Rockets" tokens={["acme"]} />);
    expect(container.querySelector("[data-company-mark]")!.className).toContain(markTint("Acme Rockets"));
  });
});

