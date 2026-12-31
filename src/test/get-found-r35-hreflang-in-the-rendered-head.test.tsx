/**
 * THE RENDERED HEAD HOLDS ONE SET OF LANGUAGE ALTERNATES, AND ONLY THE
 * CURRENT PAGE'S (get-found round 35).
 *
 * The bake writes hreflang links into /industries/<field>, /es/industrias/
 * <field> and the CV pages. React printed its own set beside them on the
 * Spanish page (two of each), none on the English one, and nothing took the
 * baked ones away after an in-app move, so /jobs reached from a field page
 * still named that field's Spanish twin as its alternate.
 */
import { afterEach, describe, expect, it } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { HreflangLinks } from "@/components/seo/HreflangLinks";
import { resetBakedHeadForTests, supersedeBakedAlternates } from "@/components/seo/baked-head";
import { ownedByReact } from "@/lib/prerendered-head";
import { esIndustryCluster } from "@/lib/seo/hreflang";

const SITE = "https://resumebooster.work";

/** Write a baked head for `path` into jsdom, as the bake would, and read it as the document load's. */
function bake(path: string, alternates: Array<[string, string]>) {
  window.history.replaceState({}, "", path);
  document.head.innerHTML = [
    '<meta name="x-prerendered" content="1" />',
    `<link rel="canonical" href="${SITE}${path}" />`,
    ...alternates.map(([hl, href]) => `<link rel="alternate" hreflang="${hl}" href="${SITE}${href}" />`),
  ].join("");
  resetBakedHeadForTests();
}

const alternates = () =>
  [...document.head.querySelectorAll('link[rel="alternate"][hreflang]')].map((n) => ({
    hreflang: n.getAttribute("hreflang"),
    href: n.getAttribute("href"),
    react: ownedByReact(n),
  }));

const healthcare: Array<[string, string]> = [
  ["en", "/industries/healthcare"],
  ["es", "/es/industrias/healthcare"],
  ["x-default", "/industries/healthcare"],
];

afterEach(() => {
  cleanup();
  document.head.innerHTML = "";
  window.history.replaceState({}, "", "/");
});

describe("HreflangLinks over a baked head", () => {
  it("writes the cluster once and the baked copies give way", () => {
    // A baked link React does not render (here a stale "fr") proves the
    // baked set is removed, not merely adopted by React.
    bake("/es/industrias/healthcare", [...healthcare, ["fr", "/fr/stale"]]);
    render(<HreflangLinks cluster={esIndustryCluster("healthcare")} />);
    const now = alternates();
    expect(now.map((a) => a.hreflang)).toEqual(["en", "es", "x-default"]);
    expect(now.every((a) => a.react)).toBe(true);
    expect(now.map((a) => a.href)).toEqual(healthcare.map(([, p]) => `${SITE}${p}`));
  });

  it("writes nothing for a single language, and the page's own baked head stays whole", () => {
    bake("/cv-standards/united-states", [["en", "/cv-standards/united-states"], ["x-default", "/cv-standards/united-states"]]);
    render(<HreflangLinks cluster={{ en: "/cv-standards/united-states" }} />);
    // Nothing React wrote; the baked tags are this address's own, so they stay
    // until the bake stops writing them (r35/bake-hreflang.patch).
    expect(alternates().filter((a) => a.react)).toEqual([]);
    expect(alternates().length).toBe(2);
  });
});

describe("supersedeBakedAlternates", () => {
  it("keeps the baked set on the address it was baked for", () => {
    bake("/industries/healthcare", healthcare);
    supersedeBakedAlternates();
    expect(alternates().length).toBe(3);
  });

  it("removes the baked set once the reader has moved to another address", () => {
    bake("/industries/healthcare", healthcare);
    window.history.pushState({}, "", "/jobs");
    supersedeBakedAlternates();
    expect(alternates()).toEqual([]);
  });

  it("removes a set in a document that was not baked", () => {
    window.history.replaceState({}, "", "/industries/healthcare");
    document.head.innerHTML = healthcare.map(([hl, href]) => `<link rel="alternate" hreflang="${hl}" href="${SITE}${href}" />`).join("");
    resetBakedHeadForTests();
    supersedeBakedAlternates();
    expect(alternates()).toEqual([]);
  });

  it("an in-app move to the Spanish twin leaves React's set alone", () => {
    bake("/industries/healthcare", healthcare);
    window.history.pushState({}, "", "/es/industrias/healthcare");
    render(<HreflangLinks cluster={esIndustryCluster("healthcare")} />);
    const now = alternates();
    expect(now.length).toBe(3);
    expect(now.every((a) => a.react)).toBe(true);
  });
});
