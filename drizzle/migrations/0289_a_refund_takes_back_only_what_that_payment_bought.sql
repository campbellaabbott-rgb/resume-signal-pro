-- lovable-cron-fallback-reviewed: no cron; this file schedules nothing (reviewed 2026-11-21, bug round of 2026-11-19, lane payments-webhook, S9-026, S9-027).
--
-- A REFUND TAKES BACK ONLY WHAT THAT PAYMENT BOUGHT (bug round of 2026-11-19,
-- payments-webhook lane: S9-026, S9-027).
--
-- WHAT WAS WRONG (payment_revoke, 20261008131000).
--
-- S9-027, step 3. A refunded scan pack took "the credits it bought that are
-- still unspent" out of the address's pool, but it never read what THAT pack
-- had spent: it took least(bought, pool). A buyer who spent pack A to the last
-- credit and then bought pack B lost pack B's ten credits when pack A was
-- refunded. The purchase's own row in scan_credit_session_grants knows what it
-- bought and what it spent, and was only ever written to, after the take.
--
-- S9-026, step 4. A refunded or disputed subscription payment revoked every
-- Pro grant the account minted since that payment, with no end: refunding
-- month 1 took back the grants month 2's payment paid for, and refunding the
-- $99 plan took back the grants the $45 plan funded.
--
-- WHAT THIS CHANGES.
--
--   * payment_revoke_credits(p_email, p_credits, p_session_hash): locks the
--     purchase's own grant row first (the order scan_credit_redeem takes: the
--     grant row, then the pool), then the pool, and takes the least of what
--     that purchase left unspent (bought - used), what the caller says it
--     bought, and what the pool holds beyond every OTHER purchase's unspent
--     credits on the address. With no grant row nothing proves any of it
--     unspent, and it takes nothing; payment_revoke says so in its receipt
--     (credits_unproven) and the webhook's notice tells the owner to look.
--     p_session_hash defaults to NULL, so the old two-argument call still
--     resolves (and takes nothing).
--   * payment_revoke step 4 takes p_period_start and p_period_end, the
--     refunded invoice's service period, and revokes only the grants created
--     inside [start, end), and only those the refunded plan's tier funded
--     (pro_grants.funded_tier; a grant minted before this file has none and
--     is treated as funded by either, as before). With no period it reads
--     [paid_at, paid_at + 1 month); with no paid_at either, the last 31 days
--     with no end, as before. A spent scan-pack grant's credits go back only
--     as far as a grant row proves them unspent (none exists for a pro_
--     grant, so none is taken and the receipt says so).
--   * pro_grants.funded_tier ('pro' or 'agent'): stamped at insert by a
--     BEFORE INSERT trigger from the account's own plan rows
--     (pro_entitlement_rows), Pro first. Bookkeeping about the grant, not
--     about the visitor: it records which of our plans paid for a row we
--     already keep. The minters (create-checkout, create-product-checkout)
--     need no change.
--
-- Both functions become SECURITY INVOKER (only service_role calls them; the
-- webhook is the one caller), with a fixed search_path, closed to PUBLIC,
-- anon and authenticated and granted to service_role. Every overload of both
-- names is dropped from the catalogue first, so exactly one of each remains
-- (two would answer PGRST203). Apply BEFORE stripe-webhook 2026-11-21.1; the
-- webhook sends the period only when the invoice states one, so the old
-- signature keeps working until this file lands. Safe to re-run.

SET LOCAL statement_timeout = '2min';

-- ── 1. which plan paid for a grant ───────────────────────────────────────────
ALTER TABLE public.pro_grants ADD COLUMN IF NOT EXISTS funded_tier text;
COMMENT ON COLUMN public.pro_grants.funded_tier IS
  'Which plan funded this grant when it was minted: pro or agent, from pro_entitlement_rows (Pro first). '
  'A refund of one plan''s payment revokes only that plan''s grants; NULL (minted before 20261207120000, or '
  'with no plan row readable) is treated as funded by either. Stamped by the pro_grants_funded_tier trigger.';

CREATE OR REPLACE FUNCTION public.pro_grants_funded_tier()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NEW.funded_tier IS NULL AND NEW.user_id IS NOT NULL THEN
    BEGIN
      SELECT e.tier INTO NEW.funded_tier
        FROM public.pro_entitlement_rows(NEW.user_id) e
       WHERE e.status = 'active'
         AND (e.current_period_end IS NULL OR e.current_period_end >= now() - interval '1 day')
         AND e.tier IN ('pro', 'agent')
       ORDER BY (e.tier = 'pro') DESC
       LIMIT 1;
    EXCEPTION WHEN OTHERS THEN
      -- A plan read that failed never stops a grant: the row is minted
      -- without a tier and is read as funded by either.
      NEW.funded_tier := NULL;
    END;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.pro_grants_funded_tier() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pro_grants_funded_tier() TO service_role;
COMMENT ON FUNCTION public.pro_grants_funded_tier() IS
  'BEFORE INSERT on pro_grants: stamps funded_tier from the minting account''s active plan rows, Pro first. '
  'A failed read leaves it NULL. 20261207120000.';

DROP TRIGGER IF EXISTS pro_grants_funded_tier ON public.pro_grants;
CREATE TRIGGER pro_grants_funded_tier
  BEFORE INSERT ON public.pro_grants
  FOR EACH ROW EXECUTE FUNCTION public.pro_grants_funded_tier();

-- ── 2. one overload of each, found in the catalogue ─────────────────────────
DO $drop$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
      FROM pg_proc p
      JOIN pg_namespace ns ON ns.oid = p.pronamespace
     WHERE ns.nspname = 'public'
       AND p.proname IN ('payment_revoke', 'payment_revoke_credits')
  LOOP
    EXECUTE 'DROP FUNCTION ' || r.sig::text;
  END LOOP;
END
$drop$;

-- The two signatures 20261008131000 created, named as well. The loop above
-- has already removed them (and any the migrations never described), so on a
-- database these two are no-ops; they are here so that whoever reads the
-- migrations as text, as the one-signature guard does, sees the old shapes
-- leave before the new ones arrive.
DROP FUNCTION IF EXISTS public.payment_revoke_credits(text, integer);
DROP FUNCTION IF EXISTS public.payment_revoke(text, text, text, text, text, text, uuid, integer, text, timestamptz);

-- ── 3. the credit claw-back: only what that purchase left unspent ───────────
CREATE FUNCTION public.payment_revoke_credits(p_email text, p_credits integer, p_session_hash text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_email text;
  v_bought integer;
  v_used integer;
  v_left integer;
  v_others integer;
  v_take integer;
BEGIN
  IF coalesce(p_credits, 0) <= 0 OR p_session_hash IS NULL THEN RETURN 0; END IF;
  -- The purchase's own row first, then the pool: the order scan_credit_redeem
  -- locks them in, so a scan spending this purchase cannot interleave.
  SELECT g.email, g.credits_bought, g.credits_used INTO v_email, v_bought, v_used
    FROM public.scan_credit_session_grants g
   WHERE g.session_hash = p_session_hash
   FOR UPDATE;
  IF NOT FOUND THEN RETURN 0; END IF;
  v_email := lower(btrim(coalesce(v_email, p_email, '')));
  IF position('@' in v_email) < 2 THEN RETURN 0; END IF;
  SELECT c.credits_remaining INTO v_left FROM public.user_scan_credits c WHERE c.email = v_email FOR UPDATE;
  IF v_left IS NULL THEN RETURN 0; END IF;
  -- What every other purchase on the address still holds is not this one's.
  SELECT coalesce(sum(greatest(g.credits_bought - g.credits_used, 0)), 0)::integer INTO v_others
    FROM public.scan_credit_session_grants g
   WHERE g.email = v_email AND g.session_hash <> p_session_hash;
  v_take := least(greatest(v_bought - v_used, 0), p_credits, greatest(v_left - v_others, 0));
  UPDATE public.user_scan_credits c
     SET credits_remaining = c.credits_remaining - v_take,
         total_credits_purchased = greatest(c.total_credits_purchased - p_credits, c.credits_remaining - v_take, 0),
         updated_at = now()
   WHERE c.email = v_email;
  RETURN v_take;
END;
$$;

REVOKE ALL ON FUNCTION public.payment_revoke_credits(text, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payment_revoke_credits(text, integer, text) TO service_role;
COMMENT ON FUNCTION public.payment_revoke_credits(text, integer, text) IS
  'Takes back the credits one refunded purchase (named by its session hash) left unspent: least(bought - used, '
  'p_credits, the pool beyond every other purchase''s unspent credits). No grant row, nothing taken. Internal to '
  'payment_revoke. service_role only. 20261207120000.';

-- ── 4. the revocation: that payment's period and that plan's grants ─────────
CREATE FUNCTION public.payment_revoke(
  p_payment_intent_id text,
  p_reason text,
  p_stripe_event_id text DEFAULT NULL,
  p_stripe_session_id text DEFAULT NULL,
  p_product_type text DEFAULT NULL,
  p_email text DEFAULT NULL,
  p_user_id uuid DEFAULT NULL,
  p_credits integer DEFAULT 0,
  p_subscription_id text DEFAULT NULL,
  p_paid_at timestamptz DEFAULT NULL,
  p_period_start timestamptz DEFAULT NULL,
  p_period_end timestamptz DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_pi text := btrim(coalesce(p_payment_intent_id, ''));
  v_session text := nullif(btrim(coalesce(p_stripe_session_id, '')), '');
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_n integer;
  v_pass uuid;
  v_claim boolean := false;
  v_pass_closed boolean := false;
  v_stopped integer := 0;
  v_credits integer := 0;
  v_bought integer;
  v_hash text;
  v_unproven boolean := false;
  v_grants integer := 0;
  v_tier text;
  v_from timestamptz;
  v_until timestamptz;
  g record;
  v_receipt jsonb;
BEGIN
  IF v_pi = '' OR p_reason IS NULL OR p_reason NOT IN ('refunded', 'disputed') THEN
    RAISE EXCEPTION 'payment_revoke: a payment intent and a reason (refunded or disputed) are required';
  END IF;

  INSERT INTO public.payment_revocations
    (payment_intent_id, reason, stripe_event_id, stripe_session_id, product_type, email, user_id, subscription_id, paid_at)
  VALUES
    (v_pi, p_reason, p_stripe_event_id, v_session, p_product_type, v_email, p_user_id, p_subscription_id, p_paid_at)
  ON CONFLICT (payment_intent_id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 THEN
    -- Already taken back: the receipt is the answer, nothing runs twice.
    SELECT to_jsonb(r) || jsonb_build_object('duplicate', true) INTO v_receipt
      FROM public.payment_revocations r WHERE r.payment_intent_id = v_pi;
    RETURN v_receipt;
  END IF;

  -- 1. The session's claim: no generator accepts it, no verifier claims it.
  IF v_session IS NOT NULL THEN
    INSERT INTO public.used_stripe_sessions (session_id, product_type)
    VALUES (v_session, 'refunded')
    ON CONFLICT (session_id) DO UPDATE SET product_type = 'refunded';
    v_claim := true;
    UPDATE public.product_deliveries d
       SET status = 'refunded', next_retry_at = 'infinity'::timestamptz
     WHERE d.stripe_session_id = v_session AND d.status IS DISTINCT FROM 'refunded';
  END IF;

  -- 2. An Agent Pass this payment bought: nothing more goes out on it.
  SELECT ap.id INTO v_pass
    FROM public.agent_passes ap
   WHERE ap.stripe_payment_intent_id = v_pi
      OR (v_session IS NOT NULL AND ap.stripe_session_id = v_session)
   ORDER BY ap.purchased_at DESC
   LIMIT 1
   FOR UPDATE;
  IF v_pass IS NOT NULL THEN
    UPDATE public.agent_submissions s
       SET status = 'failed', error = 'pass refunded: not sent', claimable_at = NULL
     WHERE s.pass_id = v_pass
       AND s.status IN ('preparing', 'ready', 'blocked')
       AND s.submitted_at IS NULL;
    GET DIAGNOSTICS v_stopped = ROW_COUNT;
    UPDATE public.agent_queue q
       SET status = 'dismissed', decided_at = now()
     WHERE q.pass_id = v_pass
       AND q.status IN ('ready', 'approved')
       AND NOT EXISTS (
         SELECT 1 FROM public.agent_submissions s
          WHERE s.user_id = q.user_id AND s.posting_id = q.posting_id AND s.status = 'submitted'
       );
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_stopped := v_stopped + v_n;
    UPDATE public.agent_passes ap
       SET closed_at = coalesce(ap.closed_at, now()), close_reason = 'refunded'
     WHERE ap.id = v_pass;
    v_pass_closed := true;
  END IF;

  -- 3. A scan-credit purchase: what THIS purchase left unspent leaves the
  --    pool, as its own grant row proves it (S9-027). The delivery row's
  --    record of what was bought wins over the caller's reading of the
  --    session. With no grant row nothing is taken, and the receipt says so.
  IF v_session IS NOT NULL AND p_product_type IN ('scan_pack', 'scan_credits', 'career_bundle') THEN
    SELECT nullif(d.metadata->>'credits', '')::integer INTO v_bought
      FROM public.product_deliveries d
     WHERE d.stripe_session_id = v_session
     ORDER BY d.created_at
     LIMIT 1;
    v_bought := coalesce(v_bought, nullif(p_credits, 0));
    v_hash := encode(sha256(convert_to(v_session, 'UTF8')), 'hex');
    IF coalesce(v_bought, 0) > 0 THEN
      IF NOT EXISTS (SELECT 1 FROM public.scan_credit_session_grants sg WHERE sg.session_hash = v_hash) THEN
        v_unproven := true;
      ELSE
        v_credits := v_credits + public.payment_revoke_credits(v_email, v_bought, v_hash);
      END IF;
    END IF;
    UPDATE public.scan_credit_session_grants sg
       SET credits_used = sg.credits_bought, updated_at = now()
     WHERE sg.session_hash = v_hash;
  END IF;

  -- 4. A subscription payment: the grants minted inside the period it paid
  --    for, by the plan it paid for (S9-026).
  IF p_subscription_id IS NOT NULL OR p_product_type IN ('pro_subscription', 'apply_agent') THEN
    v_tier := CASE p_product_type WHEN 'pro_subscription' THEN 'pro' WHEN 'apply_agent' THEN 'agent' END;
    v_from := coalesce(p_period_start, p_paid_at, now() - interval '31 days');
    v_until := coalesce(
      p_period_end,
      CASE WHEN p_period_start IS NOT NULL THEN p_period_start + interval '1 month' END,
      CASE WHEN p_paid_at IS NOT NULL THEN p_paid_at + interval '1 month' END,
      'infinity'::timestamptz
    );
    FOR g IN
      UPDATE public.pro_grants pg
         SET revoked_at = now()
       WHERE pg.revoked_at IS NULL
         AND pg.created_at >= v_from
         AND pg.created_at < v_until
         AND (v_tier IS NULL OR pg.funded_tier IS NULL OR pg.funded_tier = v_tier)
         AND ((p_user_id IS NOT NULL AND pg.user_id = p_user_id)
              OR (v_email IS NOT NULL AND lower(btrim(pg.email)) = v_email))
      RETURNING pg.id, pg.email, pg.product_type, pg.credits, pg.consumed_at
    LOOP
      v_grants := v_grants + 1;
      IF g.consumed_at IS NOT NULL THEN
        UPDATE public.used_stripe_sessions u SET product_type = 'refunded' WHERE u.session_id = 'pro_' || g.id::text;
        IF g.product_type IN ('scan_pack', 'scan_credits', 'career_bundle') AND coalesce(g.credits, 0) > 0 THEN
          v_hash := encode(sha256(convert_to('pro_' || g.id::text, 'UTF8')), 'hex');
          IF NOT EXISTS (SELECT 1 FROM public.scan_credit_session_grants sg WHERE sg.session_hash = v_hash) THEN
            v_unproven := true;
          ELSE
            v_credits := v_credits + public.payment_revoke_credits(g.email, g.credits, v_hash);
            UPDATE public.scan_credit_session_grants sg
               SET credits_used = sg.credits_bought, updated_at = now()
             WHERE sg.session_hash = v_hash;
          END IF;
        END IF;
      END IF;
    END LOOP;
  END IF;

  UPDATE public.payment_revocations r
     SET claim_revoked = v_claim, pass_closed = v_pass_closed, applications_stopped = v_stopped,
         credits_clawed = v_credits, grants_revoked = v_grants
   WHERE r.payment_intent_id = v_pi;
  SELECT to_jsonb(r) || jsonb_build_object('duplicate', false, 'credits_unproven', v_unproven) INTO v_receipt
    FROM public.payment_revocations r WHERE r.payment_intent_id = v_pi;
  RETURN v_receipt;
END;
$$;

REVOKE ALL ON FUNCTION public.payment_revoke(text, text, text, text, text, text, uuid, integer, text, timestamptz, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payment_revoke(text, text, text, text, text, text, uuid, integer, text, timestamptz, timestamptz, timestamptz) TO service_role;

COMMENT ON FUNCTION public.payment_revoke(text, text, text, text, text, text, uuid, integer, text, timestamptz, timestamptz, timestamptz) IS
  'Takes back what a refunded (in full) or disputed payment bought, once per payment intent: the session claim, an '
  'Agent Pass and its unsent applications, the credits that purchase''s own grant row proves unspent, and the Pro '
  'grants minted inside the refunded period by the plan that paid for it. The receipt''s credits_unproven says a '
  'purchase had no grant row to prove anything unspent, so nothing was taken. Called by stripe-webhook. '
  'service_role only. 20261008131000, 20261207120000.';

-- ── self-check: the catalogue ───────────────────────────────────────────────
DO $$
DECLARE
  v_name text;
  v_fn oid;
  v_n integer;
  v_table text;
  v_priv text;
BEGIN
  FOREACH v_name IN ARRAY ARRAY['payment_revoke', 'payment_revoke_credits'] LOOP
    SELECT count(*) INTO v_n
      FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
     WHERE ns.nspname = 'public' AND p.proname = v_name;
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'self-check: % has % overloads, want exactly 1', v_name, v_n;
    END IF;
  END LOOP;

  FOR v_fn IN SELECT unnest(ARRAY[
    to_regprocedure('public.payment_revoke(text,text,text,text,text,text,uuid,integer,text,timestamptz,timestamptz,timestamptz)'),
    to_regprocedure('public.payment_revoke_credits(text,integer,text)'),
    to_regprocedure('public.pro_grants_funded_tier()')
  ]) LOOP
    IF v_fn IS NULL THEN
      RAISE EXCEPTION 'self-check: payment_revoke, payment_revoke_credits or pro_grants_funded_tier is missing its new signature';
    END IF;
    IF (SELECT prosecdef FROM pg_proc WHERE oid = v_fn) THEN
      RAISE EXCEPTION 'self-check: % is SECURITY DEFINER, want INVOKER', v_fn::regprocedure;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p, unnest(coalesce(p.proconfig, '{}'::text[])) c
                    WHERE p.oid = v_fn AND c = 'search_path=public') THEN
      RAISE EXCEPTION 'self-check: % has no fixed search_path', v_fn::regprocedure;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                WHERE p.oid = v_fn AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') THEN
      RAISE EXCEPTION 'self-check: PUBLIC can execute %', v_fn::regprocedure;
    END IF;
    IF has_function_privilege('anon', v_fn, 'EXECUTE') OR has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'self-check: % is executable by a client role', v_fn::regprocedure;
    END IF;
    IF NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'self-check: service_role cannot execute %', v_fn::regprocedure;
    END IF;
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'pro_grants' AND column_name = 'funded_tier') THEN
    RAISE EXCEPTION 'self-check: pro_grants.funded_tier is missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger t
                  WHERE t.tgrelid = 'public.pro_grants'::regclass AND t.tgname = 'pro_grants_funded_tier' AND NOT t.tgisinternal) THEN
    RAISE EXCEPTION 'self-check: the pro_grants_funded_tier trigger is missing';
  END IF;

  -- An INVOKER runs with its caller's privileges: service_role must hold
  -- every one the revocation uses, on every table it touches.
  FOR v_table, v_priv IN VALUES
    ('public.payment_revocations', 'SELECT'), ('public.payment_revocations', 'INSERT'), ('public.payment_revocations', 'UPDATE'),
    ('public.used_stripe_sessions', 'INSERT'), ('public.used_stripe_sessions', 'UPDATE'), ('public.used_stripe_sessions', 'SELECT'),
    ('public.product_deliveries', 'SELECT'), ('public.product_deliveries', 'UPDATE'),
    ('public.agent_passes', 'SELECT'), ('public.agent_passes', 'UPDATE'),
    ('public.agent_submissions', 'SELECT'), ('public.agent_submissions', 'UPDATE'),
    ('public.agent_queue', 'SELECT'), ('public.agent_queue', 'UPDATE'),
    ('public.user_scan_credits', 'SELECT'), ('public.user_scan_credits', 'UPDATE'),
    ('public.scan_credit_session_grants', 'SELECT'), ('public.scan_credit_session_grants', 'UPDATE'),
    ('public.pro_grants', 'SELECT'), ('public.pro_grants', 'UPDATE')
  LOOP
    IF to_regclass(v_table) IS NULL THEN
      RAISE EXCEPTION 'self-check: % is missing', v_table;
    END IF;
    IF NOT has_table_privilege('service_role', v_table, v_priv) THEN
      RAISE EXCEPTION 'self-check: service_role lacks % on %', v_priv, v_table;
    END IF;
  END LOOP;
  -- The receipt's insert runs the affiliate trigger as the same caller.
  IF EXISTS (SELECT 1 FROM pg_trigger t
              WHERE t.tgrelid = 'public.payment_revocations'::regclass AND t.tgname = 'affiliate_commission_revoked' AND NOT t.tgisinternal) THEN
    FOR v_table, v_priv IN VALUES
      ('public.affiliate_conversions', 'SELECT'), ('public.affiliate_conversions', 'UPDATE'),
      ('public.affiliates', 'SELECT'), ('public.affiliates', 'UPDATE')
    LOOP
      IF NOT has_table_privilege('service_role', v_table, v_priv) THEN
        RAISE EXCEPTION 'self-check: service_role lacks % on % (the affiliate trigger runs as the caller)', v_priv, v_table;
      END IF;
    END LOOP;
  END IF;
END $$;

-- ── self-check, exercised ───────────────────────────────────────────────────
-- On the live tables, with probe addresses, inside a block that always ends
-- by raising RB000, so nothing it writes survives:
--   * pack A (10 bought, all 10 spent) and pack B (10 bought, none spent) on
--     one address whose pool holds B's 10: refunding A leaves the pool at 10;
--     refunding B then takes its 10;
--   * a pack with no grant row is refunded: nothing taken, credits_unproven;
--   * month 1 and month 2 each minted a grant: refunding month 1 with its
--     period revokes month 1's grant and leaves month 2's.
DO $$
DECLARE
  v_probe constant text := 'migration-check+refund-only-that@example.invalid';
  v_sub_probe constant text := 'migration-check+refund-month@example.invalid';
  v_tag constant text := replace(gen_random_uuid()::text, '-', '');
  v_sess_a text := 'cs_self_check_pack_a_' || v_tag;
  v_sess_b text := 'cs_self_check_pack_b_' || v_tag;
  v_sess_c text := 'cs_self_check_pack_c_' || v_tag;
  v_m1 constant timestamptz := date_trunc('day', now()) - interval '50 days';
  v_m2 constant timestamptz := date_trunc('day', now()) - interval '20 days';
  v_g1 uuid;
  v_g2 uuid;
  r jsonb;
  v_left integer;
BEGIN
  BEGIN
    INSERT INTO public.user_scan_credits (email, credits_remaining, total_credits_purchased)
    VALUES (v_probe, 10, 20)
    ON CONFLICT (email) DO UPDATE SET credits_remaining = 10, total_credits_purchased = 20;
    INSERT INTO public.scan_credit_session_grants (session_hash, email, product_type, credits_bought, credits_used) VALUES
      (encode(sha256(convert_to(v_sess_a, 'UTF8')), 'hex'), v_probe, 'scan_pack', 10, 10),
      (encode(sha256(convert_to(v_sess_b, 'UTF8')), 'hex'), v_probe, 'scan_pack', 10, 0);

    r := public.payment_revoke('pi_self_check_a_' || v_tag, 'refunded', 'evt_self_check', v_sess_a, 'scan_pack', v_probe, NULL, 10, NULL, now());
    SELECT c.credits_remaining INTO v_left FROM public.user_scan_credits c WHERE c.email = v_probe;
    IF v_left <> 10 OR (r->>'credits_clawed')::integer <> 0 THEN
      RAISE EXCEPTION 'self-check: refunding spent pack A left % in the pool (want 10, pack B''s) and took %', v_left, r->>'credits_clawed';
    END IF;

    r := public.payment_revoke('pi_self_check_b_' || v_tag, 'refunded', 'evt_self_check', v_sess_b, 'scan_pack', v_probe, NULL, 10, NULL, now());
    SELECT c.credits_remaining INTO v_left FROM public.user_scan_credits c WHERE c.email = v_probe;
    IF v_left <> 0 OR (r->>'credits_clawed')::integer <> 10 THEN
      RAISE EXCEPTION 'self-check: refunding unspent pack B left % in the pool and took % (want 0 and 10)', v_left, r->>'credits_clawed';
    END IF;

    UPDATE public.user_scan_credits SET credits_remaining = 5 WHERE email = v_probe;
    r := public.payment_revoke('pi_self_check_c_' || v_tag, 'refunded', 'evt_self_check', v_sess_c, 'scan_pack', v_probe, NULL, 5, NULL, now());
    SELECT c.credits_remaining INTO v_left FROM public.user_scan_credits c WHERE c.email = v_probe;
    IF v_left <> 5 OR (r->>'credits_unproven')::boolean IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'self-check: a pack with no grant row was taken from (pool %) or not reported unproven (%)', v_left, r->>'credits_unproven';
    END IF;

    INSERT INTO public.pro_grants (email, product_id, product_type, created_at)
    VALUES (v_sub_probe, 'fullAnalysis', 'full_analysis', v_m1 + interval '2 days') RETURNING id INTO v_g1;
    INSERT INTO public.pro_grants (email, product_id, product_type, created_at)
    VALUES (v_sub_probe, 'fullAnalysis', 'full_analysis', v_m2 + interval '2 days') RETURNING id INTO v_g2;
    r := public.payment_revoke('pi_self_check_m1_' || v_tag, 'refunded', 'evt_self_check', NULL, 'pro_subscription', v_sub_probe, NULL, 0,
                               'sub_self_check_' || v_tag, v_m1, v_m1, v_m1 + interval '30 days');
    IF (SELECT revoked_at FROM public.pro_grants WHERE id = v_g1) IS NULL THEN
      RAISE EXCEPTION 'self-check: refunding month 1 left month 1''s grant';
    END IF;
    IF (SELECT revoked_at FROM public.pro_grants WHERE id = v_g2) IS NOT NULL THEN
      RAISE EXCEPTION 'self-check: refunding month 1 revoked month 2''s grant';
    END IF;
    IF (r->>'grants_revoked')::integer <> 1 THEN
      RAISE EXCEPTION 'self-check: refunding month 1 revoked % grants, want 1', r->>'grants_revoked';
    END IF;

    RAISE EXCEPTION USING ERRCODE = 'RB000', MESSAGE = 'self-check passed; its rows are rolled back';
  EXCEPTION WHEN SQLSTATE 'RB000' THEN
    NULL;
  END;
END $$;
