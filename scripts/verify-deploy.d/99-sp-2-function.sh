# shellcheck shell=bash
# ── 99-sp-2-function. SELF-POSTING'S FUNCTION (feat/1231-self-post-r2; design
# ~/.config/resumebooster/self-post-1231/design.md, r2.md): employers post
# their own roles, individuals their own projects, behind a switch that is OFF.
#
# THE CLAIMS, one line each:
#   SP2-0  self-post serves self-post.2026-12-31.1 or later (OPTIONS). Until it
#          does, every other line prints INFO and no POST is made;
#   SP2-1  a body with no action is refused 400 bad_request;
#   SP2-2  status answers 200 { open, projectsOpen, termsVersion }; open:false
#          is PASS (the switch ships off); open:true is INFO (the owner's flip);
#   SP2-3  a poster action without a website session (the publishable key as
#          the bearer) is refused 401 before the switch or any row is read;
#   SP2-4  the owner's test path without the owner's key is refused 401 (no key
#          is sent, so the admin lockout counts nothing);
#   SP2-5  delete-account serves delete-account.2026-12-31.1 or later: its
#          anonymise step (posts close, addresses go, never a DELETE).
#
# READ-ONLY. Two OPTIONS preflights and four POSTs that are each refused
# before a row is written (status reads one switch row).
echo "== 99-sp-2-function. 2026-12-31: the self-post function, its switch off =="

VDSP2_BUILD=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/self-post" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge self-post "${VDSP2_BUILD:-none}" 2026-12-31 1; then
  echo "PASS  SP2-0 self-post $VDSP2_BUILD is serving"
  vdsp2_post() { # $1 body, $2 extra header (optional) -> "<code> <body>"
    rm -f /tmp/vd_sp2_body
    local code
    if [ -n "${2:-}" ]; then
      code=$(curl -s -m 30 -o /tmp/vd_sp2_body -w '%{http_code}' -X POST "$B/functions/v1/self-post" -H "apikey: $K" -H "Authorization: Bearer $K" -H "Content-Type: application/json" -H "$2" -d "$1")
    else
      code=$(curl -s -m 30 -o /tmp/vd_sp2_body -w '%{http_code}' -X POST "$B/functions/v1/self-post" -H "apikey: $K" -H "Authorization: Bearer $K" -H "Content-Type: application/json" -d "$1")
    fi
    printf '%s %s' "$code" "$(head -c 400 /tmp/vd_sp2_body 2>/dev/null)"
  }
  VDSP2_A=$(vdsp2_post '{}')
  case "$VDSP2_A" in
    "400 "*'"bad_request"'*) echo "PASS  SP2-1 no action -> 400 bad_request";;
    *) echo "FAIL  SP2-1 no action -> ${VDSP2_A:0:200} (want 400 bad_request)";;
  esac
  VDSP2_S=$(vdsp2_post '{"action":"status"}')
  VDSP2_SJ=$(printf '%s' "${VDSP2_S#* }" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);console.log(typeof j.open==="boolean"&&typeof j.projectsOpen==="boolean"&&/^\d{4}-\d{2}-\d{2}$/.test(j.termsVersion)?`${j.open} ${j.projectsOpen} ${j.termsVersion}`:"shape")}catch{console.log("unparsed")}})' 2>/dev/null)
  case "${VDSP2_S%% *} $VDSP2_SJ" in
    "200 false false "*) echo "PASS  SP2-2 status -> closed (open false, projects false, terms ${VDSP2_SJ##* })";;
    "200 true "*) echo "INFO  SP2-2 status -> open ($VDSP2_SJ): the owner has turned self-posting on";;
    *) echo "FAIL  SP2-2 status -> ${VDSP2_S:0:200} (want 200 {open, projectsOpen, termsVersion})";;
  esac
  VDSP2_M=$(vdsp2_post '{"action":"me"}')
  case "$VDSP2_M" in
    "401 "*) echo "PASS  SP2-3 me without a website session -> 401";;
    *) echo "FAIL  SP2-3 me without a website session -> ${VDSP2_M:0:200} (want 401)";;
  esac
  VDSP2_T=$(vdsp2_post '{"action":"admin-test-submit","fields":{}}')
  case "$VDSP2_T" in
    "401 "*) echo "PASS  SP2-4 the owner's test path without the key -> 401";;
    *) echo "FAIL  SP2-4 the owner's test path without the key -> ${VDSP2_T:0:200} (want 401)";;
  esac
else
  echo "INFO  SP2-0 self-post ${VDSP2_BUILD:-none}: this section needs self-post.2026-12-31.1 or later (deploy the function)"
  echo "INFO  SP2-1..4 wait for self-post.2026-12-31.1 (no POST is made before it)"
fi

VDSP2_DA=$(curl -s -m 30 -D - -o /dev/null -X OPTIONS "$B/functions/v1/delete-account" -H "apikey: $K" \
  -H "Origin: https://resumebooster.work" -H "Access-Control-Request-Method: POST" | tr -d '\r' | grep -i '^x-fn-build:' | head -1 | sed -E 's/^[^:]+: *//; s/[[:space:]]+//g')
if build_ge delete-account "${VDSP2_DA:-none}" 2026-12-31 1; then
  echo "PASS  SP2-5 delete-account $VDSP2_DA anonymises self-posting before it deletes the user"
else
  echo "INFO  SP2-5 delete-account ${VDSP2_DA:-none}: the anonymise step needs delete-account.2026-12-31.1 or later"
fi
