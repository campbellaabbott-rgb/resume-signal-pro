# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-payments-webhook. THE BUG ROUND OF 2026-11-19, LANE
# payments-webhook (branch fix/1119-payments-webhook): stripe-webhook and
# verify-product-purchase at 2026-11-21.1, and the two checkouts that bundle
# the same shared résumé reference at 2026-11-21.1 or later with no change of
# their own (neither file changes on this branch: create-checkout's restamp
# rides lane money's one bump, create-product-checkout's is the integration
# lane's stamp line, so a paste without them reads as partial below), and
# two migrations that apply BEFORE the webhook (the integrator assigns their
# final stamps):
#   20261121120000 a refund takes back only what that payment bought
#                  (S9-026, S9-027): payment_revoke takes the invoice's
#                  period, payment_revoke_credits the purchase's hash;
#   20261121121000 a received write that lands late cannot unprocess a
#                  webhook event (S11-080): log_webhook_event's conflict arm.
#
# THE STAGES, read from production and the repo, never assumed:
#   function  each of the four functions serves 2026-11-21.1 or later. While
#             none does, every function claim is INFO (the paste has not
#             landed); once one does, any of the four that does not is a FAIL
#             (a partial paste).
#   db        a migration is present once its new signature answers (the
#             refund file: payment_revoke with p_period_start), or once a
#             drizzle stub names its title (both files; Lovable's runner
#             writes one per applied file, matched by title so the
#             integrator's final stamp still counts). A migration absent while
#             the webhook already serves the lane's build is a FAIL: the
#             function went out first, which the order forbids.
#
# THE CLAIMS, one line each:
#   B1-B4  stripe-webhook, verify-product-purchase, create-product-checkout
#          and create-checkout answer 2026-11-21.1 or later on OPTIONS.
#   A1-A3  payment_revoke (its twelve-argument signature), payment_revoke_credits
#          (with p_session_hash) and log_webhook_event refuse the publishable
#          key (401 or 42501); a callable one (25006) is a FAIL.
#   M1-M2  each migration is present, and was not applied after the webhook's
#          deploy (the journal's apply day against the first verified deploy
#          whose note names stripe-webhook.2026-11-21; day resolution).
#   O1     (owner, read-only SQL in the footer) log_webhook_event's conflict
#          arm holds 'OR EXCLUDED.processed'; one overload of each revoke.
#
# NOT PROVABLE FROM OUTSIDE, so proved in the suite: a refund leaving another
# pack whole and another month's grant (a-refund-takes-back-only-what-that-
# payment-bought, and migration 1's own DO block), a failed claim or order row
# answering 500 (a-claim-or-an-order-row-the-database-could-not-write-asks-
# stripe-to-send-again), a failed résumé read answering retry (a-resume-lookup-
# that-failed-is-not-a-missing-resume), a late received write (a-received-
# write-that-lands-late-keeps-the-event-processed), the funnel's two stages
# (a-pro-purchase-reaches-the-funnel, a-pro-checkout-start-reaches-the-funnel)
# and a door that cannot be asked (a-door-that-cannot-be-asked-still-tells-
# the-owner-a-payment-failed).
#
# READ-ONLY. Four OPTIONS preflights (stripe-webhook answers any non-POST with
# 405 and its build), three anon GETs of RPCs through the shared `probe`
# (PostgREST runs a GET in a read-only transaction, so a regressed revoke can
# only fail with 25006, never write). Nothing is posted, bought or mailed.
echo "== 99zzzzzzz-fix1119-payments-webhook. bug round of 2026-11-19, payments-webhook: the four builds, the revocations and the event log closed to anon, both migrations before the webhook =="

rm -f /tmp/vd_fpw_*
VDFPW_DRIZZLE="${VDFPW_DRIZZLE:-drizzle/migrations}"
VDFPW_LEDGER="${VDFPW_LEDGER:-docs/deploy-ledger.json}"
VDFPW_MIGDIR="${VDFPW_MIGDIR:-supabase/migrations}"

for VDFPW_FN in stripe-webhook verify-product-purchase create-product-checkout create-checkout; do
  curl -s -m 30 -D "/tmp/vd_fpw_pre_$VDFPW_FN.txt" -o /dev/null -X OPTIONS "$B/functions/v1/$VDFPW_FN" \
    -H "Origin: $SITE" -H "Access-Control-Request-Method: POST" -H "apikey: $K"
  VDFPW_H=$( { tr -d '\r' < "/tmp/vd_fpw_pre_$VDFPW_FN.txt" | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g'; } 2>/dev/null)
  VDFPW_OK=0
  [ -n "$VDFPW_H" ] && build_ge "$VDFPW_FN" "$VDFPW_H" 2026-11-21 1 && VDFPW_OK=1
  printf '%s\t%s\t%s\n' "$VDFPW_FN" "${VDFPW_H:--}" "$VDFPW_OK" >> /tmp/vd_fpw_builds.tsv
done

probe payment_revoke '{"p_payment_intent_id":"","p_reason":"","p_period_start":"2026-01-01T00:00:00Z","p_period_end":"2026-02-01T00:00:00Z"}' > /tmp/vd_fpw_a1.txt
probe payment_revoke_credits '{"p_email":"","p_credits":0,"p_session_hash":""}' > /tmp/vd_fpw_a2.txt
probe log_webhook_event '{"p_event_type":"","p_event_id":""}' > /tmp/vd_fpw_a3.txt

VDFPW_DRIZZLE="$VDFPW_DRIZZLE" VDFPW_LEDGER="$VDFPW_LEDGER" VDFPW_MIGDIR="$VDFPW_MIGDIR" node -e '
const fs = require("fs");
const E = process.env;
const say = (v, m) => console.log(v.padEnd(5) + " " + m);
const raw = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };

// ── B1-B4: the builds.
const builds = raw("/tmp/vd_fpw_builds.tsv").split("\n").filter(Boolean).map((l) => { const [fn, h, ok] = l.split("\t"); return { fn, h, ok: ok === "1" }; });
const WANT = ["stripe-webhook", "verify-product-purchase", "create-product-checkout", "create-checkout"];
const live = builds.filter((b) => b.ok).length;
const webhookLive = builds.some((b) => b.fn === "stripe-webhook" && b.ok);
WANT.forEach((fn, i) => {
  const b = builds.find((x) => x.fn === fn) || { h: "-", ok: false };
  const tag = "B" + (i + 1) + " " + fn;
  if (b.ok) say("PASS", tag + " x-fn-build = " + b.h + " (2026-11-21.1 or later)");
  else if (live === 0) say("INFO", tag + " x-fn-build = " + (b.h === "-" ? "none" : b.h) + ": the lane has not been pasted (none of its four functions serves 2026-11-21.1)");
  else say("FAIL", tag + " x-fn-build = " + (b.h === "-" ? "none" : b.h) + " (want " + fn + ".2026-11-21.1 or later): a partial paste, " + live + " of the four serve the lane");
});

// ── The migrations: present by signature or by a drizzle stub.
const TITLES = {
  M1: "a_refund_takes_back_only_what_that_payment_bought",
  M2: "a_received_write_that_lands_late_cannot_unprocess_a_webhook_event",
};
// A stub Lovable titled its own way still holds the same SQL: compared with
// comments and runs of whitespace set aside, as the deploy ledger does.
const sqlText = (s) => String(s || "").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ").replace(/\s+/g, " ").trim();
const oursFor = (title) => { try { const m = fs.readdirSync(E.VDFPW_MIGDIR).find((f) => f.endsWith("_" + title + ".sql")); return m ? sqlText(raw(E.VDFPW_MIGDIR + "/" + m)) : ""; } catch { return ""; } };
const stubFor = (title) => {
  const ours = oursFor(title);
  try {
    return fs.readdirSync(E.VDFPW_DRIZZLE).find((f) => {
      if (!f.endsWith(".sql")) return false;
      if (f.includes(title)) return true;
      const s = raw(E.VDFPW_DRIZZLE + "/" + f);
      return s.includes(title) || (ours !== "" && sqlText(s) === ours);
    }) || null;
  } catch { return null; }
};
let journal = [];
try { journal = JSON.parse(raw(E.VDFPW_DRIZZLE + "/meta/_journal.json")).entries || []; } catch {}
const appliedDay = (title) => { const e = journal.find((j) => String(j.tag || "").includes(title)); return e && Number.isFinite(e.when) ? new Date(e.when).toISOString().slice(0, 10) : null; };
let ledger = {};
try { ledger = JSON.parse(raw(E.VDFPW_LEDGER)); } catch {}
const deploys = Array.isArray(ledger.verifiedDeploys) ? ledger.verifiedDeploys : [];
const webhookDeploy = deploys.find((d) => /stripe-webhook\.2026-11-2[1-9]|stripe-webhook\.2026-1[2-9]/.test(String(d.note || "")));
const deployDay = webhookDeploy ? String(webhookDeploy.date || "").slice(0, 10) : null;

// ── A1-A3: refused to the publishable key.
const a = (n) => raw("/tmp/vd_fpw_a" + n + ".txt").trim();
const absent = (line) => /PGRST202/.test(line);
const refused = (line) => /^PASS\s+\S+ as anon -> 42501/.test(line);
const A = [
  ["A1", "payment_revoke", a(1), "M1"],
  ["A2", "payment_revoke_credits", a(2), "M1"],
  ["A3", "log_webhook_event", a(3), null],
];
const m1BySignature = refused(a(1)) || refused(a(2));
for (const [tag, fn, line, mig] of A) {
  if (refused(line)) say("PASS", tag + " " + fn + " refuses the publishable key (42501)" + (mig ? ": its 20261121120000 signature is present" : ""));
  else if (absent(line) && mig) say(webhookLive ? "FAIL" : "INFO", tag + " " + fn + " has no 20261121120000 signature (PGRST202)" + (webhookLive ? " while stripe-webhook serves the lane: the function went out before its migration" : ": the migration has not applied"));
  else if (/25006/.test(line)) say("FAIL", tag + " " + fn + " is callable by the publishable key: only the read-only GET stopped it (" + line.slice(0, 160) + ")");
  else say("FAIL", tag + " " + fn + " was not refused with 401 or 42501: " + line.slice(0, 200));
}

// ── M1-M2: present, and not after the webhook.
for (const [tag, title] of Object.entries(TITLES)) {
  const stub = stubFor(title);
  const present = stub !== null || (tag === "M1" && m1BySignature);
  const day = appliedDay(title);
  if (!present) {
    say(webhookLive ? "FAIL" : "INFO", tag + " " + title + ": no drizzle stub names it" + (tag === "M1" ? " and its signature does not answer" : "") +
      (webhookLive ? ", while stripe-webhook serves 2026-11-21.1 or later: the webhook was deployed before its migration" : " (pending; it applies before the webhook)"));
    continue;
  }
  say("PASS", tag + " " + title + " is present (" + (stub ? "drizzle stub " + stub : "its new signature answers") + ")");
  if (day && deployDay) {
    if (day > deployDay) say("FAIL", tag + " the journal applied " + title + " on " + day + ", after the first verified deploy naming stripe-webhook 2026-11-21 (" + deployDay + "): the function went out first");
    else say("PASS", tag + " applied " + day + ", not after the webhook deploy of " + deployDay + " (day resolution)");
  } else {
    say("INFO", tag + " apply order not judged: " + (day ? "the journal says " + day : "no journal entry names it") + "; " + (deployDay ? "webhook deploy " + deployDay : "no verified deploy names stripe-webhook 2026-11-21 yet"));
  }
}

// ── O1: what only the owner can read.
say("INFO", "O1 owner, read-only SQL (SQL editor): SELECT position($q$OR EXCLUDED.processed$q$ in pg_get_functiondef($q$public.log_webhook_event(text,text,jsonb,boolean,text,integer)$q$::regprocedure)) > 0 AS keeps_processed;  -- want true");
say("INFO", "O1 owner, read-only SQL: SELECT proname, prosecdef, pg_get_function_identity_arguments(oid) FROM pg_proc WHERE pronamespace = $q$public$q$::regnamespace AND proname IN ($q$payment_revoke$q$, $q$payment_revoke_credits$q$, $q$log_webhook_event$q$);  -- want one row each, prosecdef false");
'
