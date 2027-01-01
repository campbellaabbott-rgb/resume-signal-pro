// @vitest-environment node
/**
 * THE SETTINGS CARDS' AND SIGN-IN PAGE'S NEW WORDS EXIST IN NINE LANGUAGES
 * (feat/1219-account-settings). Every literal settingsCards.* key the cards
 * ask for is in the account-settings shard of every language, every new auth.*
 * key is in each auth file, no translation is the English left in place, and
 * en-GB says CV where English says resume.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { codeOf } from "./helpers/strip-comments";

const root = resolve(__dirname, "../..");
const LANGS = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];
const FILES = [
  "src/pages/Auth.tsx",
  "src/components/account/NotificationsPanel.tsx",
  "src/components/account/DataPrivacyCard.tsx",
  "src/components/account/SecurityCard.tsx",
  "src/components/account/ConnectedAIsCard.tsx",
  "src/components/account/WithdrawalPanel.tsx",
  "src/components/account-settings/CardBoundary.tsx",
  "src/lib/settings-call.ts",
];
const NEW_AUTH = ["auth.timeout", "auth.network", "auth.confirmAnyDevice", "auth.confirm.signupBody", "auth.confirm.signupTitle", "auth.confirm.signupExpired"];

const read = (f: string) => readFileSync(resolve(root, f), "utf8");
const json = (f: string) => JSON.parse(read(f)) as Record<string, unknown>;
const at = (o: unknown, k: string) => k.split(".").reduce<unknown>((x, p) => (x && typeof x === "object" ? (x as Record<string, unknown>)[p] : undefined), o);
const keysIn = (src: string, root: string) =>
  [...new Set([...codeOf(src).matchAll(new RegExp(`\\bt\\(\\s*["'](${root}\\.[A-Za-z0-9_.]+)["']`, "g"))].map((m) => m[1]))];

describe("the settings cards' strings", () => {
  const used = FILES.flatMap((f) => keysIn(read(f), "settingsCards"));
  it("are asked for at all", () => expect(used.length).toBeGreaterThan(20));

  it.each(LANGS)("%s holds every one", (lng) => {
    const shard = json(`src/i18n/shards/account-settings/${lng}.json`);
    expect(used.filter((k) => typeof at(shard, k) !== "string")).toEqual([]);
  });

  it.each(LANGS.filter((l) => !l.startsWith("en")))("%s is translated, not English left in place", (lng) => {
    const en = json("src/i18n/shards/account-settings/en.json");
    const mine = json(`src/i18n/shards/account-settings/${lng}.json`);
    const same = used.filter((k) => at(mine, k) === at(en, k) && !/^[\w\s.-]+\.json\.?$/.test(String(at(en, k))));
    expect(same).toEqual([]);
  });
});

describe("the sign-in page's new strings", () => {
  it("are the keys Auth.tsx asks for", () => {
    // The page's call-failure sentences live in the sign-in pieces it shares
    // with the reset flow (debug D3), so both files are the page's source.
    const src = read("src/pages/Auth.tsx") + read("src/components/auth/shared.tsx");
    for (const k of NEW_AUTH) expect(keysIn(src, "auth")).toContain(k);
  });
  it.each(LANGS)("%s holds every one", (lng) => {
    const auth = json(`src/i18n/auth/${lng}.json`);
    expect(NEW_AUTH.filter((k) => typeof at(auth, k) !== "string")).toEqual([]);
  });
});

describe("en-GB", () => {
  it("says CV where English says resume", () => {
    expect(String(at(json("src/i18n/auth/en.json"), "auth.confirmAnyDevice"))).toMatch(/resume/);
    expect(String(at(json("src/i18n/auth/en-GB.json"), "auth.confirmAnyDevice"))).toMatch(/\bCV\b/);
    expect(read("src/i18n/shards/account-settings/en-GB.json")).not.toMatch(/r[eé]sum[eé](?!-booster)/i);
  });
});
