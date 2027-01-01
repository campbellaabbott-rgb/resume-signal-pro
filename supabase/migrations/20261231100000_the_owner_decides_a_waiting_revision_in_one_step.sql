-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it adds one service-role-only helper, self_post_owner_decide, that records the owner's decision on a waiting self-post revision and moves its post in one transaction (reviewed 2026-12-31, feat/0101-self-post-r7).
-- THE OWNER DECIDES A WAITING REVISION IN ONE STEP (self-post round R7, the
-- owner queue; design ~/.config/resumebooster/self-post-1231/design.md §4.1,
-- §5; r1.md "State").
--
-- WHY. R1's triggers refuse a post whose pending revision is already decided,
-- and refuse a live revision that is neither clean nor approved. So deciding a
-- flagged revision and moving its post (pending cleared; on approval the
-- revision goes live) must happen together: written as two REST calls, the
-- first leaves the post in a shape every later write refuses. This helper
-- does both in one transaction.
--
-- WHAT IT DOES. Given the post, the revision the owner read, the decision,
-- who decided (the owner's key fingerprint), the reason code, the post's
-- state as the owner read it, and the post's next state (the function's pure
-- state machine computes it), it:
--   1. locks the post row and answers NULL if the post moved since it was
--      read (status, live and pending revision, renewals) or the revision is
--      no longer the pending one;
--   2. records the decision on that revision (flagged and undecided only, or
--      NULL);
--   3. writes the post's next state and answers the post row as jsonb.
-- Before any write it refuses a next state that does not fit the decision:
-- an approval must make the revision the live one of a live post; a
-- rejection never changes the live revision; neither leaves a pending one.
-- R1's triggers still judge the post write (a banned employer, dates).
--
-- WHO CAN CALL. The service role only (the self-post function). SECURITY
-- INVOKER with its search_path pinned, so it runs with the caller's own
-- rights; EXECUTE revoked from PUBLIC, anon and authenticated by a catalogue
-- loop. Reads and writes only the two self-post tables named.
--
-- Safe to run again: CREATE OR REPLACE; the grants are re-stated.
-- UNDO: DROP FUNCTION public.self_post_owner_decide(uuid, integer, text, text, text, jsonb, jsonb);

CREATE OR REPLACE FUNCTION public.self_post_owner_decide(
  p_post_id uuid,
  p_rev integer,
  p_decision text,
  p_decided_by text,
  p_reason text,
  p_expect jsonb,
  p_next jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v public.self_posts;
  v_n integer;
BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'self_post_owner_decide: decision must be approved or rejected' USING ERRCODE = '22023';
  END IF;
  IF p_decided_by IS NULL OR length(p_decided_by) NOT BETWEEN 1 AND 40 THEN
    RAISE EXCEPTION 'self_post_owner_decide: a decision is signed' USING ERRCODE = '22023';
  END IF;
  IF p_next IS NULL OR jsonb_typeof(p_next) <> 'object' OR p_expect IS NULL OR jsonb_typeof(p_expect) <> 'object' THEN
    RAISE EXCEPTION 'self_post_owner_decide: expected and next states are objects' USING ERRCODE = '22023';
  END IF;
  IF p_next->>'pending_rev' IS NOT NULL THEN
    RAISE EXCEPTION 'self_post_owner_decide: a decision leaves nothing pending' USING ERRCODE = '22023';
  END IF;
  IF p_decision = 'approved' AND (p_next->>'status' IS DISTINCT FROM 'live' OR (p_next->>'live_rev')::integer IS DISTINCT FROM p_rev) THEN
    RAISE EXCEPTION 'self_post_owner_decide: an approval puts the revision it approves live' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v FROM public.self_posts WHERE id = p_post_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF v.status IS DISTINCT FROM p_expect->>'status'
     OR v.live_rev IS DISTINCT FROM (p_expect->>'live_rev')::integer
     OR v.pending_rev IS DISTINCT FROM (p_expect->>'pending_rev')::integer
     OR v.renewals IS DISTINCT FROM (p_expect->>'renewals')::integer
     OR v.pending_rev IS DISTINCT FROM p_rev THEN
    RETURN NULL;
  END IF;
  IF p_decision = 'rejected' AND (p_next->>'live_rev')::integer IS DISTINCT FROM v.live_rev THEN
    RAISE EXCEPTION 'self_post_owner_decide: a rejection never changes what is live' USING ERRCODE = '22023';
  END IF;

  UPDATE public.self_post_revisions r
     SET decision = p_decision, decided_by = p_decided_by, decided_at = now(), decision_reason = left(p_reason, 500)
   WHERE r.post_id = p_post_id AND r.rev = p_rev AND r.outcome = 'flagged' AND r.decision IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN
    RETURN NULL;
  END IF;

  UPDATE public.self_posts s
     SET status = p_next->>'status',
         live_rev = (p_next->>'live_rev')::integer,
         pending_rev = NULL,
         posted_at = (p_next->>'posted_at')::timestamptz,
         first_posted_at = (p_next->>'first_posted_at')::timestamptz,
         expires_at = (p_next->>'expires_at')::timestamptz,
         renewals = coalesce((p_next->>'renewals')::integer, s.renewals),
         first_seen = coalesce(s.first_seen, (p_next->>'first_seen')::timestamptz)
   WHERE s.id = p_post_id
  RETURNING * INTO v;
  RETURN to_jsonb(v);
END;
$$;

COMMENT ON FUNCTION public.self_post_owner_decide(uuid, integer, text, text, text, jsonb, jsonb) IS
  'Self-post R7: the owner''s decision on a waiting revision and its post''s next state, in one transaction. NULL when the post moved since it was read. Service role only.';

-- ---------------------------------------------------------------- grants
DO $$
DECLARE
  f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname = 'self_post_owner_decide' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END;
$$;

-- -------------------------------------------------------------- end state
-- Reads the catalogue only.
DO $$
DECLARE
  v_oid oid;
  v_n integer;
  r text;
BEGIN
  SELECT count(*) INTO v_n FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'self_post_owner_decide';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'end state: expected one self_post_owner_decide, found %', v_n;
  END IF;
  v_oid := 'public.self_post_owner_decide(uuid, integer, text, text, text, jsonb, jsonb)'::regprocedure;
  IF (SELECT p.prosecdef FROM pg_proc p WHERE p.oid = v_oid) THEN
    RAISE EXCEPTION 'end state: self_post_owner_decide must run with its caller''s rights';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = v_oid AND 'search_path=public' = ANY (coalesce(p.proconfig, '{}'::text[]))) THEN
    RAISE EXCEPTION 'end state: self_post_owner_decide must pin its search_path';
  END IF;
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF has_function_privilege(r, v_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'end state: % may run self_post_owner_decide', r;
    END IF;
  END LOOP;
  IF NOT has_function_privilege('service_role', v_oid, 'EXECUTE') THEN
    RAISE EXCEPTION 'end state: the service role cannot run self_post_owner_decide';
  END IF;
END;
$$;
