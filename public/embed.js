/*
 * Resume Booster job board widget. https://resumebooster.work/job-board-widget
 *
 * Paste a board where it should appear, and this script once per page:
 *
 *   <div class="resumebooster-jobs" data-field="healthcare" data-location="Austin, TX"></div>
 *   <script src="https://resumebooster.work/embed.js" async referrerpolicy="no-referrer"></script>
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
 * same jobs) is what a reader without scripts sees, and what every reader sees
 * until the board has drawn itself: the frame stays hidden until its first
 * height message, then takes the link's place. The link is hidden then, not
 * removed (hidden attribute: not read aloud), so a copied board still carries
 * it. A frame that has not spoken in 12 seconds (slow, blocked, offline, a
 * strict policy) leaves the link in view and stays in place, hidden and flat:
 * a slow one that speaks later still takes the link's place, and a blocked
 * one never shows. A frame that fails to load at all (its error event) is
 * taken away, and the link stays.
 * A browser too old for the board (no module scripts) keeps the link. A div added to the page
 * later (a page builder, a tab that renders on click), a div that gains the
 * class later, and a copy of a mounted div (a page builder's clone) become
 * boards too. A board taken off the page is forgotten.
 *
 * Version 2 (2026-12-31, get-found round 26). Code copied from the builder now
 * ends with a credit line on the host's own page, outside the div:
 *   <p class="resumebooster-credit" data-rb-credit="">Jobs from <a href="https://resumebooster.work/jobs?utm_source=widget&amp;utm_medium=widget&amp;utm_campaign=credit" rel="nofollow">Resume Booster</a></p>
 * This script never hides it: an element marked data-rb-credit (or with that
 * class) inside a div stays in view when the board takes the link's place.
 * Every board pasted before version 2 works as it did. Two small things are
 * added to every board, old or new, because the board's own links live in the
 * frame and the div's links are ours: a link hidden behind a drawn board is
 * marked nofollow (a hidden link asks for no ranking credit), and on a quiet
 * board (a list, or a source tag) the div's links send no referrer.
 *
 * Version 3 (2026-12-31, get-found round 28). The copied credit's link carries
 * a campaign tag, so a click on it is counted apart from the board's links:
 *   https://resumebooster.work/jobs?utm_source=widget&utm_medium=widget&utm_campaign=credit
 * (a second-chance board's: /jobs/second-chance?utm_source=partner-sc&...).
 * A credit copied before version 3 links the bare address; this script adds
 * the credit tags to it (utm_source "widget" for /jobs, "partner-sc" for the
 * second-chance hub: a board's own data-source tag is not carried back onto an
 * old credit), and only to a credit link whose address is exactly
 * https://resumebooster.work/jobs or https://resumebooster.work/jobs/second-chance.
 * A credit the site owner pointed elsewhere, or gave its own query, is left
 * as written. The tag never names the page: the source is "widget" or the
 * second-chance list's own tag, never the hostname.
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
  // The board is a module-script app: a browser that cannot run one would show a blank frame. It keeps the link.
  try { if (!("noModule" in document.createElement("script"))) return; } catch (e) { return; }
  /** The tallest a frame may grow: a list board pages to 100 rows, about 11,500 px on a phone. */
  var MAX_HEIGHT = 20000;
  /** How long a frame has to draw itself before the board is marked slow (the link stays; the frame may still speak). */
  var FIRST_WORD_MS = 12000;

  // No prototype: an id from a message or an attribute ("__proto__") can only name a frame we made.
  var frames = Object.create(null);
  var seq = 0;

  /** Adds one token to a link's rel, keeping what is there. */
  function addRel(a, token) {
    try {
      var rel = String(a.getAttribute("rel") || "").toLowerCase().split(/\s+/);
      for (var i = 0; i < rel.length; i++) if (rel[i] === token) return;
      a.setAttribute("rel", (a.getAttribute("rel") ? a.getAttribute("rel") + " " : "") + token);
    } catch (e) { /* leave it */ }
  }
  /** The element and the links in it. */
  function linksIn(el) {
    var out = [];
    if (el.tagName === "A") out.push(el);
    var inner = el.getElementsByTagName ? el.getElementsByTagName("a") : [];
    for (var i = 0; i < inner.length; i++) out.push(inner[i]);
    return out;
  }
  /** The credit line: never hidden by this script. */
  function isCredit(el) {
    return el.nodeType === 1 && (el.hasAttribute("data-rb-credit") || (el.classList && el.classList.contains("resumebooster-credit")));
  }

  // Set once a quiet board mounts: from then on every credit on the page, including one drawn later, sends no referrer.
  var anyQuiet = false;
  function quietCredits() {
    if (!anyQuiet || !document.querySelectorAll) return;
    var cr = document.querySelectorAll(".resumebooster-credit, [data-rb-credit]");
    for (var ci = 0; ci < cr.length; ci++) { var cl = linksIn(cr[ci]); for (var cj = 0; cj < cl.length; cj++) addRel(cl[cj], "noreferrer"); }
  }

  // A credit copied before version 3 links one of these addresses bare: it gets the tags the builder now copies.
  var CREDIT_TAGS = "utm_medium=widget&utm_campaign=credit";
  var UNTAGGED = { "/jobs": "widget", "/jobs/second-chance": "partner-sc" };
  function tagCredits() {
    if (!document.querySelectorAll) return;
    var cr = document.querySelectorAll(".resumebooster-credit, [data-rb-credit]");
    for (var ci = 0; ci < cr.length; ci++) {
      var cl = linksIn(cr[ci]);
      for (var cj = 0; cj < cl.length; cj++) {
        try {
          var href = String(cl[cj].getAttribute("href") || "");
          var bases = ["https://resumebooster.work", ORIGIN];
          for (var b = 0; b < bases.length; b++) {
            var path = href.indexOf(bases[b]) === 0 ? href.slice(bases[b].length) : null;
            if (path !== null && Object.prototype.hasOwnProperty.call(UNTAGGED, path)) {
              cl[cj].setAttribute("href", bases[b] + path + "?utm_source=" + UNTAGGED[path] + "&" + CREDIT_TAGS);
              break;
            }
          }
        } catch (e) { /* leave it */ }
      }
    }
  }

  /** Whether a mutation batch added a credit (or something holding one): only then is the page looked at again. */
  function creditAdded(records) {
    for (var i = 0; i < records.length; i++) {
      var nodes = records[i].addedNodes || [];
      for (var j = 0; j < nodes.length; j++) {
        var n = nodes[j];
        if (n.nodeType !== 1) continue;
        if (isCredit(n) || (n.querySelector && n.querySelector(".resumebooster-credit, [data-rb-credit]"))) return true;
        // A link put into a credit that was already there (a page builder filling it in later).
        if (n.closest && n.closest(".resumebooster-credit, [data-rb-credit]")) return true;
      }
    }
    return false;
  }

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
      if (ATTRS[i] === "theme") continue;
      var v = div.getAttribute("data-" + ATTRS[i]);
      // An empty data-list still travels: the board must know a list was asked for, so it shows none.
      if (v !== null && (v !== "" || ATTRS[i] === "list")) qs.push(encodeURIComponent(ATTRS[i]) + "=" + encodeURIComponent(v.slice(0, 80)));
    }
    // A board on a named list (even an empty one), or with its own source tag, never names the page it sits on.
    var listed = div.hasAttribute("data-list");
    var quiet = listed || !!div.getAttribute("data-source");
    var h = quiet ? "" : host();
    // A quiet board's own links (the fallback, a credit moved inside) send no referrer either.
    // So does every credit line on the page (it sits outside the div): a board made quiet by hand after copying
    // a general board's code would otherwise keep a credit that names the page when clicked.
    if (quiet) {
      var ql = div.getElementsByTagName("a");
      for (var qi = 0; qi < ql.length; qi++) addRel(ql[qi], "noreferrer");
      anyQuiet = true;
      quietCredits();
    }
    // The theme is always said, so the frame's first paint is already in it (the site's own default is dark).
    qs.push("theme=" + (String(div.getAttribute("data-theme") || "").toLowerCase() === "dark" ? "dark" : "light"));
    if (h) qs.push("host=" + encodeURIComponent(h));
    qs.push("wid=" + id);
    var f = document.createElement("iframe");
    f.src = ORIGIN + "/embed/jobs?" + qs.join("&");
    var named = String(div.getAttribute("data-list") || "").replace(/^\s+|\s+$/g, "").toLowerCase() === "scbc";
    f.title = div.getAttribute("data-title") || (named ? "Second Chance Business Coalition employers' jobs" : "Jobs");
    f.loading = "lazy";
    if (quiet) f.setAttribute("referrerpolicy", "no-referrer");
    f.setAttribute("scrolling", "no");
    // Hidden and flat until it has drawn itself: the div's own link stays in view meanwhile.
    f.style.cssText = "display:block;width:100%;min-width:260px;height:0;border:0;overflow:hidden;background:transparent;color-scheme:normal;visibility:hidden";
    frames[id] = f;
    // A frame from an earlier mount of this div (a clone's copy of it) goes; the link stays until the new one speaks.
    var old = div.getElementsByTagName("iframe");
    for (var o = old.length - 1; o >= 0; o--) if (old[o].parentNode === div) div.removeChild(old[o]);
    // A copy of a board that had shown carries its link hidden: it is in view again until this frame speaks.
    div.removeAttribute("data-rb-slow");
    for (var c = div.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 1 && c.hasAttribute("data-rb-fallback")) { c.removeAttribute("hidden"); c.style.display = ""; c.removeAttribute("data-rb-fallback"); }
    }
    div.appendChild(f);
    wait(div, f, id);
  }

  function unobserve(f) {
    if (f.__rbIo) { f.__rbIo.disconnect(); f.__rbIo = null; }
  }

  // The 12 seconds start once the board is near the screen (a lazy frame further down has not begun to load).
  // At 12 s nothing is taken away: the link is still in view and the hidden frame keeps listening, so a slow
  // board that speaks later still takes the link's place. The div is marked slow, for the page's own styles.
  function wait(div, f, id) {
    var start = function () {
      unobserve(f);
      if (f.__rbTimer || f.__rbShown) return;
      f.__rbTimer = setTimeout(function () {
        f.__rbTimer = null;
        unobserve(f);
        if (f.__rbShown) return;
        if (div.getAttribute("data-rb-mounted") === id) div.setAttribute("data-rb-slow", "");
      }, FIRST_WORD_MS);
    };
    // A frame that could not load at all (its error event): taken away, the link stays, a later scan may retry.
    f.addEventListener("error", function () {
      if (f.__rbShown) return;
      if (f.__rbTimer) { clearTimeout(f.__rbTimer); f.__rbTimer = null; }
      unobserve(f);
      if (frames[id] === f) delete frames[id];
      if (f.parentNode) f.parentNode.removeChild(f);
      if (div.getAttribute("data-rb-mounted") === id) div.setAttribute("data-rb-mounted", "failed");
    });
    if (typeof IntersectionObserver === "undefined") { start(); return; }
    var io = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) if (entries[i].isIntersecting) { start(); return; }
    }, { rootMargin: "200px" });
    f.__rbIo = io;
    io.observe(div);
  }

  // The first height message: the frame has drawn itself, so it takes the link's place. The link is hidden,
  // not removed (the hidden attribute: out of view and not read aloud), so a copy of the board still carries it.
  function show(f) {
    if (f.__rbShown) return;
    f.__rbShown = true;
    if (f.__rbTimer) { clearTimeout(f.__rbTimer); f.__rbTimer = null; }
    unobserve(f);
    var div = f.parentNode;
    if (div) {
      div.removeAttribute("data-rb-slow");
      for (var c = div.firstChild; c; c = c.nextSibling) {
        if (c === f || isCredit(c)) continue;
        if (c.nodeType === 1) {
          c.setAttribute("hidden", ""); c.style.display = "none"; c.setAttribute("data-rb-fallback", "");
          // Out of view now: a link here asks for no ranking credit.
          var hl = linksIn(c);
          for (var li = 0; li < hl.length; li++) addRel(hl[li], "nofollow");
        }
        else if (c.nodeType === 3 && /\S/.test(c.nodeValue || "")) {
          // Bare text (no element to hide) goes into one, hidden the same way.
          var span = document.createElement("span");
          span.setAttribute("hidden", ""); span.style.display = "none"; span.setAttribute("data-rb-fallback", "");
          div.insertBefore(span, c); span.appendChild(c); c = span;
        }
      }
    }
    f.style.visibility = "visible";
  }

  function scan() {
    var list = document.getElementsByClassName(CLASS);
    for (var i = 0; i < list.length; i++) mount(list[i]);
    quietCredits();
    tagCredits();
  }

  w.addEventListener("message", function (e) {
    if (e.origin !== ORIGIN) return;
    var d = e.data;
    if (!d || d.type !== MESSAGE || typeof d.height !== "number") return;
    var f = frames[d.id];
    if (!f || f.nodeType !== 1) return;
    if (!document.documentElement.contains(f)) { delete frames[d.id]; return; }
    if (f.contentWindow !== e.source) return;
    f.style.height = Math.max(80, Math.min(MAX_HEIGHT, Math.ceil(d.height))) + "px";
    show(f);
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
    quietCredits();
    if (creditAdded(records)) tagCredits();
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
