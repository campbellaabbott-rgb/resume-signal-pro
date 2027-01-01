/**
 * THE ACCOUNT PAGE SPEAKS GERMAN IN ONE REGISTER (account round 4, 2026-12-19).
 *
 * The main locale and the auth strings say "Sie"; the account, account-tools
 * and résumé-upload shards said "du", so one page switched register between
 * cards ("Ihr Konto" over "Jobs für dich"). Every account-facing German shard
 * string now addresses the reader as "Sie".
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../../..");
const read = (p: string) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
const strings = (o: unknown, at = ""): Array<[string, string]> =>
  typeof o === "string" ? [[at, o]] : o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => strings(v, at ? `${at}.${k}` : k)) : [];

const DU = /\b(?:du|dein(?:e[mnrs]?)?|dir|dich|euch|euer)\b|\b(?:versuch|schreib|prüf|füge|folge|lösche|tippe|lass|gib|markiere|erzähl|kenne|warte)\b(?! Sie)/i;
const FILES: Array<[string, (k: string) => boolean]> = [
  ["src/i18n/shards/account/de.json", () => true],
  ["src/i18n/shards/account-tools/de.json", () => true],
  ["src/i18n/shards/ingest-parsers/de.json", (k) => /^ingestParsers\.(refusal|notice)\./.test(k)],
];

describe("account-facing German says Sie", () => {
  for (const [file, inScope] of FILES) {
    it(file, () => {
      const hits = strings(read(file)).filter(([k, v]) => inScope(k) && DU.test(v) && !/\bin Folge\b/.test(v));
      expect(hits.map(([k, v]) => `${k}: ${v}`)).toEqual([]);
    });
  }
  it("positive control: the reference strings are formal and the scan has teeth", () => {
    expect(JSON.stringify(read("src/i18n/auth/de.json"))).toMatch(/\bSie\b/);
    expect(DU.test("Versuch es noch einmal.")).toBe(true);
    expect(DU.test("Jobs für dich")).toBe(true);
    expect(DU.test("Versuchen Sie es noch einmal.")).toBe(false);
  });
});
