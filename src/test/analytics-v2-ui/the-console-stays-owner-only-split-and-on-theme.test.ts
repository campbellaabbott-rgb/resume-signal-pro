/**
 * THE CONSOLE STAYS OWNER-ONLY, OUT OF THE PUBLIC BUNDLE, AND ON THEME.
 *   - /admin/analytics is a lazy route inside ForceDark + OwnerOnly (noindex),
 *     and the page still renders AdminAuthGate and SEO noIndex;
 *   - no admin file statically imports the dashboard into a public page, and
 *     nothing outside src/pages/admin imports the analytics console;
 *   - no file of the console logs to the console, stores anything, or names
 *     the password (it only sends the stored key through adminAuthHeaders);
 *   - every file uses design tokens only (the raw-palette rules) and formats
 *     numbers and dates with an explicit English locale.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { codeOf } from "../helpers/strip-comments";

const ROOT = resolve(__dirname, "../../..");
const read = (f: string) => readFileSync(resolve(ROOT, f), "utf8");
const DIR = "src/pages/admin/analytics";
const FILES = ["src/pages/admin/UserAnalytics.tsx", ...readdirSync(resolve(ROOT, DIR)).map((f) => `${DIR}/${f}`)];

const COLORS = "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const UTIL = "text|bg|border|ring|ring-offset|from|via|to|fill|stroke|outline|divide|placeholder|shadow|decoration|accent|caret";
const RULES: RegExp[] = [
  new RegExp(`(?<![\\w-])(?:[a-z-]+:)*(?:${UTIL})-(?:${COLORS})-\\d{2,3}(?:\\/\\d{1,3})?(?![\\w-])`, "g"),
  new RegExp(`(?<![\\w-])(?:[a-z-]+:)*(?:${UTIL})-(?:white|black)(?:\\/\\d{1,3})?(?![\\w-])`, "g"),
  /\[#[0-9a-fA-F]{3,8}\]|className="[^"]*#[0-9a-fA-F]{3,8}\b/g,
  /(?<![\w-])(?:[a-z-]+:)*text-\[\d+(?:\.\d+)?(?:px|rem|em)\]/g,
  /(?<![\w-])(?:[a-z-]+:)*text-[a-z]+(?:-[a-z]+)*\/\d{1,3}(?![\w-])/g,
  /(?<![\w-])(?!(?:disabled|peer-disabled|data-\[disabled\]|aria-disabled|group-disabled):)(?:[a-z-]+:)*opacity-(?!0(?![\d])|100(?![\d]))\d{1,3}(?![\w-])/g,
];

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { if (!/node_modules|test/.test(f)) walk(p, out); }
    else if (/\.(tsx?|jsx?)$/.test(f)) out.push(relative(ROOT, p));
  }
  return out;
}

describe("owner-only and split", () => {
  it("the route is lazy, inside ForceDark and OwnerOnly", () => {
    const app = read("src/App.tsx");
    expect(app).toMatch(/const UserAnalytics = lazy\(\(\) => import\("\.\/pages\/admin\/UserAnalytics"\)\);/);
    expect(app).toMatch(/<Route path="\/admin\/analytics" element=\{<ForceDark><OwnerOnly><UserAnalytics \/><\/OwnerOnly><\/ForceDark>\} \/>/);
    expect(app).not.toMatch(/import\s+UserAnalytics\s+from/);
    expect(app).not.toMatch(/from "\.\/pages\/admin\/analytics/);
  });

  it("the page keeps the password gate and noindex", () => {
    const page = codeOf(read("src/pages/admin/UserAnalytics.tsx"));
    expect(page).toMatch(/<AdminAuthGate>\s*<Dashboard \/>\s*<\/AdminAuthGate>/);
    expect(page).toMatch(/noIndex/);
  });

  it("nothing outside the admin pages imports the console", () => {
    const users = walk(resolve(ROOT, "src")).filter((f) => !f.startsWith("src/pages/admin/") && /pages\/admin\/(analytics|UserAnalytics)/.test(read(f)) && !/App\.tsx$/.test(f));
    expect(users).toEqual([]);
  });
});

describe("no secret, no log, no storage", () => {
  for (const f of FILES) {
    it(f, () => {
      const src = codeOf(read(f));
      expect(src).not.toMatch(/console\.(log|info|debug|warn|error)\(/);
      expect(src).not.toMatch(/localStorage|sessionStorage|document\.cookie/);
      expect(src).not.toMatch(/password\s*[:=]/i);
      expect(src).not.toMatch(/Cam_\d/);
      expect(src).not.toMatch(/x-admin-key/i);
    });
  }
});

describe("tokens and locale", () => {
  for (const f of FILES) {
    it(`${f}: no raw palette, every toLocale call names its locale`, () => {
      const src = codeOf(read(f));
      expect(RULES.flatMap((re) => [...src.matchAll(re)].map((m) => m[0]))).toEqual([]);
      for (const m of src.matchAll(/\.toLocale(?:String|DateString|TimeString)\(([^)]*)\)?/g)) expect(m[1], m[0]).toMatch(/^"en-US"/);
      for (const m of src.matchAll(/new Intl\.(?:DateTimeFormat|NumberFormat)\(([^,)]*)/g)) expect(m[1], m[0]).toMatch(/^"en-(US|CA)"/);
    });
  }
});
