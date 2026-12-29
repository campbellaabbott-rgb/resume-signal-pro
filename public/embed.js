/*
 * Resume Booster job board widget. https://resumebooster.work/job-board-widget
 *
 * Paste a board where it should appear, and this script once per page:
 *
 *   <div class="resumebooster-jobs" data-field="healthcare" data-location="Austin, TX"></div>
 *   <script src="https://resumebooster.work/embed.js" async></script>
 *
 * Each div becomes its own board, so a page can carry a general board and one
 * per specialty. Settings (all optional): data-field (a board field such as
 * engineering, healthcare, sales), data-q (role words), data-location,
 * data-remote="1", data-limit (3-25), data-theme="dark", data-title, data-lang,
 * data-list (a named employer list we hold, e.g. "scbc": the Second Chance
 * Business Coalition's members) and data-source (a short a-z, 0-9, dash tag
 * for the links' utm_source). With either set, the board is never told the
 * page's hostname and the frame sends no referrer.
 * The board sizes itself to its rows; the div's own content (a link to the
 * same jobs) is what a reader without scripts sees. A div added to the page
 * later (a page builder, a tab that renders on click) becomes a board too.
 */
(function () {
  "use strict";
  // The origin this script was served from (resumebooster.work, or a preview of it), so the boards and their
  // height messages come from the same place as the script.
  var ORIGIN = "https://resumebooster.work";
  try {
    var me = document.currentScript && document.currentScript.src;
    if (me) ORIGIN = new URL(me).origin;
  } catch (e) { /* keep the default */ }
  var CLASS = "resumebooster-jobs";
  var MESSAGE = "resumebooster-jobs:height";
  var ATTRS = ["field", "q", "location", "remote", "limit", "theme", "title", "lang", "list", "source"];
  var w = window;
  if (w.__resumeboosterJobs) { w.__resumeboosterJobs.scan(); return; }

  var frames = {};
  var seq = 0;

  function host() {
    try { return String(w.location.hostname || "").toLowerCase().slice(0, 253); } catch (e) { return ""; }
  }

  function mount(div) {
    if (div.getAttribute("data-rb-mounted")) return;
    div.setAttribute("data-rb-mounted", "1");
    var id = "rbj-" + (++seq) + "-" + Math.random().toString(36).slice(2, 8);
    var qs = [];
    for (var i = 0; i < ATTRS.length; i++) {
      var v = div.getAttribute("data-" + ATTRS[i]);
      if (v !== null && v !== "") qs.push(encodeURIComponent(ATTRS[i]) + "=" + encodeURIComponent(v.slice(0, 80)));
    }
    // A board on a named list, or with its own source tag, never names the page it sits on.
    var quiet = !!(div.getAttribute("data-list") || div.getAttribute("data-source"));
    var h = quiet ? "" : host();
    if (h) qs.push("host=" + encodeURIComponent(h));
    qs.push("wid=" + id);
    var f = document.createElement("iframe");
    f.src = ORIGIN + "/embed/jobs?" + qs.join("&");
    f.title = div.getAttribute("data-title") || "Jobs";
    f.loading = "lazy";
    if (quiet) f.setAttribute("referrerpolicy", "no-referrer");
    f.setAttribute("scrolling", "no");
    f.style.cssText = "display:block;width:100%;min-width:260px;height:360px;border:0;overflow:hidden;background:transparent;color-scheme:normal";
    frames[id] = f;
    while (div.firstChild) div.removeChild(div.firstChild);
    div.appendChild(f);
  }

  function scan() {
    var list = document.getElementsByClassName(CLASS);
    for (var i = 0; i < list.length; i++) mount(list[i]);
  }

  w.addEventListener("message", function (e) {
    if (e.origin !== ORIGIN) return;
    var d = e.data;
    if (!d || d.type !== MESSAGE || typeof d.height !== "number") return;
    var f = frames[d.id];
    if (!f || f.contentWindow !== e.source) return;
    f.style.height = Math.max(80, Math.min(4000, Math.ceil(d.height))) + "px";
  });

  // Divs added after load: look only at what was added, never the whole page again.
  function added(records) {
    for (var i = 0; i < records.length; i++) {
      var nodes = records[i].addedNodes;
      for (var j = 0; j < nodes.length; j++) {
        var n = nodes[j];
        if (n.nodeType !== 1) continue;
        if (n.classList && n.classList.contains(CLASS)) mount(n);
        else if (n.getElementsByClassName && n.firstElementChild) {
          var inner = n.getElementsByClassName(CLASS);
          for (var k = 0; k < inner.length; k++) mount(inner[k]);
        }
      }
    }
  }
  var watcher = null;
  function watch() {
    if (watcher || typeof MutationObserver === "undefined" || !document.documentElement) return;
    watcher = new MutationObserver(added);
    watcher.observe(document.documentElement, { childList: true, subtree: true });
  }

  w.__resumeboosterJobs = {
    scan: scan,
    stop: function () { if (watcher) { watcher.disconnect(); watcher = null; } },
  };
  function start() { scan(); watch(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
