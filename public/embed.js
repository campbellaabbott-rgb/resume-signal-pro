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
 * A data-list that is there but empty names no list we hold: that board shows
 * no jobs (it never widens to every employer) and is quiet too.
 * The board sizes itself to its rows; the div's own content (a link to the
 * same jobs) is what a reader without scripts sees. A div added to the page
 * later (a page builder, a tab that renders on click), a div that gains the
 * class later, and a copy of a mounted div (a page builder's clone) become
 * boards too. A board taken off the page is forgotten.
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

  // No prototype: an id from a message or an attribute ("__proto__") can only name a frame we made.
  var frames = Object.create(null);
  var seq = 0;

  function host() {
    try { return String(w.location.hostname || "").toLowerCase().slice(0, 253); } catch (e) { return ""; }
  }

  function mount(div) {
    // Mounted already: its own frame is still its child. A copy of a mounted div carries the mark but not
    // the frame we made (a clone's iframe is a new one, or none), so it is mounted again.
    var was = frames[div.getAttribute("data-rb-mounted") || ""];
    if (was && was.parentNode === div) return;
    var id = "rbj-" + (++seq) + "-" + Math.random().toString(36).slice(2, 8);
    div.setAttribute("data-rb-mounted", id);
    var qs = [];
    for (var i = 0; i < ATTRS.length; i++) {
      var v = div.getAttribute("data-" + ATTRS[i]);
      // An empty data-list still travels: the board must know a list was asked for, so it shows none.
      if (v !== null && (v !== "" || ATTRS[i] === "list")) qs.push(encodeURIComponent(ATTRS[i]) + "=" + encodeURIComponent(v.slice(0, 80)));
    }
    // A board on a named list (even an empty one), or with its own source tag, never names the page it sits on.
    var listed = div.hasAttribute("data-list");
    var quiet = listed || !!div.getAttribute("data-source");
    var h = quiet ? "" : host();
    if (h) qs.push("host=" + encodeURIComponent(h));
    qs.push("wid=" + id);
    var f = document.createElement("iframe");
    f.src = ORIGIN + "/embed/jobs?" + qs.join("&");
    var named = String(div.getAttribute("data-list") || "").replace(/^\s+|\s+$/g, "").toLowerCase() === "scbc";
    f.title = div.getAttribute("data-title") || (named ? "Second Chance Business Coalition employers' jobs" : "Jobs");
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
    if (!f || f.nodeType !== 1) return;
    if (!document.documentElement.contains(f)) { delete frames[d.id]; return; }
    if (f.contentWindow !== e.source) return;
    f.style.height = Math.max(80, Math.min(4000, Math.ceil(d.height))) + "px";
  });

  // Frames no longer on the page are forgotten.
  function prune() {
    for (var id in frames) {
      if (!document.documentElement.contains(frames[id])) delete frames[id];
    }
  }

  // Divs added after load, or given the class later: look only at what changed, never the whole page again.
  function added(records) {
    var removed = false;
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      if (r.type === "attributes") {
        if (r.target.classList && r.target.classList.contains(CLASS)) mount(r.target);
        continue;
      }
      if (r.removedNodes && r.removedNodes.length) removed = true;
      var nodes = r.addedNodes;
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
    if (removed) prune();
  }
  var watcher = null;
  function watch() {
    if (watcher || typeof MutationObserver === "undefined" || !document.documentElement) return;
    watcher = new MutationObserver(added);
    watcher.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  }

  w.__resumeboosterJobs = {
    scan: scan,
    // For tests and debugging: how many boards it is sizing now.
    count: function () { var n = 0; for (var id in frames) n++; return n; },
    stop: function () { if (watcher) { watcher.disconnect(); watcher = null; } },
  };
  function start() { scan(); watch(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
