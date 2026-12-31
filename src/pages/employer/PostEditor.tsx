/**
 * /employer/post — CREATE OR EDIT ONE POST (design 2026-12-31 §2.2-§2.4,
 * §4.1, §12; round R5).
 *
 *   ?kind=role|project   a new post of that type
 *   ?edit=<post id>      a new revision of an existing post (the rules run
 *                        again; a flagged edit of a live post waits while
 *                        the live one stays up)
 *
 * Four steps: who you post as → the post → preview → what happens next
 * (live / waiting for review / refused with the reasons). The draft is saved
 * on every step (design §2.3). Focus moves to each new step's heading, and a
 * failed continue moves it to the error summary.
 *
 * Individuals post projects only: a role never offers the individual
 * identity, and a role draft can never be made under one (R3 rule I1 is run
 * here too, and the server runs it again).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight, BadgeCheck, Building2, CheckCircle2, Hourglass, Loader2, Plus, Save, ShieldAlert, UserRound } from "lucide-react";
import { SEO } from "@/components/seo/SEO";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Textarea } from "@/components/ui/textarea";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingBlock, OpensSoon, PageFrame, SignInCard, Steps } from "@/components/self-post/ui";
import { PostForm } from "@/components/self-post/PostForm";
import { PostPreview, type PreviewPoster } from "@/components/self-post/PostPreview";
import { VerifyDomain } from "@/components/self-post/VerifyDomain";
import { IndividualSetup, TermsGate } from "@/components/self-post/IdentitySetup";
import { safePublicPath } from "@/components/self-post/MyPosts";
import { RULE_LABELS } from "@/components/self-post/labels";
import { REFUSAL_DEFAULTS, useRefusalText } from "@/components/self-post/refusal-text";
import { switches, useSelfPostAccess } from "@/components/self-post/use-self-post-access";
import { date as fmtDate } from "@/lib/format";
import { emptyDraft, fromPostFields, parseAmount, REVIEWABLE_RULES, toPostFields, validateDraft, type PostDraft } from "@/lib/self-post/form";
import { selfPost, type DomainClaim, type MeAnswer, type PosterRefusal, type PostKind, type PostSummary, type StatusAnswer } from "@/lib/self-post/api";
import { SELF_POST_PATHS } from "@/config/self-post";
import { cn } from "@/lib/utils";

type Step = "who" | "form" | "preview" | "done";
const STEP_INDEX: Record<Step, number> = { who: 0, form: 1, preview: 2, done: 3 };

export default function PostEditor() {
  const { t } = useTranslation();
  const access = useSelfPostAccess();
  const [params] = useSearchParams();
  const editId = params.get("edit");
  const kindParam = params.get("kind") === "project" ? "project" : "role";
  return (
    <>
      <SEO title={editId ? t("selfPost.editor.seoEdit", "Edit your post | Resume Booster") : t("selfPost.editor.seoNew", "New post | Resume Booster")} description={t("selfPost.dash.seoDescription", "Manage the jobs and projects you post on Resume Booster.")} path={SELF_POST_PATHS.editor} noIndex />
      {access.phase === "ready"
        ? <Editor key={`${editId ?? ""}|${kindParam}`} me={access.me} status={access.status} editId={editId} kind={kindParam} />
        : (
          <PageFrame eyebrow={t("selfPost.dash.eyebrow", "Employer")} title={kindParam === "project" ? t("selfPost.editor.titleProject", "Post a project") : t("selfPost.editor.titleRole", "Post a role")} narrow>
            {access.phase === "closed" ? <OpensSoon />
              : access.phase === "loading" ? <LoadingBlock />
              : access.phase === "signedOut" ? <SignInCard />
              : <ErrorState title={t("selfPost.errors.loadTitle", "Your posts couldn't load")} body={access.code ? t(`selfPost.refusals.${access.code}`, REFUSAL_DEFAULTS[access.code]) : t("selfPost.errors.loadBody", "Nothing was changed. Try again in a moment.")} onRetry={access.code ? undefined : access.reload} live="assertive" />}
          </PageFrame>
        )}
    </>
  );
}

interface Identity extends PreviewPoster { proofCurrent: boolean }

function identitiesOf(me: MeAnswer, kind: PostKind, now = Date.now()): Identity[] {
  const out: Identity[] = me.domains
    .filter((d) => d.status === "verified" && d.employerStatus !== "banned")
    .map((d) => ({ kind: d.isAgency ? "agency" : "company", domain: d.domain, displayName: d.displayName, proofCurrent: !d.proofExpiresAt || Date.parse(d.proofExpiresAt) > now }));
  // Individuals: projects only (owner answer Q6). Never offered for a role.
  if (kind === "project" && me.individual && me.individual.status === "active") out.push({ kind: "individual", displayName: me.individual.displayName, proofCurrent: true });
  return out;
}

function Editor({ me: initialMe, status, editId, kind: kindParam }: { me: MeAnswer; status: StatusAnswer; editId: string | null; kind: PostKind }) {
  const { t, i18n } = useTranslation();
  const lng = i18n.language || "en";
  const navigate = useNavigate();
  const refusalText = useRefusalText();
  const projectsOpen = status.projectsOpen && switches().projectsOpen;
  const [me, setMe] = useState(initialMe);
  const [kind, setKind] = useState<PostKind>(kindParam);
  const [step, setStep] = useState<Step>(editId ? "form" : "who");
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [draft, setDraft] = useState<PostDraft>(() => emptyDraft(kindParam));
  const [postId, setPostId] = useState<string | null>(editId);
  const [editing, setEditing] = useState<PostSummary | null>(null);
  const [loadingEdit, setLoadingEdit] = useState(!!editId);
  const [editFailed, setEditFailed] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState<"save" | "submit" | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [refusals, setRefusals] = useState<PosterRefusal[]>([]);
  const [result, setResult] = useState<{ outcome: "live" | "waiting_review"; post: PostSummary } | null>(null);
  const [adding, setAdding] = useState<"domain" | "individual" | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [reviewTried, setReviewTried] = useState(false);
  const summaryRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstStep = useRef(true);
  const autoStep = useRef(false);
  const submitting = useRef(false);

  const termsOk = !!me.poster?.termsAccepted && me.poster.termsVersion === me.poster.currentTermsVersion;
  const ids = useMemo(() => identitiesOf(me, kind), [me, kind]);

  // Edit: load the post and its fields; the identity is the post's own.
  useEffect(() => {
    if (!editId) return;
    let cancelled = false;
    selfPost("get-post", { postId: editId }).then((r) => {
      if (cancelled) return;
      setLoadingEdit(false);
      if (!r.ok) { setEditFailed(refusalText(r)); return; }
      const p = r.data.post;
      setEditing(p);
      setKind(p.kind);
      setDraft(fromPostFields(r.data.fields));
      setIdentity({ kind: p.posterKind, domain: p.domain ?? undefined, displayName: p.displayName, proofCurrent: true });
      if (r.data.refusals?.length) setRefusals(r.data.refusals);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);

  // One identity and nothing to choose: skip straight to the form.
  useEffect(() => {
    if (editId || identity || step !== "who" || ids.length !== 1 || !ids[0].proofCurrent) return;
    autoStep.current = true;
    setIdentity(ids[0]);
    setStep("form");
  }, [ids, identity, step, editId]);

  // Each new step: its heading takes the focus (not on the first render).
  useEffect(() => {
    if (firstStep.current) { firstStep.current = false; return; }
    // The skip past a lone identity on load is not a step the poster took.
    if (autoStep.current) { autoStep.current = false; return; }
    headingRef.current?.focus();
    window.scrollTo({ top: 0 });
  }, [step]);

  const ctx = identity ? { posterKind: identity.kind, domain: identity.domain, displayName: identity.displayName } : { posterKind: "company" as const, displayName: "" };
  const errors = useMemo(() => validateDraft({ ...draft, kind }, ctx), [draft, kind, identity]); // eslint-disable-line react-hooks/exhaustive-deps
  const fullDraft = { ...draft, kind };

  const save = async (keepBusy = false): Promise<string | null> => {
    setBusy(keepBusy ? "submit" : "save");
    setProblem(null);
    const r = await selfPost("draft-save", { ...(postId ? { postId } : {}), kind, domain: identity?.domain ?? null, fields: toPostFields(fullDraft) });
    if (!keepBusy || !r.ok) setBusy(null);
    if (!r.ok) { setProblem(refusalText(r)); return null; }
    setPostId(r.data.postId);
    setSavedAt(r.data.savedAt);
    return r.data.postId;
  };

  const clearRefusals = () => { setRefusals([]); setReviewNote(""); setReviewTried(false); };

  const toPreview = async () => {
    setShowAll(true);
    clearRefusals();
    if (errors.length) {
      requestAnimationFrame(() => summaryRef.current?.focus());
      return;
    }
    const id = await save();
    if (id) setStep("preview");
  };

  const submit = async (reviewRequest?: { rules: string[]; note: string }) => {
    if (errors.length) { setStep("form"); setShowAll(true); return; }
    if (submitting.current) return;
    submitting.current = true;
    setBusy("submit");
    setProblem(null);
    const id = postId ?? (await save(true));
    if (!id) { setBusy(null); submitting.current = false; return; }
    const fields = { ...toPostFields(fullDraft), ...(reviewRequest ? { reviewRequest } : {}) };
    const r = await selfPost("submit", { postId: id, fields, locale: lng });
    setBusy(null);
    submitting.current = false;
    if (!r.ok) { setProblem(refusalText(r)); return; }
    if (r.data.outcome === "refused") {
      setRefusals(r.data.refusals);
      setReviewTried(false);
      requestAnimationFrame(() => document.getElementById("sp-refusals")?.focus());
      return;
    }
    setRefusals([]);
    setResult({ outcome: r.data.outcome, post: r.data.post });
    setStep("done");
  };

  const onVerified = (d: DomainClaim) => {
    const next = { ...me, domains: [...me.domains.filter((x) => x.domain !== d.domain), d] };
    setMe(next);
    setAdding(null);
    setIdentity({ kind: d.isAgency ? "agency" : "company", domain: d.domain, displayName: d.displayName, proofCurrent: true });
    setStep("form");
  };

  const stepNames = [
    t("selfPost.steps.who", "Post as"),
    kind === "role" ? t("selfPost.steps.role", "The role") : t("selfPost.steps.project", "The project"),
    t("selfPost.steps.preview", "Preview"),
    t("selfPost.steps.done", "Done"),
  ];
  const title = editing
    ? t("selfPost.editor.titleEdit", "Edit your post")
    : kind === "project" ? t("selfPost.editor.titleProject", "Post a project") : t("selfPost.editor.titleRole", "Post a role");

  const allReviewable = refusals.length > 0 && refusals.every((r) => r.reviewable && REVIEWABLE_RULES.includes(r.rule));
  const parsed = kind === "role"
    ? { min: parseAmount(draft.payMin), max: parseAmount(draft.payMax) }
    : { min: parseAmount(draft.budgetMin), max: draft.budgetMax.trim() ? parseAmount(draft.budgetMax) : parseAmount(draft.budgetMin) };

  let body: React.ReactNode;
  if (!termsOk) {
    body = <TermsGate termsVersion={me.poster?.currentTermsVersion ?? status.termsVersion} onAccepted={(poster) => setMe({ ...me, poster })} />;
  } else if (me.poster?.status === "suspended") {
    body = <ErrorState title={t("selfPost.dash.suspendedTitle", "Posting is paused on this account")} body={t("selfPost.refusals.poster_suspended", "Posting is paused on this account. Reply to the email we sent you if you think this is a mistake.")} />;
  } else if (kind === "project" && !projectsOpen && !editing) {
    body = (
      <section role="status" className="rounded-2xl border border-border bg-card p-6 shadow-surface" data-projects-soon="">
        <h2 className="text-lg font-semibold text-foreground">{t("selfPost.editor.projectsSoon", "Project posts open soon")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("selfPost.refusals.projects_closed", "Project posts aren't open yet. You can post a role now.")}</p>
        <Button className="mt-4" onClick={() => { setKind("role"); setDraft(emptyDraft("role")); navigate(`${SELF_POST_PATHS.editor}?kind=role`, { replace: true }); }}>{t("selfPost.explainer.roleCta", "Post a role")}</Button>
      </section>
    );
  } else if (loadingEdit) {
    body = <LoadingBlock rows={4} />;
  } else if (editFailed) {
    body = <ErrorState title={t("selfPost.editor.editFailed", "This post couldn't be opened")} body={editFailed} actions={<Button asChild variant="secondary" size="sm"><Link to={SELF_POST_PATHS.dashboard}>{t("selfPost.editor.backToPosts", "Back to your posts")}</Link></Button>} />;
  } else if (step === "who") {
    body = (
      <section aria-labelledby="sp-step-heading" data-step="who">
        <h2 id="sp-step-heading" ref={headingRef} tabIndex={-1} className="text-xl font-semibold tracking-tight text-foreground focus:outline-none">{t("selfPost.editor.whoTitle", "Who are you posting as?")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {kind === "role" ? t("selfPost.editor.whoRole", "Roles are posted for an employer whose work email you have confirmed.") : t("selfPost.editor.whoProject", "Post a project for an employer whose work email you have confirmed, or as yourself.")}
        </p>
        {ids.length ? (
          <ul className="mt-5 grid gap-3 sm:grid-cols-2" role="list">
            {ids.map((i) => (
              <li key={i.domain ?? "individual"}>
                <button type="button" disabled={!i.proofCurrent} aria-pressed={identity?.domain === i.domain && identity?.kind === i.kind}
                  onClick={() => { setIdentity(i); setStep("form"); }}
                  className={cn("flex w-full items-start gap-3 rounded-2xl border bg-card p-4 text-left shadow-surface transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                    identity?.domain === i.domain && identity?.kind === i.kind ? "border-primary" : "border-border hover:border-primary/40")}
                  data-identity-choice={i.domain ?? "individual"}>
                  <span aria-hidden="true" className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary-tint text-primary">
                    {i.kind === "individual" ? <UserRound className="h-4 w-4" /> : <Building2 className="h-4 w-4" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-medium text-foreground">{i.displayName}</span>
                    <span className="mt-1 flex flex-wrap gap-1.5">
                      {i.domain ? <Chip variant="live" icon={<BadgeCheck />}>{i.domain}</Chip> : <Chip variant="outline">{t("selfPost.preview.individual", "Individual")}</Chip>}
                      {i.kind === "agency" ? <Chip variant="agency">{t("selfPost.preview.agency", "Agency")}</Chip> : null}
                    </span>
                    {!i.proofCurrent ? <span className="mt-1 block text-xs text-destructive">{t("selfPost.refusals.proof_lapsed", "Your work email was confirmed more than 180 days ago. Confirm it again to post or renew.")}</span> : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {adding ? (
          <div className="mt-6 rounded-2xl border border-primary/30 bg-card p-5 shadow-surface md:p-6" data-adding={adding}>
            <h3 className="mb-4 text-base font-semibold text-foreground">{adding === "domain" ? t("selfPost.verify.formLabel", "Confirm a work email") : t("selfPost.individual.formLabel", "Post as an individual")}</h3>
            {adding === "domain"
              ? <VerifyDomain onVerified={onVerified} onCancel={() => setAdding(null)} />
              : <IndividualSetup onDone={(ind) => { setMe({ ...me, individual: ind }); setAdding(null); setIdentity({ kind: "individual", displayName: ind.displayName, proofCurrent: true }); setStep("form"); }} onCancel={() => setAdding(null)} />}
          </div>
        ) : (
          <div className="mt-5 flex flex-wrap gap-2">
            <Button variant={ids.length ? "secondary" : "default"} onClick={() => setAdding("domain")}><Plus aria-hidden="true" />{t("selfPost.dash.addDomain", "Add a work email")}</Button>
            {kind === "project" && !me.individual ? <Button variant="ghost" onClick={() => setAdding("individual")}><UserRound aria-hidden="true" />{t("selfPost.dash.addIndividual", "Post projects as an individual")}</Button> : null}
          </div>
        )}
        {kind === "role" && me.individual && ids.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground" data-individual-role-note="">{t("selfPost.refusals.individual_role", "Individuals can post projects only. To post a role, confirm a work email at the employer's domain.")}</p>
        ) : null}
      </section>
    );
  } else if (step === "form" && identity) {
    body = (
      <div data-step="form">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 id="sp-step-heading" ref={headingRef} tabIndex={-1} className="text-xl font-semibold tracking-tight text-foreground focus:outline-none">
            {kind === "role" ? t("selfPost.editor.formRole", "Describe the role") : t("selfPost.editor.formProject", "Describe the project")}
          </h2>
          <PosterLine identity={identity} onChange={editing ? undefined : () => setStep("who")} />
        </div>
        {editing?.status === "live" ? (
          <p className="mb-5 rounded-xl border border-border bg-muted p-3 text-sm text-foreground" data-edit-live-note="">
            {t("selfPost.editor.editLive", "Your post stays live while you edit. Saved changes are checked again; if they need a review, the current version stays up until then.")}
          </p>
        ) : null}
        <PostForm draft={fullDraft} onChange={(d) => setDraft(d)} errors={errors} showAll={showAll} summaryRef={summaryRef} posterKind={identity.kind}
          onSwitchToRole={identity.kind !== "individual" && !editing ? () => { setKind("role"); setDraft({ ...emptyDraft("role"), title: draft.title, description: draft.description, workMode: draft.workMode, country: draft.country, regionCode: draft.regionCode, city: draft.city, applicantCountries: draft.applicantCountries, applyBy: draft.applyBy, applyUrl: draft.applyUrl, applyEmail: draft.applyEmail, employmentType: "contract" }); navigate(`${SELF_POST_PATHS.editor}?kind=role`, { replace: true }); } : undefined} />
        {problem ? <p role="alert" className="mt-4 text-sm text-destructive">{problem}</p> : null}
        <StickyBar>
          <Button variant="ghost" onClick={() => void save()} disabled={busy !== null}>
            {busy === "save" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Save aria-hidden="true" />}{t("selfPost.editor.saveDraft", "Save draft")}
          </Button>
          {savedAt ? <span className="text-xs text-muted-foreground" role="status">{t("selfPost.editor.saved", "Saved {{time}}", { time: new Date(savedAt).toLocaleTimeString(lng, { hour: "numeric", minute: "2-digit" }) })}</span> : null}
          <Button className="ml-auto" onClick={() => void toPreview()} disabled={busy !== null}>
            {t("selfPost.editor.toPreview", "Preview")}<ArrowRight aria-hidden="true" />
          </Button>
        </StickyBar>
      </div>
    );
  } else if (step === "preview" && identity) {
    body = (
      <div data-step="preview" className="space-y-6">
        <div>
          <h2 id="sp-step-heading" ref={headingRef} tabIndex={-1} className="text-xl font-semibold tracking-tight text-foreground focus:outline-none">{t("selfPost.editor.previewTitle", "Check your post")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("selfPost.editor.previewLead", "This is how people looking for work will see it. When you submit, our checks run again and you see the result straight away.")}</p>
        </div>
        {refusals.length ? (
          <section id="sp-refusals" tabIndex={-1} role="alert" aria-labelledby="sp-refusals-title" className="rounded-2xl border border-destructive/40 bg-destructive-tint p-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring" data-refusals="">
            <h3 id="sp-refusals-title" className="flex items-center gap-2 text-base font-semibold text-foreground"><ShieldAlert aria-hidden="true" className="h-4 w-4 text-destructive" />{t("selfPost.editor.refusedTitle", "Our automatic checks stopped this post")}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{t("selfPost.editor.refusedBody", "It is still a draft and nobody can see it. Change what is listed below, then submit again.")}</p>
            <ul className="mt-3 list-disc space-y-1.5 pl-6 text-sm text-foreground">
              {refusals.map((r) => (
                <li key={r.rule} data-refusal={r.rule}>
                  {t("selfPost.editor.refusedRule", "Rule {{rule}}: {{what}}.", { rule: r.rule, what: t(`selfPost.rules.${r.rule}`, RULE_LABELS[r.rule] ?? RULE_LABELS.Q1) })}
                  {r.evidence.find((e) => e.match) ? <> {t("selfPost.editor.found", "Found: “{{text}}”", { text: r.evidence.find((e) => e.match)!.match!.slice(0, 120) })}</> : null}
                </li>
              ))}
            </ul>
            {allReviewable ? (
              <div className="mt-4 border-t border-destructive/30 pt-4" data-ask-review="">
                <p className="text-sm text-foreground">{t("selfPost.editor.askReviewBody", "If this is a real job and our checks read it wrongly, ask a person to review it. Tell them what the words mean in your post.")}</p>
                <label htmlFor="sp-review-note" className="mt-3 block text-sm font-medium text-foreground">{t("selfPost.editor.reviewNote", "Note for the reviewer")}</label>
                <Textarea id="sp-review-note" rows={3} maxLength={500} value={reviewNote} onChange={(e) => setReviewNote(e.target.value)}
                  aria-invalid={reviewTried && reviewNote.trim().length < 10 ? true : undefined} aria-describedby={reviewTried && reviewNote.trim().length < 10 ? "sp-review-note-error" : undefined} className="mt-1.5" />
                {reviewTried && reviewNote.trim().length < 10 ? <p id="sp-review-note-error" className="mt-1 text-sm text-destructive">{t("selfPost.editor.reviewNoteShort", "Write at least a short sentence for the reviewer.")}</p> : null}
                <Button className="mt-3" variant="secondary" disabled={busy !== null}
                  onClick={() => { setReviewTried(true); if (reviewNote.trim().length >= 10) void submit({ rules: refusals.map((r) => r.rule), note: reviewNote.trim() }); else document.getElementById("sp-review-note")?.focus(); }}>
                  {t("selfPost.editor.askReview", "Ask for a review")}
                </Button>
              </div>
            ) : null}
          </section>
        ) : null}
        <PostPreview draft={fullDraft} poster={identity} parsed={parsed} />
        {problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
        <StickyBar>
          <Button variant="ghost" onClick={() => { clearRefusals(); setStep("form"); }} disabled={busy !== null}><ArrowLeft aria-hidden="true" />{t("selfPost.editor.backToEdit", "Edit")}</Button>
          <Button className="ml-auto" onClick={() => void submit()} disabled={busy !== null} data-submit="">
            {busy === "submit" ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {editing && editing.status === "live" ? t("selfPost.editor.submitEdit", "Save changes") : t("selfPost.editor.submit", "Submit post")}
          </Button>
        </StickyBar>
      </div>
    );
  } else if (step === "done" && result) {
    const view = safePublicPath(result.post.publicPath);
    body = (
      <section aria-labelledby="sp-step-heading" className="rounded-2xl border border-border bg-card p-6 shadow-surface md:p-8" data-step="done" data-outcome={result.outcome}>
        <div aria-hidden="true" className={cn("mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl border", result.outcome === "live" ? "border-success/30 bg-success-tint text-success" : "border-warning/30 bg-warning-tint text-warning")}>
          {result.outcome === "live" ? <CheckCircle2 className="h-6 w-6" /> : <Hourglass className="h-6 w-6" />}
        </div>
        <h2 id="sp-step-heading" ref={headingRef} tabIndex={-1} className="text-2xl font-semibold tracking-tight text-foreground focus:outline-none">
          {result.outcome === "live"
            ? result.post.pendingKind ? t("selfPost.done.editWaitingTitle", "Your change is waiting for a quick review") : t("selfPost.done.liveTitle", "Your post is live")
            : t("selfPost.done.waitingTitle", "Waiting for a quick review")}
        </h2>
        <p className="mt-2 max-w-reading text-sm text-muted-foreground">
          {result.outcome === "live"
            ? result.post.pendingKind
              ? t("selfPost.done.editWaitingBody", "The version that was live stays up until a person checks the change, usually within a day. We email you the result.")
              : t("selfPost.done.liveBody", "People can see it on the board now. It stays up until {{date}}; we email you 3 days before so you can renew it.", { date: fmtDate(result.post.expiresAt, { lng }) })
            : t("selfPost.done.waitingBody", "Our checks asked a person to look at it, usually within a day. Nobody can see it until then. We email you the result.")}
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          {result.outcome === "live" && view ? <Button asChild><Link to={view}>{t("selfPost.done.view", "See your post")}</Link></Button> : null}
          <Button asChild variant="secondary"><Link to={SELF_POST_PATHS.dashboard}>{t("selfPost.editor.backToPosts", "Back to your posts")}</Link></Button>
          <Button variant="ghost" onClick={() => { setDraft(emptyDraft(kind)); setPostId(null); setEditing(null); setResult(null); setShowAll(false); clearRefusals(); setSavedAt(null); setProblem(null); setStep(ids.length > 1 ? "who" : "form"); navigate(`${SELF_POST_PATHS.editor}?kind=${kind}`, { replace: true }); }}>
            {t("selfPost.done.another", "Post another")}
          </Button>
        </div>
      </section>
    );
  } else {
    body = <LoadingBlock />;
  }

  return (
    <PageFrame eyebrow={t("selfPost.dash.eyebrow", "Employer")} title={title} narrow
      actions={<Button asChild variant="ghost" size="sm"><Link to={SELF_POST_PATHS.dashboard}><ArrowLeft aria-hidden="true" />{t("selfPost.editor.backToPosts", "Back to your posts")}</Link></Button>}>
      {termsOk && !loadingEdit && !editFailed && !(kind === "project" && !projectsOpen && !editing) ? <Steps steps={stepNames} current={STEP_INDEX[step]} /> : null}
      {body}
    </PageFrame>
  );
}

function PosterLine({ identity, onChange }: { identity: Identity; onChange?: () => void }) {
  const { t } = useTranslation();
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" data-poster-line="">
      <span>{t("selfPost.editor.postingAs", "Posting as {{name}}", { name: identity.displayName })}</span>
      {identity.domain ? <Chip variant="live" icon={<BadgeCheck />}>{identity.domain}</Chip> : <Chip variant="outline">{t("selfPost.preview.individual", "Individual")}</Chip>}
      {onChange ? <Button variant="link" size="sm" onClick={onChange}>{t("selfPost.editor.change", "Change")}</Button> : null}
    </p>
  );
}

/** The step's actions, kept in reach at the bottom of a phone screen. */
function StickyBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-border bg-background px-4 py-3 safe-bottom sm:mx-0 sm:rounded-2xl sm:border sm:px-4" data-sticky-actions="">
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
