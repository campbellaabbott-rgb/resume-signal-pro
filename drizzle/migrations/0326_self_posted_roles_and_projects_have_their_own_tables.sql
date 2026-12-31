-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it adds the self-posting tables (roles and projects), their triggers and the public rb_projects projection, closed to client roles except rb_projects' read (reviewed 2026-12-31, feat/1231-self-post-r1).
-- SELF-POSTED ROLES AND PROJECTS HAVE THEIR OWN TABLES (self-post round R1,
-- design ~/.config/resumebooster/self-post-1231/design.md §3.1, §4.1, §11,
-- §12; owner 2026-12-31: "we need to give people or recruiters the ability to
-- self post jobs on the site" and "post for a role or help for a project").
--
-- WHAT IT ADDS. Eight record tables and one public projection:
--   self_post_posters    one row per account that ticked the poster terms; an
--                        individual (projects only) also holds its rb~u- token
--   self_post_employers  one row per registrable domain: the employer (or
--                        agency) identity, its rb~ token and its agency label
--   self_post_domains    an account's claim on a domain and its 6-digit code
--                        (hash only); the work address must be AT the domain
--   self_posts           one row per role or project: kind, poster kind,
--                        state, live/pending revision, dates, renewals
--   self_post_revisions  every submission, its pay or budget as checked
--                        columns, its rule results, the owner's decision;
--                        never rewritten or deleted (a trigger refuses both)
--   self_post_events     the audit trail: append-only (a trigger refuses
--                        UPDATE, DELETE and TRUNCATE; service_role is granted
--                        only SELECT and INSERT)
--   self_post_reports    seekers' reports
--   self_post_rules      the owner's live additions to the bundled rule lists
--   rb_projects          the public fields of LIVE projects only: anon and
--                        authenticated may SELECT (one policy, unexpired rows);
--                        only service_role writes, and a trigger refuses a row
--                        whose post is not a live project
--
-- WHAT THE SCHEMA ITSELF REFUSES (so a bug in the function cannot do it):
--   * a post whose kind is not role|project, a poster kind not
--     company|agency|individual, an individual posting a role, an individual
--     post with a domain or a company/agency post without one;
--   * a submitted (clean or flagged) revision without a pay range or budget:
--     min > 0, max >= min, max <= 1e9 (NaN and infinity fail it), an ISO-4217
--     shaped currency, and a period that fits the kind (role: hour, day, week,
--     month, year; project: fixed, hour, day);
--   * a live revision that was not clean or owner-approved, a pending revision
--     that is not an undecided flagged one, a revision whose content changes
--     after it was checked, a decision taken twice;
--   * an expiry more than 30 days after posted_at, more than 2 renewals;
--   * a work address whose mail host is not exactly the claimed domain;
--   * a company or agency post by an account with no verified claim on its
--     domain, an individual post by an account with no individual token;
--   * an rb_projects row whose budget, title, description, dates, name or
--     token is not its post's live revision's and poster's.
-- Nothing is ever deleted: delete-account (R2) anonymises posters, claims,
-- reports and revision fields and closes live posts; it never DELETEs a post
-- or a revision (foreign keys and a trigger refuse that).
-- What it cannot refuse: the table owner can still disable or drop a trigger;
-- the append-only promise holds for every role that writes through the API.
--
-- WHAT IT DOES NOT DO: no foreign key to auth.users anywhere (delete-account's
-- auth.admin.deleteUser must keep working: review H3); no RPC is callable by a
-- client role; no policy on any table but rb_projects; no data is read. The
-- trigger functions are SECURITY INVOKER (they run as the writer, which is only
-- ever service_role) with search_path pinned, and EXECUTE is revoked from
-- PUBLIC, anon and authenticated.
--
-- Safe to run again: CREATE ... IF NOT EXISTS, CREATE OR REPLACE, DROP ... IF
-- EXISTS before each trigger and policy. The end-state block reads only the
-- catalogue.

-- ---------------------------------------------------------------- posters
CREATE TABLE IF NOT EXISTS public.self_post_posters (
  user_id uuid PRIMARY KEY,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  suspended_reason text CHECK (suspended_reason IS NULL OR length(suspended_reason) <= 500),
  terms_version text NOT NULL CHECK (length(terms_version) BETWEEN 1 AND 40),
  terms_accepted_at timestamptz NOT NULL,
  locale text CHECK (locale IS NULL OR locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  -- An individual (projects only, owner answer Q6): never the person's name in
  -- the token; first name + last initial shown; a profile link shown, not verified.
  individual_token text UNIQUE CHECK (individual_token IS NULL OR individual_token ~ '^rb~u-[0-9a-z]{8}$'),
  individual_name text CHECK (individual_name IS NULL OR length(individual_name) BETWEEN 1 AND 60),
  individual_profile_url text CHECK (individual_profile_url IS NULL OR (individual_profile_url ~ '^https://[^\s/@]+(/\S*)?$' AND length(individual_profile_url) <= 300)),
  individual_email_proven_at timestamptz,
  anonymised_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT self_post_posters_individual_named CHECK (individual_token IS NULL OR individual_name IS NOT NULL OR anonymised_at IS NOT NULL)
);

-- -------------------------------------------------------------- employers
CREATE TABLE IF NOT EXISTS public.self_post_employers (
  domain text PRIMARY KEY CHECK (
    domain = lower(domain) AND length(domain) <= 253
    AND domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'),
  -- 'rb~' || injective slug (review L1); never a dot (the publicHref 404 lesson);
  -- never the individual shape rb~u-xxxxxxxx; rb~test is the owner's test employer.
  token text NOT NULL UNIQUE CHECK (
    token ~ '^rb~[a-z0-9-]+$' AND length(token) <= 260
    AND (token = 'rb~test' OR token !~ '^rb~u-[0-9a-z]{8}$')),
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  proposed_display_name text CHECK (proposed_display_name IS NULL OR length(proposed_display_name) BETWEEN 1 AND 120),
  is_agency boolean NOT NULL,
  agency_basis text NOT NULL DEFAULT 'declared' CHECK (agency_basis IN ('declared', 'catalogue', 'name_screen', 'owner')),
  carried_tokens text[] NOT NULL DEFAULT '{}',
  rdap_created date,
  rdap_checked_at timestamptz,
  mx_ok boolean,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'held', 'banned')),
  banned_reason text CHECK (banned_reason IS NULL OR length(banned_reason) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- domains
-- No foreign key to employers: a pending claim exists before the employer row,
-- which the first VERIFIED poster creates from requested_display_name and
-- requested_is_agency (so nobody squats a name with an unverified claim).
CREATE TABLE IF NOT EXISTS public.self_post_domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  domain text NOT NULL CHECK (
    domain = lower(domain) AND length(domain) <= 253
    AND domain ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'),
  work_email text CHECK (work_email IS NULL OR (work_email = lower(work_email) AND length(work_email) <= 254 AND work_email ~ '^[^@\s]+@[^@\s]+$')),
  requested_display_name text CHECK (requested_display_name IS NULL OR length(requested_display_name) BETWEEN 1 AND 120),
  requested_is_agency boolean,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'revoked')),
  code_hash text CHECK (code_hash IS NULL OR code_hash ~ '^[0-9a-f]{64}$'),
  code_expires_at timestamptz,
  code_tries integer NOT NULL DEFAULT 0 CHECK (code_tries BETWEEN 0 AND 5),
  last_sent_at timestamptz,
  verified_at timestamptz,
  -- Code only (review H1: no click-to-verify link); provider = an in-session
  -- Google Workspace hd claim equal to the domain (review H6).
  verified_by text CHECK (verified_by IS NULL OR verified_by IN ('code', 'provider')),
  anonymised_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT self_post_domains_one_claim_per_account UNIQUE (user_id, domain),
  -- Mail host = the registrable domain, exactly (review H5).
  CONSTRAINT self_post_domains_address_at_domain CHECK (work_email IS NULL OR split_part(work_email, '@', 2) = domain),
  CONSTRAINT self_post_domains_address_or_anonymised CHECK (work_email IS NOT NULL OR anonymised_at IS NOT NULL),
  CONSTRAINT self_post_domains_verified_says_how CHECK (status <> 'verified' OR (verified_at IS NOT NULL AND verified_by IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS self_post_domains_by_domain ON public.self_post_domains (domain, status);

-- ------------------------------------------------------------------ posts
CREATE TABLE IF NOT EXISTS public.self_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- 10 chars of Crockford base32, lower case (no i, l, o, u; never a dot).
  key text NOT NULL UNIQUE CHECK (key ~ '^[0-9a-hjkmnp-tv-z]{10}$'),
  kind text NOT NULL CHECK (kind IN ('role', 'project')),
  poster_kind text NOT NULL CHECK (poster_kind IN ('company', 'agency', 'individual')),
  domain text REFERENCES public.self_post_employers (domain),
  author_user_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'waiting_review', 'live', 'rejected', 'closed', 'expired', 'removed', 'suspended', 'test')),
  draft jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(draft) = 'object'),
  live_rev integer CHECK (live_rev IS NULL OR live_rev >= 1),
  pending_rev integer CHECK (pending_rev IS NULL OR pending_rev >= 1),
  placement text NOT NULL DEFAULT 'standard' CHECK (placement IN ('standard')),
  posted_at timestamptz,
  first_posted_at timestamptz,
  first_seen timestamptz,
  expires_at timestamptz,
  renewals integer NOT NULL DEFAULT 0 CHECK (renewals BETWEEN 0 AND 2),
  closed_at timestamptz,
  close_reason text CHECK (close_reason IS NULL OR close_reason IN ('filled', 'no_longer', 'mistake')),
  removed_reason text CHECK (removed_reason IS NULL OR length(removed_reason) <= 500),
  terms_version text NOT NULL CHECK (length(terms_version) BETWEEN 1 AND 40),
  locale text CHECK (locale IS NULL OR locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  created_network text CHECK (created_network IS NULL OR length(created_network) <= 128),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT self_posts_id_kind UNIQUE (id, kind),
  CONSTRAINT self_posts_individual_has_no_domain CHECK ((poster_kind = 'individual') = (domain IS NULL)),
  CONSTRAINT self_posts_individual_posts_projects_only CHECK (poster_kind <> 'individual' OR kind = 'project'),
  CONSTRAINT self_posts_expiry_within_30_days CHECK (
    expires_at IS NULL OR (posted_at IS NOT NULL AND expires_at > posted_at AND expires_at <= posted_at + interval '30 days')),
  CONSTRAINT self_posts_first_posted_first CHECK (first_posted_at IS NULL OR posted_at IS NULL OR first_posted_at <= posted_at),
  -- At most 2 renewals in fact, not only in the counter: each renewal adds at
  -- most 37 days (renewed up to 7 days after expiry, for up to 30 days) to this
  -- post's own first go-live (first_seen; a repost may carry an older
  -- first_posted_at, review L2).
  CONSTRAINT self_posts_expiry_within_its_renewals CHECK (
    expires_at IS NULL OR first_seen IS NULL OR expires_at <= first_seen + interval '30 days' + renewals * interval '37 days'),
  CONSTRAINT self_posts_shown_has_dates CHECK (
    status NOT IN ('live', 'expired', 'suspended')
    OR (live_rev IS NOT NULL AND posted_at IS NOT NULL AND first_posted_at IS NOT NULL AND first_seen IS NOT NULL AND expires_at IS NOT NULL)),
  CONSTRAINT self_posts_waiting_has_pending CHECK (status <> 'waiting_review' OR pending_rev IS NOT NULL),
  CONSTRAINT self_posts_pending_only_live_or_waiting CHECK (pending_rev IS NULL OR status IN ('live', 'waiting_review')),
  CONSTRAINT self_posts_pending_is_not_live CHECK (pending_rev IS NULL OR live_rev IS NULL OR pending_rev <> live_rev)
);
CREATE INDEX IF NOT EXISTS self_posts_by_domain ON public.self_posts (domain, status);
CREATE INDEX IF NOT EXISTS self_posts_by_author ON public.self_posts (author_user_id, status);
CREATE INDEX IF NOT EXISTS self_posts_live_expiry ON public.self_posts (expires_at) WHERE status = 'live';
CREATE INDEX IF NOT EXISTS self_posts_queue ON public.self_posts (updated_at) WHERE pending_rev IS NOT NULL;

-- -------------------------------------------------------------- revisions
-- A revision is one SUBMISSION (the form's in-progress state is self_posts.draft).
-- Its pay or budget lives in four checked columns; fields holds everything else.
-- A refused revision may lack pay (P1 refuses exactly that; its raw input stays
-- in fields), a clean or flagged one never does.
CREATE TABLE IF NOT EXISTS public.self_post_revisions (
  post_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('role', 'project')),
  rev integer NOT NULL CHECK (rev >= 1),
  fields jsonb NOT NULL CHECK (jsonb_typeof(fields) = 'object'),
  pay_min numeric,
  pay_max numeric,
  pay_currency text,
  pay_period text,
  apply_final_host text CHECK (apply_final_host IS NULL OR length(apply_final_host) <= 253),
  checks jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(checks) = 'array'),
  checks_version integer,
  outcome text NOT NULL CHECK (outcome IN ('refused', 'flagged', 'clean')),
  review_note text CHECK (review_note IS NULL OR length(review_note) <= 1000),
  submitted_by uuid,
  submitted_as text CHECK (submitted_as IS NULL OR submitted_as IN ('poster', 'colleague', 'owner')),
  decision text CHECK (decision IS NULL OR decision IN ('approved', 'rejected')),
  decided_by text CHECK (decided_by IS NULL OR length(decided_by) <= 40),
  decided_at timestamptz,
  decision_reason text CHECK (decision_reason IS NULL OR length(decision_reason) <= 500),
  -- delete-account's one permitted change: fields redacted once, never deleted.
  anonymised_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, rev),
  CONSTRAINT self_post_revisions_of_a_post_of_its_kind FOREIGN KEY (post_id, kind) REFERENCES public.self_posts (id, kind),
  CONSTRAINT self_post_revisions_pay_all_or_none CHECK (
    (pay_min IS NULL AND pay_max IS NULL AND pay_currency IS NULL AND pay_period IS NULL)
    OR (pay_min IS NOT NULL AND pay_max IS NOT NULL AND pay_currency IS NOT NULL AND pay_period IS NOT NULL)),
  CONSTRAINT self_post_revisions_pay_sane CHECK (pay_min IS NULL OR (pay_min > 0 AND pay_max >= pay_min AND pay_max <= 1000000000)),
  CONSTRAINT self_post_revisions_pay_currency CHECK (pay_currency IS NULL OR pay_currency ~ '^[A-Z]{3}$'),
  CONSTRAINT self_post_revisions_pay_period_fits_kind CHECK (
    pay_period IS NULL
    OR (kind = 'role' AND pay_period IN ('hour', 'day', 'week', 'month', 'year'))
    OR (kind = 'project' AND pay_period IN ('fixed', 'hour', 'day'))),
  CONSTRAINT self_post_revisions_submitted_states_pay CHECK (outcome = 'refused' OR pay_min IS NOT NULL),
  CONSTRAINT self_post_revisions_only_flags_are_decided CHECK (decision IS NULL OR outcome = 'flagged'),
  CONSTRAINT self_post_revisions_decision_dated CHECK ((decision IS NULL) = (decided_at IS NULL)),
  CONSTRAINT self_post_revisions_decision_signed CHECK (decision IS NULL OR decided_by IS NOT NULL)
);

-- A post's live and pending revisions exist (MATCH SIMPLE: a NULL passes).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.self_posts'::regclass AND conname = 'self_posts_live_rev_exists') THEN
    ALTER TABLE public.self_posts ADD CONSTRAINT self_posts_live_rev_exists
      FOREIGN KEY (id, live_rev) REFERENCES public.self_post_revisions (post_id, rev);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.self_posts'::regclass AND conname = 'self_posts_pending_rev_exists') THEN
    ALTER TABLE public.self_posts ADD CONSTRAINT self_posts_pending_rev_exists
      FOREIGN KEY (id, pending_rev) REFERENCES public.self_post_revisions (post_id, rev);
  END IF;
END;
$$;

-- ----------------------------------------------------------------- events
CREATE TABLE IF NOT EXISTS public.self_post_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  post_id uuid,
  domain text,
  user_id uuid,
  actor text NOT NULL CHECK (actor IN ('poster', 'colleague', 'owner', 'system', 'reporter')),
  action text NOT NULL CHECK (length(action) BETWEEN 1 AND 60),
  from_status text,
  to_status text,
  reason_code text CHECK (reason_code IS NULL OR length(reason_code) <= 60),
  note text CHECK (note IS NULL OR length(note) <= 2000),
  -- An owner action names the admin key by the first 8 hex of its SHA-256.
  owner_key_fp text CHECK (owner_key_fp IS NULL OR owner_key_fp ~ '^[0-9a-f]{8}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS self_post_events_by_post ON public.self_post_events (post_id, created_at);
CREATE INDEX IF NOT EXISTS self_post_events_by_domain ON public.self_post_events (domain, created_at);

-- ---------------------------------------------------------------- reports
CREATE TABLE IF NOT EXISTS public.self_post_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.self_posts (id),
  reason text NOT NULL CHECK (reason IN ('asks_payment', 'scam', 'phishing_link', 'personal_data', 'discriminatory', 'not_real', 'wrong_pay', 'other')),
  details text CHECK (details IS NULL OR length(details) <= 1000),
  reporter_user_id uuid,
  reporter_network text NOT NULL CHECK (length(reporter_network) BETWEEN 1 AND 128),
  reporter_email text CHECK (reporter_email IS NULL OR (reporter_email = lower(reporter_email) AND length(reporter_email) <= 254 AND reporter_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  reporter_email_proven_at timestamptz,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'upheld', 'dismissed')),
  handled_at timestamptz,
  anonymised_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS self_post_reports_by_post ON public.self_post_reports (post_id, created_at);
CREATE INDEX IF NOT EXISTS self_post_reports_open ON public.self_post_reports (created_at) WHERE status = 'open';

-- ------------------------------------------------------------------ rules
CREATE TABLE IF NOT EXISTS public.self_post_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('phrase', 'host', 'domain', 'email')),
  value text NOT NULL CHECK (length(value) BETWEEN 1 AND 500),
  effect text NOT NULL CHECK (effect IN ('refuse', 'flag')),
  locale text CHECK (locale IS NULL OR locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  note text CHECK (note IS NULL OR length(note) <= 500),
  added_by text CHECK (added_by IS NULL OR length(added_by) <= 40),
  added_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz
);

-- ------------------------------------------------------------ rb_projects
-- The public projection of LIVE projects (design §12.4): public fields only.
-- No author, work address, respond-by-email address or network hash is here.
CREATE TABLE IF NOT EXISTS public.rb_projects (
  id uuid PRIMARY KEY REFERENCES public.self_posts (id),
  key text NOT NULL UNIQUE CHECK (key ~ '^[0-9a-hjkmnp-tv-z]{10}$'),
  token text NOT NULL CHECK (token ~ '^rb~[a-z0-9-]+$'),
  poster_kind text NOT NULL CHECK (poster_kind IN ('company', 'agency', 'individual')),
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  domain text,
  profile_url text CHECK (profile_url IS NULL OR (profile_url ~ '^https://[^\s/@]+(/\S*)?$' AND length(profile_url) <= 300)),
  title text NOT NULL CHECK (length(title) BETWEEN 3 AND 120),
  description text NOT NULL CHECK (length(description) BETWEEN 1 AND 10000),
  work_kind text NOT NULL CHECK (work_kind IN ('ai', 'other')),
  work_type text NOT NULL,
  skills text[] NOT NULL CHECK (cardinality(skills) BETWEEN 1 AND 11),
  budget_min numeric NOT NULL,
  budget_max numeric NOT NULL,
  budget_currency text NOT NULL CHECK (budget_currency ~ '^[A-Z]{3}$'),
  budget_period text NOT NULL CHECK (budget_period IN ('fixed', 'hour', 'day')),
  budget_bonus boolean NOT NULL DEFAULT false,
  budget_note text CHECK (budget_note IS NULL OR length(budget_note) <= 200),
  duration text NOT NULL CHECK (duration IN ('up_to_1_week', '1_to_4_weeks', '1_to_3_months', '3_months_plus')),
  start_date date,
  hours_per_week integer CHECK (hours_per_week IS NULL OR hours_per_week BETWEEN 1 AND 80),
  work_mode text NOT NULL CHECK (work_mode IN ('remote', 'onsite', 'hybrid')),
  country text CHECK (country IS NULL OR country ~ '^[A-Z]{2}$'),
  city text CHECK (city IS NULL OR length(city) BETWEEN 1 AND 120),
  timezone_overlap text CHECK (timezone_overlap IS NULL OR length(timezone_overlap) <= 60),
  respond_by text NOT NULL CHECK (respond_by IN ('url', 'email')),
  respond_url text CHECK (respond_url IS NULL OR (respond_url ~ '^https://[^\s/@]+(/\S*)?$' AND length(respond_url) <= 2000)),
  posted_at timestamptz NOT NULL,
  first_posted_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  renewals integer NOT NULL DEFAULT 0 CHECK (renewals BETWEEN 0 AND 2),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rb_projects_individual_has_no_domain CHECK ((poster_kind = 'individual') = (domain IS NULL)),
  CONSTRAINT rb_projects_profile_only_individual CHECK (profile_url IS NULL OR poster_kind = 'individual'),
  CONSTRAINT rb_projects_budget_sane CHECK (budget_min > 0 AND budget_max >= budget_min AND budget_max <= 1000000000),
  CONSTRAINT rb_projects_work_type_fits_kind CHECK (
    (work_kind = 'ai' AND work_type IN ('agent_llm_app', 'rag_search', 'fine_tune_eval', 'ml_model', 'data_pipeline_labelling', 'automation_workflow', 'prototype_mvp'))
    OR (work_kind = 'other' AND work_type IN ('web', 'mobile', 'design', 'writing', 'data_analysis', 'other'))),
  CONSTRAINT rb_projects_placed CHECK (work_mode = 'remote' OR (country IS NOT NULL AND city IS NOT NULL)),
  CONSTRAINT rb_projects_respond_url_iff_url CHECK ((respond_by = 'url') = (respond_url IS NOT NULL)),
  CONSTRAINT rb_projects_expiry_within_30_days CHECK (expires_at > posted_at AND expires_at <= posted_at + interval '30 days'),
  CONSTRAINT rb_projects_first_posted_first CHECK (first_posted_at <= posted_at)
);
CREATE INDEX IF NOT EXISTS rb_projects_skills ON public.rb_projects USING gin (skills);
CREATE INDEX IF NOT EXISTS rb_projects_recent ON public.rb_projects (posted_at DESC);

-- ------------------------------------------------------------- triggers
-- The audit trail is append-only, for every role, the owner's included.
CREATE OR REPLACE FUNCTION public.self_post_events_stay_as_written()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'self_post_events is append-only: % refused', TG_OP USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS self_post_events_no_update_or_delete ON public.self_post_events;
CREATE TRIGGER self_post_events_no_update_or_delete
  BEFORE UPDATE OR DELETE ON public.self_post_events
  FOR EACH ROW EXECUTE FUNCTION public.self_post_events_stay_as_written();
-- An event is dated by the database, never by its writer.
CREATE OR REPLACE FUNCTION public.self_post_events_dated_now()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  NEW.created_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS self_post_events_dated_now ON public.self_post_events;
CREATE TRIGGER self_post_events_dated_now
  BEFORE INSERT ON public.self_post_events
  FOR EACH ROW EXECUTE FUNCTION public.self_post_events_dated_now();
DROP TRIGGER IF EXISTS self_post_events_no_truncate ON public.self_post_events;
CREATE TRIGGER self_post_events_no_truncate
  BEFORE TRUNCATE ON public.self_post_events
  FOR EACH STATEMENT EXECUTE FUNCTION public.self_post_events_stay_as_written();

-- A post's poster kind follows its employer's agency label, and the revision it
-- shows (or waits on) must be one the checks and the owner let through.
CREATE OR REPLACE FUNCTION public.self_posts_keep_their_shape()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_agency boolean;
  v_token text;
  v_status text;
  v_outcome text;
  v_decision text;
BEGIN
  -- company <-> agency only: any other value (an individual's post under a
  -- domain, a kind that does not exist) is left as it is, for the checks to refuse.
  IF NEW.domain IS NOT NULL AND NEW.poster_kind IN ('company', 'agency') THEN
    SELECT e.is_agency INTO v_agency FROM public.self_post_employers e WHERE e.domain = NEW.domain;
    IF FOUND THEN
      NEW.poster_kind := CASE WHEN v_agency THEN 'agency' ELSE 'company' END;
    END IF;
  END IF;

  -- Who may stand behind a post.
  --   * An individual's post: by an account holding an individual token.
  --   * A company or agency post: made (or moved to another domain) by an
  --     account holding a verified claim on that domain; live, renewed or given
  --     a new live revision only while some account holds one (any current
  --     poster at the domain may renew: review L3) and the employer is not
  --     banned. The owner's test employer rb~test is made by the admin path
  --     under no claim, and its posts never go live (status 'test').
  --   * Author, kind and key never change; poster kind changes only between
  --     company and agency (the employer's label).
  IF TG_OP = 'UPDATE' THEN
    IF NEW.author_user_id <> OLD.author_user_id OR NEW.kind <> OLD.kind OR NEW.key <> OLD.key THEN
      RAISE EXCEPTION 'self_posts %: author, kind and key never change', NEW.id USING ERRCODE = '23514';
    END IF;
    IF NEW.poster_kind <> OLD.poster_kind
       AND NOT (NEW.poster_kind IN ('company', 'agency') AND OLD.poster_kind IN ('company', 'agency')) THEN
      RAISE EXCEPTION 'self_posts %: poster kind changes only between company and agency', NEW.id USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW.domain IS NOT NULL THEN
    SELECT e.token, e.status INTO v_token, v_status FROM public.self_post_employers e WHERE e.domain = NEW.domain;
  END IF;
  IF NEW.poster_kind = 'individual' THEN
    IF TG_OP = 'INSERT' AND NOT EXISTS (
      SELECT 1 FROM public.self_post_posters o
       WHERE o.user_id = NEW.author_user_id AND o.individual_token IS NOT NULL AND o.anonymised_at IS NULL) THEN
      RAISE EXCEPTION 'self_posts: % holds no individual poster token', NEW.author_user_id USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.domain IS NOT NULL AND v_token = 'rb~test' THEN
    IF NEW.status = 'live' THEN
      RAISE EXCEPTION 'self_posts %: a post of the test employer never goes live', NEW.id USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.domain IS NOT NULL THEN
    IF (TG_OP = 'INSERT' OR NEW.domain IS DISTINCT FROM OLD.domain) AND NOT EXISTS (
      SELECT 1 FROM public.self_post_domains d
       WHERE d.user_id = NEW.author_user_id AND d.domain = NEW.domain AND d.status = 'verified') THEN
      RAISE EXCEPTION 'self_posts: % holds no verified claim on %', NEW.author_user_id, NEW.domain USING ERRCODE = '23514';
    END IF;
    IF NEW.status = 'live' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'live' OR OLD.domain IS DISTINCT FROM NEW.domain
         OR OLD.live_rev IS DISTINCT FROM NEW.live_rev OR OLD.renewals <> NEW.renewals OR OLD.posted_at IS DISTINCT FROM NEW.posted_at) THEN
      IF v_status = 'banned' THEN
        RAISE EXCEPTION 'self_posts %: % is banned', NEW.id, NEW.domain USING ERRCODE = '23514';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.self_post_domains d WHERE d.domain = NEW.domain AND d.status = 'verified') THEN
        RAISE EXCEPTION 'self_posts %: no account holds a verified claim on %', NEW.id, NEW.domain USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  -- Dates only move the way the state machine moves them: never posted in the
  -- future, the renewal count never goes down, first_seen never changes once
  -- set, and posted_at moves forward only with a renewal.
  IF NEW.posted_at IS NOT NULL AND NEW.posted_at > now() + interval '5 minutes' THEN
    RAISE EXCEPTION 'self_posts %: posted_at is in the future', NEW.id USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.renewals < OLD.renewals THEN
      RAISE EXCEPTION 'self_posts %: renewals never go down', NEW.id USING ERRCODE = '23514';
    END IF;
    IF OLD.first_seen IS NOT NULL AND NEW.first_seen IS DISTINCT FROM OLD.first_seen THEN
      RAISE EXCEPTION 'self_posts %: first_seen is kept from the first go-live', NEW.id USING ERRCODE = '23514';
    END IF;
    IF OLD.posted_at IS NOT NULL AND (NEW.posted_at IS NULL OR (NEW.posted_at > OLD.posted_at AND NEW.renewals = OLD.renewals)) THEN
      RAISE EXCEPTION 'self_posts %: posted_at moves only with a renewal', NEW.id USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.live_rev IS NOT NULL THEN
    SELECT r.outcome, r.decision INTO v_outcome, v_decision
      FROM public.self_post_revisions r WHERE r.post_id = NEW.id AND r.rev = NEW.live_rev;
    IF NOT FOUND OR NOT (v_outcome = 'clean' OR (v_outcome = 'flagged' AND v_decision = 'approved')) THEN
      RAISE EXCEPTION 'self_posts %: live revision % was not clean or approved', NEW.id, NEW.live_rev USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.pending_rev IS NOT NULL THEN
    SELECT r.outcome, r.decision INTO v_outcome, v_decision
      FROM public.self_post_revisions r WHERE r.post_id = NEW.id AND r.rev = NEW.pending_rev;
    IF NOT FOUND OR v_outcome <> 'flagged' OR v_decision IS NOT NULL THEN
      RAISE EXCEPTION 'self_posts %: pending revision % is not an undecided flagged one', NEW.id, NEW.pending_rev USING ERRCODE = '23514';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS self_posts_keep_their_shape ON public.self_posts;
CREATE TRIGGER self_posts_keep_their_shape
  BEFORE INSERT OR UPDATE ON public.self_posts
  FOR EACH ROW EXECUTE FUNCTION public.self_posts_keep_their_shape();

-- What was checked is what is kept: a revision's content never changes after
-- insert (but for delete-account redacting fields once, with anonymised_at), it
-- is never deleted, and the owner decides a flagged one once. Deciding a pending
-- revision and clearing self_posts.pending_rev belong in ONE transaction: until
-- both change, every later write to the post fails the pending check.
CREATE OR REPLACE FUNCTION public.self_post_revisions_keep_what_was_checked()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
    RAISE EXCEPTION 'self_post_revisions: a checked revision is kept: % refused', TG_OP USING ERRCODE = '42501';
  END IF;
  IF NEW.post_id IS DISTINCT FROM OLD.post_id OR NEW.rev IS DISTINCT FROM OLD.rev OR NEW.kind IS DISTINCT FROM OLD.kind
     OR (NEW.fields IS DISTINCT FROM OLD.fields AND NOT (OLD.anonymised_at IS NULL AND NEW.anonymised_at IS NOT NULL))
     OR NEW.outcome IS DISTINCT FROM OLD.outcome
     OR NEW.checks IS DISTINCT FROM OLD.checks OR NEW.checks_version IS DISTINCT FROM OLD.checks_version
     OR NEW.apply_final_host IS DISTINCT FROM OLD.apply_final_host
     OR NEW.pay_min IS DISTINCT FROM OLD.pay_min OR NEW.pay_max IS DISTINCT FROM OLD.pay_max
     OR NEW.pay_currency IS DISTINCT FROM OLD.pay_currency OR NEW.pay_period IS DISTINCT FROM OLD.pay_period
     OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by
     OR NEW.submitted_as IS DISTINCT FROM OLD.submitted_as OR NEW.review_note IS DISTINCT FROM OLD.review_note
     OR (OLD.anonymised_at IS NOT NULL AND NEW.anonymised_at IS DISTINCT FROM OLD.anonymised_at) THEN
    RAISE EXCEPTION 'self_post_revisions (%, %): a checked revision is never rewritten; submit a new one', OLD.post_id, OLD.rev USING ERRCODE = '42501';
  END IF;
  IF OLD.decision IS NOT NULL AND (NEW.decision IS DISTINCT FROM OLD.decision OR NEW.decided_at IS DISTINCT FROM OLD.decided_at
     OR NEW.decided_by IS DISTINCT FROM OLD.decided_by OR NEW.decision_reason IS DISTINCT FROM OLD.decision_reason) THEN
    RAISE EXCEPTION 'self_post_revisions (%, %): already decided', OLD.post_id, OLD.rev USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS self_post_revisions_keep_what_was_checked ON public.self_post_revisions;
CREATE TRIGGER self_post_revisions_keep_what_was_checked
  BEFORE UPDATE OR DELETE ON public.self_post_revisions
  FOR EACH ROW EXECUTE FUNCTION public.self_post_revisions_keep_what_was_checked();
DROP TRIGGER IF EXISTS self_post_revisions_no_truncate ON public.self_post_revisions;
CREATE TRIGGER self_post_revisions_no_truncate
  BEFORE TRUNCATE ON public.self_post_revisions
  FOR EACH STATEMENT EXECUTE FUNCTION public.self_post_revisions_keep_what_was_checked();

-- An employer's agency label is carried onto its posts (a forced flip:
-- catalogue, name screen or owner), and any change to its label, name, token
-- or status unlists its projects.
CREATE OR REPLACE FUNCTION public.self_post_employers_label_their_posts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_kind text := CASE WHEN NEW.is_agency THEN 'agency' ELSE 'company' END;
BEGIN
  -- Every listed project of the employer leaves rb_projects (the function lists
  -- it again under the new name, token or label; a held or banned employer's
  -- stays off until the owner decides).
  DELETE FROM public.rb_projects r WHERE r.domain = OLD.domain;
  IF NEW.is_agency IS DISTINCT FROM OLD.is_agency THEN
    UPDATE public.self_posts p SET poster_kind = v_kind
     WHERE p.domain = NEW.domain AND p.poster_kind <> v_kind AND p.poster_kind IN ('company', 'agency');
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS self_post_employers_label_their_posts ON public.self_post_employers;
CREATE TRIGGER self_post_employers_label_their_posts
  AFTER UPDATE OF is_agency, display_name, token, status ON public.self_post_employers
  FOR EACH ROW WHEN (NEW.is_agency IS DISTINCT FROM OLD.is_agency OR NEW.display_name IS DISTINCT FROM OLD.display_name
                     OR NEW.token IS DISTINCT FROM OLD.token OR NEW.status IS DISTINCT FROM OLD.status)
  EXECUTE FUNCTION public.self_post_employers_label_their_posts();

-- rb_projects holds a row only for a LIVE PROJECT, under that post's own key,
-- token, domain and poster kind, and never past the post's own expiry.
CREATE OR REPLACE FUNCTION public.rb_projects_list_only_live_projects()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  p record;
  r record;
  v_token text;
  v_name text;
  v_profile text;
BEGIN
  -- FOR SHARE: a concurrent status change commits first and is then seen, so a
  -- post being taken down cannot be listed by a write racing it.
  SELECT s.kind, s.status, s.key, s.domain, s.poster_kind, s.author_user_id, s.expires_at,
         s.posted_at, s.first_posted_at, s.renewals, s.live_rev INTO p
    FROM public.self_posts s WHERE s.id = NEW.id FOR SHARE;
  IF NOT FOUND OR p.kind <> 'project' OR p.status <> 'live' THEN
    RAISE EXCEPTION 'rb_projects %: not a live project', NEW.id USING ERRCODE = '23514';
  END IF;
  IF NEW.key <> p.key OR NEW.domain IS DISTINCT FROM p.domain OR NEW.poster_kind <> p.poster_kind
     OR NEW.expires_at > p.expires_at OR NEW.posted_at <> p.posted_at OR NEW.first_posted_at <> p.first_posted_at
     OR NEW.renewals <> p.renewals THEN
    RAISE EXCEPTION 'rb_projects %: key, domain, poster kind or dates differ from its post', NEW.id USING ERRCODE = '23514';
  END IF;
  -- What is shown is the live revision as checked: its budget columns, and
  -- fields.title / fields.description (the names R2 writes them under).
  SELECT v.pay_min, v.pay_max, v.pay_currency, v.pay_period, v.fields INTO r
    FROM public.self_post_revisions v WHERE v.post_id = NEW.id AND v.rev = p.live_rev;
  IF NOT FOUND OR NEW.budget_min IS DISTINCT FROM r.pay_min OR NEW.budget_max IS DISTINCT FROM r.pay_max
     OR NEW.budget_currency IS DISTINCT FROM r.pay_currency OR NEW.budget_period IS DISTINCT FROM r.pay_period
     OR NEW.title IS DISTINCT FROM r.fields->>'title' OR NEW.description IS DISTINCT FROM r.fields->>'description' THEN
    RAISE EXCEPTION 'rb_projects %: budget, title or description is not its live revision''s', NEW.id USING ERRCODE = '23514';
  END IF;
  IF p.domain IS NOT NULL THEN
    SELECT e.token, e.display_name, NULL::text INTO v_token, v_name, v_profile
      FROM public.self_post_employers e WHERE e.domain = p.domain;
  ELSE
    SELECT o.individual_token, o.individual_name, o.individual_profile_url INTO v_token, v_name, v_profile
      FROM public.self_post_posters o WHERE o.user_id = p.author_user_id AND o.anonymised_at IS NULL AND o.status = 'active';
  END IF;
  IF v_token IS NULL OR NEW.token <> v_token OR NEW.display_name IS DISTINCT FROM v_name
     OR NEW.profile_url IS DISTINCT FROM v_profile THEN
    RAISE EXCEPTION 'rb_projects %: token, name or profile link is not its poster''s', NEW.id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS rb_projects_list_only_live_projects ON public.rb_projects;
CREATE TRIGGER rb_projects_list_only_live_projects
  BEFORE INSERT OR UPDATE ON public.rb_projects
  FOR EACH ROW EXECUTE FUNCTION public.rb_projects_list_only_live_projects();

-- A project that stops being live leaves rb_projects in the same statement, and
-- so does one whose shown facts change (a new live revision, a renewal, a
-- shortened expiry, another domain or label): the function lists it again from
-- the new state, so a listing never drifts from what was checked.
CREATE OR REPLACE FUNCTION public.self_posts_unlist_a_project()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.rb_projects r WHERE r.id = NEW.id;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS self_posts_unlist_a_project ON public.self_posts;
CREATE TRIGGER self_posts_unlist_a_project
  AFTER UPDATE OF status, kind, expires_at, live_rev, posted_at, first_posted_at, renewals, domain, poster_kind ON public.self_posts
  FOR EACH ROW WHEN (NEW.status <> 'live' OR NEW.kind <> 'project' OR NEW.expires_at < OLD.expires_at
                     OR NEW.live_rev IS DISTINCT FROM OLD.live_rev OR NEW.posted_at IS DISTINCT FROM OLD.posted_at
                     OR NEW.first_posted_at IS DISTINCT FROM OLD.first_posted_at OR NEW.renewals <> OLD.renewals
                     OR NEW.domain IS DISTINCT FROM OLD.domain OR NEW.poster_kind <> OLD.poster_kind)
  EXECUTE FUNCTION public.self_posts_unlist_a_project();

-- An individual who is suspended, anonymised (delete-account), renamed or
-- deleted is unlisted at once.
CREATE OR REPLACE FUNCTION public.self_post_posters_unlist_when_gone()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.rb_projects r
   WHERE r.poster_kind = 'individual' AND r.token = coalesce(OLD.individual_token, NEW.individual_token);
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS self_post_posters_unlist_when_gone ON public.self_post_posters;
CREATE TRIGGER self_post_posters_unlist_when_gone
  AFTER UPDATE OF status, anonymised_at, individual_token, individual_name, individual_profile_url ON public.self_post_posters
  FOR EACH ROW WHEN (OLD.individual_token IS NOT NULL AND (
    NEW.status <> 'active' OR NEW.anonymised_at IS NOT NULL
    OR NEW.individual_token IS DISTINCT FROM OLD.individual_token
    OR NEW.individual_name IS DISTINCT FROM OLD.individual_name
    OR NEW.individual_profile_url IS DISTINCT FROM OLD.individual_profile_url))
  EXECUTE FUNCTION public.self_post_posters_unlist_when_gone();
DROP TRIGGER IF EXISTS self_post_posters_unlist_on_delete ON public.self_post_posters;
CREATE TRIGGER self_post_posters_unlist_on_delete
  AFTER DELETE ON public.self_post_posters
  FOR EACH ROW WHEN (OLD.individual_token IS NOT NULL)
  EXECUTE FUNCTION public.self_post_posters_unlist_when_gone();

-- ---------------------------------------------------------------- grants
ALTER TABLE public.self_post_posters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.self_post_employers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.self_post_domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.self_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.self_post_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.self_post_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.self_post_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.self_post_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rb_projects ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.self_post_posters FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.self_post_employers FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.self_post_domains FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.self_posts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.self_post_revisions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.self_post_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.self_post_reports FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.self_post_rules FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.rb_projects FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.self_post_events_id_seq FROM PUBLIC, anon, authenticated;
-- The service role gets exactly what the function needs: never TRUNCATE,
-- TRIGGER or REFERENCES, which Supabase's defaults would have given it.
REVOKE ALL ON TABLE public.self_post_posters, public.self_post_employers, public.self_post_domains, public.self_posts,
  public.self_post_revisions, public.self_post_events, public.self_post_reports, public.self_post_rules, public.rb_projects
  FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.self_post_posters TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.self_post_employers TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.self_post_domains TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.self_posts TO service_role;
-- Revisions are kept: no DELETE (a trigger refuses it for the owner too).
GRANT SELECT, INSERT, UPDATE ON TABLE public.self_post_revisions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.self_post_reports TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.self_post_rules TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rb_projects TO service_role;
-- The audit trail: read and append, nothing else, even for the service role.
GRANT SELECT, INSERT ON TABLE public.self_post_events TO service_role;
REVOKE ALL ON SEQUENCE public.self_post_events_id_seq FROM service_role;
GRANT USAGE, SELECT ON SEQUENCE public.self_post_events_id_seq TO service_role;

-- rb_projects is the one table a client may read, and only rows not yet expired.
GRANT SELECT ON TABLE public.rb_projects TO anon, authenticated;
DROP POLICY IF EXISTS rb_projects_public_read ON public.rb_projects;
CREATE POLICY rb_projects_public_read ON public.rb_projects
  FOR SELECT TO anon, authenticated
  USING (expires_at > now());

REVOKE ALL ON FUNCTION public.self_post_events_stay_as_written() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.self_posts_keep_their_shape() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.self_post_revisions_keep_what_was_checked() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.self_post_employers_label_their_posts() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rb_projects_list_only_live_projects() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.self_posts_unlist_a_project() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.self_post_posters_unlist_when_gone() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.self_post_events_dated_now() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.self_post_events_stay_as_written() TO service_role;
GRANT EXECUTE ON FUNCTION public.self_posts_keep_their_shape() TO service_role;
GRANT EXECUTE ON FUNCTION public.self_post_revisions_keep_what_was_checked() TO service_role;
GRANT EXECUTE ON FUNCTION public.self_post_employers_label_their_posts() TO service_role;
GRANT EXECUTE ON FUNCTION public.rb_projects_list_only_live_projects() TO service_role;
GRANT EXECUTE ON FUNCTION public.self_posts_unlist_a_project() TO service_role;
GRANT EXECUTE ON FUNCTION public.self_post_posters_unlist_when_gone() TO service_role;
GRANT EXECUTE ON FUNCTION public.self_post_events_dated_now() TO service_role;

COMMENT ON TABLE public.self_posts IS 'Self-posted roles and projects (design self-post-1231). Written only by the self-post function (service role). An individual posts projects only.';
COMMENT ON TABLE public.self_post_events IS 'Self-post audit trail: append-only (a trigger refuses UPDATE, DELETE and TRUNCATE; the service role holds SELECT and INSERT only).';
COMMENT ON TABLE public.rb_projects IS 'Public fields of live self-posted projects. Clients may SELECT unexpired rows; only the service role writes; a trigger refuses a row whose post is not a live project.';

-- -------------------------------------------------------------- end state
-- Reads the catalogue only: no table row is read.
DO $$
DECLARE
  t text;
  r text;
  p text;
  f text;
  v_oid oid;
  v_n integer;
  v_closed text[] := ARRAY['self_post_posters', 'self_post_employers', 'self_post_domains', 'self_posts',
                           'self_post_revisions', 'self_post_events', 'self_post_reports', 'self_post_rules'];
  v_fns text[] := ARRAY['self_post_events_stay_as_written', 'self_posts_keep_their_shape',
                        'self_post_revisions_keep_what_was_checked', 'self_post_employers_label_their_posts',
                        'rb_projects_list_only_live_projects', 'self_posts_unlist_a_project',
                        'self_post_events_dated_now', 'self_post_posters_unlist_when_gone'];
BEGIN
  FOREACH t IN ARRAY v_closed || ARRAY['rb_projects'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE EXCEPTION 'end state: public.% is missing', t;
    END IF;
    IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = ('public.' || t)::regclass) THEN
      RAISE EXCEPTION 'end state: public.% has row level security off', t;
    END IF;
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      FOREACH p IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
        IF t = 'rb_projects' AND p = 'SELECT' THEN
          IF NOT has_table_privilege(r, 'public.' || t, p) THEN
            RAISE EXCEPTION 'end state: % cannot read public.rb_projects', r;
          END IF;
        ELSIF has_table_privilege(r, 'public.' || t, p) THEN
          RAISE EXCEPTION 'end state: % holds % on public.%', r, p, t;
        END IF;
      END LOOP;
      -- A column grant would survive a table-level REVOKE: none may exist.
      IF has_any_column_privilege(r, 'public.' || t, 'INSERT') OR has_any_column_privilege(r, 'public.' || t, 'UPDATE')
         OR (t <> 'rb_projects' AND has_any_column_privilege(r, 'public.' || t, 'SELECT')) THEN
        RAISE EXCEPTION 'end state: % holds a column privilege on public.%', r, t;
      END IF;
    END LOOP;
    IF NOT has_table_privilege('service_role', 'public.' || t, 'SELECT')
       OR NOT has_table_privilege('service_role', 'public.' || t, 'INSERT') THEN
      RAISE EXCEPTION 'end state: the service role cannot read or write public.%', t;
    END IF;
    SELECT count(*) INTO v_n FROM pg_policies WHERE schemaname = 'public' AND tablename = t;
    IF t = 'rb_projects' THEN
      IF v_n <> 1 OR NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'rb_projects'
           AND policyname = 'rb_projects_public_read' AND cmd = 'SELECT') THEN
        RAISE EXCEPTION 'end state: rb_projects must carry exactly its one SELECT policy (has %)', v_n;
      END IF;
    ELSIF v_n <> 0 THEN
      RAISE EXCEPTION 'end state: public.% carries % policies; it must carry none', t, v_n;
    END IF;
  END LOOP;

  FOREACH t IN ARRAY v_closed || ARRAY['rb_projects'] LOOP
    FOREACH p IN ARRAY ARRAY['TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
      IF has_table_privilege('service_role', 'public.' || t, p) THEN
        RAISE EXCEPTION 'end state: the service role holds % on public.%', p, t;
      END IF;
    END LOOP;
  END LOOP;
  FOREACH p IN ARRAY ARRAY['UPDATE', 'DELETE'] LOOP
    IF has_table_privilege('service_role', 'public.self_post_events', p) THEN
      RAISE EXCEPTION 'end state: the service role holds % on the append-only self_post_events', p;
    END IF;
  END LOOP;
  IF has_table_privilege('service_role', 'public.self_post_revisions', 'DELETE') THEN
    RAISE EXCEPTION 'end state: the service role can delete a checked revision';
  END IF;
  SELECT count(*) INTO v_n FROM pg_trigger
   WHERE tgrelid = 'public.self_post_events'::regclass AND NOT tgisinternal
     AND tgname IN ('self_post_events_no_update_or_delete', 'self_post_events_no_truncate', 'self_post_events_dated_now');
  IF v_n <> 3 THEN
    RAISE EXCEPTION 'end state: self_post_events has % of its 3 append-only triggers', v_n;
  END IF;
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF has_sequence_privilege(r, 'public.self_post_events_id_seq', 'USAGE')
       OR has_sequence_privilege(r, 'public.self_post_events_id_seq', 'UPDATE') THEN
      RAISE EXCEPTION 'end state: % can use self_post_events_id_seq', r;
    END IF;
  END LOOP;

  FOREACH f IN ARRAY v_fns LOOP
    SELECT count(*) INTO v_n FROM pg_proc pr JOIN pg_namespace n ON n.oid = pr.pronamespace
     WHERE n.nspname = 'public' AND pr.proname = f;
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'end state: public.% has % definitions; it must have one', f, v_n;
    END IF;
    SELECT pr.oid INTO v_oid FROM pg_proc pr JOIN pg_namespace n ON n.oid = pr.pronamespace
     WHERE n.nspname = 'public' AND pr.proname = f;
    IF has_function_privilege('anon', v_oid, 'EXECUTE') OR has_function_privilege('authenticated', v_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'end state: a client role can call public.%', f;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_proc pr, aclexplode(coalesce(pr.proacl, acldefault('f', pr.proowner))) a
                WHERE pr.oid = v_oid AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') THEN
      RAISE EXCEPTION 'end state: PUBLIC can call public.%', f;
    END IF;
    IF (SELECT pr.prosecdef FROM pg_proc pr WHERE pr.oid = v_oid) THEN
      RAISE EXCEPTION 'end state: public.% must run as its caller, not SECURITY DEFINER', f;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc pr WHERE pr.oid = v_oid
                     AND EXISTS (SELECT 1 FROM unnest(coalesce(pr.proconfig, '{}')) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'end state: public.% has no pinned search_path', f;
    END IF;
  END LOOP;

  IF has_sequence_privilege('service_role', 'public.self_post_events_id_seq', 'UPDATE') THEN
    RAISE EXCEPTION 'end state: the service role can reset the audit sequence';
  END IF;

  -- The rules that carry the design, by name (a table an older draft made
  -- would skip CREATE TABLE IF NOT EXISTS and lack them).
  SELECT count(*) INTO v_n FROM pg_constraint
   WHERE conname IN ('self_posts_individual_has_no_domain', 'self_posts_individual_posts_projects_only',
                     'self_posts_expiry_within_30_days', 'self_posts_expiry_within_its_renewals', 'self_posts_live_rev_exists',
                     'self_posts_pending_rev_exists', 'self_post_revisions_submitted_states_pay', 'self_post_revisions_pay_sane',
                     'self_post_revisions_pay_period_fits_kind', 'self_post_revisions_of_a_post_of_its_kind',
                     'self_post_revisions_decision_signed', 'self_post_domains_address_at_domain', 'rb_projects_budget_sane',
                     'rb_projects_individual_has_no_domain', 'rb_projects_expiry_within_30_days');
  IF v_n <> 15 THEN
    RAISE EXCEPTION 'end state: % of the 15 named self-post constraints exist', v_n;
  END IF;
  SELECT count(*) INTO v_n FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'self_post_revisions' AND column_name = 'anonymised_at';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'end state: self_post_revisions.anonymised_at is missing';
  END IF;

  -- No foreign key from any new table to auth.users (delete-account, review H3).
  IF EXISTS (
    SELECT 1 FROM pg_constraint c
     WHERE c.contype = 'f'
       AND c.conrelid IN (SELECT ('public.' || x)::regclass FROM unnest(v_closed || ARRAY['rb_projects']) x)
       AND c.confrelid NOT IN (SELECT ('public.' || x)::regclass FROM unnest(v_closed || ARRAY['rb_projects']) x)) THEN
    RAISE EXCEPTION 'end state: a self-post table references a table outside the self-post set';
  END IF;
END;
$$;
