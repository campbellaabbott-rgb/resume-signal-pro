# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-fit-digest. THE 2026-11-19 RECONCILE, LANE FIT-DIGEST
# (branch fix/1119-fit-digest): MATCH-04 and the scorer half of MATCH-11 from
# the 18 November sweep. A new _shared/board-fit.ts scores a stored posting
# the board's way (the first 20,000 characters, 40 terms, the stated minimum
# years: the score main's board gives) and keeps out of the chips every term
# the posting states only in its equal-opportunity and benefits sentences.
# Both job-fit and application-fit call it, so "veteran", "dental" or "life
# insurance" is never a skill to add and the tracker's tier is the board
# badge's. Two functions at 2026-11-21.1, no migration, no frontend change.
#
# Named 99zzzzzzz-* as the bug-round sections are: it sorts after every
# 99zzzzzz-* file in byte order and under a locale that ignores the dash.
#
# THE CLAIMS, one line each:
#   B  job-fit and application-fit serve 2026-11-21.1 or later on their
#      preflight. A preflight with no x-fn-build is a FAIL whatever the other
#      answers: both functions are stamped on main (job-fit.2026-11-12.2,
#      application-fit.2026-11-09.1), so no header is never "not pasted yet",
#      it is a function that did not boot or did not answer. That is this
#      deploy's own risk: job-fit's import graph grows from 9 modules to 19
#      through _shared/self-apply.ts. An older stamp is INFO while neither
#      serves 2026-11-21.1 (not pasted yet) and a FAIL once the other does (a
#      partial paste: the board and the tracker would score one posting two
#      ways again).
#
# WHAT THIS SECTION CANNOT SEE. The sweep's own check was a live job-fit
# fit-batch POST with a benefits-heavy posting. It is not made: every
# fit-batch spends the anonymous reader's hourly allowance, which is a write.
# The claim is proven on the shipped handlers by the lane's tests, and the
# INFO lines name them.
#
# READ-ONLY. Two OPTIONS preflights. Nothing is posted.
echo "== 99zzzzzzz-fix1119-fit-digest. reconcile lane fit-digest: one scorer for the board and the tracker, no equal-opportunity or benefits word as a skill to add =="

VDFD_NEW=""
VDFD_OLD=""
for VDFD_F in job-fit application-fit; do
  rm -f /tmp/vd_fd_hdr
  curl -s -m 30 -D /tmp/vd_fd_hdr -o /dev/null -X OPTIONS "$B/functions/v1/$VDFD_F" -H "apikey: $K" -H "Authorization: Bearer $K" \
    -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST"
  VDFD_H=$(tr -d '\r' < /tmp/vd_fd_hdr 2>/dev/null | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
  if [ -n "$VDFD_H" ] && build_ge "$VDFD_F" "$VDFD_H" 2026-11-21 1; then VDFD_NEW="$VDFD_NEW $VDFD_F=$VDFD_H"
  else VDFD_OLD="$VDFD_OLD $VDFD_F=${VDFD_H:-none}"; fi
done
VDFD_LIVE=0
[ -n "$VDFD_NEW" ] && VDFD_LIVE=1
for VDFD_P in $VDFD_NEW; do echo "PASS  B ${VDFD_P%%=*} preflight x-fn-build = ${VDFD_P#*=} (2026-11-21.1 or later: scores through _shared/board-fit.ts)"; done
for VDFD_P in $VDFD_OLD; do
  VDFD_F=${VDFD_P%%=*}; VDFD_H=${VDFD_P#*=}
  if [ "$VDFD_H" = none ]; then echo "FAIL  B $VDFD_F preflight carries no x-fn-build (want $VDFD_F.2026-11-21.1 or later: main's build is stamped, so a preflight without one is a function that did not boot or answer, and the board or the tracker cannot score)"
  elif [ "$VDFD_LIVE" = 0 ]; then echo "INFO  B $VDFD_F preflight x-fn-build = $VDFD_H: the fit-digest lane is not pasted yet (judged once job-fit or application-fit serves 2026-11-21.1)"
  else echo "FAIL  B $VDFD_F preflight x-fn-build = $VDFD_H while the other serves 2026-11-21.1: a partial paste (want $VDFD_F.2026-11-21.1 or later: the board and the tracker would score one posting two ways)"; fi
done

echo "INFO  MATCH-04 (an equal-opportunity or benefits paragraph is never a skill to add: benefits, medical, dental, veteran, compensation and life insurance stay out of job-fit's chips and application-fit's gap list, and the score is main's board score) is not asked live: a fit-batch spends the anonymous reader's allowance. Proven on the shipped handlers in src/test/an-equal-opportunity-or-benefits-paragraph-is-never-a-skill-to-add.test.ts, and on labelled real postings in src/test/the-board-and-the-tracker-give-one-posting-one-tier.test.ts"
echo "INFO  MATCH-11, the scorer half (job-fit and application-fit give every one of the 480 corpus pairs the same score, application-fit reading the stated minimum of the board posting named by jobId): proven in src/test/the-board-and-the-tracker-give-one-posting-one-tier.test.ts. The save path that names the posting and the ranked résumé is lane board-ui's (Jobs.tsx)"
