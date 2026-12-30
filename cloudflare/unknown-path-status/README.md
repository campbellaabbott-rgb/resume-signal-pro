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
4. Run the live check in `~/.config/resumebooster/get-found-1230/round2.md`.

To undo: remove the route (step 3). The site goes back to what it serves today.

The worker never reads the user agent: a crawler and a person get the same
document and status. Any error passes the host's own answer through.
