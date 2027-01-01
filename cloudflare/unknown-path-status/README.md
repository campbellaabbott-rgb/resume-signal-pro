# Unknown addresses answer 404 (owner step)

`worker.mjs` makes an address we have no page for answer **404**, and makes
every address but `/` that the host answers with the homepage file say
`noindex, follow` with no canonical, in the served bytes. Without it, a
reader that runs no script (AI answer engines, most non-Google crawlers,
Google's first pass) reads `/remote-jobs`, `/jobs/city/new-york` or a
mistyped link as an indexable copy of the homepage (get-found round 2,
FALLBACK-1 / SOFT404-1).

Nothing in the build can do this: the host serves `dist/index.html` both for
`/` and for every path with no file of its own, so the same bytes must say
`index` at `/` and `noindex` everywhere else.

## Deploy (Cloudflare dashboard, the resumebooster.work zone)

1. Workers & Pages -> Create -> Worker -> name it `rb-unknown-path-status`.
2. Edit code: paste the whole of `worker.mjs`, Deploy.
3. The worker -> Settings -> Domains & Routes -> Add route:
   `resumebooster.work/*`, zone resumebooster.work. Failure mode: **Fail open**.
   The resumebooster.work DNS record must be proxied (orange cloud) in this
   zone, as it is for the /jobs challenge rule; otherwise the route never runs.
4. Check it runs: `curl -sI https://resumebooster.work/remote-jobs` must show
   `HTTP/2 404` and `x-rb-fallback: unknown-path`.
5. Run the live check in `~/.config/resumebooster/get-found-1230/round2.md`.

To undo: remove the route (step 3). The site goes back to what it serves today.

The worker never reads the user agent: a crawler and a person get the same
document and status. An error while reading or rewriting passes the host's
own answer through. "Fail open" covers the free plan's daily request limit:
past it, requests skip the worker and the site serves what it does today.
To keep assets off the worker's count, add a second route
`resumebooster.work/assets/*` with Worker set to None.

## Dotted addresses without their slash (SEO + GEO round 51)

A company board whose token is a host name has its page at
`/jobs/company/careers.akima.com/`. Without the slash the host reads the last
segment as a file name and answers a 9-byte `text/plain` 404, and Bingbot
still asks for those forms (11-16 a day, 2026-12-25..31). When the origin
answers 404 at a routed address whose dotted last segment has no trailing
slash, the worker now answers `301` to the slash form, query kept, header
`x-rb-fallback: dotted-slash`. Redeploy `worker.mjs` after this merges, then
check: `curl -sI https://resumebooster.work/jobs/company/careers.akima.com`
must show `HTTP/2 301` and `location: https://resumebooster.work/jobs/company/careers.akima.com/`.
