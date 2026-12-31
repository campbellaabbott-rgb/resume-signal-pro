/**
 * /post-a-job — THE EXPLAINER AND THE TYPE PICKER (design 2026-12-31 §2.1,
 * §12; round R5).
 *
 * An employer page: free, the rules, what "confirmed domain" means, and two
 * starts: a ROLE (a job opening) or a PROJECT (paid help on a defined piece of
 * work, AI work above all). Individuals post projects only (owner answer Q6),
 * so the role card says a work email is needed.
 *
 * While posting is closed (src/config/self-post.ts, or the function's own
 * switch) the page still explains, the starts are replaced by "posting opens
 * soon", it makes no call, and it is noindex: a crawler is never sent to a
 * page whose button goes nowhere.
 *
 * No outside AI product is named here (the seeker rule; this is an employer
 * page and names none at all).
 */
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { BadgeCheck, Ban, Briefcase, CalendarClock, CircleDollarSign, Globe2, MailCheck, Rocket, ShieldCheck, Sparkles, UserRound } from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Disclosure } from "@/components/ui/disclosure";
import { OpensSoon, PageFrame } from "@/components/self-post/ui";
import { switches, useSelfPostAccess } from "@/components/self-post/use-self-post-access";
import { SELF_POST_PATHS } from "@/config/self-post";

export default function PostAJob() {
  const { t } = useTranslation();
  const access = useSelfPostAccess();
  const sw = switches();
  const open = access.phase !== "closed" && sw.open;
  const projectsOpen = open && sw.projectsOpen && (access.phase === "ready" || access.phase === "signedOut" ? access.status.projectsOpen : true);
  const roleHref = `${SELF_POST_PATHS.editor}?kind=role`;
  const projectHref = `${SELF_POST_PATHS.editor}?kind=project`;

  return (
    <>
      <SEO
        title={t("selfPost.explainer.seoTitle", "Post a job or a project for free | Resume Booster")}
        description={t("selfPost.explainer.seoDescription", "Employers and recruiters post jobs for free with a confirmed work email. Every post states its pay and is checked for common scam signs before it goes live.")}
        path={SELF_POST_PATHS.explainer}
        noIndex={!open}
      />
      <PageFrame
        eyebrow={t("selfPost.explainer.eyebrow", "For employers, recruiters and project owners")}
        title={t("selfPost.explainer.title", "Post a job or a project — free")}
        lead={t("selfPost.explainer.lead", "Reach people looking for work on Resume Booster. Confirm an email at your organization's domain, state the pay, and your post goes live as soon as our checks pass.")}
        actions={open && access.phase === "ready" ? <Button asChild variant="secondary"><Link to={SELF_POST_PATHS.dashboard}>{t("selfPost.explainer.dashboard", "Your posts")}</Link></Button> : null}
      >
        {access.phase === "closed" || !open ? <div className="mb-10"><OpensSoon /></div> : null}

        <section aria-labelledby="sp-choose" className="mb-12" data-post-type-picker="">
          <h2 id="sp-choose" className="text-2xl font-semibold tracking-tight text-foreground">{t("selfPost.explainer.chooseTitle", "What do you want to post?")}</h2>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <TypeCard
              icon={<Briefcase />}
              title={t("selfPost.explainer.roleTitle", "A role")}
              body={t("selfPost.explainer.roleBody", "A job opening: full-time, part-time, contract, temporary or an internship. It appears in job search, alerts and on your company page.")}
              points={[
                t("selfPost.explainer.rolePoint1", "Needs an email at the employer's own domain"),
                t("selfPost.explainer.rolePoint2", "Pay range always shown"),
                t("selfPost.explainer.rolePoint3", "Recruiting agencies welcome, labeled as agencies"),
              ]}
              cta={open ? <Button asChild size="lg"><Link to={roleHref} data-start="role">{t("selfPost.explainer.roleCta", "Post a role")}</Link></Button> : null}
            />
            <TypeCard
              icon={<Sparkles />}
              title={t("selfPost.explainer.projectTitle", "A project")}
              body={t("selfPost.explainer.projectBody", "Paid help on a defined piece of work, from an AI agent or a data pipeline to a website or a design. Projects have their own board, apart from job search.")}
              points={[
                t("selfPost.explainer.projectPoint1", "Companies, agencies and individuals can post"),
                t("selfPost.explainer.projectPoint2", "Budget always shown: fixed, or a rate"),
                t("selfPost.explainer.projectPoint3", "No unpaid test tasks, spec work or pay-to-apply"),
              ]}
              badge={open && !projectsOpen ? <Chip variant="caution">{t("selfPost.explainer.projectSoon", "Opening soon")}</Chip> : null}
              cta={open && projectsOpen ? <Button asChild size="lg" variant="secondary"><Link to={projectHref} data-start="project">{t("selfPost.explainer.projectCta", "Post a project")}</Link></Button> : null}
            />
          </div>
        </section>

        <section aria-labelledby="sp-how" className="mb-12">
          <h2 id="sp-how" className="text-2xl font-semibold tracking-tight text-foreground">{t("selfPost.explainer.howTitle", "How it works")}</h2>
          <ol className="mt-5 grid gap-4 md:grid-cols-3">
            {[
              { icon: <MailCheck />, title: t("selfPost.explainer.step1Title", "Confirm your work email"), body: t("selfPost.explainer.step1Body", "Sign in, then type the 6-digit code we email to your address at the employer's domain. Individuals posting a project confirm their own email instead.") },
              { icon: <CircleDollarSign />, title: t("selfPost.explainer.step2Title", "Write the post"), body: t("selfPost.explainer.step2Body", "Title, place, pay range or budget, a real description and how to apply. The form tells you as you go if something would stop it.") },
              { icon: <Rocket />, title: t("selfPost.explainer.step3Title", "Checked, then live"), body: t("selfPost.explainer.step3Body", "Automatic checks look for common scam signs. Most posts go live at once; anything flagged gets a quick review by a person, usually within a day.") },
            ].map((s, i) => (
              <li key={i} className="rounded-2xl border border-border bg-card p-5 shadow-surface">
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-primary/25 bg-primary-tint text-primary [&_svg]:size-4">{s.icon}</span>
                  <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("selfPost.explainer.stepN", "Step {{n}}", { n: i + 1 })}</span>
                </div>
                <h3 className="mt-3 text-base font-semibold text-foreground">{s.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="sp-rules" className="mb-12 rounded-2xl border border-border bg-card p-6 shadow-surface md:p-8">
          <h2 id="sp-rules" className="text-2xl font-semibold tracking-tight text-foreground">{t("selfPost.explainer.rulesTitle", "The rules every post follows")}</h2>
          <ul className="mt-5 grid gap-4 sm:grid-cols-2">
            {[
              { icon: <CircleDollarSign />, text: t("selfPost.explainer.rulePay", "Every role states a pay range and every project a budget, in money.") },
              { icon: <Ban />, text: t("selfPost.explainer.ruleFees", "Applicants are never asked to pay anything: no fees, kits, deposits or training costs.") },
              { icon: <ShieldCheck />, text: t("selfPost.explainer.ruleLink", "The apply link goes to your own site or a known hiring system, never a chat app or a link shortener.") },
              { icon: <BadgeCheck />, text: t("selfPost.explainer.ruleDomain", "Posts show the domain you confirmed, like ✓ acme.com. That shows who posted, not that a job is guaranteed.") },
              { icon: <CalendarClock />, text: t("selfPost.explainer.ruleLength", "A post stays up for up to 30 days. You can renew it twice.") },
              { icon: <Globe2 />, text: t("selfPost.explainer.ruleEu", "For now, work in the EU or EEA can't be posted. We are opening there later.") },
              { icon: <UserRound />, text: t("selfPost.explainer.ruleIndividual", "Individuals can post projects, not roles, and their first two projects are reviewed by a person.") },
            ].map((r, i) => (
              <li key={i} className="flex items-start gap-3 text-sm text-foreground">
                <span aria-hidden="true" className="mt-0.5 text-primary [&_svg]:size-4">{r.icon}</span>
                <span>{r.text}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="sp-faq" className="mb-4">
          <h2 id="sp-faq" className="text-2xl font-semibold tracking-tight text-foreground">{t("selfPost.explainer.faqTitle", "Questions")}</h2>
          <div className="mt-4 space-y-2">
            <Disclosure summary={t("selfPost.explainer.faq1q", "Does it cost anything?")}>{t("selfPost.explainer.faq1a", "No. Posting is free, and so are edits and renewals.")}</Disclosure>
            <Disclosure summary={t("selfPost.explainer.faq2q", "Why do I need an email at my organization's domain?")}>{t("selfPost.explainer.faq2a", "It is how seekers know who posted. A code sent to name@yourcompany.com shows the person posting can read that company's mail. Free webmail can't show that.")}</Disclosure>
            <Disclosure summary={t("selfPost.explainer.faq3q", "What gets a post refused or reviewed?")}>{t("selfPost.explainer.faq3a", "Missing pay, fees asked of applicants, chat-app or shortened apply links, and other common scam signs. A refused post tells you why so you can fix it; a flagged one waits for a quick review.")}</Disclosure>
            <Disclosure summary={t("selfPost.explainer.faq4q", "When do search engines see my post?")}>{t("selfPost.explainer.faq4a", "Your post appears on the board as soon as it is live. Search engines see it after our next site update.")}</Disclosure>
            <Disclosure summary={t("selfPost.explainer.faq5q", "Do you receive the applications?")}>{t("selfPost.explainer.faq5a", "No. Applicants apply on your page or email you directly. Resume Booster is not the employer and takes no part in the hire.")}</Disclosure>
          </div>
        </section>
      </PageFrame>
    </>
  );
}

function TypeCard({ icon, title, body, points, cta, badge }: { icon: React.ReactNode; title: string; body: string; points: string[]; cta: React.ReactNode; badge?: React.ReactNode }) {
  return (
    <article className="flex flex-col rounded-2xl border border-border bg-card p-6 shadow-surface transition-colors duration-fast hover:border-primary/40">
      <div className="flex items-center justify-between gap-2">
        <span aria-hidden="true" className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-primary/25 bg-primary-tint text-primary [&_svg]:size-5">{icon}</span>
        {badge}
      </div>
      <h3 className="mt-4 text-xl font-semibold tracking-tight text-foreground">{title}</h3>
      <p className="mt-2 text-sm text-muted-foreground">{body}</p>
      <ul className="mt-4 space-y-1.5 text-sm text-foreground">
        {points.map((p) => (
          <li key={p} className="flex items-start gap-2"><BadgeCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-success" />{p}</li>
        ))}
      </ul>
      {cta ? <div className="mt-6">{cta}</div> : null}
    </article>
  );
}
