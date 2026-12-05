# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-db-guards. THE 2026-11-19 RECONCILE, LANE DB-GUARDS
# (branch fix/1119-db-guards): S8-103, S10-081, S10-124, S10-128. Four
# migrations and no function:
#   S8-103  an_owner_cannot_restamp_a_tracked_row_as_the_services (a member
#           cannot mark their own tracker rows as the agent mirror's and lift
#           the 2,000-row cap; a stranger is refused the tracker)
#   S10-081 a_rate_limit_is_counted_in_one_statement (check_rate_limit counts
#           and decides in one locked statement)
#   S10-124 two_wage_loads_at_once_cannot_swap_each_others_stage (the wage
#           loader takes a lock, deletes only its own stage and refuses a
#           year-to-date file smaller than half the served one)
#   S10-128 the_webhook_health_totals_count_each_event_once
# S8-019 (the visit log's purge) is held by the owner's user-data decision of
# 2026-11-21: no migration, no line here.
#
# Named 99zzzzzzz-* as the bug-round sections are: it sorts after every
# 99zzzzzz-* file in byte order and under a locale that ignores the dash.
# The files are found by their titles, so the stamps the integrator gives
# them do not matter.
#
# THE STAGE, read from this checkout's deploy ledger, never assumed: until
# the S8-103 file is applied, a stranger's empty read of the tracker is INFO;
# from then on anything but a refusal is a FAIL. A row from either table is
# always a FAIL.
#
# THE CLAIMS, one line each:
#   D1  ab_test_events refuses a stranger (42501).
#   D2  S8-103: user_applications refuses a stranger (42501).
#   D3  the ledger lists all four files as applied.
#
# NOT PROVABLE FROM OUTSIDE (each needs the service role or a signed-in
# session, which the verifier never holds), so INFO here and proved in the
# suite, each in a real Postgres started from Supabase's default grants:
#   S8-103  a-free-account-cannot-lift-its-own-tracker-cap
#   S10-081 a-burst-at-the-limit-admits-exactly-the-limit
#   S10-124 an-overlapping-wage-load-is-refused-not-swapped
#   S10-128 webhook-health-counts-an-event-once-and-lists-five-failures
# The owner's read-only SQL for the two that the catalogue shows is printed
# at the end.
#
# READ-ONLY. Two GETs with the publishable key (limit=1; no value is printed
# or kept, only whether a row came back) and the ledger's file reads. Nothing
# is posted.
echo "== 99zzzzzzz-fix1119-db-guards. reconcile lane db-guards: the tracker cap holds, a stranger is refused the tracker, one statement counts a rate limit, wage loads cannot swap each other's stage, webhook health counts an event once =="

rm -f /tmp/vd_f19dbg_ledger.txt /tmp/vd_f19dbg_ab.json /tmp/vd_f19dbg_ua.json

# D3 first: the stage of D2 is read from it.
node --input-type=module -e '
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const titles = [
  ["S8-103", "an_owner_cannot_restamp_a_tracked_row_as_the_services"],
  ["S10-081", "a_rate_limit_is_counted_in_one_statement"],
  ["S10-124", "two_wage_loads_at_once_cannot_swap_each_others_stage"],
  ["S10-128", "the_webhook_health_totals_count_each_event_once"],
];
let m = null, why = "";
try {
  const L = await import(pathToFileURL(process.cwd() + "/scripts/deploy-ledger.mjs").href);
  m = L.migrations(JSON.parse(readFileSync("docs/deploy-ledger.json", "utf8")));
} catch (e) { why = String(e && e.message || e).slice(0, 200); }
const out = [];
if (!m) {
  console.log("FAIL  D3 the deploy ledger could not list the migrations (" + why + "): no file of this lane was judged");
  out.push("S8-103 unknown");
} else {
  const all = [...m.applied, ...m.pending, ...m.hold];
  for (const [key, title] of titles) {
    const file = all.find((f) => f.endsWith("_" + title + ".sql"));
    if (!file) { console.log("FAIL  D3 " + key + " no migration *_" + title + ".sql in this checkout: the lane is not on it"); out.push(key + " absent"); continue; }
    const state = m.applied.includes(file) ? "applied" : m.hold.includes(file) ? "held" : "pending";
    if (state === "applied") console.log("PASS  D3 " + key + " " + file + " is applied (the ledger lists it)");
    else console.log("FAIL  D3 " + key + " " + file + " is " + state + ": the ledger does not list it as applied" + (state === "held" ? " (docs/deploy-ledger.json holdUntilVerified names it)" : ""));
    out.push(key + " " + state);
  }
}
writeFileSync("/tmp/vd_f19dbg_ledger.txt", out.join("\n") + "\n");
' 2>/dev/null || echo "FAIL  D3 the ledger check did not run (node)"
VDF19G_S8103=$(grep -a '^S8-103 ' /tmp/vd_f19dbg_ledger.txt 2>/dev/null | head -1 | cut -d' ' -f2)
[ -n "$VDF19G_S8103" ] || VDF19G_S8103=unknown

# One anon GET; prints "<http status> <rows|empty|42501|other>".
vdf19g_read() {
  local code kind
  code=$(curl -s -m 30 -o "$2" -w '%{http_code}' "$B/rest/v1/$1?select=*&limit=1" -H "apikey: $K" -H "Authorization: Bearer $K")
  if grep -qa '"42501"' "$2" 2>/dev/null; then kind=42501
  elif [ "$code" = 200 ] && [ "$(tr -d '[:space:]' < "$2" 2>/dev/null)" = "[]" ]; then kind=empty
  elif [ "$code" = 200 ] && grep -qaE '^[[:space:]]*\[[[:space:]]*\{' "$2" 2>/dev/null; then kind=rows
  else kind=other
  fi
  echo "$code $kind"
}

# D1: the visit log's table is closed to strangers (20261112102000).
read -r VDF19G_ABC VDF19G_ABK <<< "$(vdf19g_read ab_test_events /tmp/vd_f19dbg_ab.json)"
case "$VDF19G_ABK" in
  42501) echo "PASS  D1 ab_test_events refuses a stranger ($VDF19G_ABC 42501)";;
  rows)  echo "FAIL  D1 a stranger reads a row of ab_test_events ($VDF19G_ABC; no value printed): the server-only revoke of 20261112102000 is gone";;
  empty) echo "FAIL  D1 ab_test_events answers a stranger 200 with no row: anon holds SELECT again and only row level security hides the rows (20261112102000 revoked it)";;
  *)     echo "FAIL  D1 ab_test_events answered a stranger $VDF19G_ABC, neither a refusal nor a list: not judged, re-run";;
esac

# D2: S8-103 closes the tracker to strangers.
read -r VDF19G_UAC VDF19G_UAK <<< "$(vdf19g_read user_applications /tmp/vd_f19dbg_ua.json)"
case "$VDF19G_UAK" in
  42501) echo "PASS  D2 S8-103 user_applications refuses a stranger ($VDF19G_UAC 42501)";;
  rows)  echo "FAIL  D2 S8-103 a stranger reads a row of user_applications ($VDF19G_UAC; no value printed): a member's tracker is open to the publishable key";;
  empty)
    if [ "$VDF19G_S8103" = applied ]; then
      echo "FAIL  D2 S8-103 user_applications answers a stranger 200 with no row though the ledger lists the S8-103 file as applied: anon still holds SELECT and only row level security hides the rows"
    else
      echo "INFO  D2 S8-103 user_applications answers a stranger 200 with no row (row level security hides the rows; anon holds SELECT): the S8-103 file is $VDF19G_S8103, judged once it is applied"
    fi;;
  *)     echo "FAIL  D2 S8-103 user_applications answered a stranger $VDF19G_UAC, neither a refusal nor a list: not judged, re-run";;
esac

echo "INFO  S8-103 proved in the suite, not from outside (it needs a signed-in session): a-free-account-cannot-lift-its-own-tracker-cap (2,000 rows, a PATCH of each to 'service', the 2,001st save still refused; main admits it)"
echo "INFO  S10-081 proved in the suite, not from outside (check_rate_limit is the service role's): a-burst-at-the-limit-admits-exactly-the-limit (the refusal is decided under the row's lock, and a limit of N admits N)"
echo "INFO  S10-124 proved in the suite, not from outside (oflc_lca_wages_load is the service role's): an-overlapping-wage-load-is-refused-not-swapped (a second run's stage survives the first's swap, and a short year-to-date file is refused)"
echo "INFO  S10-128 proved in the suite, not from outside (get_webhook_health is the service role's): webhook-health-counts-an-event-once-and-lists-five-failures (main multiplies each count by the number of event types)"
echo "INFO  owner read-only SQL after the apply (needs the service role, which this script never holds): S8-103 SELECT tgname, tgenabled FROM pg_trigger WHERE tgname = 'user_applications_written_by_kept_trg' -- one row, tgenabled O"
echo "INFO  owner read-only SQL after the apply: S10-081 SELECT position('ON CONFLICT' IN prosrc) > 0 FROM pg_proc WHERE oid = 'public.check_rate_limit(text,text,integer,integer)'::regprocedure -- true"
