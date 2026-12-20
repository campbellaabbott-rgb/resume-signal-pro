/**
 * ACCOUNT ROUND 3 (2026-12-19), the small lines a reader of another language
 * saw in English or in the wrong number:
 *  - a scan with no label was named "resume · Dec 1, 2026" (or its raw
 *    industry slug) with an English date on a Spanish page;
 *  - "posted {{n}}d ago", "{{n}}-week streak" and "{{n}} sent" had one form,
 *    so Spanish read "1 enviadas"; they are plural now, es/fr/pt with _many;
 *  - the interview date box forced a dark date picker on the light theme.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import i18n, { loadLocale } from "@/i18n";
import { industryName, versionName } from "@/lib/version-name";
import { WeeklyGoal } from "@/components/account/WeeklyGoal";

const root = resolve(__dirname, "../../..");
const shard = (l: string) => JSON.parse(readFileSync(resolve(root, `src/i18n/shards/account/${l}.json`), "utf8")).accountView as Record<string, string>;
const LOCALES = ["en", "en-GB", "de", "es", "fr", "hi", "nl", "pt", "tl"];

afterEach(async () => { cleanup(); await i18n.changeLanguage("en"); });

describe("a scan's name as a résumé version", () => {
  it("is its field and date in the page's language, never the English word resume", async () => {
    await loadLocale("es"); await i18n.changeLanguage("es");
    const t = i18n.t.bind(i18n) as unknown as (k: string, d: string) => string;
    expect(versionName({ label: null, industry: "healthcare", created_at: "2026-12-01T10:00:00Z" }, t, "es")).toBe("Salud · 1 dic 2026");
    expect(versionName({ label: null, industry: "data_science", created_at: "2026-11-10T10:00:00Z" }, t, "es")).toBe("Ciencia de datos · 10 nov 2026");
    expect(versionName({ label: null, industry: null, created_at: "2026-11-10T10:00:00Z" }, t, "es")).toBe("análisis · 10 nov 2026");
    expect(versionName({ label: "Nurse CV", industry: "healthcare", created_at: "2026-11-10T10:00:00Z" }, t, "es")).toBe("Nurse CV");
    // A field the scan report has no word for keeps its own, without underscores.
    expect(industryName("pet_care", t)).toBe("pet care");
  });

  it("Account.tsx no longer names a version with the English fallback", () => {
    const page = readFileSync(resolve(root, "src/pages/Account.tsx"), "utf8");
    expect(page).not.toMatch(/\?\? "resume"/);
    expect(page).toContain("versionName(s, t, lng)");
    expect(page).not.toContain("[color-scheme:dark]");
  });
});

describe("counted lines have their plural forms", () => {
  it.each(["jfyPostedDays", "goalStreak", "versionSentCount"])("%s has _one and _other in all nine, and _many in es, fr and pt", (k) => {
    for (const l of LOCALES) {
      const s = shard(l);
      expect(s[`${k}_one`], `${l} ${k}_one`).toMatch(/\{\{n\}\}/);
      expect(s[`${k}_other`], `${l} ${k}_other`).toMatch(/\{\{n\}\}/);
      if (["es", "fr", "pt"].includes(l)) expect(s[`${k}_many`], `${l} ${k}_many`).toMatch(/\{\{n\}\}/);
      expect(s[k], `${l} ${k} single form left`).toBeUndefined();
    }
    expect(shard("es")[`${k}_one`]).not.toBe(shard("es")[`${k}_other`]);
  });

  it("a one-week streak reads in the singular in Spanish", async () => {
    await loadLocale("es"); await i18n.changeLanguage("es");
    // A goal of 1, met this week only: a one-week streak.
    localStorage.setItem("rb:weekly-apply-goal:u1", "1");
    const now = new Date("2026-12-19T12:00:00");
    render(<WeeklyGoal userId="u1" rows={[{ status: "applied", applied_at: "2026-12-15" }]} now={now} />);
    expect(screen.getByTestId("weekly-goal-streak").textContent).toBe("Racha de 1 semana");
  });
});
