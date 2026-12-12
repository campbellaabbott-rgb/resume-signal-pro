/**
 * EVERY FIELD PAGE IS IN THE FOOTER (SEO audit 2026-11-28, upgrade 6).
 *
 * Only the home page linked field pages, six of the seventeen, so most
 * /jobs/field/<slug> pages had no link from any other page. The footer, the
 * app's and the one the bake writes, now links all seventeen, each named by
 * the board's own filter label in every locale. Three labels were renamed
 * along the way so a searcher's words are in them; they are pinned here.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { APP_FOOTER_LINKS, BAKED_FOOTER_LINKS, FIELD_PAGE_LINKS, siteLinkLabel } from "../lib/site-links";
import { BOARD_CATEGORY_SLUGS } from "../lib/job-board-categories";

const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"] as const;
const locale = (l: string) => JSON.parse(readFileSync(resolve(__dirname, `../i18n/locales/${l}.json`), "utf8"));
const FIELD_PATHS = BOARD_CATEGORY_SLUGS.map((s) => `/jobs/field/${s}`);

describe("every field page is in the footer", () => {
  it("FIELD_PAGE_LINKS is the board's slug list, in its order, each keyed to the board's filter label", () => {
    expect(FIELD_PAGE_LINKS.map((l) => l.to)).toEqual(FIELD_PATHS);
    expect(FIELD_PAGE_LINKS.map((l) => l.key)).toEqual(BOARD_CATEGORY_SLUGS.map((s) => `jobsPage.categories.${s}`));
  });

  it("the app's footer and the baked footer both link all seventeen", () => {
    for (const links of [APP_FOOTER_LINKS, BAKED_FOOTER_LINKS]) {
      const tos = links.map((l) => l.to);
      for (const p of FIELD_PATHS) expect(tos).toContain(p);
    }
  });

  it("every locale names every field and the row's heading", () => {
    for (const l of LOCALES) {
      const j = locale(l);
      expect(typeof j.footer?.jobsByField === "string" && j.footer.jobsByField.trim().length > 0, `${l} footer.jobsByField`).toBe(true);
      for (const link of FIELD_PAGE_LINKS) {
        const label = siteLinkLabel(link, j);
        expect(label.trim().length, `${l} ${link.key}`).toBeGreaterThan(0);
      }
    }
  });

  it("the three renamed labels carry the searcher's words", () => {
    const pinned: Record<string, [string, string, string]> = {
      en: ["Customer Service & Support", "HR & Recruiting", "Security & Cybersecurity"],
      "en-GB": ["Customer Service & Support", "HR & Recruitment", "Security & Cybersecurity"],
      de: ["Kundenservice & Support", "HR & Recruiting", "Sicherheit & Cybersecurity"],
      es: ["Atención al cliente y soporte", "RR. HH. y selección", "Seguridad y ciberseguridad"],
      fr: ["Service client & support", "RH & recrutement", "Sécurité & cybersécurité"],
      hi: ["कस्टमर सर्विस और सपोर्ट", "एचआर और भर्ती", "सुरक्षा और साइबर सुरक्षा"],
      nl: ["Klantenservice & support", "HR & recruitment", "Beveiliging & cybersecurity"],
      pt: ["Atendimento ao cliente e suporte", "RH e recrutamento", "Segurança e cibersegurança"],
      tl: ["Customer service at suporta", "HR at recruitment", "Seguridad at cybersecurity"],
    };
    for (const l of LOCALES) {
      const c = locale(l).jobsPage.categories;
      expect([c.customer, c.people_hr, c.security], l).toEqual(pinned[l]);
    }
    const fb = Object.fromEntries(FIELD_PAGE_LINKS.map((x) => [x.to, x.fallback]));
    expect([fb["/jobs/field/customer"], fb["/jobs/field/people_hr"], fb["/jobs/field/security"]]).toEqual(pinned.en);
  });
});
