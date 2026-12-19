// OLDER ROLES STILL OPEN, ON THE EMPLOYER'S PAGE ONLY (job-board .112, lane longopen-1219).
//
// Roles the employer dated 31-90 days ago that its own Greenhouse, Workable,
// Ashby, Teamtailor or Personio board still listed when the board was last
// read. They live in their own table (job_board_long_open), never in the
// search, and this list is the one place the site asks for them: a separate
// section with its own heading, each row's age printed, and the sentence that
// says the search itself shows only roles dated in the last 30 days, so the
// board's "no dated posting older than 30 days" stays true of the search.
//
// Nothing renders until the board answers rows; a failed read renders nothing.

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ExternalLink } from "lucide-react";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { inflight } from "@/lib/company/inflight";
import { tPlural } from "@/lib/company/plural";
import { ago as fmtAgo, count as fmtCount } from "@/lib/format";

export interface OlderRole {
  id: string;
  title: string;
  location: string | null;
  postedAt: string;
  ageDays: number;
  applyUrl: string | null;
  checkedAt: string;
}

const SHOWN = 10;

/** The board's older roles for one employer, asked once while in flight. Empty until it answers, and on failure. */
export function useOlderRoles(companyToken: string | null | undefined): OlderRole[] {
  const [rows, setRows] = useState<OlderRole[]>([]);
  useEffect(() => {
    let cancelled = false;
    setRows([]);
    if (!companyToken) return;
    inflight(`long-open:${companyToken}`, async () => {
      const { data } = await invokeJobBoard<{ rows?: OlderRole[] }>({ body: { action: "long-open", tokens: [companyToken], limit: 100 } });
      return data;
    }).then((data) => {
      const got = (data as { rows?: unknown } | null)?.rows;
      if (!cancelled && Array.isArray(got)) {
        setRows((got as OlderRole[]).filter((r) => r && typeof r.title === "string" && typeof r.ageDays === "number" && r.ageDays > 30 && r.ageDays <= 90));
      }
    }).catch(() => { /* additive module */ });
    return () => { cancelled = true; };
  }, [companyToken]);
  return rows;
}

const safeUrl = (u: string | null): string | null => (u && /^https:\/\//i.test(u) ? u : null);

export function OlderRolesView({ rows }: { rows: OlderRole[] }) {
  const { t, i18n } = useTranslation();
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  const lng = i18n.language;
  const checked = rows.map((r) => r.checkedAt).filter(Boolean).sort()[0];
  const shown = all ? rows : rows.slice(0, SHOWN);
  const span = { from: fmtCount(31, { lng }), to: fmtCount(90, { lng }), window: fmtCount(30, { lng }) };
  return (
    <section className="container py-8" data-older-roles aria-labelledby="older-roles-heading">
      <h2 id="older-roles-heading" className="text-base font-semibold text-foreground">
        {t("companyProfile.olderRoles.heading", "Older roles still open (posted {{from}}-{{to}} days ago)", span)}
      </h2>
      <p className="text-meta text-muted-foreground mt-0.5 mb-3 max-w-prose">
        {t("companyProfile.olderRoles.lead", "Posted by the employer {{from}} to {{to}} days ago and still listed on its own hiring system when we last read it, {{ago}}. They are kept out of the job search, which shows only roles dated in the last {{window}} days.", { ...span, ago: checked ? fmtAgo(checked, { lng }) : "" })}
      </p>
      <ul className="grid gap-1.5 grid-cols-1 sm:grid-cols-2">
        {shown.map((r) => {
          const href = safeUrl(r.applyUrl);
          const age = tPlural(t, "companyProfile.olderRoles.age", r.ageDays, { n: fmtCount(r.ageDays, { lng }) }, "posted {{n}} day ago", "posted {{n}} days ago");
          const body = (
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-foreground truncate">{r.title}</span>
              <span className="block text-xs text-muted-foreground">{r.location ? `${r.location} · ` : ""}{age}</span>
            </span>
          );
          return (
            <li key={r.id}>
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  title={t("companyProfile.olderRoles.linkTitle", "Opens the employer's own posting")}
                  className="group flex min-h-11 items-center gap-3 rounded-md border border-border bg-card px-3 py-2 hover:border-border-strong hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                >
                  {body}
                  <ExternalLink className="w-4 h-4 text-muted-foreground group-hover:text-primary shrink-0" aria-hidden="true" />
                </a>
              ) : (
                <div className="flex min-h-11 items-center gap-3 rounded-md border border-border bg-card px-3 py-2">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {!all && rows.length > SHOWN && (
        <button type="button" onClick={() => setAll(true)} className="mt-3 min-h-11 text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
          {tPlural(t, "companyProfile.olderRoles.showAll", rows.length, { n: fmtCount(rows.length, { lng }) }, "Show the {{n}} older role", "Show all {{n}} older roles")}
        </button>
      )}
    </section>
  );
}

export function OlderRolesStillOpen({ companyToken }: { companyToken: string }) {
  const rows = useOlderRoles(companyToken);
  return <OlderRolesView rows={rows} />;
}
