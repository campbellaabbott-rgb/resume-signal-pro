# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-identity. THE 2026-11-19 RECONCILE, LANE IDENTITY
# (branch fix/1119-identity): the 18 November sweep's AUTH-RLS-01 and
# CRITIC-01. affiliate-account at 2026-11-21.2 and company-claim at
# 2026-11-21.1, no migration, one string in the company shard
# (companyProfile.claim.declined, nine languages) read by the claim card, and
# the affiliate page sending its own session with a change link, published by
# the merge itself.
#   AUTH-RLS-01  affiliate-account: a confirmed address change mails the old
#                address (the new one masked, "reply to undo"), ends every
#                other session of the account, and the notice says what was
#                ended; the affiliate page sends its session, so the browser
#                that confirms stays signed in.
#   CRITIC-01    company-claim: a request for a claim the owner declined
#                answers 410 claim_declined before any count, mail or owner
#                note, the declined link answers the same code, and the card
#                says the claim was declined.
# AUTH-RLS-02 (the agent-key mint rows' purge) is HELD by the owner's
# user-data decision of 2026-11-21: no migration ships for it.
#
# Named 99zzzzzzz-* as the bug-round sections are: it sorts after every
# 99zzzzzz-* file in byte order and under a locale that ignores the dash.
#
# THE CLAIMS, one line each:
#   B  affiliate-account serves 2026-11-21.2 or later and company-claim
#      2026-11-21.1 or later on their preflight. While neither does, INFO
#      (not pasted yet); once either does, each one older or unstamped is a
#      FAIL (a partial paste). affiliate-account at 2026-11-21.1 is the build
#      whose notice said every device was signed out when one was kept.
#   M  a security read this lane changes nothing about: an anon GET of
#      api_key_agent_mints' user_id is refused with 42501. Rows, or [] (anon
#      kept a grant), or any other answer is a FAIL.
#
# NOT PROVABLE FROM OUTSIDE without a mailed link or a declined claim, which
# this section never makes, so INFO here and proved in the suite:
#   AUTH-RLS-01 an-affiliate-address-change-warns-the-old-address-and-ends-every-other-session
#   CRITIC-01   a-declined-company-claim-gets-no-second-link-and-no-owner-note
#               a-declined-claim-says-so
#
# READ-ONLY. Two OPTIONS preflights and one GET. No claim, no address change,
# no mail.
echo "== 99zzzzzzz-fix1119-identity. reconcile lane identity: an address change tells the old address and ends the other sessions, a declined claim gets no second link =="

VDF19I_NEW=""
VDF19I_OLD=""
for VDF19I_F in affiliate-account company-claim; do
  case "$VDF19I_F" in affiliate-account) VDF19I_SEQ=2;; *) VDF19I_SEQ=1;; esac
  rm -f /tmp/vd_f19id_hdr
  curl -s -m 30 -D /tmp/vd_f19id_hdr -o /dev/null -X OPTIONS "$B/functions/v1/$VDF19I_F" -H "apikey: $K" -H "Authorization: Bearer $K" \
    -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST"
  VDF19I_H=$(tr -d '\r' < /tmp/vd_f19id_hdr 2>/dev/null | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
  if [ -n "$VDF19I_H" ] && build_ge "$VDF19I_F" "$VDF19I_H" 2026-11-21 "$VDF19I_SEQ"; then VDF19I_NEW="$VDF19I_NEW $VDF19I_F=$VDF19I_H"
  else VDF19I_OLD="$VDF19I_OLD $VDF19I_F=${VDF19I_H:-none}"; fi
done
VDF19I_LIVE=0
[ -n "$VDF19I_NEW" ] && VDF19I_LIVE=1
for VDF19I_P in $VDF19I_NEW; do
  case "${VDF19I_P%%=*}" in
    affiliate-account) VDF19I_WANT=2026-11-21.2; VDF19I_WHY="a confirmed address change mails the old address, ends every other session, and the notice says what was ended (AUTH-RLS-01)";;
    *) VDF19I_WANT=2026-11-21.1; VDF19I_WHY="a declined claim answers 410 claim_declined before any count, mail or owner note (CRITIC-01)";;
  esac
  echo "PASS  B ${VDF19I_P%%=*} preflight x-fn-build = ${VDF19I_P#*=} ($VDF19I_WANT or later): $VDF19I_WHY"
done
for VDF19I_P in $VDF19I_OLD; do
  VDF19I_F=${VDF19I_P%%=*}; VDF19I_H=${VDF19I_P#*=}
  case "$VDF19I_F" in affiliate-account) VDF19I_WANT=2026-11-21.2;; *) VDF19I_WANT=2026-11-21.1;; esac
  if [ "$VDF19I_LIVE" = 0 ]; then echo "INFO  B $VDF19I_F preflight x-fn-build = $VDF19I_H: the identity lane is not pasted yet (judged once affiliate-account serves 2026-11-21.2 or company-claim 2026-11-21.1)"
  elif [ "$VDF19I_H" = none ]; then echo "FAIL  B $VDF19I_F preflight carries no x-fn-build while the lane's other function serves its new build (want $VDF19I_F.$VDF19I_WANT or later)"
  else echo "FAIL  B $VDF19I_F preflight x-fn-build = $VDF19I_H while the lane's other function serves its new build: a partial paste (want $VDF19I_F.$VDF19I_WANT or later)"; fi
done

# M: the mint rows, read as anon. One named column, so a refusal is the grant's.
rm -f /tmp/vd_f19id_mints.json
VDF19I_MC=$(curl -s -m 30 -o /tmp/vd_f19id_mints.json -w '%{http_code}' "$B/rest/v1/api_key_agent_mints?select=user_id&limit=1" -H "apikey: $K" -H "Authorization: Bearer $K")
VDF19I_MA=$(node -e 'let s="";try{s=require("fs").readFileSync(process.argv[1],"utf8")}catch{}let j=null;try{j=JSON.parse(s)}catch{}if(Array.isArray(j)){console.log(j.length?"ROWS:"+j.length:"EMPTY")}else if(j&&typeof j==="object"&&j.code){console.log(String(j.code))}else{console.log("NONJSON:"+JSON.stringify(s.slice(0,100)))}' /tmp/vd_f19id_mints.json 2>/dev/null)
case "$VDF19I_MA" in
  42501) echo "PASS  M api_key_agent_mints refuses anon a read of user_id (HTTP $VDF19I_MC, 42501): who minted an agent key stays the server's";;
  EMPTY) echo "FAIL  M api_key_agent_mints answered anon [] (HTTP $VDF19I_MC): anon holds a grant on the table, and only its row policy hides the rows (20261005130000 revokes it)";;
  ROWS:*) echo "FAIL  M api_key_agent_mints answered anon rows ($VDF19I_MA, HTTP $VDF19I_MC): who minted an agent key is readable by anyone";;
  *) echo "FAIL  M api_key_agent_mints as anon -> HTTP ${VDF19I_MC:-none} $VDF19I_MA (want 42501)";;
esac

echo "INFO  S1 AUTH-RLS-01 (a confirmed affiliate address change mails the old address, the new one masked, and ends every other session; the confirming browser keeps its own, and the notice says every device, every other device, or nothing about a sign-out when ending them failed) needs a mailed change link, which this section never asks for: proved on the shipped handler against the real affiliate SQL in src/test/an-affiliate-address-change-warns-the-old-address-and-ends-every-other-session.test.ts"
echo "INFO  S3 AUTH-RLS-01's page half (a signed-in affiliate who opens the change link sends its own session, stays signed in on the dashboard and sees no raw session error) needs a mailed change link: proved on the page in src/test/the-browser-that-confirms-an-affiliate-address-change-stays-signed-in.test.tsx"
echo "INFO  S2 CRITIC-01 (a declined claim gets 410 claim_declined with no second link, no count and no owner note, and the card says the claim was declined in the reader's language) needs a declined claim, which this section never makes: proved in src/test/a-declined-company-claim-gets-no-second-link-and-no-owner-note.test.ts and src/test/a-declined-claim-says-so.test.tsx"
echo "INFO  H1 AUTH-RLS-02 (erase and purge the agent-key mint rows) is held by the owner's user-data decision of 2026-11-21: no migration ships for it, and none is judged here"
