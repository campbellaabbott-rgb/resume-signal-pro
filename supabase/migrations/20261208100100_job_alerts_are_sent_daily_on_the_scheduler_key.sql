-- JOB ALERTS ARE SENT DAILY ON THE SCHEDULER'S KEY (the job-alerts lane, 2026-12-08).
--
-- Split from 20261208100000 because it reads the vault for email_cron_key, the
-- same key the saved-search digest's job carries, and Lovable's agent refuses
-- any file that does ('Agent access to secrets is not allowed', 2026-11-06).
-- So the ledger lists it under neverApply and no deploy message carries it.
-- The owner runs it in the SQL editor once job-alerts is serving; then it moves
-- to appliedOutsideDrizzle. Each run of the job mails only alerts that are due
-- and confirmed; pending alerts are never mailed by it.
--
-- Every hour at :23, on the same vault-held cron key as the saved-search digest.
-- An alert is due 20 hours after its last mail (20261212100000), so it still
-- gets at most one a day; hourly runs only drain what one run's 100-second
-- budget left over. Once a day, a run that reaches ~50-100 alerts left the rest
-- waiting days. Pending alerts are never mailed by it.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    RAISE NOTICE 'pg_cron is not installed here; job alerts were not scheduled';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'job-alerts') THEN
    PERFORM cron.unschedule('job-alerts');
  END IF;
  PERFORM cron.schedule('job-alerts', '23 * * * *', format($job$
    SELECT net.http_post(
      url := %L,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-email-cron', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'email_cron_key' LIMIT 1)
      ),
      body := '{"action":"send"}'::jsonb
    )
    WHERE EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'email_cron_key');
    $job$, 'https://bwhdazbotpblihdxcmho.supabase.co/functions/v1/job-alerts'));
END $$;
