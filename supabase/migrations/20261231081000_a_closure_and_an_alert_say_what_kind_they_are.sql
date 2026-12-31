-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it adds two nullable or defaulted columns (job_board_closures.closure_kind, job_alerts.kind) with NOT VALID checks and grants nothing (reviewed 2026-12-31, feat/1231-self-post-r1).
-- A CLOSURE AND AN ALERT SAY WHAT KIND THEY ARE (self-post round R1, design
-- ~/.config/resumebooster/self-post-1231/design.md §3.5 and §12.5).
--
--   job_board_closures.closure_kind  NULL for every board closure (as today);
--       for a self-posted role leaving the board (source 'rb') one of
--       rb_filled, rb_no_longer, rb_mistake, rb_expired, rb_removed,
--       rb_suspended. A kind is refused on a row that is not source 'rb'.
--       The closure statistics' readers gain `source <> 'rb'` in R4, not here.
--   job_alerts.kind  'job' (every existing alert, the default) or 'project'
--       (an alert for new paid projects, read from rb_projects by P2).
--
-- Both are metadata-only on the live tables: a nullable column with no default,
-- and a column whose default is a constant; each CHECK is added NOT VALID so no
-- existing row is scanned (every existing row already passes: closure_kind is
-- NULL, kind is 'job'). Neither table's grants change: job_alerts stays closed
-- to client roles, and job_board_closures keeps its own. Safe to run again.

-- job_board_closures is written all the time: wait at most 5 seconds for the
-- brief exclusive lock each ALTER takes, rather than queue every collector
-- write behind it. A timeout fails the file whole; apply it again.
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.job_board_closures ADD COLUMN IF NOT EXISTS closure_kind text;
ALTER TABLE public.job_alerts ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'job';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.job_board_closures'::regclass
                    AND conname = 'job_board_closures_closure_kind_is_a_self_post_kind') THEN
    ALTER TABLE public.job_board_closures ADD CONSTRAINT job_board_closures_closure_kind_is_a_self_post_kind
      CHECK (closure_kind IS NULL OR (source = 'rb' AND closure_kind IN ('rb_filled', 'rb_no_longer', 'rb_mistake', 'rb_expired', 'rb_removed', 'rb_suspended')))
      NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.job_alerts'::regclass
                    AND conname = 'job_alerts_kind_known') THEN
    ALTER TABLE public.job_alerts ADD CONSTRAINT job_alerts_kind_known
      CHECK (kind IN ('job', 'project'))
      NOT VALID;
  END IF;
END;
$$;

-- The rest of the runner's transaction keeps its own lock timeout.
RESET lock_timeout;

-- -------------------------------------------------------------- end state
-- Reads the catalogue only: no table row is read.
DO $$
DECLARE
  r text;
  p text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'job_board_closures' AND column_name = 'closure_kind' AND is_nullable = 'YES') THEN
    RAISE EXCEPTION 'end state: job_board_closures.closure_kind is missing or NOT NULL';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'job_alerts' AND column_name = 'kind'
                    AND is_nullable = 'NO' AND column_default LIKE '''job''%') THEN
    RAISE EXCEPTION 'end state: job_alerts.kind is missing, nullable or not defaulted to job';
  END IF;
  IF (SELECT count(*) FROM pg_constraint
       WHERE (conrelid = 'public.job_board_closures'::regclass AND conname = 'job_board_closures_closure_kind_is_a_self_post_kind')
          OR (conrelid = 'public.job_alerts'::regclass AND conname = 'job_alerts_kind_known')) <> 2 THEN
    RAISE EXCEPTION 'end state: a kind check is missing';
  END IF;
  -- job_alerts was closed to client roles by 20261208100000; adding a column
  -- must not open it. (job_board_closures' own grants are not this file's: it
  -- neither grants nor revokes on that table.)
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    FOREACH p IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
      IF has_table_privilege(r, 'public.job_alerts', p) THEN
        RAISE EXCEPTION 'end state: % holds % on job_alerts', r, p;
      END IF;
    END LOOP;
    FOREACH p IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE'] LOOP
      IF has_column_privilege(r, 'public.job_alerts', 'kind', p) THEN
        RAISE EXCEPTION 'end state: % holds % on job_alerts.kind', r, p;
      END IF;
    END LOOP;
  END LOOP;
END;
$$;
