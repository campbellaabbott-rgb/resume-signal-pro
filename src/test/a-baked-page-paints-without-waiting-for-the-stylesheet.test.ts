// @vitest-environment node
/**
 * A BAKED PAGE PAINTS WITHOUT WAITING FOR THE STYLESHEET (owner, 2026-12-08:
 * "content on the site takes a long time to load for users"; Lovable's RUM:
 * first paint 4.24 s, main content 4.33 s at p75 on /).
 *
 * The homepage's largest paint is its first paint, and that paint waited for
 * the HTML and then the render-blocking /assets/index-*.css, each a round trip
 * to the origin. scripts/inline-critical-css.mjs writes each baked page's own
 * rules into a <style> and loads the stylesheet without blocking. Checked by
 * hand on 2026-12-08: the live homepage and a live posting page render
 * pixel-identical with only their critical rules at 1366 and 390 px (15.6 KB
 * and 13.4 KB of the 122 KB). Held here: what is kept, what is dropped, the
 * swap of the link, that only a baked page is touched, and that the build
 * runs the step after the bake without ever failing a publish.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { criticalCss, htmlClasses, inlineCritical, selectorClasses } from "../../scripts/inline-critical-css.mjs";

const CSS = [
  '@font-face{font-family:Inter Fallback;src:local("Arial")}',
  "*,:before,:after{--tw-ring-inset: }",
  "html{line-height:1.5}",
  "[data-theme=dark]{--background: 0 0% 4%}",
  ".container{width:100%}",
  ".unused-thing{color:red}",
  ".min-h-\\[3lh\\]{min-height:3lh}",
  ".text-\\[clamp\\(1\\.875rem\\,8\\.2vw\\,2\\.25rem\\)\\]{font-size:clamp(1.875rem,8.2vw,2.25rem)}",
  ".hover\\:text-foreground:hover{color:hsl(var(--foreground))}",
  ".card .unused-inner{padding:0}",
  ".btn:not(.disabled){cursor:pointer}",
  '.quote:before{content:"{ not a block }"}',
  "@keyframes spin{to{transform:rotate(360deg)}}",
  "@media (min-width:768px){.md\\:text-4xl{font-size:2.25rem}.md\\:unused{color:blue}}",
  "@media (min-width:1024px){.lg\\:only-unused{color:green}}",
].join("");

const HTML = (link = '<link rel="stylesheet" crossorigin href="/assets/index-AbC123.css">') =>
  `<!doctype html><html><head><meta name="x-prerendered" content="1" />${link}</head><body>` +
  `<div class="container"><h1 class="min-h-[3lh] text-[clamp(1.875rem,8.2vw,2.25rem)] md:text-4xl">Live jobs</h1>` +
  `<a class="hover:text-foreground btn quote card" href="/jobs">Jobs</a></div></body></html>`;

describe("the rules a page keeps", () => {
  const crit = criticalCss(CSS, htmlClasses(HTML()));

  it("keeps every rule with no class, the font, the theme and the keyframes", () => {
    for (const s of ["@font-face{", "*,:before,:after{", "html{", "[data-theme=dark]{", "@keyframes spin{"]) expect(crit).toContain(s);
  });

  it("keeps each rule whose classes the page uses, escaped Tailwind names and media blocks included", () => {
    for (const s of [".container{", ".min-h-\\[3lh\\]{", ".text-\\[clamp\\(1\\.875rem", ".hover\\:text-foreground:hover{", ".md\\:text-4xl{", ".btn:not(.disabled){", '.quote:before{content:"{ not a block }"}']) {
      expect(crit, s).toContain(s);
    }
  });

  it("drops rules for classes the page does not use, and a media block left empty", () => {
    for (const s of [".unused-thing", ".card .unused-inner", ".md\\:unused", "lg\\:only-unused", "(min-width:1024px)"]) expect(crit, s).not.toContain(s);
  });

  it("reads a selector's classes through escapes, and not inside :not()", () => {
    expect(selectorClasses(".md\\:text-4xl")).toEqual(["md:text-4xl"]);
    expect(selectorClasses(".min-h-\\[3lh\\]")).toEqual(["min-h-[3lh]"]);
    expect(selectorClasses(".btn:not(.disabled)")).toEqual(["btn"]);
  });
});

describe("the page", () => {
  it("carries its rules in a <style> and loads the stylesheet without blocking paint, with a no-script fallback", () => {
    const out = inlineCritical(HTML(), () => CSS)!;
    expect(out).toMatch(/<style data-critical-css="">[^<]*\.container\{/);
    expect(out).toContain('<link rel="stylesheet" crossorigin href="/assets/index-AbC123.css" media="print" onload="this.media=\'all\'">');
    expect(out).toContain('<noscript><link rel="stylesheet" crossorigin href="/assets/index-AbC123.css"></noscript>');
    const outsideNoscript = out.replace(/<noscript>[\s\S]*?<\/noscript>/g, "");
    expect(outsideNoscript).not.toContain('<link rel="stylesheet" crossorigin href="/assets/index-AbC123.css">');
  });

  it("a page that is not baked, or has no stylesheet link of Vite's shape, or whose stylesheet cannot be read, is left alone", () => {
    expect(inlineCritical(HTML().replace('<meta name="x-prerendered" content="1" />', ""), () => CSS)).toBeNull();
    expect(inlineCritical(HTML(""), () => CSS)).toBeNull();
    expect(inlineCritical(HTML(), () => "")).toBeNull();
  });

  it("a stylesheet that says </style cannot close the inline block early", () => {
    const out = inlineCritical(HTML(), () => '.container{background:url("</style><script>x</script>")}')!;
    expect(out.match(/<\/style>/g)?.length).toBe(1);
  });
});

describe("the build", () => {
  it("runs the step after the bake, and a failure of it never fails a publish", () => {
    const vite = readFileSync("vite.config.ts", "utf8");
    const bake = vite.indexOf('execSync("node scripts/prerender-seo.mjs"');
    const step = vite.indexOf('execSync("node scripts/inline-critical-css.mjs"');
    expect(bake).toBeGreaterThan(-1);
    expect(step).toBeGreaterThan(bake);
    expect(vite.slice(bake, step)).toMatch(/try \{\s*$/);
  });
});
