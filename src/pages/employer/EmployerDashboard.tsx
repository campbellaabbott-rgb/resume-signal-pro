/**
 * /employer — THE POSTER'S DASHBOARD (design 2026-12-31 §2.1; round R5).
 *
 * Signed in only, noindex. Three things: the posts (live, waiting, drafts,
 * ended, with renew / close / edit), who the poster posts as (confirmed work
 * domains and, for projects, the individual identity), and a new post.
 * Every state says what it is: posting closed, signed out, loading, a failed
 * read with a retry, the terms box, no posts yet.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BadgeCheck, Building2, Clock, Plus, UserRound } from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingBlock, OpensSoon, PageFrame, SignInCard } from "@/components/self-post/ui";
import { MyPosts } from "@/components/self-post/MyPosts";
import { VerifyDomain } from "@/components/self-post/VerifyDomain";
import { IndividualSetup, TermsGate } from "@/components/self-post/IdentitySetup";
import { switches, useSelfPostAccess } from "@/components/self-post/use-self-post-access";
import { REFUSAL_DEFAULTS } from "@/components/self-post/refusal-text";
import { date as fmtDate } from "@/lib/format";
import { selfPost, type DomainClaim, type IndividualIdentity, type MeAnswer, type PostSummary } from "@/lib/self-post/api";
import { SELF_POST_PATHS } from "@/config/self-post";

export default function EmployerDashboard() {
  const { t } = useTranslation();
  const access = useSelfPostAccess();
  return (
    <>
      <SEO title={t("selfPost.dash.seoTitle", "Your posts | Resume Booster")} description={t("selfPost.dash.seoDescription", "Manage the jobs and projects you post on Resume Booster.")} path={SELF_POST_PATHS.dashboard} noIndex />
      <PageFrame
        eyebrow={t("selfPost.dash.eyebrow", "Employer")}
        title={t("selfPost.dash.title", "Your posts")}
        lead={t("selfPost.dash.lead", "Post, renew and close your jobs and projects. Posting is free.")}
      >
        {access.phase === "closed" ? <OpensSoon />
          : access.phase === "loading" ? <LoadingBlock />
          : access.phase === "signedOut" ? <SignInCard />
          : access.phase === "error" ? (
            <ErrorState title={t("selfPost.errors.loadTitle", "Your posts couldn't load")} body={access.code ? t(`selfPost.refusals.${access.code}`, REFUSAL_DEFAULTS[access.code]) : t("selfPost.errors.loadBody", "Nothing was changed. Try again in a moment.")} onRetry={access.code ? undefined : access.reload} live="assertive" />
          ) : <Ready me={access.me} termsVersion={access.status.termsVersion} projectsOpen={access.status.projectsOpen && switches().projectsOpen} />}
      </PageFrame>
    </>
  );
}

function Ready({ me: initial, termsVersion, projectsOpen }: { me: MeAnswer; termsVersion: string; projectsOpen: boolean }) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language || "en";
  const [me, setMe] = useState(initial);
  const [posts, setPosts] = useState<PostSummary[] | null>(null);
  const [postsFailed, setPostsFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [adding, setAdding] = useState<"domain" | "individual" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const termsOk = !!me.poster?.termsAccepted && me.poster.termsVersion === me.poster.currentTermsVersion;

  useEffect(() => {
    if (!termsOk) return;
    let cancelled = false;
    setPostsFailed(false);
    selfPost("my-posts", {}).then((r) => {
      if (cancelled) return;
      if (r.ok) setPosts(r.data.posts);
      else setPostsFailed(true);
    });
    return () => { cancelled = true; };
  }, [termsOk, attempt]);

  if (!termsOk) {
    return <TermsGate termsVersion={me.poster?.currentTermsVersion ?? termsVersion} onAccepted={(poster) => setMe({ ...me, poster })} />;
  }
  if (me.poster?.status === "suspended") {
    return <ErrorState title={t("selfPost.dash.suspendedTitle", "Posting is paused on this account")} body={t("selfPost.refusals.poster_suspended", "Posting is paused on this account. Reply to the email we sent you if you think this is a mistake.")} live="polite" />;
  }

  const onVerified = (d: DomainClaim) => {
    setMe({ ...me, domains: [...me.domains.filter((x) => x.domain !== d.domain), d] });
    setAdding(null);
    setNotice(t("selfPost.dash.domainAdded", "{{domain}} is confirmed. You can post for {{name}} now.", { domain: d.domain, name: d.displayName }));
  };
  const onIndividual = (i: IndividualIdentity) => {
    setMe({ ...me, individual: i });
    setAdding(null);
    setNotice(t("selfPost.dash.individualAdded", "You can post projects as {{name}} now.", { name: i.displayName }));
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section aria-labelledby="sp-dash-posts" className="min-w-0">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id="sp-dash-posts" className="text-xl font-semibold tracking-tight text-foreground">{t("selfPost.dash.postsTitle", "Posts")}</h2>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm"><Link to={`${SELF_POST_PATHS.editor}?kind=role`}><Plus aria-hidden="true" />{t("selfPost.dash.newRole", "Post a role")}</Link></Button>
            {projectsOpen ? <Button asChild size="sm" variant="secondary"><Link to={`${SELF_POST_PATHS.editor}?kind=project`}><Plus aria-hidden="true" />{t("selfPost.dash.newProject", "Post a project")}</Link></Button> : null}
          </div>
        </div>
        {adding ? (
          <div className="mb-6 rounded-2xl border border-primary/30 bg-card p-5 shadow-surface md:p-6" data-adding={adding}>
            <h3 className="mb-4 text-base font-semibold text-foreground">{adding === "domain" ? t("selfPost.verify.formLabel", "Confirm a work email") : t("selfPost.individual.formLabel", "Post as an individual")}</h3>
            {adding === "domain" ? <VerifyDomain onVerified={onVerified} onCancel={() => setAdding(null)} /> : <IndividualSetup onDone={onIndividual} onCancel={() => setAdding(null)} />}
          </div>
        ) : null}
        {notice ? <p role="status" className="mb-4 rounded-xl border border-success/30 bg-success-tint p-3 text-sm text-foreground">{notice}</p> : null}
        {postsFailed ? (
          <ErrorState title={t("selfPost.errors.loadTitle", "Your posts couldn't load")} body={t("selfPost.errors.loadBody", "Nothing was changed. Try again in a moment.")} onRetry={() => setAttempt((n) => n + 1)} />
        ) : posts === null ? <LoadingBlock /> : (
          <MyPosts posts={posts} canPostProjects={projectsOpen} onChanged={(p) => setPosts((list) => (list ?? []).map((x) => (x.id === p.id ? p : x)))} />
        )}
      </section>

      <aside aria-labelledby="sp-dash-who" className="space-y-4">
        <div className="rounded-2xl border border-border bg-card p-5 shadow-surface">
          <h2 id="sp-dash-who" className="text-base font-semibold text-foreground">{t("selfPost.dash.whoTitle", "You post as")}</h2>
          {me.domains.length === 0 && !me.individual ? (
            <p className="mt-2 text-sm text-muted-foreground">{t("selfPost.dash.whoEmpty", "Nobody yet. Confirm a work email to post roles and projects for an employer.")}</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {me.domains.map((d) => (
                <li key={d.domain} className="text-sm" data-identity={d.domain}>
                  <p className="flex flex-wrap items-center gap-2 font-medium text-foreground">
                    <Building2 aria-hidden="true" className="h-4 w-4 text-muted-foreground" />{d.displayName}
                    {d.isAgency ? <Chip variant="agency">{t("selfPost.preview.agency", "Agency")}</Chip> : null}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-2 text-muted-foreground">
                    {d.status === "verified" ? <Chip variant="live" icon={<BadgeCheck />}>{d.domain}</Chip> : <Chip variant="caution" icon={<Clock />}>{t("selfPost.dash.pending", "{{domain}}: code not entered yet", { domain: d.domain })}</Chip>}
                  </p>
                  {d.status === "verified" && d.proofExpiresAt ? (
                    <p className="mt-1 text-xs text-muted-foreground">{t("selfPost.dash.proofUntil", "Confirmed until {{date}}", { date: fmtDate(d.proofExpiresAt, { lng }) })}</p>
                  ) : null}
                  {d.agencyBasis && d.agencyBasis !== "declared" && d.isAgency ? (
                    <p className="mt-1 text-xs text-muted-foreground">{t("selfPost.dash.agencyForced", "We list {{name}} as a recruiting agency, so its posts are labeled as an agency's.", { name: d.displayName })}</p>
                  ) : null}
                </li>
              ))}
              {me.individual ? (
                <li className="text-sm" data-identity="individual">
                  <p className="flex items-center gap-2 font-medium text-foreground"><UserRound aria-hidden="true" className="h-4 w-4 text-muted-foreground" />{me.individual.displayName}</p>
                  <p className="mt-0.5 text-muted-foreground">{t("selfPost.dash.individualLine", "Individual · projects only · {{live}} of 2 live", { live: me.individual.liveProjects })}</p>
                </li>
              ) : null}
            </ul>
          )}
          {adding === null ? (
            <div className="mt-4 flex flex-col gap-2">
              <Button size="sm" variant="secondary" onClick={() => { setNotice(null); setAdding("domain"); }}>{t("selfPost.dash.addDomain", "Add a work email")}</Button>
              {projectsOpen && !me.individual ? <Button size="sm" variant="ghost" onClick={() => { setNotice(null); setAdding("individual"); }}>{t("selfPost.dash.addIndividual", "Post projects as an individual")}</Button> : null}
            </div>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
