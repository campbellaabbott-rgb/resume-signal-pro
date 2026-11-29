# shellcheck shell=bash
# ── 99zzzzzzz-fix1119-shell. THE 18 NOVEMBER SWEEP'S SHELL LANE, AS THE
# 2026-11-19 RECONCILE ROUTED IT (branch fix/1119-shell): SH-01 and the
# AtsVendorGuide, GuideArticle and IndustryKeywordsEs half of SH-05. No
# function, no migration: App.tsx and three pages, published by the merge
# itself. The branch is stacked on fix/1119-site-copy, which shares
# AtsVendorGuide.tsx with it.
#
# Named 99zzzzzzz-* as the bug-round sections are: it sorts after every
# 99zzzzzz-* file in byte order and under a locale that ignores the dash.
#
# THE STAGE, read from production, never assumed: the three page chunks the
# entry names (AtsVendorGuide-*.js, GuideArticle-*.js, IndustryKeywordsEs-*.js).
# Before the publish each answers a made-up slug with a replacing redirect
# (a jsx call whose props are the redirect's path and replace set true);
# after it each imports the NotFound chunk instead and carries no such
# redirect. All three
# old: not yet published, and every claim is INFO with what holds today. All
# three new: published, and the claims are PASS or FAIL. Anything else is a
# FAIL: one build cannot publish some of these pages and not the others, so
# a mix, or a chunk that is neither, means the bundle moved under the section.
#
# THE CLAIMS, one line each:
#   L0     the entry and the three page chunks can be read (FAIL when the
#          layout moved).
#   L1     the stage.
#   SH-01  after the publish, FAIL unless the entry passes the router a
#          future object whose start-transition flag is set true (as
#          esbuild prints the prop): without it the first click to a page
#          not yet loaded empties the screen, header included, until the
#          chunk arrives.
#   SH-05  INFO: the not-found page is rendered by script, which a crawler's
#          GET cannot run; the chunks' code is reported, and the behaviour is
#          judged by an-unknown-vendor-guide-or-industry-address-shows-not-found.
#   X1     INFO: the rest is proved in the suite.
#
# THE RECORD, as built (for the deploy message and the changelog): a click to
# a page that has not loaded yet keeps the current page on screen until the
# new one is ready, instead of a blank screen; a made-up ATS vendor guide,
# guide or Spanish industry address shows the not-found page, marked noindex,
# instead of sending the reader to the homepage, the guides list or the
# English industries list.
#
# READ-ONLY. GETs of the home page, its entry and three page chunks. Nothing
# is posted.
echo "== 99zzzzzzz-fix1119-shell. sweep shell lane: a click to a page not yet loaded keeps the current page; a made-up vendor, guide or Spanish industry address shows not found =="

rm -f /tmp/vd_f19sh_home.html /tmp/vd_f19sh_entry.js /tmp/vd_f19sh_ats.js /tmp/vd_f19sh_guide.js /tmp/vd_f19sh_ies.js

curl -s -m 30 -A "$UA" "$SITE/" > /tmp/vd_f19sh_home.html
VDF19SH_MAIN=$(grep -ao '/assets/index-[^"]*\.js' /tmp/vd_f19sh_home.html | head -1)
[ -n "$VDF19SH_MAIN" ] && curl -s -m 60 -A "$UA" "$SITE$VDF19SH_MAIN" > /tmp/vd_f19sh_entry.js

# Each page chunk, as the entry names it, with the redirect path its old code
# answered a made-up slug with.
vdf19sh_chunk() {
  { [ -f /tmp/vd_f19sh_entry.js ] && grep -aoE "\"\\./$1-[A-Za-z0-9_-]+\\.js" /tmp/vd_f19sh_entry.js; } | head -1 | sed 's/^"\.\///'
}
VDF19SH_ATSN=$(vdf19sh_chunk AtsVendorGuide)
VDF19SH_GUIDEN=$(vdf19sh_chunk GuideArticle)
VDF19SH_IESN=$(vdf19sh_chunk IndustryKeywordsEs)
[ -n "$VDF19SH_ATSN" ] && curl -s -m 60 -A "$UA" "$SITE/assets/$VDF19SH_ATSN" > /tmp/vd_f19sh_ats.js
[ -n "$VDF19SH_GUIDEN" ] && curl -s -m 60 -A "$UA" "$SITE/assets/$VDF19SH_GUIDEN" > /tmp/vd_f19sh_guide.js
[ -n "$VDF19SH_IESN" ] && curl -s -m 60 -A "$UA" "$SITE/assets/$VDF19SH_IESN" > /tmp/vd_f19sh_ies.js

# old: the chunk still redirects a made-up slug; new: it imports the NotFound
# chunk and redirects nowhere; neither: the code moved; unread: no chunk.
vdf19sh_shape() {
  local f=$1 to=$2 redir=no nf=no
  if [ ! -s "$f" ] || grep -aqi '<html' "$f"; then echo unread; return; fi
  grep -aqF "{to:\"$to\",replace:!0}" "$f" && redir=yes
  grep -aqE 'import [A-Za-z_$][A-Za-z0-9_$]* ?from ?"\./NotFound-[A-Za-z0-9_-]+\.js"' "$f" && nf=yes
  if [ "$redir" = yes ]; then echo old
  elif [ "$nf" = yes ]; then echo new
  else echo neither
  fi
}
VDF19SH_ATS=$(vdf19sh_shape /tmp/vd_f19sh_ats.js "/")
VDF19SH_GUIDE=$(vdf19sh_shape /tmp/vd_f19sh_guide.js "/guides")
VDF19SH_IES=$(vdf19sh_shape /tmp/vd_f19sh_ies.js "/industries")
VDF19SH_SHAPES="AtsVendorGuide $VDF19SH_ATS ($VDF19SH_ATSN), GuideArticle $VDF19SH_GUIDE ($VDF19SH_GUIDEN), IndustryKeywordsEs $VDF19SH_IES ($VDF19SH_IESN)"

# The router's future prop, as esbuild prints it, with any other flag beside it.
VDF19SH_FLAG=no
[ -s /tmp/vd_f19sh_entry.js ] && grep -aqE 'future:\{[^{}]*v7_startTransition:!0' /tmp/vd_f19sh_entry.js && VDF19SH_FLAG=yes

if [ -z "$VDF19SH_MAIN" ] || [ ! -s /tmp/vd_f19sh_entry.js ]; then
  echo "FAIL  L0 the homepage names no readable /assets/index-*.js entry: the published app cannot be read"
elif [ "$VDF19SH_ATS" = unread ] || [ "$VDF19SH_GUIDE" = unread ] || [ "$VDF19SH_IES" = unread ]; then
  echo "FAIL  L0 the entry $VDF19SH_MAIN does not name a readable chunk for each of the three pages ($VDF19SH_SHAPES): the bundle layout moved, so the lane cannot be judged"
else
  echo "PASS  L0 the entry $VDF19SH_MAIN and the three page chunks are read ($VDF19SH_ATSN, $VDF19SH_GUIDEN, $VDF19SH_IESN)"

  VDF19SH_STAGE=mixed
  if [ "$VDF19SH_ATS" = old ] && [ "$VDF19SH_GUIDE" = old ] && [ "$VDF19SH_IES" = old ]; then VDF19SH_STAGE=old; fi
  if [ "$VDF19SH_ATS" = new ] && [ "$VDF19SH_GUIDE" = new ] && [ "$VDF19SH_IES" = new ]; then VDF19SH_STAGE=published; fi

  if [ "$VDF19SH_STAGE" = published ]; then
    echo "PASS  L1 the lane is published: each of the three pages imports the NotFound chunk and redirects a made-up slug nowhere ($VDF19SH_SHAPES)"
    if [ "$VDF19SH_FLAG" = yes ]; then
      echo "PASS  SH-01 the entry ($VDF19SH_MAIN) passes the router future:{v7_startTransition:!0}: a navigation is a React transition, so a click to a page whose chunk is still loading keeps the current page on screen"
    else
      echo "FAIL  SH-01 the lane's pages are published but the entry ($VDF19SH_MAIN) passes the router no future object with v7_startTransition:!0: the first click to a page not yet loaded still blanks the screen, header included, until its chunk arrives"
    fi
    echo "INFO  SH-05 the three page chunks answer a made-up slug with the NotFound page, not a redirect ($VDF19SH_SHAPES); the page itself is rendered by script, which this GET cannot run, and is judged by an-unknown-vendor-guide-or-industry-address-shows-not-found"
  elif [ "$VDF19SH_STAGE" = old ]; then
    echo "INFO  L1 not yet published: each of the three pages still redirects a made-up slug ($VDF19SH_SHAPES)"
    if [ "$VDF19SH_FLAG" = yes ]; then
      echo "INFO  SH-01 not yet published; the entry ($VDF19SH_MAIN) already passes the router future:{v7_startTransition:!0}"
    else
      echo "INFO  SH-01 not yet published; the entry ($VDF19SH_MAIN) passes the router no future object with v7_startTransition:!0, so the first click to a page not yet loaded blanks the screen today"
    fi
    echo "INFO  SH-05 not yet published: /ats/<made-up> goes to /, /guides/<made-up> to /guides and /es/industrias/<made-up> to /industries today; judged after the publish by an-unknown-vendor-guide-or-industry-address-shows-not-found"
  else
    echo "FAIL  L1 the three page chunks disagree, or one is neither the old redirect nor the NotFound import ($VDF19SH_SHAPES): one build cannot publish some of them and not the others, so the bundle moved under the section"
  fi
fi

echo "INFO  X1 the behaviour is proved in the suite: a-click-to-a-page-not-yet-loaded-keeps-the-current-page-on-screen (with the next page's chunk held back, the page, its header and its footer stay shown) and an-unknown-vendor-guide-or-industry-address-shows-not-found (each made-up address stays put and renders the noindex not-found page; the Spanish one leaves <html lang> on the reader's language)"
