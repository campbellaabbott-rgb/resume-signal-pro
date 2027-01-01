/**
 * /jobs/posting/<source>/<token>/<requisition> — ONE POSTING AS A PAGE.
 *
 * WHAT WAS WRONG. A posting on this board had no address. It opens in a dialog
 * over the list, so the only handle on it was a query parameter, and a query
 * parameter is not a page. Measured 2026-09-23 with a Googlebot user-agent:
 * /jobs?job=<id> returned the same 12,377 bytes as /jobs — MD5 identical, and
 * identical again for an id that does not exist — carrying the board's title,
 * the board's description, a canonical naming /jobs, and no JobPosting markup
 * anywhere in the served bytes. 767,391 posting URLs of that shape were being
 * advertised to crawlers at the time. A posting could not be linked, indexed,
 * cited or handed to an answer engine as itself.
 *
 * WHAT THIS IS. The posting's own URL, its own title and heading, its own
 * description, its own canonical, and its own structured data — written into
 * static HTML by scripts/prerender-seo.mjs for the bounded set it bakes, and
 * rendered live here for every other id. Both sides compute every fact from
 * src/components/jobs/posting-page.ts, so the file a crawler reads and the page
 * a person sees cannot say different things.
 *
 * WHAT IT REFUSES TO DO. A posting that the employer's feed stopped serving, or
 * that has passed the board's serving window, is not shown as live: the page
 * says it is gone, marks the URL unindexable, and carries no job markup at all
 * — one of the sanctioned ways to retract a posting. No field is invented to
 * fill the schema; a salary we could not read is an absent property, and the
 * page says WE found none — never that the employer stated none.
 *
 * AN UNDATED POSTING IS NOT A GONE ONE (job-listings audit JL1, 2026-10-11).
 * The page used to ask isPostingLive, the bake's question, which answers false
 * for any posting the employer did not date — so 15 audited live postings were
 * told they were "no longer live" and noindexed while the board served them.
 * Liveness is now three states (src/lib/listing/liveness.ts): gone, window
 * closed, live. An undated live posting renders as live, keeps whatever crawl
 * directive its file shipped and carries no JobPosting markup (datePosted is
 * required, and inventing one is the thing this page refuses); whether to
 * index those pages is the SEO group's call.
 *
 * ONE VOCABULARY WITH THE BOARD. The title, the facts, the decision row and the
 * description are the listing components the board's pane uses
 * (src/components/jobs/listing), so the page a crawler indexes and the pane a
 * seeker reads print one posting the same way.
 */

import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { VERIFY_ON_VIEW_AFTER_HOURS } from "@/lib/seo/source-copy";
import { useTranslation } from "react-i18next";
import { ChevronRight, Loader2 } from "lucide-react";
import { canHandOff, writeJdHandoff } from "@/lib/jd-handoff";
import { useAuth } from "@/contexts/AuthContext";
import { useIsMobile } from "@/hooks/use-mobile";
import { FitCheckPanel } from "@/components/jobs/fit/FitCheckPanel";
import { FIT_DESC_RETRY_MS, heldBoardResume, keepBoardResume, lookupFitResume, saveMatchingResume, stashTailorHere, tailorResume, takeFitReturn, takeTailorHere, type FitOutcome } from "@/components/jobs/fit/fit-check";
import type { TailoredResumeContent } from "@/components/TailoredResumeModal";
import { heldBoardPass } from "@/lib/board-pass";
import { writingToolToast } from "@/lib/writing-refusal";
import { toast } from "@/hooks/use-toast";
import { postTrackEvent } from "@/lib/track-transport";
import { SEO } from "@/components/seo/SEO";
import { bakedHeadFor } from "@/components/seo/baked-head";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { invokeJobBoard } from "@/lib/invoke-job-board";
import { boardBudgetRefusal, httpStatusOf, markBoardBudgetRefused, readBoardBudgetRefusal, type BoardBudgetRefusal } from "@/lib/board-budget";
import { BoardBudgetNotice } from "@/components/jobs/BoardBudgetNotice";
import {
  BOARD_FRESH_WINDOW_DAYS,
  POSTING_LD_TAG_ID,
  postingIdFromParams,
  postingJsonLd,
  postingPageDescription,
  postingPagePath,
  postingPageTitle,
  postingPathParts,
  postingTitleText,
  postingWithEmployerStatements,
  type PostingRow,
} from "@/components/jobs/posting-page";
import { POSTING_FIELD_CITY_ID, fieldCityPlace, parsePostingFieldCity } from "@/data/field-city-landers";
import { possessive } from "@/lib/company-display";
import { postingLiveness, shownPosting } from "@/lib/listing/liveness";
import { listingEmployer } from "@/lib/listing/employer";
import { searchToQuery } from "@/lib/job-search-params";
import { cleanApplyUrl } from "@/lib/listing/apply-url";
import { postingSource } from "@/lib/employer-key";
import { PostingDetail } from "@/components/jobs/listing/PostingDetail";
import { moreRolesAllowed } from "@/lib/listing/more-roles";
import { isBoardCategory } from "@/lib/job-board-categories";
import { ROUTE_PENDING_ATTRIBUTE, prerenderedPageShowing } from "@/lib/keep-prerendered-page";
import { PostingAnswer } from "@/components/answers/PostingAnswer";

// BELOW THE FOLD, SO NOT IN THE FIRST LOAD. The section and the card it
// prints are fetched only when their place nears the viewport (MoreRolesSlot).
// USE THIS JOB IN YOUR OWN AI (2026-12-08): the board pane's hand-off, loaded
// after first paint (it reads the connector's tool table).
const TailoredResumeModal = lazy(() => import("@/components/TailoredResumeModal").then((m) => ({ default: m.TailoredResumeModal })));
const PostingAgentHandoff = lazy(() => import("@/components/jobs/listing/PostingAgentHandoff"));
// Lazy for the same reason: it copies through agent-handoff, which the first paint does not need.
const PostingShare = lazy(() => import("@/components/jobs/listing/PostingShare"));
// The job alert for roles like this one (PostingAlert): below the fold, so lazy.
const PostingAlert = lazy(() => import("@/components/jobs/listing/PostingAlert"));

const MoreRolesAtEmployer = lazy(() =>
  import("@/components/jobs/listing/MoreRolesAtEmployer").then((m) => ({ default: m.MoreRolesAtEmployer })),
);

/**
 * Loads the "More roles" section's code once its place is within a screen of
 * the viewport, or at once where IntersectionObserver is missing (the section
 * then offers its link and makes no list call, as before).
 */
function MoreRolesSlot(props: { token: string; employer: string; excludeId: string; source: string | null }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [near, setNear] = useState(() => typeof window === "undefined" || typeof window.IntersectionObserver !== "function");
  useEffect(() => {
    if (near) return;
    const node = ref.current;
    if (!node) return;
    const io = new window.IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setNear(true);
        io.disconnect();
      }
    }, { rootMargin: "600px 0px" });
    io.observe(node);
    return () => io.disconnect();
  }, [near]);
  return (
    <div ref={ref} data-more-roles-slot="">
      {near && (
        <Suspense fallback={null}>
          <MoreRolesAtEmployer {...props} />
        </Suspense>
      )}
    </div>
  );
}

const SITE = "https://resumebooster.work";

/**
 * Our JSON-LD element, and the one the bake wrote: the same slot, never two.
 * The id is declared in the shared module because the bake has to write the
 * same one — it used to be declared here alone, and the bake wrote its block
 * with no id, so this took over nothing.
 */
const LD_TAG_ID = POSTING_LD_TAG_ID;

/** "budget": the board's daily allowance for this connection is spent -- never "gone", never retried.
 *  "gone": the row we hold says it is not live, or the closure log saw it go.
 *  "unlisted": no row and no recorded closure (a 404, past our cap, a hidden row) --
 *  retracted all the same, but with no claim about the employer's own board. */
type LoadState = "loading" | "ready" | "gone" | "unlisted" | "failed" | "budget";

/**
 * Take every JobPosting entity out of the head — the one this page wrote under
 * its own id, and any the bake left there under none. Parsing rather than
 * matching on text is deliberate: the head also carries WebSite and
 * BreadcrumbList blocks on the same page and those are not ours to touch.
 */
/**
 * WHERE TO LOOK NEXT, ON A POSTING THAT IS GONE (full debug D2, 2026-12-31,
 * the round's UI pass). A reader who arrives from a search engine at a
 * posting that has closed got one button, "Search the live board", which
 * opens an empty search: the role and the employer they came for were
 * dropped. The page offers the same role on the live board, the employer's
 * other open roles and the field's page, each from what the page knows (the
 * board's row where it still has one, else the address, which names the
 * employer's board). Nothing here says the role is open anywhere: each link
 * is a search of what the board serves now.
 */
function GoneNextSteps({ id, job }: { id: string | undefined; job: PostingRow | null }) {
  const { t } = useTranslation();
  const parts = id ? postingPathParts(id) : null;
  const token = job?.token ?? parts?.token ?? null;
  const source = job?.source ?? parts?.source ?? null;
  const title = job?.title ? postingTitleText(job.title) : "";
  const employer = job?.company ? listingEmployer(job) : "";
  const category = job?.category ?? undefined;
  const links: Array<{ key: string; to: string; label: string }> = [];
  if (title) {
    links.push({
      key: "role",
      to: searchToQuery({ q: title }),
      label: t("listing.page.goneSearchRole", { defaultValue: "Search “{{title}}” on the live board", title }),
    });
  }
  if (token && moreRolesAllowed(token, source)) {
    links.push({
      key: "employer",
      to: searchToQuery({ company: token }),
      label: employer
        ? t("listing.page.goneEmployerRoles", { defaultValue: "Every open role at {{employer}}", employer })
        : t("listing.page.goneEmployerRolesPlain", "Every open role at this employer"),
    });
  }
  if (isBoardCategory(category)) {
    links.push({
      key: "field",
      to: `/jobs/field/${category}`,
      label: t("listing.page.moreFieldJobs", { defaultValue: "More {{field}} jobs", field: t(`jobsPage.categories.${category}`) }),
    });
  }
  if (!links.length) return null;
  return (
    <nav aria-labelledby="gone-next-heading" className="mt-5 border-t border-border pt-4" data-gone-next="">
      <h2 id="gone-next-heading" className="mb-2 text-sm font-semibold text-foreground">
        {t("listing.page.goneNextHeading", "Where to look next")}
      </h2>
      <ul className="space-y-1.5 text-sm">
        {links.map((l) => (
          <li key={l.key} data-gone-next-link={l.key}>
            <Link to={l.to} className="inline-flex min-h-[44px] items-center break-words text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary sm:min-h-0">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function clearJobMarkup(): void {
  for (const node of [...document.head.querySelectorAll('script[type="application/ld+json"]')]) {
    if (node.id === LD_TAG_ID) { node.remove(); continue; }
    try {
      const parsed = JSON.parse(node.textContent || "");
      if (parsed && parsed["@type"] === "JobPosting") node.remove();
    } catch { /* not JSON we wrote; leave it exactly where it is */ }
  }
}

export default function JobPosting() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const params = useParams<{ source?: string; token?: string; key?: string; id?: string }>();

  // THE ONE-SEGMENT FORM IS A COMPATIBILITY ROUTE, NOT A SECOND PAGE.
  // A board id spelled straight into one path segment carries colons. This app
  // resolves it, but it is never baked, never linked and never in a sitemap:
  // it redirects to the three-segment URL, which is the only canonical one.
  const legacyId = params.id ?? null;
  const id = postingIdFromParams(params.source, params.token, params.key);
  const legacyTarget = legacyId ? postingPagePath(legacyId) : null;

  const [job, setJob] = useState<PostingRow | null>(null);
  const [description, setDescription] = useState<string | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [attempt, setAttempt] = useState(0);
  const [budget, setBudget] = useState<BoardBudgetRefusal | null>(null);
  const seq = useRef(0);
  // CHECK FIT, IN PLACE (2026-12-22): the board's fit panel, on this page.
  const { session } = useAuth();
  const phone = useIsMobile();
  const [fitOpen, setFitOpen] = useState(false);
  // The answer a Google sign-in brought back for this posting (fit-check FIT_RETURN_KEY).
  const [fitKnown, setFitKnown] = useState<FitOutcome | null>(null);
  const [tailor, setTailor] = useState<{ open: boolean; loading: boolean; content: TailoredResumeContent | null }>({ open: false, loading: false, content: null });

  useEffect(() => {
    if (!id) return;
    const mine = ++seq.current;
    setState("loading");
    // A REFUSAL IS NOT A FAILURE AND NOT A CLOSURE. The board's per-connection
    // allowance resets at 00:00 UTC: no retry can succeed before then, and the
    // posting is not gone -- so neither "Try again" nor noindex applies.
    const refusedWith = (r: BoardBudgetRefusal) => {
      markBoardBudgetRefused(r);
      if (seq.current !== mine) return;
      setBudget(r);
      setState("budget");
    };
    (async () => {
      // CLOSED AT THE EMPLOYER, AS THE BAKE RECORDED IT (B01). The bake asked
      // the employer's own system, found the posting closed and wrote this
      // address's "no longer listed" page; the board still serves its stored
      // row, which would render the posting live, with its Apply link, over
      // that page. The closure is the answer, so no board read is spent.
      const closedPath = postingPagePath(id);
      if (closedPath && bakedHeadFor(closedPath)?.postingClosed === "employer") {
        if (seq.current === mine) setState("gone");
        return;
      }
      const standing = boardBudgetRefusal();
      if (standing) { refusedWith(standing); return; }
      // One quiet retry: a refresh slice hitting the function's resource
      // ceiling can bounce a single request off the worker pool.
      let res = await invokeJobBoard({ body: { action: "detail", id } });
      if (res.error || res.data == null) {
        const refused = await readBoardBudgetRefusal(res.error);
        if (refused) { refusedWith(refused); return; }
        // A 404 IS THE BOARD'S ANSWER, NOT A FAILURE: "Posting not found (it
        // may have closed)". Retrying it was a second counted read, and
        // rendering it as a retryable "couldn't load" kept a soft 404 indexed.
        if (httpStatusOf(res.error) === 404) {
          if (seq.current === mine) setState("unlisted");
          return;
        }
        await new Promise((r) => setTimeout(r, 1200));
        res = await invokeJobBoard({ body: { action: "detail", id } });
      }
      if (seq.current !== mine) return;
      const data = res.data as { job?: PostingRow | null; description?: string | null; closed?: unknown } | null;
      if (res.error || !data) {
        const refused = await readBoardBudgetRefusal(res.error);
        if (refused) { refusedWith(refused); return; }
        setState(httpStatusOf(res.error) === 404 ? "unlisted" : "failed");
        return;
      }
      // WHAT THE EMPLOYER STATED AT THE BAKE STAYS (B06): the bake wrote the
      // employer's own end date, time type, remote field, original date and
      // address into this page and its markup, and the board's row has none
      // of them. The statements the bake wrote into the head of this very
      // address are applied to the row before anything is printed or marked up.
      const bakedPath = postingPagePath(id);
      const baked = bakedPath ? bakedHeadFor(bakedPath) : null;
      const stated = baked?.indexable ? baked.employerStated : null;
      const row = data.job && stated ? postingWithEmployerStatements(data.job, stated) : data.job ?? null;
      setJob(row);
      setDescription(typeof data.description === "string" ? data.description : null);
      // A row we cannot find, and a row that is no longer live, are the same
      // answer to the only question this URL asks -- but only a watched
      // closure says anything about the employer's own board. "Live" is the
      // three-state answer: an undated row the board still serves is live.
      setState(row ? (postingLiveness(row) === "live" ? "ready" : "gone") : data.closed ? "gone" : "unlisted");
    })().catch(() => {
      if (seq.current === mine) setState("failed");
    });
  }, [id, attempt]);

  const live = state === "ready" && !!job;
  const retracted = state === "gone" || state === "unlisted";

  // THE MARKUP LIVES IN ONE ELEMENT, WHOEVER WROTE IT.
  // The baked file already carries a block in the head under this id. Writing a
  // second one from React would leave two competing entities for one URL, so
  // this takes over the same slot and clears it when the posting is not live —
  // which is itself how a retracted posting is meant to be retracted.
  //
  // IT CLEARS BY TYPE, NOT ONLY BY ID. The id is the contract with the bake and
  // the bake keeps it, but a file written by an older bake — or reached through
  // a cached shell — carries an untagged JobPosting block, and leaving that one
  // standing is the whole defect: a live posting described twice, and a
  // retracted one still marked up under a heading saying it is gone. Anything
  // in the head that claims to be a JobPosting is ours to clear before we
  // write, and the block we write is the only one that may survive.
  //
  // AN UNDATED LIVE POSTING CARRIES NONE. datePosted is a required property
  // and the employer stated no date, so there is nothing true to put there;
  // the block is cleared (an older file may have carried one) and nothing is
  // written in its place.
  const shown = useMemo(() => (job ? shownPosting(job) : null), [job]);
  const dated = !!shown?.postedAt;
  //
  // THE BAKE'S PER-ROW RULES (the trusted-pages round, 2026-10-25).
  // postingJsonLd applies the bake's own rules before it writes anything: the
  // name gate (a name that is logo text or a bare label is refused, and a
  // career-site label comes off the one it names), rule 1 (no staffing
  // agency, no USAJOBS row, a place, a hirer the board names), the country
  // rule and the window. This page used to write it for a name the bake
  // refused, so the static file withheld the markup and the hydrated page
  // put it back. The question is asked of the row as the board returned it,
  // which is the row the bake judges (bakeLd). When the bake would mark it
  // up, the markup is built from the row as this page shows it (shownPosting's
  // decoded title, a location with no half a bracket), and where the shown
  // row cannot carry markup on its own (a location cut off inside a bracket
  // leaves it no place) the bake's own markup is written instead: cleaning a
  // row can neither earn it markup the bake would refuse nor take away
  // markup the bake wrote.
  //
  // AN ADDRESS THE BAKE RETIRED CARRIES NONE. The bake writes a stub with no
  // markup for a duplicate of a requisition another page carries (its
  // canonical names that twin), and for a page retired at the ceiling or as
  // it nears the end of the window (noindex). The row may pass every rule
  // above, so the page asks the head this document was loaded with: a baked
  // head that is not an indexable page of its own (bakedHeadFor) gets no
  // JobPosting from here, and a duplicate keeps the twin as its canonical
  // (the SEO element below). Only a document load carries a baked head; a
  // crawler always arrives by one.
  const bakedHere = useMemo(() => {
    const p = id ? postingPagePath(id) : null;
    return p ? bakedHeadFor(p) : null;
  }, [id]);
  const bakeRetired = !!bakedHere && !bakedHere.indexable;
  // THE "<FIELD> JOBS IN <CITY>" LINK THE BAKE WROTE (get-found round 7): only
  // the bake knows whether the pair cleared the bar, so the page prints the
  // link its baked file carries, and none on a navigation inside the app.
  const bakedCityPair = useMemo(() => {
    const p = id ? postingPagePath(id) : null;
    if (!p || typeof document === "undefined") return null;
    return parsePostingFieldCity(document.getElementById(POSTING_FIELD_CITY_ID)?.textContent ?? null, p);
  }, [id]);
  const closedAtEmployer = bakedHere?.postingClosed === "employer";
  const bakeLd = useMemo(
    () => (live && job && dated && !bakeRetired ? postingJsonLd(job, description, { site: SITE }) : null),
    [live, job, dated, bakeRetired, description],
  );
  const ld = useMemo(
    () => (bakeLd && shown ? postingJsonLd(shown, description, { site: SITE }) ?? bakeLd : null),
    [bakeLd, shown, description],
  );
  // WHEN THE BAKE WOULD WRITE NONE, WHATEVER IT LEFT IN THE HEAD GOES: an
  // undated posting, an address the bake retired, and a row the bake's rules
  // refuse given the description the board returned. With NO description in
  // the answer (the board re-reads the employer's system for a short stored
  // one, and a failed read returns none) the bake's verdict cannot be known,
  // so the head stays exactly as the bake wrote it.
  const described = typeof description === "string" && description.trim() !== "";
  const markupRefused = live && (!dated || bakeRetired || (!ld && described));
  //
  // ONLY "GONE" RETRACTS. While loading, after a failed read and under a
  // budget refusal the posting may well be live, and clearing the baked block
  // then told every early renderer it was not — so the head is left exactly
  // as the bake wrote it until there is an answer either way.
  useEffect(() => {
    if (retracted) { clearJobMarkup(); return; }
    if (markupRefused) { clearJobMarkup(); return; }
    if (!ld) return;
    clearJobMarkup();
    const tag = document.createElement("script");
    tag.type = "application/ld+json";
    tag.id = LD_TAG_ID;
    tag.textContent = JSON.stringify(ld);
    document.head.appendChild(tag);
    return () => { clearJobMarkup(); };
  }, [ld, retracted, markupRefused]);
  // Leaving the page takes any posting markup with it, baked or ours.
  useEffect(() => () => { clearJobMarkup(); }, []);

  // A URL whose posting is gone must not stay indexable. Refusing to index is
  // the only per-URL expiry signal a statically hosted SPA can emit — there is
  // no status-code lever on this host — and it is applied symmetrically so it
  // can never linger over a live posting in the same tab.
  //
  // IT REWRITES THE TAG THE BAKE ALREADY WROTE RATHER THAN ADDING ONE. Every
  // prerendered file ships the template's own crawl directive, so appending a
  // second leaves the page carrying two contradictory ones and lets the crawler
  // choose — which is not a choice to hand away on a page we deliberately want
  // dropped. The previous value is restored on the way out.
  useEffect(() => {
    if (!retracted) return;
    const tag = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!tag) {
      const added = document.createElement("meta");
      added.name = "robots";
      added.content = "noindex";
      document.head.appendChild(added);
      return () => { added.remove(); };
    }
    const previous = tag.getAttribute("content");
    tag.setAttribute("content", "noindex");
    return () => { if (previous !== null) tag.setAttribute("content", previous); };
  }, [retracted]);

  // A VISIT TO A LIVE POSTING, so "scans per 100 job-page visits" has its
  // denominator. Once per tab session (the transport's repeat rule).
  const viewedPath = live && id ? postingPagePath(id) : null;
  useEffect(() => {
    if (!viewedPath) return;
    postTrackEvent({ testName: "job_page", variant: "posting_view", eventType: "view", metadata: { page: viewedPath } });
  }, [viewedPath]);

  // A tailor press kept across a sign-in runs once the reader is back with the posting loaded (tailorHere, below).
  const tailorHereRef = useRef<(() => void) | null>(null);
  const backForTailor = !!(id && session && shown && description);
  useEffect(() => {
    if (backForTailor && id && takeTailorHere(id)) tailorHereRef.current?.();
  }, [backForTailor, id]);

  // BACK FROM "SIGN IN WITH GOOGLE TO KEEP IT ON EVERY DEVICE" (round 3), as
  // the board does: the résumé this tab held becomes the account's matching
  // résumé, and the panel reopens on the answer it showed.
  useEffect(() => {
    if (!session || !id || !job) return;
    const back = takeFitReturn();
    if (!back || back.jobId !== id) return;
    const text = heldBoardResume();
    void (async () => {
      if (text && !(await saveMatchingResume(session.user.id, text))) {
        toast({ title: t("fitCheck.keepFailedTitle", "Your résumé didn't save to your account"), description: t("fitCheck.keepFailed", "That didn't save. Your résumé is still here for this tab; try again.") });
      }
      setFitKnown(back.outcome);
      setFitOpen(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once the session and the posting are both here
  }, [session, id, job]);

  // THE PAGE ASKS AGAIN ON ITS OWN (Check fit round 9). Walked 2026-12-23: an
  // HPE posting (Workday) opened from search with no description, and under
  // Check fit "We don't hold this posting's description: paste it…"; the
  // description came on the next ask, five seconds later, but only once the
  // reader pressed Check fit. Now an empty first read is asked again at the
  // fit panel's moments, the description section says it is loading while
  // it does, and "paste it" is said only after the last ask came back empty.
  const [descAsking, setDescAsking] = useState(false);
  const descAskedFor = useRef<string | null>(null);
  // Set below, once askDescriptionAgain is defined (after the legacy redirect's early return).
  const askAgainNow = useRef<() => Promise<string | null>>(async () => null);
  useEffect(() => {
    if (!live || described || !id || descAskedFor.current === id) return;
    descAskedFor.current = id;
    const forId = id;
    setDescAsking(true);
    let done = false;
    const timers = FIT_DESC_RETRY_MS.map((ms, i) => setTimeout(async () => {
      if (done) return;
      const text = await askAgainNow.current();
      if (done || descAskedFor.current !== forId) return;
      if (text || i === FIT_DESC_RETRY_MS.length - 1) { done = true; timers.forEach(clearTimeout); setDescAsking(false); }
    }, ms));
    return () => { done = true; timers.forEach(clearTimeout); setDescAsking(false); descAskedFor.current = null; };
  }, [live, described, id]);
  if (legacyId) {
    return legacyTarget
      ? <Navigate to={legacyTarget} replace />
      : <Navigate to="/jobs" replace />;
  }
  if (!id) return <Navigate to="/jobs" replace />;

  const path = postingPagePath(id) ?? "/jobs";
  // The employer by the name it uses, not its vendor tenant code (F1) — the
  // same function the board's card and pane ask (one name on every surface).
  const company = job?.company ? listingEmployer(job) : "";
  const companyPossessive = company ? possessive(company) : "";
  // THE SCANNER ALREADY READS A HAND-OFF (Index.tsx, the board's "Check my
  // fit"): this page holds the description, so it hands it over directly.
  //
  // CHECK FIT SCORES HERE (2026-12-22). The button opens the fit panel, which
  // scores this posting against the résumé this browser already holds for the
  // board (or asks for it once); the scanner hand-off is its "Full report",
  // and now carries that résumé too.
  //
  // A POSTING WITH NO DESCRIPTION GETS CHECK FIT TOO (round 3): the panel
  // opens on "Open the posting" and a box to paste its description into.
  const canScore = live && !!job;
  // ASKED AGAIN, AS THE BOARD DOES (round 8): the employer's system sometimes
  // answers a detail read with no description and gives it seconds later.
  // While the fit panel shows its paste box it asks here again
  // (FIT_DESC_RETRY_MS); a description that comes back is this page's too, and
  // the panel scores it with no paste.
  const askDescriptionAgain = async (): Promise<string | null> => {
    if (!id || boardBudgetRefusal()) return null;
    const mine = seq.current;
    try {
      const res = await invokeJobBoard({ body: { action: "detail", id } });
      const text = (res.data as { description?: string | null } | null)?.description;
      if (res.error || typeof text !== "string" || !text.trim()) return null;
      if (seq.current === mine) setDescription(text);
      return text;
    } catch { return null; }
  };
  askAgainNow.current = askDescriptionAgain;
  const scoreAgainstThisJob = () => {
    if (!job) return;
    postTrackEvent({ testName: "job_page", variant: "score_against_job", eventType: "view", metadata: { page: path } });
    setFitOpen(true);
  };
  const fullReport = (resume: string | null, pasted?: string): boolean => {
    const jd = pasted || description;
    if (!job || !jd) return false;
    if (!writeJdHandoff({ jd, title: shown?.title ?? undefined, company: company || undefined, applyUrl: job.applyUrl ?? undefined, ...(resume ? { resumeText: resume } : {}) })) return false;
    navigate("/resume-checker#upload");
    return true;
  };
  // "Tailor my résumé for this" HERE (round 2): the tailored résumé alone, not
  // the board's Prepare, which also starts an answers draft. Signed out, the
  // press waits in this tab through the sign-in and runs when they are back.
  const tailorHere = async (pasted?: string) => {
    if (!id || !shown || tailor.loading) return;
    setFitOpen(false);
    if (!session) {
      stashTailorHere(id);
      navigate(`/auth?next=${encodeURIComponent(path)}`);
      return;
    }
    const resume = await lookupFitResume(session.user.id);
    if (!resume) {
      setFitOpen(true);
      return;
    }
    setTailor({ open: true, loading: true, content: null });
    const r = await tailorResume({ resumeText: resume, title: shown.title, company, description: pasted || description, language: i18n.language, boardPass: heldBoardPass() ?? undefined });
    if ("error" in r) {
      toast(await writingToolToast("tailor", r.error, (k, f, v) => t(k, f, v), i18n.language));
      setTailor({ open: false, loading: false, content: null });
      return;
    }
    setTailor({ open: true, loading: false, content: r.content as unknown as TailoredResumeContent });
  };
  tailorHereRef.current = () => void tailorHere();
  // AN APPLY CLICK ON THIS PAGE IS RECORDED (behaviour plan 2026-12-08). The
  // page never passed onApply, so the outbound click on the pages search
  // engines send people to -- the nearest thing we see to helping someone
  // get a job -- was recorded nowhere. Two records, as the board makes them:
  // the job-board click beacon (job_board_search_clicks, no search id, since
  // no search on this site produced the click), and an analytics row. The
  // row is job_board/posting_apply, a variant the writer admits today; the
  // plan's job_page/apply_click needs the allowlist change of its step 2.
  // Fire-and-forget: the link opens the employer's page whatever happens.
  const recordApply = () => {
    if (!id) return;
    void invokeJobBoard({ body: { action: "click", postingId: id, q: "", kind: "apply" } })
      .catch((e) => console.warn("[JobPosting] click beacon failed:", e));
    postTrackEvent({
      testName: "job_board",
      variant: "posting_apply",
      eventType: "view",
      metadata: { page: path, company: company || null, title: (shown?.title ?? "").slice(0, 120) || null },
    });
  };
  // THE GONE COPY IS FOR "GONE" ONLY. It used to cover every state that was
  // not ready, so a renderer that snapshotted while loading, after a transient
  // failure or under a budget refusal read "This posting is no longer live" as
  // the title of a live posting. Until there is an answer the page renders no
  // head of its own and the baked one stands.
  // The head names the employer as the bake's head does (SEO check
  // 2026-11-15, F11): by the name the page prints, so a name the bake's gate
  // refused is not in the title or the snippet (both say no employer, as the
  // baked file does), and a repaired one is printed repaired.
  const headRow = shown ? { ...shown, company } : null;
  const seoTitle = live && headRow ? postingPageTitle(headRow) : t("jobPostingPage.goneTitle", "This posting is no longer live");
  const seoDescription = live && headRow
    ? postingPageDescription(headRow)
    : state === "unlisted"
      ? t(
          "jobPostingPage.unlistedMeta",
          "No longer listed on this board — that says nothing about the employer, and it may still be open on their own site. Search the live board for similar openings.",
        )
      : t(
          "jobPostingPage.goneMeta",
          "This opening is no longer served by the employer's own job board. Search the live board for openings like it.",
        );

  // THE BAKED POSTING STAYS UNTIL THE READ LANDS (PERFORMANCE-5). The first
  // commit used to be the header, the breadcrumb and a spinner, and that
  // commit took the baked posting off the screen for the length of the detail
  // read. While a baked page is still on screen and the read is in flight,
  // the page draws only an empty, hidden, marked <main> (no header, no footer:
  // either would be drawn above the baked page; no id: the skip link's target
  // stays the baked main), so main.tsx keeps the baked nodes; the commit that
  // brings the answer drops the mark, and they leave in the same task. After
  // a client-side navigation nothing baked is left and the spinner shows as
  // before. The head is untouched either way.
  if (state === "loading" && prerenderedPageShowing()) {
    return <main hidden {...{ [ROUTE_PENDING_ATTRIBUTE]: "" }} className="min-h-screen" />;
  }

  return (
    <>
      {/* The crawl directive for a gone posting is set on the tag the bake
          already wrote (see the effect above), never as a second one here. */}
      {/* A live posting loaded from its baked file keeps the baked title and
          description (SEO-007's rule): the bake may have given this page its
          requisition key to keep its title apart from another posting's
          (postingPageTitleAvoiding), which postingPageTitle alone cannot know. */}
      {/* A duplicate the bake pointed at its twin keeps that canonical while
          the posting is live (see bakeRetired above). */}
      {(live || retracted) && (
        <SEO
          title={seoTitle}
          description={seoDescription}
          path={path}
          canonicalPath={live && bakeRetired ? bakedHere?.canonicalPath ?? undefined : undefined}
          preferBakedHead={live && !!shown}
        />
      )}
      <Header />
      <main id="main-content" tabIndex={-1} className="min-h-screen pb-20 pt-24 focus:outline-none">
        <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
          {/* Job board › {Field} jobs › {Title}: where this posting sits, each
              step a link but the last; the trail the baked page prints and its
              BreadcrumbList states (get-found round 7), and the one the field
              and field x city pages print. No employer step: whether its
              page stays indexable is decided by the bake after the postings. */}
          <nav aria-label={t("listing.page.breadcrumb", "Breadcrumb")} className="mb-6 text-sm">
            <ol className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-muted-foreground">
              <li>
                <Link to="/jobs" className="text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary">
                  {t("jobsPage.cityLanderCrumbBoard", "Job board")}
                </Link>
              </li>
              {live && shown && isBoardCategory(shown.category ?? undefined) && (
                <>
                  <li aria-hidden="true"><ChevronRight className="h-3.5 w-3.5" /></li>
                  <li className="min-w-0">
                    <Link to={`/jobs/field/${shown.category}`} className="break-words text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary">
                      {t("jobsPage.cityLanderCrumbField", { defaultValue: "{{category}} jobs", category: t(`jobsPage.categories.${shown.category}`) })}
                    </Link>
                  </li>
                </>
              )}
              {live && shown?.title && (
                <>
                  <li aria-hidden="true"><ChevronRight className="h-3.5 w-3.5" /></li>
                  <li className="min-w-0 truncate text-foreground" aria-current="page">{postingTitleText(shown.title)}</li>
                </>
              )}
            </ol>
          </nav>

          {state === "loading" && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {t("jobPostingPage.loading", "Loading this posting…")}
            </p>
          )}

          {state === "budget" && budget && <BoardBudgetNotice refusal={budget} />}

          {state === "failed" && (
            <div className="rounded-lg border border-border bg-card p-6">
              <p className="mb-3 text-sm text-muted-foreground">
                {t("jobPostingPage.loadFailed", "We couldn't load this posting just now.")}
              </p>
              <Button variant="secondary" size="sm" onClick={() => setAttempt((n) => n + 1)}>
                {t("jobPostingPage.retry", "Try again")}
              </Button>
            </div>
          )}

          {retracted && (
            <div className="rounded-lg border border-border bg-card p-6">
              <h1 className="mb-3 text-2xl font-semibold">
                {t("jobPostingPage.goneTitle", "This posting is no longer live")}
              </h1>
              <p className="mb-4 text-sm text-muted-foreground">
                {closedAtEmployer
                  ? t("jobPostingPage.employerClosedBody", "When this page was built, the employer's own hiring system answered that it no longer serves this posting.")
                  : state === "unlisted"
                  ? t("jobPostingPage.unlistedBody", "This board no longer lists this posting. That says nothing about the employer — it may still be open on their own site.")
                  : t("jobPostingPage.goneBody", {
                    defaultValue:
                      "Either the employer's own job board stopped serving it, or it passed the {{days}} days this board serves a dated posting for. Nothing here is kept live after that.",
                    days: BOARD_FRESH_WINDOW_DAYS,
                  })}
              </p>
              <Button asChild size="sm">
                <Link to="/jobs">{t("jobPostingPage.goneCta", "Search the live board")}</Link>
              </Button>
              <GoneNextSteps id={id} job={job} />
              <Suspense fallback={null}>
                <PostingAlert job={null} gone page={path} />
              </Suspense>
            </div>
          )}

          {live && shown && (
            <>
              {/* The baked page's opening answer (SEO + GEO round 52). */}
              <PostingAnswer job={shown} />
              {/* THE BOARD'S OWN VOCABULARY. Title, place, the decision row,
                  the facts (each with its basis: the employer's stated date or
                  the sentence that it states none; pay from the employer's feed
                  or OUR reading that found none; the work mode with the line
                  that says whose statement it is) and the description, from
                  the components the board's pane renders. */}
              <div className="overflow-hidden rounded-lg border border-border bg-card">
                <PostingDetail
                  job={shown}
                  surface="page"
                  description={{ text: description, state: description ? "loaded" : descAsking ? "loading" : "unavailable" }}
                  showPayAbsence
                  onApply={recordApply}
                  onCheckFit={canScore ? scoreAgainstThisJob : undefined}
                  slots={{
                    agentHandoff: (
                      <Suspense fallback={null}>
                        <PostingAgentHandoff
                          job={{ id: shown.id, applyUrl: cleanApplyUrl(shown.applyUrl), title: shown.title, company: listingEmployer(shown) }}
                          source={postingSource(shown)}
                        />
                        <div className="mt-3">
                          <PostingShare id={shown.id} title={seoTitle} />
                        </div>
                      </Suspense>
                    ),
                  }}
                  sectionsOpen={99}
                  descriptionHeading={
                    <h2 className="mb-3 text-lg font-semibold text-foreground">
                      {t("jobPostingPage.descHeading", "The employer's own description")}
                    </h2>
                  }
                />
              </div>

              {/* NOT PRINTED OVER A STAFFING AGENCY. The sentence says the
                  posting was read from the employer's own hiring system, and the
                  board itself distinguishes agencies: `agency` is NOT NULL on
                  every row, rides the list payload, and has a documented
                  opt-out filter and a badge. On an agency row the claim is
                  false and the employer named above it is the agency, not the
                  employer hiring. A claim we cannot make is omitted rather than
                  softened, which needs no new copy to be honest. The bake goes
                  further and gives an agency row no static page at all. */}
              {/* Nor over a USAJOBS row: the federal feed is a listing site
                  every agency posts to, not one employer's own system
                  (usajobs-is-a-listing-site-not-an-employer.test.tsx), so the
                  employer's-own-system sentence is not ours to say there either.
                  The re-check clause is conditional (R6): the live board asks the
                  employer's system again only for a posting whose feed read is
                  older than VERIFY_ON_VIEW_AFTER_HOURS. */}
              {shown.agency !== true && shown.source !== "usajobs" && (
                <p className="mt-6 text-xs text-muted-foreground">
                  {t("jobPostingPage.sourceNote", {
                    defaultValue:
                      "Read from {{companyPossessive}} own hiring system, never copied from another job board. A dated posting is served for at most {{days}} days from the date the employer states. On the live board, opening a posting whose feed we last read more than {{hours}} hours ago asks the employer's system again, where that system allows it.",
                    company: company || t("jobPostingPage.theEmployer", "the employer"),
                    companyPossessive: companyPossessive || t("jobPostingPage.theEmployerPossessive", "the employer's"),
                    days: BOARD_FRESH_WINDOW_DAYS,
                    hours: VERIFY_ON_VIEW_AFTER_HOURS,
                  })}
                </p>
              )}

              {/* "MORE <FIELD> JOBS" (CONTENT-N2, SEO audit 2026-11-18b). The
                  seventeen field pages were linked from about 20 of 1,370
                  pages, and from no posting page. A live posting whose field
                  has a field page links it, under the board's own name for
                  the field; "other" and an unknown field have none, and
                  link nothing. The page the bake writes gets the same link
                  from the bake's own half of CONTENT-N2. */}
              {isBoardCategory(shown.category ?? undefined) && (
                <p className="mt-4 text-sm" data-field-lander-link="">
                  <Link
                    to={`/jobs/field/${shown.category}`}
                    className="text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary"
                  >
                    {t("listing.page.moreFieldJobs", {
                      defaultValue: "More {{field}} jobs",
                      field: t(`jobsPage.categories.${shown.category}`),
                    })}
                  </Link>
                  {bakedCityPair && bakedCityPair.field === shown.category && (
                    <>
                      {" · "}
                      <Link
                        to={bakedCityPair.path}
                        data-field-city-link=""
                        className="text-primary underline decoration-primary/50 underline-offset-2 hover:decoration-primary"
                      >
                        {t("jobsPage.cityLanderH1", {
                          defaultValue: "{{category}} jobs in {{place}}",
                          category: t(`jobsPage.categories.${shown.category}`),
                          place: fieldCityPlace(bakedCityPair.metro),
                        })}
                      </Link>
                    </>
                  )}
                </p>
              )}

              <Suspense fallback={null}>
                <PostingAlert job={shown} page={path} />
              </Suspense>

              {/* ONE LAZY READ, on scroll, of four more roles at this employer —
                  never on a token two hiring systems share or on USAJOBS,
                  where a token-wide list is not one employer's roles. */}
              {shown.token && company && moreRolesAllowed(shown.token, shown.source ?? null) && (
                <MoreRolesSlot token={shown.token} employer={company} excludeId={shown.id} source={shown.source ?? null} />
              )}
            </>
          )}
        </div>
      </main>
      {canScore && shown && (
        <FitCheckPanel
          job={fitOpen ? { id: shown.id, title: shown.title, company } : null}
          onClose={() => { setFitOpen(false); setFitKnown(null); }}
          phone={phone}
          findResume={() => lookupFitResume(session?.user.id ?? null)}
          onResumeAdded={keepBoardResume}
          description={(fresh) => (fresh && !canHandOff(description) ? askDescriptionAgain() : description)}
          noDescription={!canHandOff(description)}
          postingUrl={cleanApplyUrl(shown.applyUrl)}
          known={fitKnown}
          onTailor={(_j, pasted) => void tailorHere(pasted)}
          signedIn={!!session}
          onFullReport={(_j, resume, pasted) => fullReport(resume, pasted)}
          userId={session?.user.id ?? null}
          addedNote={t("fitCheck.addedPage", "Check fit is now one click on every job.")}
        />
      )}
      {(tailor.open || tailor.content) && (
        <Suspense fallback={null}>
          <TailoredResumeModal isOpen={tailor.open} onClose={() => setTailor((s) => ({ ...s, open: false }))} content={tailor.content} isLoading={tailor.loading} />
        </Suspense>
      )}
      <Footer />
    </>
  );
}
