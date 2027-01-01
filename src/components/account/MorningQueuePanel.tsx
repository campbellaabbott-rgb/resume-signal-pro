// Morning Queue — the Apply Agent's surface. A standing mandate (query,
// filters, salary floor, resume snapshot) that a nightly runner turns into a
// reviewed morning shortlist: each pick scored against the resume, churny
// companies skipped, genuine hirers boosted, and every pick carries the
// REASONS it was chosen (structured data localized here — the agent shows its
// work).
//
// IN REVIEW MODE the human presses send: picks deep-link into the board's
// apply flow. IN AUTO MODE they do not — apply-agent claims packets in `ready`
// and the worker submits them. This comment used to end "nothing is ever
// submitted on the user's behalf", which was true when it was written and
// false from the moment auto mode shipped. Three separate strings in this one
// file made that same claim; a docstring drifts exactly like copy does, and
// nobody diffs a comment against the runtime.

import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { count as fmtCount, dateTime as fmtDateTime } from "@/lib/format";
import { Sunrise, Play, Pause, X, Check, ArrowRight, Sparkles, Plus, ChevronDown, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAgentSender } from "@/hooks/useAgentSender";
import { EMPTY_PROPOSAL, proposeMandate, toMandateField, type MandateProposal } from "@/lib/mandateProposal";
// The runner's own country parser, imported rather than reimplemented — the
// same reason Jobs.tsx imports isSendableVendor out of _shared. Pure TS, no
// Deno specifiers, so the bundler and vitest both handle it.
import { parseCountries } from "../../../supabase/functions/_shared/mandate-reach";
// THE APPLY PIVOT (owner decision 2026-10-11): the switch itself, a pure module,
// read the same way. While APPLY_AGENT_ON is off this panel does not say what
// the agent does every night (it does nothing); while AGENT_PRODUCTS_ON_SALE is
// off it offers no subscription. The dormant copy stays behind both.
import { APPLY_AGENT_ON, AGENT_PRODUCTS_ON_SALE } from "../../../supabase/functions/_shared/apply-agent-switch";
import { AgentRetiredNotice } from "@/components/agents/AgentRetiredNotice";
// The same extractor the scanner and setup use — one definition of "text out of
// an uploaded CV", wrapping parse-pdf/parse-docx.
import { resumeTextFrom } from "@/lib/resumeText";
import { checkoutContext } from "@/lib/track-transport";
import { consentWasRequired, purchaseTerms } from "@/lib/purchase-terms";
import { PurchaseTerms } from "@/components/PurchaseTerms";
import { SUBSCRIPTIONS } from "@/config/products";

const sb = supabase as unknown as {
  from: (t: string) => any;
  functions: { invoke: (n: string, o?: { body?: unknown }) => Promise<{ data: any; error: any }> };
};

interface Mandate {
  user_id: string; email: string; active: boolean; q: string; category: string;
  location: string; remote_only: boolean; salary_min: number | null; daily_count: number;
  resume_text: string; last_run_at: string | null; email_opt_in?: boolean;
  apply_mode?: "review" | "auto";
  /** Reach. Absent on rows read before the migration landed; absent means "not set". */
  max_age_days?: number | null; include_uncategorised?: boolean | null;
  /** Comma-separated ISO-2. Absent/empty = every country, i.e. the old behaviour. */
  countries?: string | null;
  last_run_summary: { scanned: number; picked: number; skipped_churn: number; skipped_lowfit: number } | null;
}
/**
 * One saved search. Criteria only — the PROFILE (name, phone, résumé, standing
 * answers) stays on the mandate, one row per person, because two copies of "are
 * you authorised to work" that can disagree is worse than the one-search limit
 * this replaces.
 */
interface Search {
  id: number; label: string; active: boolean;
  q: string; category: string; location: string;
  remote_only: boolean; salary_min: number | null; daily_count: number;
  max_age_days?: number | null; include_uncategorised?: boolean | null;
  countries?: string | null;
  last_run_summary: { scanned: number; picked: number } | null;
}
const MAX_SEARCHES = 10; // mirrors the agent_searches_cap trigger

interface QueueItem {
  id: number; posting_id: string; title: string; company: string; location: string;
  salary: string; posted_at: string | null; fit_pct: number | null;
  reasons: Array<{ k: string; pct?: number; top?: string[]; n?: number; days?: number }>;
  status: string; created_at: string;
  /** Which saved search found this. Empty on picks queued before attribution existed. */
  search_label?: string;
}

const CATEGORIES = ["", "engineering", "data_ai", "design", "product", "marketing", "sales", "customer", "finance", "legal", "people_hr", "operations", "healthcare", "science", "education", "hospitality_retail", "security", "admin"];

/**
 * WHAT WE PARSED, SHOWN BACK BEFORE IT IS SAVED.
 *
 * Roles and locations are comma-separated, and a separator you cannot see is a
 * separator people get wrong — "Product Manager, Programme Manager" and
 * "Product Manager Programme Manager" look nearly identical in a text box and
 * mean completely different searches. Rendering the parsed terms as chips makes
 * the split visible at the moment it can still be corrected.
 *
 * Deliberately mirrors the SAME splitter the runner uses, including the
 * 12-term bound, so what is shown is what will actually be searched rather than
 * a hopeful preview of it.
 */
function TermChips({ raw, label }: { raw: string; label: string }) {
  const terms = String(raw ?? "").split(",").map((t) => t.replace(/[,()*]/g, " ").trim())
    .filter((t) => t.length > 0).slice(0, 12);
  if (terms.length < 2) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1" aria-label={label}>
      {terms.map((t, i) => (
        <span key={i} className="rounded-full border border-border bg-muted/50 px-2 py-0.5 text-xs text-muted-foreground">
          {t}
        </span>
      ))}
    </div>
  );
}

/** ISO-2 -> the reader's own language, the same call the board's filter uses. */
function countryLabel(code: string): string {
  try {
    return new Intl.DisplayNames(undefined, { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/**
 * WHICH COUNTRIES THE AGENT MAY APPLY IN.
 *
 * PICKED, NEVER TYPED. The stored value is ISO-2 codes, and nobody should have
 * to know that "anywhere in Germany" is spelled DE. Every option here comes
 * from the board's own country facet, so a code that reaches the mandate is one
 * the board actually has postings for — which is what stops the other failure
 * mode: an unrecognised code becomes a filter matching nothing, and a mandate
 * that silently matches nothing looks exactly like a quiet job market.
 *
 * Toggling rather than a multi-select: a <select multiple> on a phone is close
 * to unusable, and this list is short because it is the countries this board
 * actually covers.
 */
function CountryPicker({ value, onChange, options }: {
  value: string;
  onChange: (next: string) => void;
  options: Array<{ country: string; n: number }>;
}) {
  const { t } = useTranslation();
  const picked = value.split(",").map((c) => c.trim().toUpperCase()).filter(Boolean);
  const toggle = (code: string) => {
    const next = picked.includes(code) ? picked.filter((c) => c !== code) : [...picked, code].slice(0, 12);
    onChange(next.join(","));
  };
  if (!options.length) return null;
  return (
    <div>
      <p className="text-[11px] text-muted-foreground mb-1">
        {picked.length === 0
          ? t("agentQueue.countryAny", "Countries — any (the agent applies wherever your roles and places match)")
          : t("agentQueue.countryPicked", "Countries the agent may apply in")}
      </p>
      <div className="flex flex-wrap gap-1">
        {options.map((o) => {
          const on = picked.includes(o.country);
          return (
            <button
              key={o.country}
              type="button"
              onClick={() => toggle(o.country)}
              aria-pressed={on}
              className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                on ? "border-primary bg-primary/10 text-primary font-semibold" : "border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              {countryLabel(o.country)}
              {o.n > 0 ? <span className="opacity-60"> {fmtCount(o.n)}</span> : null}
            </button>
          );
        })}
      </div>
      {/* THE POINT OF THE FIELD, said once. A person who types "Germany" into
          the place box gets 7,594 of the 11,511 postings the board places in
          Germany, because a third of them name only the city. */}
      <p className="mt-1 text-[11px] text-muted-foreground">
        {t("agentQueue.countryNote",
          "Reads each posting's country, not its wording — so picking Germany finds roles that only say “Berlin”. Leave all off to search everywhere.")}
      </p>
    </div>
  );
}

/** The paywall's figures, from the mirror of the checkout's own constants. */
const agentTerms = { agentPrice: SUBSCRIPTIONS.agent.priceUsd, trialDays: SUBSCRIPTIONS.agent.trialDays };

export function MorningQueuePanel({ userId, email, defaultResume }: {
  userId: string; email: string | null; defaultResume: string | null;
}) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  // Same source the marketing surfaces use. Defaults to false and treats any
  // error as offline, so a first paint can understate the product but never
  // overstate it.
  const { online: senderOnline } = useAgentSender();
  const [agentActive, setAgentActive] = useState<boolean | null>(null);
  const [mandate, setMandate] = useState<Mandate | null>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    q: "", category: "", location: "", remote_only: false, salary_min: "", daily_count: 5,
    // REACH. `max_age_days` empty means no age constraint, which is what every
    // existing mandate has and keeps. `include_uncategorised` off means the
    // category filter behaves exactly as it always did.
    max_age_days: "", include_uncategorised: false,
    // Comma-separated ISO-2. Empty = no country constraint, which is what every
    // mandate saved before this field existed keeps doing.
    countries: "",
  });

  /**
   * The board's OWN country facet, so the picker can only ever offer a code
   * the board has postings for. get_country_facet is the same RPC the public
   * board's country filter reads — one source, so the agent cannot offer a
   * country the board would return nothing for.
   */
  const [countryOptions, setCountryOptions] = useState<Array<{ country: string; n: number }>>([]);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const { data } = await (sb as unknown as { rpc: (fn: string) => Promise<{ data: unknown }> })
          .rpc("get_country_facet");
        if (cancelled || !Array.isArray(data)) return;
        setCountryOptions(
          (data as Array<{ country?: string; n?: number }>)
            .filter((r) => typeof r.country === "string" && r.country.length === 2)
            .map((r) => ({ country: String(r.country), n: Number(r.n) || 0 }))
            .slice(0, 16),
        );
      } catch {
        // A missing facet hides the PICKER, not the mandate. Better an absent
        // control than a list of codes we cannot vouch for.
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // MANY SEARCHES, ONE PROFILE.
  //
  // `searches` null means the table has not answered yet OR is not there — the
  // migration may land after this build. In that case the panel falls back to
  // the single-mandate form it has always shown, rather than rendering an empty
  // list that reads as "the agent forgot your search".
  const [searches, setSearches] = useState<Search[] | null>(null);
  const [editingId, setEditingId] = useState<number | "new" | null>(null);
  const [label, setLabel] = useState("");

  // THE RÉSUMÉ THIS PANEL CAN SEE, WHICH ON /agent WAS NOTHING.
  //
  // `defaultResume` is supplied by Account.tsx and hardcoded `null` by the
  // Agent page — so on the agent's own address the matching résumé was always
  // absent, `resumeReady` was always false for anyone who had not first
  // activated from /account, and the Activate button sat disabled under a
  // sentence pointing "above" at a panel that uploads a CV without ever writing
  // resume_text. The page dedicated to the agent was the one page that could
  // not start it.
  //
  // Read here, from the same two places Account reads and in the same order
  // agent-runner prefers them: the pinned matching résumé first, the newest
  // scan second. A failure leaves it null, which is exactly the old behaviour.
  const [ownResume, setOwnResume] = useState<string | null>(null);
  useEffect(() => {
    if (defaultResume) return;                 // the caller already has one
    let live = true;
    void (async () => {
      const [{ data: prof }, { data: scan }] = await Promise.all([
        sb.from("user_profiles").select("matching_resume_text").eq("user_id", userId).maybeSingle(),
        // The newest scan that holds its text (S10-066): a homepage rescan
        // stores none, and the newest row alone left the queue with no CV.
        sb.from("user_scans").select("resume_text").not("resume_text", "is", null)
          .order("created_at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (!live) return;
      setOwnResume(prof?.matching_resume_text ?? scan?.resume_text ?? null);
    })();
    return () => { live = false; };
  }, [userId, defaultResume]);

  const loadSearches = useCallback(async () => {
    // TWO SELECTS. PostgREST fails the WHOLE query on an unknown column, and
    // the error path here sets `searches` to null, which renders the old
    // single-mandate form — so naming a column before its migration lands would
    // make everybody's saved searches vanish from the page. The reach columns
    // are asked for first and dropped if they are not there yet.
    const COLS = "id,label,active,q,category,location,remote_only,salary_min,daily_count,last_run_summary";
    const read = (cols: string) => sb.from("agent_searches")
      .select(cols).eq("user_id", userId).order("created_at", { ascending: true });
    let { data, error } = await read(`${COLS},max_age_days,include_uncategorised`);
    if (error) ({ data, error } = await read(COLS));
    if (error) { setSearches(null); return; }
    setSearches((data ?? []) as Search[]);
  }, [userId]);

  useEffect(() => {
    void (async () => {
      const [{ data: m }, { data: qRows }] = await Promise.all([
        sb.from("agent_mandates").select("*").eq("user_id", userId).maybeSingle(),
        sb.from("agent_queue").select("*").eq("user_id", userId).in("status", ["ready", "approved"]).order("created_at", { ascending: false }).limit(30),
      ]);
      if (m) {
        setMandate(m as Mandate);
        setForm({ q: m.q, category: m.category, location: m.location, remote_only: m.remote_only, salary_min: m.salary_min?.toString() ?? "", daily_count: m.daily_count,
          max_age_days: m.max_age_days?.toString() ?? "", include_uncategorised: m.include_uncategorised === true,
          countries: m.countries ?? "" });
      } else {
        // SEEDED FROM SAVED JOBS. Account.tsx's "have the agent hunt for jobs
        // like these" link arrives as ?seedTitles=a|b|c — the distinct role
        // titles of what the person saved, which is the clearest statement of
        // intent this product ever sees. Same contract as the CV proposal
        // above: it FILLS THE FORM and nothing else — the person still presses
        // Activate — and it loses to everything: an existing mandate (this
        // branch never runs), anything already typed, and toMandateField's own
        // sanitisation, since a URL param is caller-controlled input.
        const seed = new URLSearchParams(window.location.search).get("seedTitles");
        if (seed) {
          const titles = [...new Set(seed.split("|").map((x) => toMandateField([x])).filter(Boolean))].slice(0, 4);
          if (titles.length) {
            setForm((f) => (f.q.trim() ? f : { ...f, q: toMandateField(titles) }));
            setLabel((l) => (l.trim() ? l : `${titles[0]}`.slice(0, 60)));
          }
        }
      }
      if (Array.isArray(qRows)) setQueue(qRows as QueueItem[]);
      await loadSearches();
    })();
  }, [userId, loadSearches]);

  /**
   * The two reach fields, written the way the runner reads them.
   *
   * The clamp is here as well as in the runner and in a CHECK constraint. That
   * is three copies on purpose: a value the runner has to silently correct is a
   * row that lies about itself, and this is the only one of the three the
   * person can see before it is saved.
   */
  const reachPatch = useCallback((src?: typeof form) => {
    const f = src ?? form;
    const n = parseInt(f.max_age_days, 10);
    // Normalised through the RUNNER'S OWN parser, not a second opinion about
    // what a country code is. What gets stored is then exactly what gets read,
    // so the chips a person confirms are the countries actually searched.
    const codes = parseCountries(f.countries);
    return {
      max_age_days: Number.isFinite(n) && n >= 1 ? Math.min(n, 30) : null,
      include_uncategorised: f.include_uncategorised === true,
      // NULL rather than "" for "everywhere": the column is nullable and the
      // runner treats absent and empty alike, but a NULL says "not set" where
      // an empty string reads like a value someone cleared by accident.
      countries: codes.length ? codes.join(",") : null,
    };
    // Whole `form`, because every field can now arrive via `src` instead — a
    // narrower list would go stale the moment another field joins the patch.
  }, [form]);

  /** Insert or update one search. The trigger enforces the ceiling; this only reports it. */
  const saveSearch = useCallback(async () => {
    const row = {
      user_id: userId,
      label: (label.trim() || t("agentQueue.untitledSearch", "My search")).slice(0, 60),
      q: form.q.trim(), category: form.category, location: form.location.trim(),
      remote_only: form.remote_only,
      salary_min: form.salary_min ? parseInt(form.salary_min, 10) || null : null,
      daily_count: Math.max(1, Math.min(10, form.daily_count)),
      ...reachPatch(),
      updated_at: new Date().toISOString(),
    };
    setBusy(true);
    const { error } = editingId === "new" || editingId == null
      ? await sb.from("agent_searches").insert(row)
      : await sb.from("agent_searches").update(row).eq("id", editingId);
    setBusy(false);
    if (error) {
      // The 10-search ceiling lives in a database trigger, so this is where a
      // user meets it. Saying "couldn't save" for a rule we chose would make
      // our limit look like a fault.
      const hit = /at most 10 active searches/i.test(String(error.message ?? ""));
      toast.error(hit
        ? t("agentQueue.searchLimitHit", "You can run up to 10 active searches. Pause one to add another.")
        : t("agentQueue.saveError", "Couldn't save — please try again."));
      return;
    }
    setEditingId(null); setLabel(""); setEditing(false);
    await loadSearches();
    toast.success(t("agentQueue.searchSaved", "Search saved."));
  }, [userId, label, form, editingId, loadSearches, reachPatch, t]);

  const toggleSearch = useCallback(async (s: Search) => {
    const { error } = await sb.from("agent_searches")
      .update({ active: !s.active, updated_at: new Date().toISOString() }).eq("id", s.id);
    if (error) { toast.error(t("agentQueue.saveError", "Couldn't save — please try again.")); return; }
    await loadSearches();
  }, [loadSearches, t]);

  const deleteSearch = useCallback(async (s: Search) => {
    const { error } = await sb.from("agent_searches").delete().eq("id", s.id);
    if (error) { toast.error(t("agentQueue.saveError", "Couldn't save — please try again.")); return; }
    await loadSearches();
    toast.success(t("agentQueue.searchDeleted", "Search removed."));
  }, [loadSearches, t]);

  /** Open the shared criteria form against a specific search, or a blank one. */
  const editSearch = useCallback((s: Search | null) => {
    if (s) {
      setEditingId(s.id); setLabel(s.label);
      setForm({ q: s.q, category: s.category, location: s.location, remote_only: s.remote_only,
        salary_min: s.salary_min?.toString() ?? "", daily_count: s.daily_count,
        max_age_days: s.max_age_days?.toString() ?? "", include_uncategorised: s.include_uncategorised === true,
        countries: s.countries ?? "" });
    } else {
      setEditingId("new"); setLabel("");
      setForm({ q: "", category: "", location: "", remote_only: false, salary_min: "", daily_count: 5,
        max_age_days: "", include_uncategorised: false, countries: "" });
    }
    setEditing(true);
  }, []);

  // WHO IS ASKED ABOUT: the signed-in account, from its session — agent-access
  // reads nobody's address from the body any more (register 2.09). And a $29
  // Agent Pass counts: it answers active with tier "pass", so a pass holder is
  // not shown the $99 paywall with every Activate and Resume control disabled,
  // which left the pass's ten applications unrequestable (L3-02).
  // The body still carries the caller's OWN address, which the 2026-10-05
  // function ignores: the frontend deploys before the functions do, and an
  // older agent-access answers nobody without it — every subscriber would
  // see the paywall for the length of that window.
  const [passLeft, setPassLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!userId) { setAgentActive(false); return; }
    // While the agent is switched off nothing here reads the answer, and the
    // live agent-access refused every signed-in account with a 401 (seen
    // 2026-12-19 on a new account): no call, no console error.
    if (!APPLY_AGENT_ON) { setAgentActive(false); return; }
    void (async () => {
      const { data } = await sb.functions.invoke("agent-access", { body: email ? { email } : {} });
      setAgentActive(!!data?.active);
      setPassLeft(data?.tier === "pass" && typeof data?.pass?.applicationsLeft === "number" ? data.pass.applicationsLeft : null);
    })();
  }, [userId, email]);

  const subscribe = useCallback(async () => {
    if (!email) return;
    setBusy(true);
    const { data, error } = await sb.functions.invoke("create-agent-checkout", { body: { email, language: i18n.language, ...checkoutContext(), ...purchaseTerms() } });
    setBusy(false);
    if (await consentWasRequired(error, data)) { toast.error(t("purchaseTerms.consentNeeded")); return; }
    if (error || !data?.url) {
      if (data?.alreadySubscribed) { setAgentActive(true); return; }
      toast.error(t("agentQueue.checkoutError", "Couldn't open checkout — please try again."));
      return;
    }
    window.location.href = data.url;
  }, [email, t, i18n]);

  /**
   * THE RÉSUMÉ THE AGENT WILL SCORE AGAINST — one definition, used by both the
   * button's enabled state and the handler that saves.
   *
   * `ownResume` is the one that matters and the one that was missing: on
   * /agent, `defaultResume` is hardcoded null, so ownResume is the ONLY source
   * a subscriber there can have. The gate inside saveMandate omitted it, so the
   * button was enabled and the save bailed — press Activate, get "save a résumé
   * first", no row written. Exactly the dead end the note below it claims to
   * have fixed; the two hand-kept copies drifted apart.
   *
   * Order matters: the pinned/default résumé wins over a mandate's stale
   * snapshot, or re-saving would never pick up a newer CV (audit 2026-07-25).
   */
  const resumeForMandate = defaultResume?.trim() || ownResume?.trim() || mandate?.resume_text?.trim() || "";

  /**
   * `override` exists for the one-press start, and for a specific reason.
   *
   * setForm is asynchronous. "Fill the form from the CV, then activate" reads
   * the form from THIS render's closure — the empty one — and would save a
   * blank mandate while the screen showed the proposed roles. The values that
   * are about to be displayed are passed in explicitly instead, so what is
   * saved is what the person just agreed to.
   */
  const saveMandate = useCallback(async (activate: boolean, override?: Partial<typeof form>) => {
    const f = { ...form, ...(override ?? {}) };
    // ONE EXPRESSION, NOT TWO THAT AGREE BY HAND. The gate below used to read
    // `defaultResume || mandate.resume_text` while the button's `resumeReady`
    // read `defaultResume || ownResume || mandate.resume_text` — and ownResume
    // is the ONLY one of the three that is ever set on /agent, where
    // defaultResume is hardcoded null.
    //
    // So on the agent's own page the button was ENABLED and this function
    // bailed: a subscriber pressed Activate, got "save a résumé first", and no
    // row was written. That is the identical dead end the comment beside
    // resumeReady says was fixed in August — fixed there, missed here, because
    // the fix was "keep the same expression in both places" and two hand-kept
    // copies drift. Now there is one.
    const resume = resumeForMandate;
    if (activate && resume.length < 100) {
      // Reachable only if the button was pressed while genuinely résumé-less;
      // the control is disabled in that state, so this is a backstop, not the
      // path a person is expected to hit.
      // Points at the upload in THIS panel now. The old copy said "above",
      // meaning a control on another page — and on /agent, one that does not
      // exist. Copy that names a place the reader cannot reach is the same
      // dead end as no copy at all.
      toast.error(t("agentQueue.needResumeHere", "Add your CV first — upload or paste it just below, and the agent can start."));
      return;
    }
    setBusy(true);
    const row = {
      user_id: userId,
      email: (email ?? "").toLowerCase(),
      active: activate,
      q: f.q.trim(),
      category: f.category,
      location: f.location.trim(),
      remote_only: f.remote_only,
      salary_min: f.salary_min ? parseInt(f.salary_min, 10) || null : null,
      daily_count: Math.max(1, Math.min(10, f.daily_count)),
      ...reachPatch(f),
      resume_text: resume,
      updated_at: new Date().toISOString(),
    };
    const { error } = await sb.from("agent_mandates").upsert(row, { onConflict: "user_id" });
    setBusy(false);
    if (error) { toast.error(t("agentQueue.saveError", "Couldn't save — please try again.")); return; }
    setMandate((prev) => ({ ...(prev ?? {} as Mandate), ...row, last_run_at: prev?.last_run_at ?? null, last_run_summary: prev?.last_run_summary ?? null }));
    setEditing(false);
    toast.success(activate
      ? t("agentQueue.activated", "Mandate active — your first queue arrives after tonight's run.")
      : t("agentQueue.paused", "Mandate paused — no new picks until you resume."));
    // resumeForMandate, not defaultResume: the callback must re-create when the
    // résumé it gates on changes, or /agent's async ownResume fetch lands after
    // this closure was made and the save keeps seeing the empty first render.
  }, [mandate, resumeForMandate, userId, email, form, reachPatch, t]);

  // The morning email is the agent's whole point — it's on by default, but it
  // must be one click to stop, from the same place the mandate lives (not only
  // the unsubscribe link buried in the mail).
  const toggleEmail = useCallback(async (next: boolean) => {
    if (!userId) return;
    setMandate((prev) => (prev ? { ...prev, email_opt_in: next } : prev));
    const { error } = await sb.from("agent_mandates").update({ email_opt_in: next }).eq("user_id", userId);
    if (error) {
      setMandate((prev) => (prev ? { ...prev, email_opt_in: !next } : prev));
      toast.error(t("agentQueue.emailSaveError", "Couldn't change that — please try again."));
    }
  }, [userId, t]);

  const decide = useCallback(async (id: number, status: "approved" | "dismissed") => {
    const { error } = await sb.from("agent_queue").update({ status, decided_at: new Date().toISOString() }).eq("id", id);
    if (!error) setQueue((prev) => prev.map((it) => (it.id === id ? { ...it, status } : it)));
    // Keep means "this enters my pipeline" — create the tracker row the rest
    // of the account already works from, instead of the pick evaporating
    // (2026-07-25 audit upgrade). Duplicates are silently fine; a failed
    // insert never blocks the Keep itself.
    if (!error && status === "approved") {
      const it = queue.find((q) => q.id === id);
      if (it) {
        const { error: insErr } = await sb.from("user_applications").insert({
          user_id: userId,
          company: it.company,
          role: it.title,
          status: "saved",
          job_id: it.posting_id,
          location: it.location,
          fit_pct: it.fit_pct,
        });
        if (!insErr) toast.success(t("agentQueue.keptTracked", "Kept — added to your tracker below."));
        // A full tracker is said, not swallowed (S11-139): the pick is kept,
        // but it is not in the tracker.
        else if ((insErr as { code?: string }).code === "54000") toast.error(t("agentQueue.trackerFull"));
      }
    }
  }, [queue, userId, t]);

  const reasonLabel = (r: QueueItem["reasons"][number]): string | null => {
    if (r.k === "fit" && r.pct != null) return t("agentQueue.reasonFit", "{{pct}}% match{{terms}}", { pct: r.pct, terms: r.top?.length ? ` · ${r.top.join(", ")}` : "" });
    // A CLOSURE IS NEVER A HIRE. This read "filled {{n}} roles", from
    // fills_90d, which counts postings we watched come off the board and stay
    // off — a filled role, a withdrawn one, a cancelled requisition and a
    // retitle are indistinguishable to us, so the word "filled" was a claim the
    // number cannot carry. It now says what we watched.
    if (r.k === "fills") return t("agentQueue.reasonFills", "we watched {{n}} of its roles come off the board and stay off", { n: r.n });
    if (r.k === "fresh") return (r.days ?? 0) === 0 ? t("agentQueue.reasonToday", "posted today") : t("agentQueue.reasonFresh", "posted {{d}}d ago", { d: r.days });
    if (r.k === "salary") return t("agentQueue.reasonSalary", "meets your salary floor");
    // Says what the agent can actually DO with this one. Four vendors have an
    // adapter — 5.3% of the board as measured 2026-08-03, not the "about 2%"
    // this comment asserted from when there were three — so on most rows this
    // chip is absent, and its absence is the honest signal that you finish
    // that one yourself.
    if (r.k === "sendable") return t("agentQueue.reasonSendable", "the agent can submit this one for you");
    return null;
  };

  const ready = queue.filter((q) => q.status === "ready");

  // THE PREREQUISITE THE BUTTON DID NOT ADMIT TO. saveMandate returns BEFORE
  // writing anything when the matching résumé is under 100 characters, so
  // clicking Activate wrote no row and left only a toast. A toast is gone in
  // four seconds; the user is then looking at a form that appears saved and an
  // agent that never runs, with nothing on screen explaining why. Verified live
  // 2026-08-02: agent_mandates was empty after an activate attempt.
  //
  // Declared ABOVE saveMandate now, and read by it — see the note there. One
  // definition, so the button and the handler cannot disagree about whether a
  // résumé exists.
  const resumeReady = resumeForMandate.length >= 100;

  // THE CV, TAKEN HERE INSTEAD OF SOMEWHERE ELSE.
  //
  // The one input the agent genuinely cannot derive is the résumé, and until
  // now the panel's answer to not having one was a sentence pointing "above" —
  // at a control on a different page, which on /agent does not exist at all.
  // The single prerequisite of the whole product was the one thing this surface
  // could not do.
  const [cvBusy, setCvBusy] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteDraft, setPasteDraft] = useState("");

  /**
   * Persist a résumé and make it usable in the same breath.
   *
   * Writes the SAME row Account.tsx writes (user_profiles.matching_resume_text,
   * 50k cap) rather than a second home for the same fact, and updates
   * `ownResume` so `resumeReady` flips immediately — a save that required a
   * page reload to take effect would be a new version of the dead end this
   * replaces.
   */
  const saveResumeText = useCallback(async (text: string): Promise<boolean> => {
    const clean = text.trim();
    // Same 100-character floor the mandate gate uses. Below it the agent cannot
    // score anything, so accepting it would store a résumé that silently keeps
    // the button disabled with no explanation.
    if (clean.length < 100) {
      toast.error(t("agentQueue.cvTooShort", "That looks too short to match against — please upload the full CV, or paste the text."));
      return false;
    }
    const { error } = await sb.from("user_profiles").upsert({
      user_id: userId,
      matching_resume_text: clean.slice(0, 50000),
      matching_resume_updated_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    if (error) {
      toast.error(t("agentQueue.cvSaveError", "Couldn't save that — please try again."));
      return false;
    }
    setOwnResume(clean);
    toast.success(t("agentQueue.cvSaved", "CV saved — the agent will score every posting against it."));
    return true;
  }, [userId, t]);

  /**
   * A parse failure is NOT a silent one.
   *
   * resumeTextFrom returns "" for every failure mode — unreadable PDF, a
   * scanned image with no text layer, and the rate-limited case, since parse-pdf
   * shares a budget that board traffic has exhausted before. Treating "" as
   * "nothing happened" would give a file picker that swallows CVs. It opens the
   * paste box instead, which always works.
   */
  const onCvFile = useCallback(async (file: File | null) => {
    if (!file) return;
    setCvBusy(true);
    const text = await resumeTextFrom(file);
    setCvBusy(false);
    if (!text.trim()) {
      setPasteOpen(true);
      toast.error(t("agentQueue.cvParseFailed", "Couldn't read that file — paste the text instead and it will work."));
      return;
    }
    await saveResumeText(text);
  }, [saveResumeText, t]);

  /**
   * Any optional filter that is actually doing something, named in plain words.
   *
   * The contract this pays for: collapsing the optional fields must never hide
   * a filter that is narrowing somebody's results. A thin morning queue with an
   * unexplained cause is the exact failure the `other`-bucket incident produced
   * — 27.6% of the board removed by a control the person had forgotten about.
   * Opened OR closed, an active filter says so.
   */
  const advancedSummary = ((): string[] => {
    const out: string[] = [];
    if (form.category) out.push(t(`jobsPage.categories.${form.category}`, form.category));
    if (form.salary_min) out.push(t("agentQueue.sumSalary", "{{n}}+", { n: fmtCount(Number(form.salary_min)) }));
    if (form.remote_only) out.push(t("agentQueue.sumRemote", "remote only"));
    if (form.max_age_days) out.push(t("agentQueue.sumAge", "posted within {{n}}d", { n: form.max_age_days }));
    if (form.include_uncategorised) out.push(t("agentQueue.sumUncat", "+ uncategorised"));
    if (form.daily_count !== 5) out.push(t("agentQueue.sumDaily", "{{n}}/morning", { n: form.daily_count }));
    return out;
  })();

  /**
   * Opened automatically when an existing mandate already uses one of them.
   * Somebody returning to a mandate they tuned should find their settings where
   * they left them, not behind a control they have to discover.
   */
  const [showAdvanced, setShowAdvanced] = useState(false);
  useEffect(() => {
    if (advancedSummary.length > 0) setShowAdvanced(true);
    // Mount-time only: this must not re-open the panel every time somebody
    // edits a value inside it, and must not fight a deliberate collapse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mandate?.user_id]);

  // WHAT THE CV ALREADY SAYS, offered rather than asked for.
  //
  // Recomputed from the résumé, not stored: a proposal is worth exactly as much
  // as the document it was read from, and caching it would let a stale reading
  // of an old CV outlive the CV. Cheap enough to derive on render — it is a
  // handful of regexes over text already in memory.
  //
  // NOTHING HERE IS SAVED BY ITSELF. It fills the form; the person still presses
  // Activate. An agent that starts searching for a role we inferred is the agent
  // doing something nobody asked for, which is the one thing this product cannot
  // afford to do.
  const proposal: MandateProposal = resumeReady ? proposeMandate(resumeForMandate) : EMPTY_PROPOSAL;
  const proposalUseful = proposal.titles.length > 0 || proposal.locations.length > 0;
  // Only offered into an EMPTY field. Overwriting something a person typed is
  // the behaviour that makes autofill infuriating, and re-proposing over their
  // own edit would look like the form fighting them.
  const formIsBlank = !form.q.trim() && !form.location.trim() && !form.category;

  /** Add one term to a comma-separated field, or remove it if it is already there. */
  const toggleTerm = (field: "q" | "location", term: string) => {
    setForm((f) => {
      const current = f[field].split(",").map((x) => x.trim()).filter(Boolean);
      const has = current.some((x) => x.toLowerCase() === term.toLowerCase());
      const next = has
        ? current.filter((x) => x.toLowerCase() !== term.toLowerCase())
        : [...current, term];
      return { ...f, [field]: toMandateField(next) };
    });
  };
  const hasTerm = (field: "q" | "location", term: string) =>
    form[field].split(",").some((x) => x.trim().toLowerCase() === term.toLowerCase());

  /** Fill every blank field from the CV in one press. */
  const applyProposal = () => {
    setForm((f) => ({
      ...f,
      q: f.q.trim() || toMandateField(proposal.titles.map((p) => p.value)),
      location: f.location.trim() || toMandateField(proposal.locations.map((p) => p.value)),
      category: f.category || proposal.category?.slug || "",
    }));
    if (!label.trim() && proposal.titles[0]) {
      setLabel([proposal.titles[0].value, proposal.locations[0]?.value].filter(Boolean).join(", ").slice(0, 60));
    }
  };

  /**
   * THE WHOLE SIGN-UP, IN ONE PRESS.
   *
   * A new subscriber's only genuine input is their CV — roles, places and field
   * are all readable from it, and every remaining control has a working
   * default. Making them confirm ten fields before anything happens charges
   * nine decisions for nothing at the exact moment somebody is deciding whether
   * this product works at all.
   *
   * The values are computed ONCE and passed to both setForm and saveMandate.
   * setForm is asynchronous: "fill the form, then activate" would read the
   * empty closure and save a blank mandate while the screen showed the proposed
   * roles — active, searching for nothing, and looking correct.
   *
   * Still not silent. It fills what the CV says, activates, and the very next
   * thing on screen is the editable form holding exactly those values, so the
   * first thing a person can do is disagree with it.
   */
  const startFromCv = async () => {
    const next = {
      ...form,
      q: form.q.trim() || toMandateField(proposal.titles.map((p) => p.value)),
      location: form.location.trim() || toMandateField(proposal.locations.map((p) => p.value)),
      category: form.category || proposal.category?.slug || "",
    };
    setForm(next);
    await saveMandate(true, next);
  };

  return (
    <div className="rounded-2xl border border-border bg-card p-5 mb-6">
      <div className="flex items-center gap-2 mb-1">
        <Sunrise className="w-5 h-5 text-primary shrink-0" />
        <h2 className="text-base font-bold text-foreground">{t("agentQueue.title", "Morning Queue")}</h2>
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary">{t("agentQueue.badge", "Apply Agent")}</span>
      </div>
      {!APPLY_AGENT_ON ? (
        <AgentRetiredNotice className="mb-4" />
      ) : (
      <p className="text-[13px] text-muted-foreground mb-4">
        {/* Two modes, two different true sentences. "You review, you send" stopped
            being true for auto mode the moment the agent could finish a form on
            its own, and copy that describes something which has since moved is
            the exact way this product tells a lie without anyone editing it. */}
        {mandate?.apply_mode === "auto"
          ? t("agentQueue.subtitleAuto", "Set your search once. Every night the agent scans new postings, scores them against your résumé, skips companies that churn re-listings, and queues the best few — each with its reasons. It submits the ones it can complete on its own and hands you the rest.")
          : t("agentQueue.subtitle", "Set your search once. Every night the agent scans new postings, scores them against your résumé, skips companies that churn re-listings, and queues the best few — each with its reasons. You review, you send.")}
      </p>
      )}

      {/* The pass that funds this agent, said where the paywall would be. */}
      {APPLY_AGENT_ON && agentActive === true && passLeft !== null && (
        <p className="text-[12px] text-muted-foreground mb-3">
          {t("agentQueue.passFunds", "Your Agent Pass funds this agent: {{left}} applications left. Switch the agent on below, and your connected AI can request applications.", { left: passLeft })}
        </p>
      )}

      {/* Paywall — the $99/mo Apply Agent tier (includes Pro). Not offered
          while the agent's products are off sale (the apply pivot). */}
      {AGENT_PRODUCTS_ON_SALE && agentActive === false && (
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 mb-4">
          <p className="text-sm text-foreground font-medium mb-1">{t("agentQueue.payPitch", "Wake up to a reviewed shortlist instead of another hour of scrolling.")}</p>
          {/* GATED ON THE CAPABILITY, NOT ON SOMEONE REMEMBERING TO EDIT THIS.
              This sentence first said "it never submits for you", which auto
              mode falsified. The replacement described auto submission
              unconditionally — truthful about the design, but a promise the
              product cannot keep on a day when no worker is alive, stated on
              the surface that takes the money.
              AgentSubscriptionCard already solved this: it hides its
              auto-apply bullet behind `online` and swaps its footnote. Same
              rule here. When the sender is down the copy falls back to what is
              unambiguously true — prepared, ready for you to send. */}
          {/* THE TRIAL IS FOR FIRST-TIME SUBSCRIBERS (L6-29): create-agent-
              checkout offers it once per customer, so a returning one is
              charged at once. Its length and the price come from the mirror
              of the checkout's constants, never typed into the sentence. */}
          <p className="text-[12px] text-muted-foreground mb-3">
            {senderOnline
              ? t("agentQueue.payBoundary", "The agent prepares, explains, and never invents an answer. In review mode — the default — nothing goes out until you press send. Switch it to auto and it submits the ones it can complete on its own, and hands you the rest. ${{agentPrice}}/month, everything in Pro included; first-time subscribers start with {{trialDays}} days free, and Pro's paid tools come with the first payment. Cancel anytime.", agentTerms)
              : t("agentQueue.payBoundaryOffline", "The agent prepares, explains, and never invents an answer — every application arrives ready for you to send. Unattended sending is not running right now. ${{agentPrice}}/month, everything in Pro included; first-time subscribers start with {{trialDays}} days free, and Pro's paid tools come with the first payment. Cancel anytime.", agentTerms)}
          </p>
          <PurchaseTerms kind="subscription" plan="agent" className="mb-3" />
          <button onClick={() => void subscribe()} disabled={busy || !email}
            className="inline-flex items-center gap-2 rounded-lg bg-primary text-primary-foreground text-sm font-semibold px-4 py-2 hover:bg-primary/90 disabled:opacity-50">
            <Sparkles className="w-4 h-4" /> {t("agentQueue.payCta", "Start the Apply Agent — {{trialDays}} days free for first-time subscribers", agentTerms)}
          </button>
        </div>
      )}

      {/* Criteria editor — for one saved search, or for the mandate itself on
          the pre-migration fallback path. Nothing of it while the agent is
          switched off (S12-171): it offered to activate a mandate the agent
          can never run, and the mandate it activated kept the sender health
          check alarming. */}
      {!APPLY_AGENT_ON ? null : (editing || !mandate) ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
          {/* Only when editing a SEARCH. A name is what makes a morning queue
              of eight jobs from three searches readable rather than a list. */}
          {editingId != null && (
            <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60}
              placeholder={t("agentQueue.searchLabelPlaceholder", "Name this search — e.g. Product Manager, NYC")}
              aria-label={t("agentQueue.searchLabelPlaceholder", "Name this search — e.g. Product Manager, NYC")}
              className="sm:col-span-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-semibold coarse:text-base" />
          )}

          {/* READ OFF THE CV THEY ALREADY UPLOADED.
              Setup is one step — upload a CV — and then the very next screen is
              a blank box asking for a job title the document names four times.
              Each chip is a substring of a real line, and hovering shows the
              line, because "we read this off your CV" is only a claim worth
              making if you can see where from. */}
          {proposalUseful && (
            <div className="sm:col-span-2 rounded-lg border border-primary/25 bg-primary/5 px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden />
                <span className="text-[12px] font-semibold text-foreground">
                  {t("agentQueue.fromCvTitle", "From your CV")}
                </span>
                {formIsBlank && (
                  <button type="button" onClick={applyProposal}
                    className="ml-auto text-[12px] font-semibold text-primary hover:underline">
                    {t("agentQueue.fromCvUseAll", "Use these")}
                  </button>
                )}
              </div>

              {proposal.titles.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-muted-foreground mr-0.5">{t("agentQueue.fromCvRoles", "Roles:")}</span>
                  {proposal.titles.map((p) => (
                    <button key={p.value} type="button" onClick={() => toggleTerm("q", p.value)}
                      title={t("agentQueue.fromCvEvidence", { defaultValue: "Read from: {{line}}", line: p.evidence })}
                      aria-pressed={hasTerm("q", p.value)}
                      className={`rounded-full border px-2 py-0.5 text-xs ${hasTerm("q", p.value)
                        ? "border-primary bg-primary/15 text-primary font-medium"
                        : "border-border bg-background text-muted-foreground hover:border-primary/50"}`}>
                      {p.value}
                    </button>
                  ))}
                </div>
              )}

              {/* ADJACENT ROLES ARE NOT ON THE CV, and are labelled separately
                  for that reason. Presenting a suggestion as a quotation is the
                  same class of dishonesty as an invented answer on a form —
                  smaller stakes, identical shape. They earn their place because
                  a mandate can now hold several roles at once, so widening no
                  longer costs the search you already had. */}
              {proposal.adjacent.length > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-muted-foreground mr-0.5">{t("agentQueue.fromCvAlso", "Often a fit too:")}</span>
                  {proposal.adjacent.map((a) => (
                    <button key={a} type="button" onClick={() => toggleTerm("q", a)}
                      title={t("agentQueue.fromCvAdjacentTip", "A career-adjacent role — our suggestion, not something your CV says")}
                      aria-pressed={hasTerm("q", a)}
                      className={`rounded-full border border-dashed px-2 py-0.5 text-xs ${hasTerm("q", a)
                        ? "border-primary bg-primary/15 text-primary font-medium"
                        : "border-border bg-background text-muted-foreground hover:border-primary/50"}`}>
                      {a}
                    </button>
                  ))}
                </div>
              )}

              {proposal.locations.length > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-muted-foreground mr-0.5">{t("agentQueue.fromCvPlaces", "Places:")}</span>
                  {proposal.locations.map((p) => (
                    <button key={p.value} type="button" onClick={() => toggleTerm("location", p.value)}
                      title={t("agentQueue.fromCvEvidence", { defaultValue: "Read from: {{line}}", line: p.evidence })}
                      aria-pressed={hasTerm("location", p.value)}
                      className={`rounded-full border px-2 py-0.5 text-xs ${hasTerm("location", p.value)
                        ? "border-primary bg-primary/15 text-primary font-medium"
                        : "border-border bg-background text-muted-foreground hover:border-primary/50"}`}>
                      {p.value}
                    </button>
                  ))}
                </div>
              )}

              <p className="mt-2 text-[11px] text-muted-foreground">
                {t("agentQueue.fromCvNote",
                  "Suggestions only — nothing runs until you activate. We drop the seniority word (“Senior”) on purpose: postings title the same job a dozen ways, and the shorter term finds all of them.")}
              </p>

              {/* THE ONE-PRESS PATH, offered only when there is nothing to
                  overwrite and no mandate yet — i.e. exactly the new
                  subscriber this exists for. It fills from the CV and
                  activates in a single action; the editable form is directly
                  below it holding those same values, so disagreeing is the
                  next thing available rather than a thing to go and find. */}
              {formIsBlank && !mandate && (
                <button
                  type="button"
                  onClick={() => void startFromCv()}
                  disabled={busy || agentActive !== true || !resumeReady}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold px-4 py-2 hover:bg-primary/90 disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  {t("agentQueue.startFromCv", "Start the agent with these")}
                </button>
              )}
            </div>
          )}
          <input data-track-value value={form.q} onChange={(e) => setForm((f) => ({ ...f, q: e.target.value }))}
            placeholder={t("morningQueue.qPlaceholder", "Product Manager, Programme Manager")}
            aria-label={t("morningQueue.qPlaceholder", "Product Manager, Programme Manager")}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm coarse:text-base" />
          <TermChips raw={form.q} label="Roles being searched" />
          <input data-track-value value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
            placeholder={t("morningQueue.locPlaceholder", "London, Manchester, Remote")}
            aria-label={t("morningQueue.locPlaceholder", "London, Manchester, Remote")}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm coarse:text-base" />
          <TermChips raw={form.location} label="Locations being searched" />
          {/* COUNTRY, beneath the place box because it answers the same
              question at a different altitude: the box above says WHERE in a
              country, this says WHICH countries. They compose (AND) — "Berlin"
              plus Germany is still Berlin — and leaving every country off is
              the pre-existing behaviour exactly. */}
          <CountryPicker
            value={form.countries}
            onChange={(countries) => setForm((f) => ({ ...f, countries }))}
            options={countryOptions}
          />
          {/* EVERYTHING BELOW IS OPTIONAL, AND SAYING SO IS THE POINT.
              Ten fields greeted a new subscriber, of which three decide what
              the agent looks for. The other seven all have a working default —
              any field, any salary, any age, any work mode, five picks — so
              they were seven decisions charged for nothing at the exact moment
              somebody is deciding whether this product works at all.

              COLLAPSED, NEVER HIDDEN. The summary line below names any of them
              that is actually set, because a filter you cannot see is the
              silent-filter failure this codebase has a whole contract against —
              a person must never wonder why their queue is thin and have no way
              to find the salary floor they set last week. */}
          <div className="sm:col-span-2 mt-1">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-expanded={showAdvanced}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:underline"
            >
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showAdvanced ? "rotate-180" : ""}`} />
              {showAdvanced
                ? t("agentQueue.fewerOptions", "Fewer options")
                : t("agentQueue.moreOptions", "More options")}
            </button>
            {!showAdvanced && advancedSummary.length > 0 && (
              <p className="mt-1 text-[11px] text-muted-foreground">
                {t("agentQueue.advancedActive", "Also applying:")} {advancedSummary.join(" · ")}
              </p>
            )}
          </div>

          {showAdvanced && (
          <>
          <select value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm coarse:text-base">
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c === "" ? t("agentQueue.anyField", "Any field") : t(`jobsPage.categories.${c}`, c)}</option>
            ))}
          </select>
          <input value={form.salary_min} onChange={(e) => setForm((f) => ({ ...f, salary_min: e.target.value.replace(/\D/g, "") }))}
            placeholder={t("agentQueue.fieldSalary", "Salary floor, annual (only stated-pay postings match)")}
            aria-label={t("agentQueue.fieldSalary", "Salary floor, annual (only stated-pay postings match)")}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm coarse:text-base" />
          {/* POSTING AGE, ON THE DATE THE EMPLOYER STATED.
              The runner's 36-hour window is about when WE first saw a posting,
              which is not how old it is — a feed can surface a role posted five
              months ago and it arrives in the queue as today's find. Same
              column and the same 1–30 clamp as the board's own filter, so the
              two surfaces cannot disagree about one posting. */}
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            {t("agentQueue.fieldMaxAge", "Posted within")}
            <select value={form.max_age_days}
              onChange={(e) => setForm((f) => ({ ...f, max_age_days: e.target.value }))}
              className="rounded-lg border border-border bg-background px-2 py-1 text-sm coarse:text-base">
              <option value="">{t("agentQueue.ageAny", "Any age")}</option>
              <option value="1">{t("agentQueue.age1", "24 hours")}</option>
              <option value="3">{t("agentQueue.age3", "3 days")}</option>
              <option value="7">{t("agentQueue.age7", "7 days")}</option>
              <option value="14">{t("agentQueue.age14", "14 days")}</option>
              <option value="30">{t("agentQueue.age30", "30 days")}</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" checked={form.remote_only} onChange={(e) => setForm((f) => ({ ...f, remote_only: e.target.checked }))} />
            {t("agentQueue.fieldRemote", "Remote only")}
          </label>
          {form.max_age_days !== "" && (
            <p className="sm:col-span-2 text-[11px] text-muted-foreground -mt-1">
              {t("agentQueue.ageNote",
                "Based on the date each employer states on its own feed. Postings that carry no date are left out — we never guess an age.")}
            </p>
          )}

          {/* THE QUARTER OF THE BOARD A CATEGORY CHOICE WAS HIDING.
              `other` is where a posting lands when the title classifier could
              not place it — 162,800 of 590,808 postings on 2026-08-05 — and the
              runner's `.eq()` dropped every one the moment a field was chosen.
              Off by default so an existing mandate keeps behaving identically,
              and only shown when a category is actually set, because with "Any
              field" the bucket is already included. */}
          {form.category && (
            <label className="sm:col-span-2 flex items-start gap-2 text-sm text-muted-foreground">
              <input type="checkbox" className="mt-1"
                checked={form.include_uncategorised}
                onChange={(e) => setForm((f) => ({ ...f, include_uncategorised: e.target.checked }))} />
              <span>
                {t("agentQueue.fieldUncategorised",
                  "Also search uncategorised postings — about a quarter of the board, where the role's field could not be read from its title.")}
                {form.q.trim() ? null : (
                  <em className="block not-italic text-[11px] mt-0.5">
                    {t("agentQueue.uncategorisedNoTerms",
                      "With no job titles above, this widens the search a lot. Add titles and it costs you almost nothing.")}
                  </em>
                )}
              </span>
            </label>
          )}
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            {t("agentQueue.fieldDaily", "Picks per morning")}
            <input type="number" min={1} max={10} value={form.daily_count}
              onChange={(e) => setForm((f) => ({ ...f, daily_count: parseInt(e.target.value, 10) || 5 }))}
              className="w-16 rounded-lg border border-border bg-background px-2 py-1 text-sm coarse:text-base" />
          </label>
          </>
          )}
          <div className="sm:col-span-2 flex gap-2">
            {/* One button, two jobs. Editing a SEARCH writes agent_searches;
                the fallback path (no searches table yet) still activates the
                mandate exactly as before. */}
            <button onClick={() => void (editingId != null ? saveSearch() : saveMandate(true))} disabled={busy || agentActive !== true || !resumeReady}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold px-4 py-2 hover:bg-primary/90 disabled:opacity-50">
              <Play className="w-3.5 h-3.5" /> {t("agentQueue.activate", "Activate mandate")}
            </button>
            {mandate && (
              <button onClick={() => { setEditing(false); setEditingId(null); setLabel(""); }} className="text-sm text-muted-foreground px-3 py-2 hover:text-foreground">
                {t("agentQueue.cancel", "Cancel")}
              </button>
            )}
          </div>
          {/* THE PREREQUISITE, SATISFIABLE WHERE IT IS STATED.
              This used to be a sentence pointing "above" at a control on a
              different page — which on /agent does not exist at all, so the one
              thing standing between a paying subscriber and a working agent was
              the one thing this surface could not do. Now it is done here. */}
          {agentActive === true && !resumeReady && (
            <div className="sm:col-span-2 rounded-lg border border-border bg-muted/30 px-3 py-2.5 -mt-1">
              <p className="text-[12px] text-foreground font-medium">
                {t("agentQueue.needResumeTitle", "Add your CV to start")}
              </p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {t("agentQueue.needResumeWhy", "The agent scores every posting against it, and reads your roles and locations from it — it is the only thing we cannot work out for you.")}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className={`inline-flex items-center gap-1.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold px-3.5 py-2 ${cvBusy ? "opacity-60" : "cursor-pointer hover:bg-primary/90"}`}>
                  <Upload className="w-3.5 h-3.5" />
                  {cvBusy
                    ? t("agentQueue.cvReading", "Reading…")
                    : t("agentQueue.cvUpload", "Upload CV")}
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.txt,application/pdf,text/plain"
                    disabled={cvBusy}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] ?? null;
                      // Cleared so choosing the SAME file after a failed parse
                      // still fires a change event; otherwise a retry is a
                      // control that visibly does nothing.
                      e.target.value = "";
                      void onCvFile(f);
                    }}
                  />
                </label>
                <button type="button" onClick={() => setPasteOpen((v) => !v)}
                  className="text-[12px] font-medium text-primary hover:underline">
                  {pasteOpen
                    ? t("agentQueue.cvPasteHide", "Hide paste box")
                    : t("agentQueue.cvPaste", "or paste the text")}
                </button>
              </div>
              {/* ALWAYS REACHABLE, not only after a failure. parse-pdf shares a
                  rate budget that board traffic has exhausted before, and a
                  scanned CV has no text layer to extract at all — so the path
                  that always works must not be hidden behind the one that
                  sometimes does not. */}
              {pasteOpen && (
                <div className="mt-2">
                  <textarea
                    value={pasteDraft}
                    onChange={(e) => setPasteDraft(e.target.value)}
                    rows={6}
                    placeholder={t("agentQueue.cvPastePlaceholder", "Paste your CV text here…")}
                    aria-label={t("agentQueue.cvPastePlaceholder", "Paste your CV text here…")}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm coarse:text-base"
                  />
                  <div className="mt-1.5 flex items-center gap-2">
                    <button type="button"
                      onClick={() => void (async () => { if (await saveResumeText(pasteDraft)) { setPasteDraft(""); setPasteOpen(false); } })()}
                      disabled={cvBusy || pasteDraft.trim().length < 100}
                      className="rounded-lg bg-primary text-primary-foreground text-sm font-semibold px-3.5 py-1.5 hover:bg-primary/90 disabled:opacity-50">
                      {t("agentQueue.cvPasteSave", "Save CV")}
                    </button>
                    <span className="text-[11px] text-muted-foreground">
                      {t("agentQueue.cvPasteCount", "{{n}} characters — 100 needed", { n: pasteDraft.trim().length })}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : searches !== null ? (
        /* MANY SEARCHES. A real job hunt is not one set of criteria —
           "Product Manager, NYC, >=140k" and "Program Manager, remote, >=120k"
           are different searches with different floors. Each one is listed with
           its own on/off, because pausing a search you are unsure about is the
           move people actually want, not deleting it.

           `searches === null` (below) means the table has not answered — the
           migration may not have landed yet — so the panel falls back to the
           single-mandate summary rather than showing an empty list that reads
           as "the agent forgot your search". */
        <div className="mb-4">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${mandate.active ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"}`}>
              {mandate.active
                ? (agentActive === false
                  ? t("agentQueue.statusAwaiting", "Active — awaiting subscription")
                  : t("agentQueue.statusActive", "Active"))
                : t("agentQueue.statusPaused", "Paused")}
            </span>
            <button onClick={() => void saveMandate(!mandate.active)} disabled={busy || (agentActive === false && !mandate.active)} className="inline-flex items-center gap-1 text-[13px] text-primary hover:underline disabled:opacity-50">
              {mandate.active ? <><Pause className="w-3 h-3" />{t("agentQueue.pause", "Pause")}</> : <><Play className="w-3 h-3" />{t("agentQueue.resume", "Resume")}</>}
            </button>
          </div>

          <ul className="space-y-2">
            {searches.map((s) => (
              <li key={s.id} className="rounded-xl border border-border bg-background/50 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-sm text-foreground truncate">{s.label}</span>
                  {!s.active && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                      {t("agentQueue.statusPaused", "Paused")}
                    </span>
                  )}
                  <span className="ml-auto flex items-center gap-3 text-[13px]">
                    <button onClick={() => editSearch(s)} className="text-primary hover:underline">{t("agentQueue.edit", "Edit")}</button>
                    <button onClick={() => void toggleSearch(s)} className="text-primary hover:underline">
                      {s.active ? t("agentQueue.pause", "Pause") : t("agentQueue.resume", "Resume")}
                    </button>
                    <button onClick={() => void deleteSearch(s)} className="text-muted-foreground hover:text-destructive">
                      {t("agentQueue.deleteSearch", "Delete")}
                    </button>
                  </span>
                </div>
                <p className="text-[12px] text-muted-foreground truncate mt-0.5">
                  {/* Reach shows in the summary too. A search whose age floor
                      or uncategorised opt-in is invisible here is one somebody
                      re-opens to check, which is the summary failing at its job. */}
                  {[s.q, s.category && t(`jobsPage.categories.${s.category}`, s.category), s.location,
                    s.remote_only ? t("agentQueue.fieldRemote", "Remote only") : "",
                    s.salary_min ? `$${fmtCount(s.salary_min)}+` : "",
                    s.max_age_days ? t("agentQueue.summaryAge", "posted within {{d}}d", { d: s.max_age_days }) : "",
                    s.include_uncategorised ? t("agentQueue.summaryUncat", "+ uncategorised") : ""].filter(Boolean).join(" · ")
                    || t("agentQueue.anyRole", "Any role")}
                </p>
                {/* Per-search, because a summary stamped on the user would be
                    last-writer-wins across three searches. */}
                {s.last_run_summary && (
                  <p className="text-[11px] text-muted-foreground mt-1">
                    {t("agentQueue.searchLastRun", "Last run: scanned {{scanned}}, queued {{picked}}.", {
                      scanned: s.last_run_summary.scanned, picked: s.last_run_summary.picked,
                    })}
                  </p>
                )}
              </li>
            ))}
          </ul>

          <div className="mt-2 flex items-center gap-3">
            <button
              onClick={() => editSearch(null)}
              disabled={busy || searches.filter((s) => s.active).length >= MAX_SEARCHES}
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-primary hover:underline disabled:opacity-50 disabled:no-underline">
              <Plus className="w-3.5 h-3.5" /> {t("agentQueue.addSearch", "Add another search")}
            </button>
            {searches.filter((s) => s.active).length >= MAX_SEARCHES && (
              <span className="text-[12px] text-muted-foreground">
                {t("agentQueue.searchLimitHit", "You can run up to 10 active searches. Pause one to add another.")}
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 mb-4 text-[13px] text-muted-foreground">
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${mandate.active ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"}`}>
            {mandate.active
              ? (agentActive === false
                ? t("agentQueue.statusAwaiting", "Active — awaiting subscription")
                : t("agentQueue.statusActive", "Active"))
              : t("agentQueue.statusPaused", "Paused")}
          </span>
          <span className="truncate">
            {[mandate.q, mandate.category && t(`jobsPage.categories.${mandate.category}`, mandate.category), mandate.location, mandate.remote_only ? t("agentQueue.fieldRemote", "Remote only") : "", mandate.salary_min ? `$${fmtCount(mandate.salary_min)}+` : "",
              mandate.max_age_days ? t("agentQueue.summaryAge", "posted within {{d}}d", { d: mandate.max_age_days }) : "",
              mandate.include_uncategorised ? t("agentQueue.summaryUncat", "+ uncategorised") : ""].filter(Boolean).join(" · ")}
          </span>
          <button onClick={() => setEditing(true)} className="text-primary hover:underline">{t("agentQueue.edit", "Edit")}</button>
          <button onClick={() => void saveMandate(!mandate.active)} disabled={busy || (agentActive === false && !mandate.active)} className="inline-flex items-center gap-1 text-primary hover:underline disabled:opacity-50">
            {mandate.active ? <><Pause className="w-3 h-3" />{t("agentQueue.pause", "Pause")}</> : <><Play className="w-3 h-3" />{t("agentQueue.resume", "Resume")}</>}
          </button>
        </div>
      )}

      {/* Honest run summary — the agent shows its work. */}
      {mandate?.last_run_summary && mandate.last_run_at && (
        <p className="text-[11px] text-muted-foreground mb-3">
          {t("agentQueue.runSummary", "Last run {{when}}: scanned {{scanned}} new postings, picked {{picked}}, skipped {{churn}} from churn-heavy companies and {{lowfit}} weak matches.", {
            when: fmtDateTime(mandate.last_run_at),
            scanned: mandate.last_run_summary.scanned,
            picked: mandate.last_run_summary.picked,
            churn: mandate.last_run_summary.skipped_churn,
            lowfit: mandate.last_run_summary.skipped_lowfit,
          })}
        </p>
      )}

      {/* Morning email control — same place the mandate lives. While the
          agent is switched off no run makes a pick, so there is no morning
          list to mail and no switch for one (S14X-199). The mail it would send
          carries its own one-click unsubscribe. */}
      {APPLY_AGENT_ON && mandate && (
        <label className="flex items-start gap-2 mb-3 text-[11px] text-muted-foreground cursor-pointer">
          <input
            type="checkbox"
            checked={mandate.email_opt_in !== false}
            onChange={(e) => void toggleEmail(e.target.checked)}
            className="mt-0.5 accent-[hsl(var(--primary))]"
          />
          <span>
            {t("agentQueue.emailToggle", "Email me the shortlist each morning — only when there's something new, never an empty list.")}
          </span>
        </label>
      )}

      {/* The queue */}
      {queue.length === 0 ? (
        // No run comes while the agent is switched off, so no promise of one.
        APPLY_AGENT_ON && mandate?.active ? (
          <p className="text-sm text-muted-foreground italic">{t("agentQueue.emptyActive", "No picks yet — your first queue arrives after tonight's run.")}</p>
        ) : null
      ) : (
        <ul className="space-y-2.5">
          {queue.map((it) => (
            <li key={it.id} className={`rounded-xl border border-border px-4 py-3 ${it.status === "approved" ? "bg-success/5" : "bg-background"}`}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-sm font-semibold text-foreground">{it.title}</span>
                <span className="text-[12px] text-muted-foreground">{it.company}{it.location ? ` · ${it.location}` : ""}{it.salary ? ` · ${it.salary}` : ""}</span>
                {/* WHICH SEARCH FOUND IT. Absent on rows queued before
                    attribution existed, and on the pre-migration fallback path
                    — rendered only when the row actually carries one rather
                    than inventing "My search" for a pick we cannot attribute. */}
                {it.search_label ? (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-primary/10 text-primary self-start">
                    {it.search_label}
                  </span>
                ) : null}
                {it.fit_pct != null && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary">{it.fit_pct}%</span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {it.reasons.map((r, i) => {
                  const label = reasonLabel(r);
                  return label ? <span key={i} className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">{label}</span> : null;
                })}
              </div>
              <div className="flex items-center gap-3 mt-2">
                <button onClick={() => navigate(`/jobs?job=${encodeURIComponent(it.posting_id)}`)}
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-primary hover:underline">
                  {t("agentQueue.open", "Open & prep application")} <ArrowRight className="w-3 h-3" />
                </button>
                {it.status === "ready" && (
                  <>
                    <button onClick={() => void decide(it.id, "approved")} className="inline-flex items-center gap-1 text-[12px] text-success hover:underline">
                      <Check className="w-3 h-3" /> {t("agentQueue.keep", "Keep")}
                    </button>
                    <button onClick={() => void decide(it.id, "dismissed")} className="inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:underline">
                      <X className="w-3 h-3" /> {t("agentQueue.skip", "Not for me")}
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {ready.length > 0 && (
        <p className="text-[11px] text-muted-foreground mt-3">
          {t("agentQueue.expiryNote", "Unreviewed picks expire after 48 hours — the queue stays fresh, never a backlog.")}
        </p>
      )}
    </div>
  );
}
