// THE COMPANY PAGE'S OPENING ANSWER, FOR A PERSON (SEO + GEO round 52).
//
// The baked page prints this paragraph for crawlers and AI readers
// (scripts/prerender-pages.mjs companyLanderPage, data-company-answer); this
// prints the same sentences for a person, in their language, from the same
// two readers the bake reads: get_company_intel (shared with the intel panel
// while both are in flight) and get_company_directory_facts for this one
// board. companyAnswer applies every gate; nothing here decides a figure.
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { inflight } from "@/lib/company/inflight";
import { count as fmtCount, date as fmtDate } from "@/lib/format";
import { ANSWER_EN, answerInputFromReads, companyAnswer, renderAnswer, type AnswerKey, type CompanyAnswerInput } from "@/lib/answers/company-answer";
import { useDirectoryFacts } from "@/components/companies/use-directory-facts";

/** The UTC day of a stamp, as the bake takes it (Date.parse, never the string's own offset). */
const utcDay = (iso: string | null | undefined): string | null => {
  const t = typeof iso === "string" ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
};

type Rpc = (f: string, a?: Record<string, unknown>) => Promise<{ data: unknown; error?: unknown }>;

/** The raw get_company_intel answer and the day it arrived, or nulls. */
function useRawIntel(token: string, enabled: boolean): { intel: unknown; readOn: string | null } {
  const [state, setState] = useState<{ intel: unknown; readOn: string | null }>({ intel: null, readOn: null });
  useEffect(() => {
    let cancelled = false;
    if (!token || !enabled) { setState({ intel: null, readOn: null }); return; }
    // The same key and the same answer as useCompanyIntel, so a page that
    // mounts both in one commit asks once.
    inflight(`get_company_intel:${token}`, async () => {
      const { data, error } = await (supabase as unknown as { rpc: Rpc }).rpc("get_company_intel", { p_token: token });
      return error ? null : data;
    }).then((data) => {
      if (!cancelled) setState({ intel: data ?? null, readOn: data ? new Date().toISOString().slice(0, 10) : null });
    }).catch(() => { if (!cancelled) setState({ intel: null, readOn: null }); });
    return () => { cancelled = true; };
  }, [token, enabled]);
  return state;
}

export function CompanyAnswer({ token, kind }: { token: string; kind: CompanyAnswerInput["kind"] }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "en";
  const enabled = kind === "employer";
  const { intel, readOn } = useRawIntel(token, enabled);
  const asked = useMemo(() => (enabled ? [token] : []), [enabled, token]);
  const facts = useDirectoryFacts(asked, enabled);
  const row = facts.byToken[token] ?? null;
  const mix = row
    ? { read: row.read, remote: row.remote, hybrid: row.hybrid, onsite: row.onsite, pay: row.pay, entry: row.entry ?? null, readOn: utcDay(row.readAt) }
    : null;
  const parts = companyAnswer(answerInputFromReads({
    intel, intelOn: readOn, mix, kind,
    // A field the locale does not name is left out, as the bake leaves it out.
    fieldLabel: (slug) => (i18n.exists(`jobsPage.categories.${slug}`) ? t(`jobsPage.categories.${slug}`) : null),
    countryName: (code) => { try { return new Intl.DisplayNames([lang], { type: "region" }).of(code) ?? null; } catch { return null; } },
  }));
  if (!parts.length) return null;
  const text = renderAnswer(parts, {
    template: (key: AnswerKey) => t(`boardUi.answer.${key}`, ANSWER_EN[key]),
    num: (n) => fmtCount(n, { lng: lang }),
    day: (d) => fmtDate(d, { lng: lang }),
  });
  return <p className="text-sm text-muted-foreground" data-company-answer="">{text}</p>;
}
