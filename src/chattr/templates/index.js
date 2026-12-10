/* The box's index: a category at a time, sorting people into categories and their subcategories,
   naming the people nobody named and removing people from the box. Without this script every section shows, one after
   another. Changes need Caixa (it saves them in the box); opened any other way the page says so
   and only browses. */
(function () {
  document.documentElement.className += " js";
  // opened in Caixa, which serves the box under /box/
  // opened in Caixa, which serves the box under /box/ (and marks a box it opened read-only: then the
  // page offers no tool that changes the box, as when opened from disk)
  var READ_ONLY = /(?:^|;\s*)caixa-mode=read-only(?:;|$)/.test(document.cookie);
  var CAIXA = /^https?:$/.test(location.protocol) && !READ_ONLY &&
    (location.pathname === "/box/" || location.pathname === "/box/index.html");
  var LABELS = { dashboard: "Dashboard", all: "All people", family: "Family", friends: "Friends", business: "Business",
    acquaintance: "Acquaintances", unrecognized: "Unrecognized", unassigned: "Unassigned",
    groups: "Group Texts", mail: "Mail", names: "Names to match" };
  var ASSIGNED = { family: 1, friends: 1, business: 1, acquaintance: 1 };
  var CHOOSING = { unassigned: 1, unrecognized: 1 };  // the views where people are selected
  var unassignedOnly = false;  // All, narrowed to the identities not sorted yet: there too people are selected
  var NEEDS_CAIXA = READ_ONLY ? "This box is open read-only." : "Changing the box works when it is opened in Caixa.";
  // The script brings the styles for what it adds, so a page drawn by an earlier version (Caixa
  // serves every page with the current script) looks right too.
  var STYLE = [
    "[hidden]{display:none !important}",
    ".cell{position:relative;display:flex;flex-direction:column}",
    ".cell .tile{flex:1}",
    ".cell .tool{position:absolute;top:.3rem;right:.4rem;z-index:3;width:1.6rem;height:1.6rem;padding:0;border-radius:50%;border:1px solid var(--line);background:var(--card);color:var(--fg);font:inherit;font-size:.9rem;line-height:1;cursor:pointer;display:grid;place-items:center;box-shadow:0 1px 3px var(--shadow);opacity:0;pointer-events:none;transition:opacity .12s}",
    ".cell:hover .tool,.cell:focus-within .tool{opacity:1;pointer-events:auto}",
    ".cell .tool:hover,.cell .tool:focus-visible{background:var(--accent);color:var(--on-accent);border-color:var(--accent)}",
    ".cell .tool.unassign:hover,.cell .tool.unassign:focus-visible{background:#bf616a;border-color:#bf616a;color:#eceff4}",
    ".tile.selected::after{right:auto !important;left:.6rem}",
    ".cell .naming{position:relative;display:flex;gap:.3rem;align-items:center;margin:.35rem .35rem 0;visibility:hidden}",
    ".cell:hover .naming,.cell:focus-within .naming,.cell .naming.filled{visibility:visible}",
    ".cell .naming input{flex:1;min-width:0;font:inherit;font-size:.8rem;padding:.3rem .5rem;border:1px solid var(--line);border-radius:.45rem;background:var(--card);color:var(--fg)}",
    ".cell .naming input:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 30%,transparent)}",
    ".cell .naming .apply{font:inherit;font-size:.78rem;padding:.3rem .6rem;border-radius:.45rem;border:1px solid var(--accent);background:var(--accent);color:var(--on-accent);cursor:pointer}",
    ".cell .naming .suggest{position:absolute;left:0;right:0;top:calc(100% + .2rem);z-index:6;margin:0;padding:.25rem;list-style:none;background:var(--card);border:1px solid var(--line);border-radius:.5rem;box-shadow:0 6px 18px var(--shadow);text-align:left;max-height:14rem;overflow-y:auto}",
    ".cell .naming .suggest li{padding:.3rem .5rem;border-radius:.35rem;font-size:.8rem;cursor:pointer;overflow-wrap:anywhere}",
    ".cell .naming .suggest li[aria-selected=true],.cell .naming .suggest li:hover{background:var(--accent);color:var(--on-accent)}",
    ".cell .naming .suggest li small{display:block;opacity:.75;font-size:.7rem}",
    ".app[data-view=unrecognized] .tile .tip{top:auto;bottom:calc(100% - .3rem)}",
    ".cell:focus-within .tile .tip{display:none !important}",
    "dialog.confirm{border:1px solid var(--line);border-radius:.8rem;background:var(--card);color:var(--fg);padding:1.2rem 1.4rem;max-width:26rem;box-shadow:0 10px 30px var(--shadow)}",
    "dialog.confirm::backdrop{background:rgba(46,52,64,.45)}",
    "dialog.confirm h2{font-size:1.05rem;margin:0 0 .5rem}dialog.confirm p{font-size:.9rem;color:var(--muted);margin:0 0 1rem}",
    "dialog.confirm .buttons{display:flex;justify-content:flex-end;gap:.5rem}",
    "dialog.confirm button{font:inherit;font-size:.88rem;padding:.35rem .9rem;border-radius:.5rem;border:1px solid var(--line);background:var(--panel);color:var(--fg);cursor:pointer}",
    "dialog.confirm button.danger{background:#bf616a;border-color:#bf616a;color:#eceff4}",
    ".workbar{position:sticky;top:0;z-index:40;background:#ebcb8b;color:#2e3440;padding:.55rem 1.2rem .7rem;box-shadow:0 2px 10px rgba(46,52,64,.3);font-size:.92rem}",
    ".workbar .what{display:flex;flex-wrap:wrap;gap:.2rem .8rem;align-items:baseline}",
    ".workbar strong{font-size:1rem}.workbar .paused{margin-left:auto;font-weight:600}",
    ".workbar .track{height:.4rem;margin-top:.4rem;border-radius:.2rem;background:rgba(46,52,64,.18);overflow:hidden}",
    ".workbar .fill{height:100%;width:0;background:#2e3440;border-radius:.2rem;transition:width .3s}",
    ".workbar .fill.unknown{width:30% !important;animation:workbar 1.4s ease-in-out infinite}",
    "@keyframes workbar{0%{margin-left:-30%}100%{margin-left:100%}}",
    ".workbar.nudge{animation:nudge .4s}@keyframes nudge{25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}",
    ".workbar.waiting{background:#88c0d0}.workbar .update{margin-left:auto;font:inherit;font-weight:600;padding:.3rem .9rem;border-radius:.5rem;border:1px solid #2e3440;background:#2e3440;color:#eceff4;cursor:pointer}",
    ".workbar.waiting .paused,.workbar.waiting .track,.workbar:not(.waiting) .update{display:none}",
    ".app.locked .tile{cursor:progress}.app.locked .tile .tool,.app.locked .naming,.app.locked .sidebar .add-sub,.app.locked .sidebar .remove-sub,.app.locked #actions button{opacity:.45}"
  ].join("\n");
  // --- Long lists: their rest arrives in pieces, and only the rows near the screen are on the page -----
  // A list the index holds in full is laid out as it always was. A longer one keeps its first screen
  // in the page (so it, and every link in it, works without this script); the rest is data beside
  // the page (`.data/<list>-<n>.js`, see datapieces.py): from disk each piece is a script tag
  // (browsers refuse to fetch local files), served each is fetched. Every row becomes an element
  // held in memory, so selecting, ranges, merging and naming work on the whole list, and a "wall"
  // attaches only the rows around the screen, with a spacer above and below for the rest.
  var Caixa = window.Caixa = window.Caixa || {};
  var SERVED = /^https?:$/.test(location.protocol), PREFIX = "Caixa.piece(", LIMIT = 400, MARGIN = 8;  // (LIMIT: the rows a list may hold on the page; the page says)
  var waiting = Caixa.waiting = Caixa.waiting || {};  // (shared with the find box's pieces)
  if (!Caixa.piece) Caixa.piece = function (data) {
    var resolve = waiting[data.key + "#" + data.n];
    if (resolve) { delete waiting[data.key + "#" + data.n]; resolve(data); }
  };
  function readPiece(text) {
    if (text.slice(0, PREFIX.length) !== PREFIX) throw new Error("not a piece");
    return JSON.parse(text.slice(PREFIX.length, text.lastIndexOf(")")));
  }
  function onePiece(key, href, n) {
    if (SERVED) {
      return fetch(href, { credentials: "same-origin", cache: "no-store" }).then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.text();
      }).then(readPiece);
    }
    return new Promise(function (resolve, reject) {
      waiting[key + "#" + n] = resolve;
      var script = document.createElement("script");
      script.src = href;
      script.onerror = function () { delete waiting[key + "#" + n]; reject(new Error("missing")); };
      document.head.appendChild(script);
    });
  }
  function missing(href) {
    var main = document.querySelector("main.content") || document.body;
    var note = main.querySelector(".piece-problem");
    if (!note) {
      note = document.createElement("p");
      note.className = "piece-problem"; note.setAttribute("role", "alert");
      note.textContent = "Part of this list could not be read:";
      main.insertBefore(note, main.firstChild);
    }
    note.textContent += " " + href.split("/").pop();
  }
  // The rows of a list, in the order of its pieces; a piece that cannot be read is named on the page
  // and the rest works.
  function loadRows(key, hrefs) {
    return Promise.all(hrefs.map(function (href, index) {
      return onePiece(key, href, index + 1).then(function (data) { return data.rows || []; },
        function () { missing(href); return []; });
    })).then(function (parts) { return [].concat.apply([], parts); });
  }
  function elementsOf(rows) {
    var holder = document.createElement("template");
    holder.innerHTML = rows.join("");
    var found = Array.prototype.slice.call(holder.content.children);
    found.forEach(function (el) { holder.content.removeChild(el); });  // (on no parent: wrapped and placed by the page)
    return found;
  }
  // Draws the rows near the screen of one list: `kind` is "grid" (tiles) or "list" (one row each).
  function makeWall(container, kind, drawn) {
    var items = [], mode = "", at = null, geo = { cols: 1, gap: 0, pitch: 0 };
    var above = document.createElement(kind === "list" ? "li" : "div"), below = above.cloneNode(false);
    above.className = below.className = "spacer";
    above.setAttribute("aria-hidden", "true"); below.setAttribute("aria-hidden", "true");
    function rows() { return Math.ceil(items.length / geo.cols); }
    function attached() {
      return Array.prototype.filter.call(container.children, function (c) { return c !== above && c !== below; });
    }
    function measure() {
      var found = attached();
      if (!found.length) return false;
      var style = getComputedStyle(container), cols = 1, gap = 0;
      if (kind === "grid") {
        cols = style.gridTemplateColumns.split(" ").filter(function (s) { return /px$/.test(s); }).length || 1;
        gap = parseFloat(style.rowGap) || 0;
      }
      var height = 0;
      for (var i = 0; i < Math.min(cols, found.length); i++) height = Math.max(height, found[i].getBoundingClientRect().height);
      if (!height) return false;
      geo = { cols: cols, gap: gap, pitch: height + gap };
      return true;
    }
    function spacer(el, rowCount) {
      el.style.height = Math.max(0, rowCount * geo.pitch - geo.gap) + "px";
      return el;
    }
    function fill(from, to, rowFrom, rowTo) {
      var overlap = at && at.cols === geo.cols && from < at.to && to > at.from;
      if (overlap) {  // the rows that stay are not touched (a name being typed keeps its place)
        for (var i = at.from; i < Math.min(at.to, from); i++) container.removeChild(items[i]);
        for (var j = Math.max(at.from, to); j < at.to; j++) container.removeChild(items[j]);
        var first = above.parentNode ? above.nextSibling : container.firstChild;
        var before = document.createDocumentFragment();
        for (var k = from; k < Math.min(at.from, to); k++) before.appendChild(items[k]);
        container.insertBefore(before, first);
        var after = document.createDocumentFragment();
        for (var m = Math.max(at.to, from); m < to; m++) after.appendChild(items[m]);
        container.insertBefore(after, below.parentNode ? below : null);
        if (above.parentNode) container.removeChild(above);
        if (below.parentNode) container.removeChild(below);
        if (rowFrom > 0) container.insertBefore(spacer(above, rowFrom), container.firstChild);
        if (rows() > rowTo) container.appendChild(spacer(below, rows() - rowTo));
      } else {
        container.textContent = "";
        if (rowFrom > 0) container.appendChild(spacer(above, rowFrom));
        var frag = document.createDocumentFragment();
        for (var n = from; n < to; n++) frag.appendChild(items[n]);
        container.appendChild(frag);
        if (rows() > rowTo) container.appendChild(spacer(below, rows() - rowTo));
      }
      at = { from: from, to: to, cols: geo.cols, rowFrom: rowFrom, rowTo: rowTo };
      if (drawn) drawn();
    }
    function draw(force) {
      if (!container.getClientRects().length) return;  // its view is not on screen: nothing to lay out
      if (items.length <= LIMIT) {
        if (force || mode !== "all") { fill(0, items.length, 0, rows()); }
        mode = "all";
        return;
      }
      if (mode !== "window" || !geo.pitch) {
        geo.cols = 1;
        fill(0, Math.min(items.length, 80), 0, Math.ceil(Math.min(items.length, 80)));
        if (!measure()) return;
        at = null; force = true;
      }
      mode = "window";
      var rect = container.getBoundingClientRect();
      var seeFrom = Math.floor(Math.max(0, -rect.top) / geo.pitch);
      var seeTo = Math.ceil(Math.max(0, window.innerHeight - rect.top) / geo.pitch);
      var total = rows();
      if (!force && at && at.cols === geo.cols && (at.rowFrom === 0 || seeFrom >= at.rowFrom + MARGIN / 2) &&
          (at.rowTo >= total || seeTo <= at.rowTo - MARGIN / 2)) return;
      var rowFrom = Math.max(0, seeFrom - MARGIN), rowTo = Math.min(total, seeTo + MARGIN);
      fill(rowFrom * geo.cols, Math.min(items.length, rowTo * geo.cols), rowFrom, rowTo);
    }
    return {
      // the rows to show, in order; the same rows again change nothing
      set: function (list) {
        var same = list.length === items.length && list.every(function (item, i) { return item === items[i]; });
        items = list;
        if (same && mode) { draw(false); return; }
        mode = ""; at = null; geo.pitch = 0;
        draw(true);
      },
      draw: draw,
      reset: function () { geo.pitch = 0; mode = ""; at = null; draw(true); },
      // bring a row on screen, then lay the window out around it
      reveal: function (item) {
        var index = items.indexOf(item);
        if (index < 0) return;
        if (!item.parentNode || item.parentNode !== container) {
          var line = Math.floor(index / geo.cols) * geo.pitch;
          window.scrollTo(0, window.pageYOffset + container.getBoundingClientRect().top + line);
          draw(true);
        }
        if (item.scrollIntoView) item.scrollIntoView({ block: "start" });
      },
      size: function () { return items.length; }
    };
  }
  function init() {
    var app = document.querySelector(".app");
    if (!app || app.getAttribute("data-ready")) return;
    app.setAttribute("data-ready", "1");
    LIMIT = Number(app.getAttribute("data-window")) || LIMIT;
    var style = document.createElement("style");
    // a box open read-only offers no sorting, naming or selecting, so the hints that say how say nothing
    style.textContent = STYLE + (READ_ONLY ? "\n.hint.sorting,.hint.naming,.hint.selecting{display:none !important}" : "");
    document.head.appendChild(style);
    var tiles = Array.prototype.slice.call(document.querySelectorAll("#people .tile"));
    var title = document.getElementById("view-title");
    var footer = { count: document.getElementById("count"), picked: document.getElementById("picked"),
      actions: document.getElementById("actions"), said: document.getElementById("said") };
    var view = "all", anchor = null;
    // Long lists: whether the rest is still on its way (counts then wait), and whether a list is
    // too long to hold on the page, so a wall lays out only the rows near the screen.
    var complete = true, bigPeople = false, bigGroups = false, bigMail = false;
    var peopleWall = null, groupsWall = null, mailWall = null;
    var groupAll = Array.prototype.slice.call(document.querySelectorAll("#groups .tile"));
    function cell(tile) { return tile.parentNode; }
    // How many items a tile stands for: its data-items, or (on a page drawn before it had one) the
    // number its counts line begins with, as in "1,234 items · 2019–2024".
    function items(tile) {
      var given = tile.getAttribute("data-items");
      if (given !== null) return Number(given) || 0;
      var meta = tile.querySelector(".meta");
      var found = meta && /^\s*([\d.,\s\u00a0\u202f]+?)\s*items?\b/.exec(meta.textContent);
      return found ? Number(found[1].replace(/\D/g, "")) || 0 : 0;
    }
    tiles.forEach(function (t, i) { t.setAttribute("data-order", String(i)); });
    // a tile renamed in place takes the place its new name has among the others
    function renumber(renamed) {
      var others = tiles.filter(function (t) { return t !== renamed; }).sort(function (a, b) {
        return Number(a.getAttribute("data-order")) - Number(b.getAttribute("data-order"));
      });
      var key = renamed.querySelector(".name").textContent.toLowerCase(), at = others.length;
      for (var i = 0; i < others.length; i++) {
        if (others[i].querySelector(".name").textContent.toLowerCase().localeCompare(key) > 0) { at = i; break; }
      }
      others.splice(at, 0, renamed);
      others.forEach(function (t, n) { t.setAttribute("data-order", String(n)); });
    }
    var sortBy = "";  // the sort chosen ("": each view's own: by name, Unrecognized busiest first)
    // Unrecognized is worked through busiest first: the most items on top. Everywhere else, the
    // page's own order (by name).
    function arrange(name) {
      var order = function (a, b) { return Number(a.getAttribute("data-order")) - Number(b.getAttribute("data-order")); };
      var busiest = function (a, b) { return items(b) - items(a) || order(a, b); };
      var latest = function (a, b) { return (b.getAttribute("data-last") || "").localeCompare(a.getAttribute("data-last") || "") || order(a, b); };
      var by = sortBy || (name === "unrecognized" ? "items" : "name");
      tiles.sort(by === "items" ? busiest : by === "latest" ? latest : order);
      if (bigPeople) return;  // (the wall lays out what is shown, in this order, when the view is updated)
      var gallery = document.getElementById("people");
      tiles.forEach(function (t) { gallery.appendChild(cell(t)); });
    }
    // --- Subcategories: views named sub-<id>, each holding its people and its own's -----------
    function subLink(id) { return document.querySelector('.sidebar a[data-sub="' + id + '"]'); }
    function subName(link) { return link ? link.firstChild.textContent.trim() : ""; }
    function isSub(name) { return /^sub-\d+$/.test(name) && subLink(name.slice(4)) !== null; }
    // The line under an identity says where it is sorted: "Business", "Business/Vendor", "Unassigned".
    function pathOf(t) {
      var category = t.getAttribute("data-category") || "", here = t.getAttribute("data-sub"), chain = [], guard = 0;
      while (category && here && guard++ < 4) {
        var link = subLink(here);
        if (!link) break;
        chain.unshift(subName(link));
        here = link.getAttribute("data-parent");
      }
      return [category ? (LABELS[category] || category) : "Unassigned"].concat(chain).join("/");
    }
    function relabel(t) {
      var line = t.querySelector(".cat"), text = pathOf(t);
      if (line && line.textContent !== text) line.textContent = text;
    }
    function inSub(tile, id) {
      var own = tile.getAttribute("data-sub");
      if (!own) return false;
      if (own === id) return true;
      var link = subLink(own);
      return link !== null && link.getAttribute("data-parent") === id;
    }
    // Each category and subcategory holds only its own people, as a folder holds only its own
    // files; ⌘-click on its label flattens it (everyone beneath it too), and again nests it.
    var FLAT = "caixa-index-flat";
    var flat = {};
    try { (JSON.parse(localStorage.getItem(FLAT) || "[]") || []).forEach(function (k) { flat[k] = true; }); } catch (e) { /* (from disk: not kept) */ }
    function flattens(name) {  // a label with something beneath it: a category, or a subcategory that can have its own
      return !!ASSIGNED[name] || (isSub(name) && !subLink(name.slice(4)).getAttribute("data-parent"));
    }
    function flatten(name) {
      if (flat[name]) delete flat[name]; else flat[name] = true;
      try { localStorage.setItem(FLAT, JSON.stringify(Object.keys(flat))); } catch (e) { /* (from disk: not kept) */ }
      marks();
    }
    function marks() {
      Array.prototype.forEach.call(document.querySelectorAll(".sidebar [data-view]"), function (link) {
        link.classList.toggle("flat", !!flat[link.getAttribute("data-view")]);
      });
    }
    // --- Mail: each account (mail-a<n>) and each of its labels (mail-a<n>-l<m>) ---------------
    function mailLink(name) {
      return /^mail-a\d+(-l\d+)?$/.test(name) ? document.querySelector('.sidebar a[data-view="' + name + '"]') : null;
    }
    function isMail(name) { return name === "mail" || mailLink(name) !== null; }
    var mailAll = Array.prototype.slice.call(document.querySelectorAll("#mail li"));
    var mailHeads = {};
    function mailShown() {
      var link = mailLink(view), account = link && link.getAttribute("data-account"), wanted = link && link.getAttribute("data-label");
      return mailAll.filter(function (li) {
        if (!link) return true;
        if (li.getAttribute("data-account") !== account) return false;
        if (wanted === null) return true;
        var labels = [];
        try { labels = JSON.parse(li.getAttribute("data-labels") || "[]"); } catch (e) { labels = []; }
        return labels.indexOf(wanted) >= 0;
      });
    }
    function mailItems() {
      if (bigMail) {  // one list of rows, a heading row where the account changes, laid out by the wall
        var rows = [], last = null;
        mailShown().forEach(function (li) {
          var account = li.getAttribute("data-account") || "";
          if (account && account !== last) {
            if (!mailHeads[account]) {
              mailHeads[account] = document.createElement("li");
              mailHeads[account].className = "head"; mailHeads[account].textContent = "@" + account;
            }
            rows.push(mailHeads[account]);
          }
          last = account;
          rows.push(li);
        });
        rows.forEach(function (li, i) {  // (the card's rounded ends: the first row after a heading, the last before the next)
          var head = li.className === "head";
          li.classList.toggle("first", !head && (i === 0 || rows[i - 1].className === "head"));
          li.classList.toggle("end", !head && (i === rows.length - 1 || rows[i + 1].className === "head"));
        });
        mailWall.set(rows);
        return;
      }
      var shownNow = mailShown();
      mailAll.forEach(function (li) { li.hidden = shownNow.indexOf(li) < 0; });
      Array.prototype.forEach.call(document.querySelectorAll("#mail ul"), function (list) {
        var empty = !list.querySelector("li:not([hidden])"), heading = list.previousElementSibling;
        list.hidden = empty;
        if (heading && heading.tagName === "H3") heading.hidden = empty;
      });
    }
    function label(name) {
      var mail = mailLink(name);
      if (mail) {
        var wanted = mail.getAttribute("data-label");
        return mail.getAttribute("data-account") + (wanted !== null ? " \u203a " + wanted : "");
      }
      var text = isSub(name) ? subName(subLink(name.slice(4))) : LABELS[name];
      return flat[name] && flattens(name) ? text + ", with its subcategories" : text;
    }
    function belongs(tile, name, whole) {  // (`whole`: a count in the sidebar, which the toggle does not narrow)
      if (/^sub-/.test(name)) {
        var id = name.slice(4);
        return flat[name] ? inSub(tile, id) : tile.getAttribute("data-sub") === id;
      }
      var category = tile.getAttribute("data-category");
      if (ASSIGNED[name]) return category === name && (flat[name] || !tile.getAttribute("data-sub"));
      if (name === "all") return unassignedOnly && !whole ? category === "" : category !== "unrecognized";
      if (name === "unassigned") return category === "";
      return category === name;
    }
    function visible(t) { return belongs(t, view) && wordsMatch(t); }
    function shown() { return tiles.filter(visible); }
    // a category or a subcategory, in Caixa: a click opens the page; ⌘-click, Shift-⌘-click and a
    // box drawn around people select them, to move them into a subcategory
    function inCategory(name) { return CAIXA && (ASSIGNED[name] || isSub(name)); }
    function chooses(name) { return !!CHOOSING[name] || (name === "all" && unassignedOnly); }  // (where a click selects)
    function selecting(name) { return (chooses(name) && CAIXA) || inCategory(name); }
    function selected() { return tiles.filter(function (t) { return t.classList.contains("selected"); }); }
    function plural(n, word) { return n.toLocaleString() + " " + word + (n === 1 ? "" : "s"); }
    function people(n) { return plural(n, "person").replace("persons", "people"); }
    function say(text) { footer.said.textContent = text || ""; }
    function rpc(method, params) {
      var change = ["jobs.list", "people.list", "pages.pending", "identities.names", "identities.automatic"].indexOf(method) < 0;  // (what changes the box)
      if (change) { work.calls += 1; refresh(); }
      var done = function (result) {
        if (!change) return;
        work.calls -= 1;
        work.changed += 1;  // (a look at the queue begun before this is out of date)
        var job = result && result.job;
        if (job && job.id) work.awaiting[job.id] = true;  // the redraw this change started
        if (result && result.pending) work.pending = result.pending;  // (or, in Caixa, it waits)
        watch();
      };
      return fetch("/api/caixa/rpc", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
        body: JSON.stringify({ method: method, params: params }) })
        .then(function (response) { return response.json(); })
        .then(function (reply) {
          if (!reply.ok) throw new Error((reply.error && reply.error.message) || "Caixa refused.");
          return reply.result;
        }, function () { throw new Error("Caixa could not be reached."); })
        .then(function (result) { done(result); return result; }, function (error) { done(null); throw error; });
    }

    // --- Work in progress: a bar across the top, and no new change until Caixa has done it ----
    // Each change is saved at once, but redrawing the pages (and an import, or summaries) takes
    // a while; the bar says so, and changes wait for the queue to be empty.
    var KINDS = { refresh: "Redrawing the pages", import: "Importing", "mail-import": "Importing mail",
      "mail-read": "Reading an mbox", "mail-clean": "Writing a cleaned mbox", "mail-reduce": "Writing a reduced mbox",
      "mail-summarize": "Writing summaries", undo: "Undoing an import" };
    var work = { calls: 0, jobs: [], awaiting: {}, changed: 0, since: 0, polling: null, later: null,
      pending: { changes: 0, scope: null } };
    var bar = document.createElement("div");
    bar.className = "workbar";
    bar.setAttribute("role", "status");
    bar.setAttribute("aria-label", "Caixa is working");
    bar.hidden = true;
    bar.innerHTML = '<div class="what"><strong></strong><span class="step"></span><span class="paused">Changes are paused until this is done.</span>' +
      '<button type="button" class="update">Update the pages</button></div>' +
      '<div class="track"><div class="fill"></div></div>';
    document.body.insertBefore(bar, document.body.firstChild);  // (above the page: it covers nothing)
    function busy() { return work.calls > 0 || work.jobs.length > 0 || Object.keys(work.awaiting).length > 0; }
    function watch() {  // ask Caixa what it is doing, until it is done
      if (work.polling !== null || !CAIXA) return;
      work.polling = 0;
      var asked = work.changed;
      rpc("jobs.list", { limit: 50 }).then(function (jobs) {
        if (asked !== work.changed) return;  // a change ended meanwhile: look again
        work.jobs = jobs.filter(function (j) { return j.status === "queued" || j.status === "running"; });
        var open = {};
        work.jobs.forEach(function (j) { open[j.id] = true; });
        Object.keys(work.awaiting).forEach(function (id) { if (!open[id]) delete work.awaiting[id]; });
      }, function () { work.jobs = []; work.awaiting = {}; }).then(function () {  // (Caixa gone: nothing to wait for)
        work.polling = null;
        if (!busy()) learnPending();
        refresh();
        if (busy()) work.polling = setTimeout(function () { work.polling = null; watch(); }, asked !== work.changed ? 0 : 700);
      });
    }
    function learnPending() {  // what waits to be drawn (in Caixa's window, changes wait for Update)
      if (!CAIXA) return;
      rpc("pages.pending", {}).then(function (waiting) { work.pending = waiting; refresh(); }, function () {});
    }
    function refresh() {
      var on = busy();
      app.classList.toggle("locked", on);
      bar.classList.toggle("waiting", !on && work.pending.changes > 0);
      if (!on && work.pending.changes > 0) {  // changes saved, not yet on the pages: Update draws them
        var n = work.pending.changes;
        bar.querySelector("strong").textContent = n.toLocaleString() + " change" + (n === 1 ? "" : "s") + " not yet on the pages";
        bar.querySelector(".step").textContent = work.pending.scope === "index" ? "Only the people page needs drawing." : "";
        bar.setAttribute("aria-label", "Changes not yet on the pages");
        bar.hidden = false; work.since = 0;
        return;
      }
      bar.setAttribute("aria-label", "Caixa is working");
      if (!on) { bar.hidden = true; work.since = 0; return; }
      if (!work.since) {
        work.since = Date.now();
        clearTimeout(work.later);
        work.later = setTimeout(refresh, 650);  // a quick save shows no bar
      }
      var job = work.jobs.filter(function (j) { return j.status === "running"; })[0] || work.jobs[0];
      bar.querySelector("strong").textContent = job ? (KINDS[job.kind] || "Caixa is working") : "Saving your changes";
      var waiting = work.jobs.length - (job ? 1 : 0);
      var step = job ? (job.status === "queued" ? "Waiting to start" : (job.message || job.stage || "Starting")) : "";
      bar.querySelector(".step").textContent = step + (waiting > 0 ? (step ? " · " : "") + waiting + " more waiting" : "");
      var fill = bar.querySelector(".fill"), known = job && job.total > 0 && job.current >= 0;
      fill.classList.toggle("unknown", !known);
      fill.style.width = known ? Math.min(100, Math.round(100 * job.current / job.total)) + "%" : "";
      if (job || Date.now() - work.since >= 600) bar.hidden = false;  // (a quick save shows no bar)
    }
    function hold() {  // a change of several steps: busy from its first step to its last
      work.calls += 1; refresh();
      var held = true;
      return function () { if (held) { held = false; work.calls -= 1; watch(); } };
    }
    function blocked() {  // a new change, while Caixa is still busy with the last: refused
      if (!busy()) return false;
      say("Wait until Caixa has finished: the bar at the top says what it is doing.");
      refresh();
      bar.hidden = false;
      bar.classList.remove("nudge"); void bar.offsetWidth; bar.classList.add("nudge");
      return true;
    }
    bar.querySelector(".update").addEventListener("click", function () {
      if (blocked()) return;
      say("Updating the pages…");
      rpc("people.update", {}).then(function (result) {
        say(result.job ? "Drawing the changes on the pages." : "The pages are up to date.");
      }, function (error) { say("Not updated: " + error.message); });
    });
    if (CAIXA) { watch(); learnPending(); }  // (a redraw may be running already: the one opening the box starts)
    function counts() {
      if (!complete) return;  // (the sidebar's own numbers are whole; ours would count only what has arrived)
      Array.prototype.forEach.call(document.querySelectorAll(".sidebar [data-view]"), function (link) {
        var name = link.getAttribute("data-view"), badge = link.querySelector(".n");
        if (!badge || name === "groups" || name === "names" || isMail(name)) return;
        badge.textContent = tiles.filter(function (t) { return belongs(t, name, true); }).length.toLocaleString();
      });
      var only = document.querySelector("#only-unassigned b");
      if (only) only.textContent = tiles.filter(function (t) { return t.getAttribute("data-category") === ""; }).length.toLocaleString();
    }
    function update() {
      if (bigPeople) { if (view !== "groups" && view !== "names" && !isMail(view) && view !== "dashboard") peopleWall.set(shown().map(cell)); }
      else tiles.forEach(function (t) { cell(t).hidden = !visible(t); });
      if (bigGroups && view === "groups") groupsWall.set(groupAll);
      toolbar();
      if (isMail(view)) mailItems();
      if (view === "names") footer.count.textContent = namesFooter();
      else if (!complete && view !== "dashboard") footer.count.textContent = "Loading the rest…";
      else if (view === "dashboard") footer.count.textContent = document.querySelector("#overview") ? "Everything in the box" : people(shown().length);
      else if (view === "groups") footer.count.textContent = plural(groupAll.length, "group");
      else if (isMail(view)) footer.count.textContent = plural(mailShown().length, "conversation");
      else footer.count.textContent = people(shown().length);
      var picked = selected().length;
      footer.picked.textContent = selecting(view) ? picked.toLocaleString() + " selected" : "";
      footer.actions.hidden = !((view === "unassigned" || (view === "all" && unassignedOnly)) && CAIXA && picked);
      var loose = document.getElementById("loose");
      if (loose) loose.hidden = !(CAIXA && picked && (view === "unassigned" || view === "unrecognized" || (view === "all" && unassignedOnly)) && selected().some(function (t) { return Number(t.getAttribute("data-documents")) > 0; }));
      app.setAttribute("data-picked", picked ? "1" : "");
      counts();
    }
    function unpick(t) { t.classList.remove("selected"); if (t.hasAttribute("aria-pressed")) t.setAttribute("aria-pressed", "false"); }
    function clear() { selected().forEach(unpick); anchor = null; }
    function choosable(t, name) { return CAIXA && (((name === "unassigned" || (name === "all" && unassignedOnly)) && t.getAttribute("data-name") !== null) || name === "unrecognized"); }
    function show(name) {
      var entry = null;
      if ((!LABELS[name] && !isSub(name) && !isMail(name)) || (name === "names" && !(CAIXA && document.getElementById("names")))) name = "all";
      view = name;
      clear();
      arrange(name);
      say(CHOOSING[name] && !CAIXA ? NEEDS_CAIXA : "");
      var hint = document.querySelector(".hint.selecting");
      if (hint) hint.hidden = !inCategory(name);
      app.setAttribute("data-view", isMail(name) ? "mail" : name);
      title.textContent = label(name);
      if (name === "names") openNames();
      Array.prototype.forEach.call(document.querySelectorAll(".sidebar [data-view]"), function (link) {
        link.classList.toggle("current", link.getAttribute("data-view") === (entry || name));
      });
      tiles.forEach(function (t) {
        var pickable = choosable(t, name);
        // dragged onto a category or a subcategory: from Unassigned, or from within a category
        t.draggable = CAIXA;  // onto a category, a subcategory, Unassigned or another person, from any view
        if (pickable) t.setAttribute("aria-pressed", "false"); else t.removeAttribute("aria-pressed");
      });
      update();
    }
    function pick(tile, range) {
      if (range && anchor) {
        var list = shown(), from = list.indexOf(anchor), to = list.indexOf(tile);
        if (from > to) { var swap = from; from = to; to = swap; }
        list.slice(from, to + 1).forEach(function (t) { t.classList.add("selected"); t.setAttribute("aria-pressed", "true"); });
      } else {
        var on = !tile.classList.contains("selected");
        tile.classList.toggle("selected", on);
        tile.setAttribute("aria-pressed", on ? "true" : "false");
        anchor = tile;
      }
      update();
    }
    // Someone known only by a number or address is kept as a person, under that name, before they
    // are sorted (as naming them does).
    function keepAsPeople(chosen) {
      var chain = Promise.resolve();
      chosen.forEach(function (t) {
        if (t.getAttribute("data-name") !== null) return;
        var who = t.querySelector(".name").textContent.trim();
        JSON.parse(t.getAttribute("data-handles") || "[]").forEach(function (h) {
          chain = chain.then(function () { return rpc("people.link", { service: h.service, identifier: h.identifier, person: who }); });
        });
        chain = chain.then(function () {
          t.setAttribute("data-name", who);
          t.removeAttribute("data-handles");
          var form = cell(t).querySelector(".naming");
          if (form) form.parentNode.removeChild(form);
          known.push({ name: who, detail: "" });
        });
      });
      return chain;
    }
    function categorize(chosen, category, done, sub) {
      if (!chosen.length) return;
      if (!CAIXA) { say(NEEDS_CAIXA); return; }
      if (blocked()) return;
      var release = hold();
      say("Saving…");
      if (category === "unrecognized") chosen = chosen.filter(function (t) { return t.getAttribute("data-name") !== null; });
      keepAsPeople(chosen).then(function () {
        var names = chosen.map(function (t) { return t.getAttribute("data-name"); });
        if (!names.length) return [];
        var params = { people: names, category: category };
        if (sub) params.subcategory = Number(sub);
        return rpc("people.categorize", params).then(function () { return names; });
      }).then(function (names) {
        if (!names.length) return;
        chosen.forEach(function (t) {
          t.setAttribute("data-category", category || "");
          if (sub) t.setAttribute("data-sub", sub); else t.removeAttribute("data-sub");
          relabel(t);
          var face = t.querySelector(".face");
          if (face) face.classList.toggle("sq", category === "business");  // (Business is a category: a squarer face)
          unpick(t); t.draggable = CAIXA; t.removeAttribute("aria-pressed");
        });
        anchor = null;
        say(done(names.length));
        update();
      }).catch(function (error) { say("Not saved: " + error.message); }).then(release);
    }
    // --- Filter, sort and the letter rail ---------------------------------------------------------
    var toolBox = document.getElementById("toolbar"), filterBox = document.getElementById("filter"), rail = document.getElementById("rail");
    var wordsTyped = [];
    function fold(text) { return (text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
    function wordsMatch(t) {
      if (!wordsTyped.length) return true;
      var text = t.getAttribute("data-words") || fold(t.querySelector(".name").textContent);
      return wordsTyped.every(function (word) { return text.indexOf(word) >= 0; });
    }
    function byName() { return (sortBy || (view === "unrecognized" ? "items" : "name")) === "name"; }
    function toolbar() {
      if (!toolBox) return;
      toolBox.hidden = false;
      var by = sortBy || (view === "unrecognized" ? "items" : "name");
      Array.prototype.forEach.call(toolBox.querySelectorAll("[data-sort]"), function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-sort") === by ? "true" : "false");
      });
      // the letters of the names shown, when they are in the order of their names
      rail.textContent = "";
      rail.hidden = !byName();
      if (rail.hidden) return;
      var seen = {};
      tiles.filter(visible).forEach(function (t) {
        var first = fold(t.querySelector(".name").textContent).charAt(0).toUpperCase();
        first = /[A-Z]/.test(first) ? first : "#";
        if (seen[first]) return;
        seen[first] = t;
        var b = document.createElement("button");
        b.type = "button"; b.textContent = first; b.setAttribute("aria-label", "Jump to " + first);
        rail.appendChild(b);
      });
      rail._first = seen;
    }
    if (rail) rail.addEventListener("click", function (event) {
      var b = event.target.closest("button");
      var tile = b && rail._first && rail._first[b.textContent];
      if (tile && bigPeople) peopleWall.reveal(cell(tile));
      else if (tile) cell(tile).scrollIntoView({ block: "start" });
    });
    if (filterBox) filterBox.addEventListener("input", function () {
      wordsTyped = fold(filterBox.value).split(/\s+/).filter(Boolean);
      clear();
      update();
    });
    if (toolBox) toolBox.addEventListener("click", function (event) {
      var b = event.target.closest("[data-sort]");
      if (!b) return;
      sortBy = b.getAttribute("data-sort");
      arrange(view);
      update();
    });

    function move(category, sub) {
      category = category || null;  // (Unassigned: no category)
      var chosen = selected(), where = sub ? subName(subLink(sub)) : LABELS[category || "unassigned"];
      categorize(chosen, category, function (n) { return people(n) + " moved to " + where + "."; }, sub);
      setTimeout(function () { show(view); }, 0);
    }

    // --- Removing people from the box ------------------------------------------------------
    var dialog = document.createElement("dialog");
    dialog.className = "confirm";
    dialog.setAttribute("aria-labelledby", "confirm-title");
    dialog.innerHTML = '<h2 id="confirm-title"></h2><p></p><div class="buttons">' +
      '<button type="button" value="cancel">Cancel</button><button type="button" class="danger" value="delete">Delete</button></div>';
    document.body.appendChild(dialog);
    var asking = null;
    dialog.addEventListener("click", function (event) {
      var button = event.target.closest("button");
      if (!button) return;
      dialog.close();
      var then = asking; asking = null;
      if (button.value === "delete" && then) then();
    });
    dialog.addEventListener("cancel", function () { asking = null; });
    function prepare(label) {  // a question: Cancel and the action
      var danger = dialog.querySelector("button.danger");
      danger.textContent = label; danger.hidden = false;
      dialog.querySelector('button[value="cancel"]').textContent = "Cancel";
    }
    function tell(title, text) {  // something that went wrong, said where it can't be missed
      dialog.querySelector("button.danger").hidden = true;
      dialog.querySelector('button[value="cancel"]').textContent = "OK";
      dialog.querySelector("h2").textContent = title;
      dialog.querySelector("p").textContent = text;
      asking = null;
      if (dialog.showModal) { if (!dialog.open) dialog.showModal(); } else window.alert(title + "\n\n" + text);
    }
    function confirmRemoval(chosen) {
      if (blocked()) return;
      var pdf = chosen.some(function (t) {  // a name found in PDFs has no conversations to delete
        return JSON.parse(t.getAttribute("data-handles") || "[]").some(function (h) { return h.service === "PDF"; });
      });
      if (pdf) { say("A name found in PDFs can't be deleted. Match it, or keep it as a tag, in Names to match."); return; }
      var n = chosen.length;
      prepare("Delete");
      dialog.querySelector("h2").textContent = "Delete " + people(n) + " from this box?";
      dialog.querySelector("p").textContent = (n === 1 ? "Their" : "Each one's") +
        " text conversations with you and the photos, recordings and files in them are deleted, and later imports leave them out. " +
        "Their mail is kept, without a page of their own (in People/Removed). " +
        "What they wrote in group conversations stays. This can't be undone.";
      asking = function () { remove(chosen); };
      if (dialog.showModal) dialog.showModal(); else if (window.confirm(dialog.querySelector("h2").textContent)) remove(chosen);
      dialog.querySelector("button.danger").focus();
    }
    function remove(chosen) {
      var names = [], handles = [];
      chosen.forEach(function (t) {
        var name = t.getAttribute("data-name");
        if (name !== null) names.push(name);
        else handles = handles.concat(JSON.parse(t.getAttribute("data-handles") || "[]"));
      });
      say("Deleting…");
      rpc("people.delete", { people: names, handles: handles }).then(function () {
        chosen.forEach(function (t) { var c = cell(t); c.parentNode.removeChild(c); });
        tiles = tiles.filter(function (t) { return chosen.indexOf(t) < 0; });
        anchor = null;
        say(people(chosen.length) + " deleted. The pages are being redrawn.");
        update();
      }, function (error) { say("Not deleted: " + error.message); });
    }

    // --- Ungrouping: documents that have no author after all ------------------------------
    // (a generic name such as Cover or Misc grouped documents that have nothing to do with each other)
    function authorsOf(chosen) {
      var names = [];
      chosen.forEach(function (t) {
        if (!Number(t.getAttribute("data-documents"))) return;
        var name = t.getAttribute("data-name");
        if (name !== null) { names.push(name); return; }
        JSON.parse(t.getAttribute("data-handles") || "[]").forEach(function (h) { if (h.service === "PDF") names.push(h.identifier); });
      });
      return names;
    }
    function confirmUngroup() {
      if (blocked()) return;
      var chosen = selected().filter(function (t) { return Number(t.getAttribute("data-documents")) > 0; });
      var names = authorsOf(chosen);
      if (!names.length) return;
      var documents = chosen.reduce(function (n, t) { return n + Number(t.getAttribute("data-documents")); }, 0);
      prepare("Ungroup");
      dialog.querySelector("h2").textContent = "Ungroup the documents of " + people(chosen.length) + "?";
      dialog.querySelector("p").textContent = documents.toLocaleString() + " document" + (documents === 1 ? "" : "s") +
        " will have no author after all: each is filed in Unrecognized and waits there for you to say who wrote it, in the PDF page. " +
        "A name no document has any more is forgotten, and so is an identity made for it that nobody has touched. Nothing else about the people changes.";
      asking = function () {
        say("Ungrouping…");
        rpc("documents.ungroup", { authors: names }).then(function (result) {
          chosen.forEach(function (t) {  // (a tile that was only these documents is gone)
            if (Number(t.getAttribute("data-items")) <= Number(t.getAttribute("data-documents"))) { var c = cell(t); c.parentNode.removeChild(c); }
            else unpick(t);
          });
          tiles = tiles.filter(function (t) { return t.isConnected; });
          anchor = null;
          say(plural(result.ungrouped, "document") + " ungrouped: they wait in Unrecognized, in the PDF page. The pages show it after Update the pages.");
          update();
        }, function (error) { say("Not ungrouped: " + error.message); });
      };
      if (dialog.showModal) dialog.showModal(); else if (window.confirm(dialog.querySelector("h2").textContent)) asking();
      dialog.querySelector("button.danger").focus();
    }
    (function () {
      var button = document.getElementById("ungroup");
      if (button) button.addEventListener("click", confirmUngroup);
    })();

    // --- Naming someone nobody named -------------------------------------------------------
    // The people already in the box, offered as a name is typed (so a number can join someone
    // known); any other name makes a new person.
    var known = [];
    function learnKnown(list) {
      var seen = {};
      known = list.filter(function (p) {
        var key = p.name.toLowerCase();
        if (!p.name || seen[key]) return false;
        seen[key] = 1;
        return true;
      }).sort(function (a, b) { return a.name.localeCompare(b.name); });
    }
    learnKnown(tiles.filter(function (t) { return t.getAttribute("data-name") !== null; })
      .map(function (t) { return { name: t.getAttribute("data-name"), detail: "" }; }));
    // Who is in which category now (the page may have been drawn before the latest sorting)
    var latestPeople = null;
    function syncCategories() {
      if (!latestPeople) return;
      var byName = {};
      tiles.forEach(function (t) { var n = t.getAttribute("data-name"); if (n !== null) byName[n.toLowerCase()] = t; });
      latestPeople.forEach(function (p) {
        var t = byName[String(p.name).toLowerCase()];
        if (!t || p.is_owner) return;
        t.setAttribute("data-category", p.category || "");
        if (p.subcategory) t.setAttribute("data-sub", String(p.subcategory)); else t.removeAttribute("data-sub");
        relabel(t);
      });
    }
    if (CAIXA) {
      rpc("people.list", {}).then(function (result) {
        latestPeople = result.people;
        syncCategories();
        update();
        learnKnown(result.people.filter(function (p) { return !p.is_owner; }).map(function (p) {
          return { name: p.name, detail: p.items ? plural(p.items, "item") : "" };
        }));
      }, function () { /* the names on the page will do */ });
    }
    function existing(typed) {
      var key = typed.toLowerCase();
      for (var i = 0; i < known.length; i++) if (known[i].name.toLowerCase() === key) return known[i].name;
      return null;
    }
    function matches(typed) {
      var key = typed.trim().toLowerCase();
      if (!key) return [];
      var first = [], then = [];
      known.forEach(function (p) {
        var name = p.name.toLowerCase();
        if (name.indexOf(key) === 0) first.push(p);
        else if (name.split(/\s+/).some(function (word) { return word.indexOf(key) === 0; }) || name.indexOf(key) > 0) then.push(p);
      });
      return first.concat(then).slice(0, 8);
    }
    function name(tile, typed) {
      var handles = JSON.parse(tile.getAttribute("data-handles") || "[]");
      if (!handles.length || blocked()) return;
      var joins = existing(typed);
      if (joins) typed = joins;
      var release = hold();
      say("Saving…");
      var chain = Promise.resolve();
      handles.forEach(function (h) {
        chain = chain.then(function () { return rpc("people.link", { service: h.service, identifier: h.identifier, person: typed }); });
      });
      chain.then(function () {
        if (joins) {  // someone already in the box: the tile joins theirs when the pages are redrawn
          var gone = cell(tile);
          gone.parentNode.removeChild(gone);
          tiles = tiles.filter(function (t) { return t !== tile; });
          say("Linked to " + joins + ". Their page is being redrawn with everything from this number.");
          update();
          return;
        }
        unpick(tile);
        tile.removeAttribute("aria-pressed");
        tile.removeAttribute("data-handles");
        tile.setAttribute("data-name", typed);
        tile.setAttribute("data-category", "");
        relabel(tile);
        tile.querySelector(".name").textContent = typed;
        renumber(tile);
        labels(cell(tile), typed);
        var form = cell(tile).querySelector(".naming");
        if (form) form.parentNode.removeChild(form);
        known.push({ name: typed, detail: "" });
        say(typed + " is kept as a person, in Unassigned.");
        update();
      }, function (error) { say("Not saved: " + error.message); }).then(release);
    }

    // --- Each tile in a cell, with its tools -----------------------------------------------
    function labels(box, who) {
      var open = box.querySelector(".tool.window"), out = box.querySelector(".tool.unassign");
      if (open) open.setAttribute("aria-label", "Open " + who + " in a new window");
      if (out) out.setAttribute("aria-label", "Move " + who + " back to Unassigned");
    }
    function wrap(tile) {
      var box = document.createElement("div");
      box.className = "cell";
      if (tile.parentNode) tile.parentNode.insertBefore(box, tile);
      box.appendChild(tile);
      var open = document.createElement("button");
      open.type = "button"; open.className = "tool window"; open.textContent = "↗";
      open.title = "Open in a new window";
      box.appendChild(open);
      if (!CAIXA) { labels(box, tile.querySelector(".name").textContent); return; }
      var out = document.createElement("button");
      out.type = "button"; out.className = "tool unassign"; out.textContent = "×";
      out.title = "Back to Unassigned";
      box.appendChild(out);
      labels(box, tile.querySelector(".name").textContent);
      if (tile.getAttribute("data-name") === null) {
        var form = document.createElement("div");
        form.className = "naming";
        form.innerHTML = '<input type="text" name="name" placeholder="Name" aria-label="Name for this person" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false">' +
          '<button type="button" class="apply" hidden>Apply</button><ul class="suggest" role="listbox" aria-label="People in this box" hidden></ul>';
        box.appendChild(form);
      }
    }
    tiles.forEach(wrap);
    var gallery = document.getElementById("people");
    gallery.addEventListener("click", function (event) {
      var tool = event.target.closest(".tool");
      if (tool) {
        event.preventDefault();
        var tile = cell(tool).querySelector(".tile");
        if (tool.classList.contains("window")) window.open(tile.href, "_blank", "noopener");
        else categorize([tile], null, function () { return tile.querySelector(".name").textContent + " moved back to Unassigned."; });
        return;
      }
      var apply = event.target.closest(".naming .apply");
      if (apply) { applyName(apply.parentNode); return; }
      var option = event.target.closest(".naming .suggest li");
      if (option) { choose(option.parentNode.parentNode, option.getAttribute("data-name")); return; }
      if (event.target.closest(".naming")) return;
      var picked = event.target.closest(".tile");
      if (!picked) return;
      if (inCategory(view) && (event.metaKey || event.ctrlKey) && picked.getAttribute("data-name") !== null) {
        event.preventDefault();  // selected in place: the page is not opened
        pick(picked, event.shiftKey);
        return;
      }
      if (!chooses(view) || !choosable(picked, view)) return;
      event.preventDefault();
      pick(picked, event.shiftKey);
    });
    // --- The name field: Apply once something is typed, and the people it could be ---------
    function applyName(form) {
      var field = form.querySelector("input"), typed = field.value.trim();
      if (!typed) { field.focus(); return; }
      suggest(form, false);
      name(cell(form).querySelector(".tile"), typed);
    }
    function choose(form, chosen) {
      var field = form.querySelector("input");
      field.value = chosen;
      typing(form);
      suggest(form, false);
      field.focus();
    }
    function suggest(form, open) {
      var list = form.querySelector(".suggest"), field = form.querySelector("input");
      var found = open ? matches(field.value) : [];
      list.innerHTML = "";
      found.forEach(function (p, i) {
        var item = document.createElement("li");
        item.setAttribute("role", "option");
        item.setAttribute("data-name", p.name);
        item.setAttribute("aria-selected", i === 0 ? "true" : "false");
        item.textContent = p.name;
        if (p.detail) { var small = document.createElement("small"); small.textContent = p.detail; item.appendChild(small); }
        list.appendChild(item);
      });
      list.hidden = !found.length;
      field.setAttribute("aria-expanded", found.length ? "true" : "false");
    }
    function typing(form) {
      var filled = form.querySelector("input").value.trim() !== "";
      form.classList.toggle("filled", filled);
      form.querySelector(".apply").hidden = !filled;
    }
    gallery.addEventListener("input", function (event) {
      var form = event.target.closest && event.target.closest(".naming");
      if (!form) return;
      typing(form);
      suggest(form, true);
    });
    gallery.addEventListener("keydown", function (event) {
      var field = event.target.closest && event.target.closest(".naming input");
      if (!field) return;
      var form = field.parentNode, list = form.querySelector(".suggest");
      var items = Array.prototype.slice.call(list.querySelectorAll("li"));
      var at = items.findIndex(function (li) { return li.getAttribute("aria-selected") === "true"; });
      if ((event.key === "ArrowDown" || event.key === "ArrowUp") && items.length) {
        event.preventDefault();
        var next = event.key === "ArrowDown" ? Math.min(items.length - 1, at + 1) : Math.max(0, at - 1);
        items.forEach(function (li, i) { li.setAttribute("aria-selected", i === next ? "true" : "false"); });
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (!list.hidden && at >= 0) choose(form, items[at].getAttribute("data-name"));
        else applyName(form);
      } else if (event.key === "Escape") {
        suggest(form, false);
      }
    });
    gallery.addEventListener("focusout", function (event) {
      var form = event.target.closest && event.target.closest(".naming");
      if (form && !form.contains(event.relatedTarget)) setTimeout(function () { if (!form.contains(document.activeElement)) suggest(form, false); }, 150);
    });
    // the tools show for the views they belong to
    function tools() {
      Array.prototype.forEach.call(document.querySelectorAll("#people .cell"), function (c) {
        var t = c.querySelector(".tile"), out = c.querySelector(".tool.unassign"), win = c.querySelector(".tool.window"), form = c.querySelector(".naming");
        // one button in the corner: the close box in a category, the open-a-page button where a
        // click selects (Unassigned, Unrecognized)
        if (out) out.hidden = !(CAIXA && ASSIGNED[view] && ASSIGNED[t.getAttribute("data-category")]);
        if (win) win.hidden = !chooses(view);
        if (form) form.hidden = view !== "unrecognized";
      });
    }
    var shownView = show;
    show = function (name) { shownView(name); tools(); only(); };
    // In All, a toggle narrows the view to the identities not sorted yet (Caixa running: they can then be
    // selected, with Shift for a range, and dragged onto a category, as in Unassigned).
    var onlyButton = document.getElementById("only-unassigned");
    function only() {
      if (!onlyButton) return;
      onlyButton.hidden = view !== "all";
      onlyButton.setAttribute("aria-pressed", unassignedOnly ? "true" : "false");
      var n = tiles.filter(function (t) { return t.getAttribute("data-category") === ""; }).length;
      onlyButton.querySelector("b").textContent = n.toLocaleString();
    }
    if (onlyButton) onlyButton.addEventListener("click", function () {
      unassignedOnly = !unassignedOnly;
      show("all");
    });
    var updated = update;
    update = function () { updated(); tools(); };

    document.querySelector(".sidebar").addEventListener("click", function (event) {
      var link = event.target.closest(".sidebar a[data-view]");  // (not the page itself, which carries the view too: a link out of the sidebar is a link)
      if (!link) return;
      event.preventDefault();
      if ((event.metaKey || event.ctrlKey) && flattens(link.getAttribute("data-view"))) flatten(link.getAttribute("data-view"));
      show(link.getAttribute("data-view"));
      history.replaceState(null, "", "#" + link.getAttribute("data-view"));
    });
    footer.actions.addEventListener("click", function (event) {
      var button = event.target.closest("[data-move]");
      if (button) move(button.getAttribute("data-move"));
    });
    document.addEventListener("keydown", function (event) {
      if (inCategory(view) && event.key === "Escape" && !dialog.open && !(event.target.closest && event.target.closest("input, textarea, select"))) {
        clear(); update(); return;
      }
      if (!chooses(view) || (dialog.open)) return;
      if (event.target.closest && event.target.closest("input, textarea, select")) return;
      if (event.key === "Escape") { clear(); update(); }
      else if (event.key === "Delete" || event.key === "Backspace") {
        var chosen = selected();
        if (!chosen.length) return;
        event.preventDefault();
        if (!CAIXA) { say(NEEDS_CAIXA); return; }
        confirmRemoval(chosen);
      }
    });
    document.addEventListener("dragstart", function (event) {
      var tile = event.target.closest && event.target.closest(".tile");
      if (!tile || !tile.draggable) return;
      if (blocked()) { event.preventDefault(); return; }
      if (!tile.classList.contains("selected")) { clear(); pick(tile, false); }
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", selected().length + " people");
      app.classList.add("dragging");
    });
    document.addEventListener("dragend", function () {
      app.classList.remove("dragging");
      if (!selecting(view)) { clear(); update(); }
      Array.prototype.forEach.call(document.querySelectorAll(".drop"), function (el) { el.classList.remove("drop"); });
    });
    var sidebar = document.querySelector(".sidebar");
    function dropTarget(event) { return event.target.closest ? event.target.closest(".sidebar a[data-category]") : null; }
    sidebar.addEventListener("dragover", function (event) {
      var target = dropTarget(event);
      if (!target || !app.classList.contains("dragging")) return;
      event.preventDefault();
      target.classList.add("drop");
    });
    sidebar.addEventListener("dragleave", function (event) { var target = dropTarget(event); if (target) target.classList.remove("drop"); });
    sidebar.addEventListener("drop", function (event) {
      var target = dropTarget(event);
      if (!target) return;
      event.preventDefault();
      target.classList.remove("drop");
      move(target.getAttribute("data-category"), target.getAttribute("data-sub"));
    });

    // --- Folding, adding, renaming and deleting subcategories ------------------------------
    var OPEN = "caixa-index-open";
    function opened() { try { return JSON.parse(localStorage.getItem(OPEN) || "[]"); } catch (e) { return []; } }
    function remember(key, open) {
      var list = opened().filter(function (k) { return k !== key; });
      if (open) list.push(key);
      try { localStorage.setItem(OPEN, JSON.stringify(list)); } catch (e) { /* (from disk, not kept) */ }
    }
    function folding(button, open) {
      var list = document.querySelector('.sidebar .subs[data-for="' + button.getAttribute("data-fold") + '"]');
      button.setAttribute("aria-expanded", open ? "true" : "false");
      if (list) list.hidden = !open;
    }
    var keep = opened();
    Array.prototype.forEach.call(document.querySelectorAll(".sidebar .fold"), function (b) { folding(b, keep.indexOf(b.getAttribute("data-fold")) >= 0); });
    // the sections (Identities, Categories, Collections and the groups in it) start open: what is kept is which are folded
    var CLOSED = "caixa-index-closed";
    function closed() { try { return JSON.parse(localStorage.getItem(CLOSED) || "[]"); } catch (e) { return []; } }
    function foldSection(button, open) {
      var section = button.closest(".section");
      button.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) section.removeAttribute("data-folded"); else section.setAttribute("data-folded", "");
    }
    var shut = closed();
    Array.prototype.forEach.call(document.querySelectorAll(".sidebar .fold-section"), function (b) { foldSection(b, shut.indexOf(b.closest(".section").getAttribute("data-section")) < 0); });
    if (CAIXA) Array.prototype.forEach.call(document.querySelectorAll(".sidebar .add"), function (li) { li.hidden = false; });
    function removeButton(row, name) {
      var gone = document.createElement("button");
      gone.type = "button"; gone.className = "remove-sub"; gone.textContent = "×";
      gone.setAttribute("aria-label", "Delete " + name); gone.title = "Delete " + name;
      row.appendChild(gone);
    }
    if (CAIXA) Array.prototype.forEach.call(document.querySelectorAll(".sidebar .sub-row"), function (row) {
      var link = row.querySelector("a[data-sub]");  // (a subcategory; not Mail's accounts and labels)
      if (link) removeButton(row, subName(link));
    });
    function element(html) { var box = document.createElement("div"); box.innerHTML = html; return box.firstElementChild; }
    function escapeText(text) { var span = document.createElement("span"); span.textContent = text; return span.innerHTML; }
    function addedRow(category, parent, id, name) {
      var safe = escapeText(name), top = !parent, label = top ? "" : ' data-parent="' + parent + '"';
      var li = element("<li><div class=\"sub-row\">" + (top ? '<button type="button" class="fold" data-fold="sub-' + id + '" aria-expanded="false" aria-label="Subcategories of ' + safe + '"></button>' : "") +
        '<a href="#sub-' + id + '" data-view="sub-' + id + '" data-category="' + category + '" data-sub="' + id + '"' + label + ">" + safe + ' <span class="n">0</span></a></div>' +
        (top ? '<ul class="subs" data-for="sub-' + id + '" hidden><li class="add"><button type="button" class="add-sub" data-category="' + category + '" data-parent="' + id + '" aria-label="Add a subcategory to ' + safe + '">+</button></li></ul>' : "") + "</li>");
      removeButton(li.querySelector(".sub-row"), name);
      return li;
    }
    function placeRow(list, li, name) {
      var rows = Array.prototype.filter.call(list.children, function (c) { return !c.classList.contains("add"); });
      var before = rows.filter(function (c) { return subName(c.querySelector("a")).toLowerCase().localeCompare(name.toLowerCase()) > 0; })[0];
      list.insertBefore(li, before || list.querySelector(":scope > .add"));
    }
    function editor(labelText, value, done, cancel) {
      var field = document.createElement("input");
      field.type = "text"; field.className = "sub-edit"; field.value = value || "";
      field.setAttribute("aria-label", labelText);
      var finished = false;
      field.addEventListener("keydown", function (event) {
        if (event.key === "Enter") { event.preventDefault(); var typed = field.value.trim(); if (typed) { finished = true; done(typed); } }
        else if (event.key === "Escape") { event.preventDefault(); finished = true; cancel(); }
      });
      field.addEventListener("blur", function () { if (!finished) { finished = true; cancel(); } });
      return field;
    }
    sidebar.addEventListener("click", function (event) {
      var heading = event.target.closest(".fold-section");
      if (heading) {
        event.preventDefault();
        var key = heading.closest(".section").getAttribute("data-section"), show = heading.getAttribute("aria-expanded") !== "true";
        foldSection(heading, show);
        var list = closed().filter(function (k) { return k !== key; });
        if (!show) list.push(key);
        try { localStorage.setItem(CLOSED, JSON.stringify(list)); } catch (e) { /* (from disk, not kept) */ }
        return;
      }
      var fold = event.target.closest(".fold");
      if (fold) {
        event.preventDefault();
        var open = fold.getAttribute("aria-expanded") !== "true";
        folding(fold, open);
        remember(fold.getAttribute("data-fold"), open);
        return;
      }
      var add = event.target.closest(".add-sub");
      if (add && CAIXA) {
        event.preventDefault();
        if (blocked()) return;
        var li = add.parentNode, category = add.getAttribute("data-category"), parent = add.getAttribute("data-parent");
        var above = parent ? subName(subLink(parent)) : LABELS[category];
        var field = editor("New subcategory of " + above, "", function (typed) {
          say("Saving…");
          var params = { category: category, name: typed };
          if (parent) params.parent = Number(parent);
          rpc("people.subcategory.add", params).then(function (result) {
            li.replaceChild(add, field);
            placeRow(li.parentNode, addedRow(category, parent, String(result.id), typed), typed);
            say(typed + " added under " + above + ".");
          }, function (error) { li.replaceChild(add, field); say("Not saved: " + error.message); });
        }, function () { if (field.parentNode === li) li.replaceChild(add, field); });
        li.replaceChild(field, add);
        field.focus();
        return;
      }
      var gone = event.target.closest(".remove-sub");
      if (gone && CAIXA) {
        event.preventDefault();
        var link = gone.parentNode.querySelector("a[data-sub]");
        confirmDeleteSub(link);
      }
    });
    sidebar.addEventListener("dblclick", function (event) {
      var link = event.target.closest && event.target.closest("a[data-sub]");
      if (!link || !CAIXA) return;
      event.preventDefault();
      if (blocked()) return;
      var row = link.parentNode, old = subName(link), id = link.getAttribute("data-sub");
      var field = editor("Rename " + old, old, function (typed) {
        say("Saving…");
        rpc("people.subcategory.rename", { id: Number(id), name: typed }).then(function () {
          row.replaceChild(link, field);
          link.firstChild.textContent = typed + " ";
          var li = row.parentNode;
          placeRow(li.parentNode, li, typed);
          if (view === "sub-" + id) title.textContent = typed;
          tiles.forEach(function (t) { if (t.getAttribute("data-sub")) relabel(t); });  // (the line names its subcategory)
          say(old + " renamed " + typed + ".");
        }, function (error) { row.replaceChild(link, field); say("Not saved: " + error.message); });
      }, function () { if (field.parentNode === row) row.replaceChild(link, field); });
      row.replaceChild(field, link);
      field.focus();
      field.select();
    });
    function confirmDeleteSub(link) {
      if (blocked()) return;
      var name = subName(link), id = link.getAttribute("data-sub"), parent = link.getAttribute("data-parent");
      var category = link.getAttribute("data-category");
      var up = parent ? subName(subLink(parent)) : LABELS[category];
      prepare("Delete");
      dialog.querySelector("h2").textContent = "Delete the subcategory " + name + "?";
      dialog.querySelector("p").textContent = "The people in it" + (parent ? "" : " and in its own subcategories") + " move up to " + up + ". Nobody leaves the box.";
      asking = function () {
        say("Deleting…");
        rpc("people.subcategory.delete", { id: Number(id) }).then(function () {
          var li = link.closest("li"), removed = [id];
          Array.prototype.forEach.call(li.querySelectorAll("a[data-sub]"), function (a) { removed.push(a.getAttribute("data-sub")); });
          tiles.forEach(function (t) {
            if (removed.indexOf(t.getAttribute("data-sub")) < 0) return;
            if (parent) t.setAttribute("data-sub", parent); else t.removeAttribute("data-sub");
          });
          li.parentNode.removeChild(li);
          tiles.forEach(relabel);
          if (removed.some(function (r) { return view === "sub-" + r; })) show(parent ? "sub-" + parent : category);
          else update();
          say(name + " deleted. Its people are in " + up + ".");
        }, function (error) { say("Not deleted: " + error.message); });
      };
      if (dialog.showModal) dialog.showModal(); else if (window.confirm(dialog.querySelector("h2").textContent)) asking();
      dialog.querySelector("button.danger").focus();
    }
    // --- Merging: one person dropped on another takes their identity ----------------------
    function mergeTarget(event) {
      var target = event.target.closest ? event.target.closest("#people .tile") : null;
      return target && !target.classList.contains("selected") && app.classList.contains("dragging") ? target : null;
    }
    gallery.addEventListener("dragover", function (event) {
      var target = mergeTarget(event);
      if (!target) return;
      event.preventDefault();
      target.classList.add("merge-into");
    });
    gallery.addEventListener("dragleave", function (event) {
      var target = event.target.closest ? event.target.closest("#people .tile") : null;
      if (target) target.classList.remove("merge-into");
    });
    gallery.addEventListener("drop", function (event) {
      var target = mergeTarget(event);
      if (!target) return;
      event.preventDefault();
      target.classList.remove("merge-into");
      var chosen = selected().filter(function (t) { return t !== target; });
      if (chosen.length) confirmMerge(chosen, target);
    });
    function tileName(t) { return t.querySelector(".name").textContent.trim(); }
    function handlesOf(t) { return JSON.parse(t.getAttribute("data-handles") || "[]"); }
    // Who they all become: the one dropped on keeps their name. A tile with no name becomes a
    // person under the name it shows, unless all it shows is its number or address and a named
    // person was dropped on it: then it joins them.
    function joining(chosen, target) {
      var plan = { target: null, name: null, targetHandles: [], people: [], handles: [] };
      chosen.forEach(function (t) {
        var name = t.getAttribute("data-name");
        if (name !== null) plan.people.push(name); else plan.handles = plan.handles.concat(handlesOf(t));
      });
      var named = target.getAttribute("data-name");
      if (named !== null) { plan.target = named; plan.into = named; return plan; }
      var shown = tileName(target), bare = handlesOf(target).some(function (h) { return h.identifier === shown; });
      if (bare && plan.people.length) {
        plan.target = plan.into = plan.people.shift();
        plan.handles = handlesOf(target).concat(plan.handles);
        return plan;
      }
      plan.name = plan.into = shown;
      plan.targetHandles = handlesOf(target);
      return plan;
    }
    function confirmMerge(chosen, target) {
      if (blocked()) return;
      var plan = joining(chosen, target);
      var others = [target].concat(chosen).filter(function (t) { return tileName(t) !== plan.into; });
      var what = others.length === 1 ? tileName(others[0]) : people(others.length);
      prepare("Merge");
      dialog.querySelector("h2").textContent = "Merge " + what + " into " + plan.into + "?";
      dialog.querySelector("p").textContent = (others.length === 1 ? what + "'s" : "Their") +
        " conversations, files, numbers and addresses become " + plan.into + "'s" +
        (plan.name !== null ? ", and " + plan.into + " becomes a person in this box" : "") +
        ". This can't be undone.";
      asking = function () { merge(chosen, target, plan, what); };
      if (dialog.showModal) dialog.showModal(); else if (window.confirm(dialog.querySelector("h2").textContent)) asking();
      dialog.querySelector("button.danger").focus();
    }
    function merge(chosen, target, plan, what) {
      var params = { people: plan.people, handles: plan.handles };
      if (plan.target !== null) params.target = plan.target;
      else { params.name = plan.name; params.target_handles = plan.targetHandles; }
      say("Saving…");
      rpc("people.join", params).then(function (result) {
        var kept = result.person.name, stays = target;
        if (plan.target !== null && target.getAttribute("data-name") === null) {  // it joined a dropped person
          stays = chosen.filter(function (t) { return t.getAttribute("data-name") === kept; })[0] || target;
        }
        var gone = [target].concat(chosen).filter(function (t) { return t !== stays; });
        var total = items(stays) + gone.reduce(function (sum, t) { return sum + items(t); }, 0);
        stays.setAttribute("data-items", String(total));
        var meta = stays.querySelector(".meta");
        if (meta) meta.textContent = meta.textContent.replace(/^\s*[\d.,\s\u00a0\u202f]+?\s*items?\b/, plural(total, "item"));
        if (stays.getAttribute("data-name") === null) {  // a tile with no name is now that person
          stays.setAttribute("data-name", kept);
          stays.removeAttribute("data-handles");
          stays.setAttribute("data-category", result.person.category || "");
          relabel(stays);
          var form = cell(stays).querySelector(".naming");
          if (form) form.parentNode.removeChild(form);
          known.push({ name: kept, detail: "" });
        }
        gone.forEach(function (t) { var c = cell(t); c.parentNode.removeChild(c); });
        tiles = tiles.filter(function (t) { return gone.indexOf(t) < 0; });
        clear();
        anchor = null;
        say(what + " merged into " + kept + ". Their page is being redrawn.");
        update();
      }).catch(function (error) {
        say("Not merged: " + error.message);
        tell("Not merged", error.message);
      });
    }

    // --- Drawing a box around people ------------------------------------------------------
    var content = document.querySelector(".content") || gallery.parentNode;
    var box = null, start = null, before = [], moved = false;
    function canPick(t) { return t.getAttribute("data-name") !== null ? true : view === "unrecognized"; }
    content.addEventListener("mousedown", function (event) {
      if (event.button !== 0 || !selecting(view)) return;
      if (event.target.closest(".cell, a, button, input, select, textarea, .dashboard, label")) return;
      event.preventDefault();  // (no text selection while drawing)
      start = { x: event.clientX, y: event.clientY };
      before = event.metaKey || event.ctrlKey ? selected() : [];
      moved = false;
    });
    document.addEventListener("mousemove", function (event) {
      if (!start) return;
      var left = Math.min(start.x, event.clientX), top = Math.min(start.y, event.clientY);
      var right = Math.max(start.x, event.clientX), bottom = Math.max(start.y, event.clientY);
      if (!moved && right - left < 4 && bottom - top < 4) return;
      moved = true;
      if (!box) { box = document.createElement("div"); box.className = "marquee"; document.body.appendChild(box); }
      box.style.left = left + "px"; box.style.top = top + "px";
      box.style.width = (right - left) + "px"; box.style.height = (bottom - top) + "px";
      shown().forEach(function (t) {
        var r = t.getBoundingClientRect();
        var touched = r.right >= left && r.left <= right && r.bottom >= top && r.top <= bottom;
        var on = (touched && canPick(t)) || before.indexOf(t) >= 0;
        t.classList.toggle("selected", on);
        t.setAttribute("aria-pressed", on ? "true" : "false");
      });
      update();
    });
    document.addEventListener("mouseup", function () {
      if (!start) return;
      if (!moved && !before.length) { clear(); update(); }  // a press on the empty space: nothing selected
      var last = selected();
      anchor = last.length ? last[last.length - 1] : null;
      if (box) { box.parentNode.removeChild(box); box = null; }
      start = null;
    });

    // the Dashboard's links to a view of this page, and the buttons only Caixa running shows
    Array.prototype.forEach.call(document.querySelectorAll("#overview [data-served]"), function (el) { el.hidden = !CAIXA; });
    var overview = document.getElementById("overview");
    if (overview) overview.addEventListener("click", function (event) {
      var link = event.target.closest('a[href^="#"]');
      if (!link) return;
      event.preventDefault();
      var name = link.getAttribute("href").slice(1);
      show(name);
      history.replaceState(null, "", "#" + name);
    });

    // --- Names to match: the names imports found, each matched to an identity or made one (Caixa only) ---
    // Built here, when the box is served, from what Caixa knows (identities.names, people.list): from
    // disk the view, its sidebar entry and its Needs row are not shown. One count of the names waiting
    // is kept in the sidebar, the tabs and Needs you, and they stay equal as names are decided.
    var namesBody = document.querySelector("#names .names-body");
    var NAME_TABS = { author: "PDF authors", handle: "Handles", filename_tag: "File name tags", photo_tag: "Photo tags", video_tag: "Video tags" };
    var NAME_WHERE = { author: "PDF author", handle: "Handle", filename_tag: "File name", photo_tag: "Photo", video_tag: "Video" };
    var namesState = { rows: null, people: [], tab: "all", shown: 100, loading: false };
    function waiting() { return (namesState.rows || []).filter(function (r) { return !r.decided; }); }
    function namesFooter() { var n = waiting().length; return namesState.rows ? plural(n, "name") + " waiting" : "Looking for names…"; }
    function sayWaiting() {  // the one number, wherever it is shown
      if (!namesState.rows) return;
      var text = waiting().length.toLocaleString();
      Array.prototype.forEach.call(document.querySelectorAll('.sidebar a[data-view="names"] .n'), function (n) { n.textContent = text; });
      Array.prototype.forEach.call(document.querySelectorAll('#overview .row a.what[href="#names"]'), function (a) {
        var b = a.parentNode.querySelector("b"); if (b) b.textContent = text;
      });
    }
    function el(tag, className, text) {
      var e = document.createElement(tag);
      if (className) e.className = className;
      if (text !== undefined) e.textContent = text;
      return e;
    }
    function itemsText(n) {
      var word = n.source === "author" || n.source === "filename_tag" ? "document" : "item";
      return plural(n.items, word);
    }
    function openNames() {
      if (!namesBody || namesState.loading || namesState.rows) { drawNames(); return; }
      namesState.loading = true;
      namesBody.textContent = "";
      namesBody.appendChild(el("p", "names-empty", "Looking for names…"));
      Promise.all([rpc("identities.names", {}), rpc("people.list", {}), rpc("identities.automatic", {}).catch(function () { return { count: 0 }; })]).then(function (found) {
        namesState.rows = found[0].names.map(function (n) { return { n: n, decided: null, typed: "" }; });
        namesState.people = (found[1].people || []).filter(function (p) { return !p.is_owner; });
        namesState.auto = found[2];
        namesState.loading = false;
        sayWaiting();
        drawNames();
        update();
      }, function (error) {
        namesState.loading = false;
        namesBody.textContent = "";
        namesBody.appendChild(el("p", "names-problem", "The names could not be read: " + error.message));
      });
    }
    // Identities the first import made by itself from PDF authors and nobody has touched: the owner is told
    // how many, and may send them back to be matched to the identities that exist (D27).
    function automaticBanner() {
      var auto = namesState.auto;
      if (!auto || !auto.count) return;
      var box = el("div", "names-auto");
      var names = (auto.names || []).join(", ") + (auto.count > (auto.names || []).length ? " …" : "");
      box.appendChild(el("p", "", plural(auto.count, "identity").replace("identitys", "identities") + " (" + plural(auto.documents, "document") +
        ") were made automatically from the names in PDFs, and nobody has sorted or named them since: " + names));
      var go = el("button", "go", "Send them back to be matched…"); go.type = "button";
      go.addEventListener("click", function () {
        if (blocked()) return;
        prepare("Send back");
        dialog.querySelector("h2").textContent = "Send back " + plural(auto.count, "identity").replace("identitys", "identities") + "?";
        dialog.querySelector("p").textContent = "They stop being identities and wait here as names, with their documents and the closest identity you already have, to be matched or made identities by you. Nothing you sorted or named is touched.";
        asking = function () { sendBack(); };
        if (dialog.showModal) dialog.showModal(); else if (window.confirm(dialog.querySelector("h2").textContent)) sendBack();
        dialog.querySelector("button.danger").focus();
      });
      box.appendChild(go);
      namesBody.appendChild(box);
    }
    function sendBack() {
      var release = hold();
      say("Sending them back…");
      rpc("identities.cleanup", {}).then(function (done) {
        say(plural(done.count, "identity").replace("identitys", "identities") + " sent back to be matched. The pages wait for Update the pages.");
        namesState.rows = null; namesState.auto = null; namesState.tab = "all";
        openNames();
      }).catch(function (error) { say("Not sent back: " + error.message); }).then(release, release);
    }
    function drawNames() {
      if (!namesBody || !namesState.rows) return;
      namesBody.textContent = "";
      automaticBanner();
      var open = waiting();
      var bySource = {};
      open.forEach(function (r) { bySource[r.n.source] = (bySource[r.n.source] || 0) + 1; });
      if (namesState.tab !== "all" && !bySource[namesState.tab]) namesState.tab = "all";
      var tabs = el("div", "names-tabs");
      namesState.tabs = tabs;
      [["all", "All", open.length]].concat(Object.keys(NAME_TABS).filter(function (s) { return bySource[s]; }).map(function (s) { return [s, NAME_TABS[s], bySource[s]]; })).forEach(function (t) {
        var b = el("button"); b.type = "button";
        b.setAttribute("aria-pressed", t[0] === namesState.tab ? "true" : "false");
        b.setAttribute("data-source", t[0]);
        b.appendChild(document.createTextNode(t[1] + " ")); b.appendChild(el("b", "", t[2].toLocaleString()));
        b.addEventListener("click", function () { namesState.tab = t[0]; namesState.shown = 100; drawNames(); });
        tabs.appendChild(b);
      });
      namesBody.appendChild(tabs);
      var rows = namesState.rows.filter(function (r) { return namesState.tab === "all" || r.n.source === namesState.tab; });
      sureBar();
      if (!rows.length) { namesBody.appendChild(el("p", "names-empty", "No names are waiting.")); return; }
      var grid = el("div", "names-grid");
      ["Name found", "Where", "Best match", "Identity"].forEach(function (h) { grid.appendChild(el("div", "head", h)); });
      rows.slice(0, namesState.shown).forEach(function (r) { r.box = el("div", "row"); fillName(r); grid.appendChild(r.box); });
      namesBody.appendChild(grid);
      if (rows.length > namesState.shown) {
        var more = el("p", "names-more"), button = el("button", "", "Show " + Math.min(100, rows.length - namesState.shown).toLocaleString() + " more of " + (rows.length - namesState.shown).toLocaleString());
        button.type = "button";
        button.addEventListener("click", function () { namesState.shown += 100; drawNames(); });
        more.appendChild(button); namesBody.appendChild(more);
      }
      hints();
    }
    // Match all that have a suggestion: the names whose best match is the same name, or the same without a
    // company suffix; never a close one. It asks first, saying how many, and acts on the tab chosen.
    function sureRows() {
      return waiting().filter(function (r) {
        return (namesState.tab === "all" || r.n.source === namesState.tab) && r.n.best && r.n.best.sure;
      });
    }
    function sureBar() {
      var count = sureRows().length;
      var bar = el("div", "names-sure");
      namesState.sure = bar;
      bar.hidden = !count;
      var go = el("button", "go", "Match all that have a suggestion (" + count.toLocaleString() + ")"); go.type = "button";
      go.addEventListener("click", function () {
        if (blocked()) return;
        var n = sureRows().length;
        if (!n) return;
        prepare("Match");
        dialog.querySelector("h2").textContent = "Match " + plural(n, "name") + "?";
        dialog.querySelector("p").textContent = "Each is matched to the identity that has the same name, or the same name without a company suffix. " +
          "Nothing that is only close to a name is matched. You can undo each one afterwards.";
        asking = function () { matchSure(); };
        if (dialog.showModal) dialog.showModal(); else if (window.confirm(dialog.querySelector("h2").textContent)) matchSure();
        dialog.querySelector("button.danger").focus();
      });
      bar.appendChild(go);
      bar.appendChild(el("span", "sub", "The same name, or the same without Ltd, SA…: never a close one."));
      namesBody.appendChild(bar);
    }
    function sureCount() {
      if (!namesState.sure) return;
      var count = sureRows().length;
      namesState.sure.hidden = !count;
      var go = namesState.sure.querySelector("button");
      if (go) go.textContent = "Match all that have a suggestion (" + count.toLocaleString() + ")";
    }
    function matchSure() {
      var release = hold();
      say("Matching…");
      rpc("identities.match.sure", namesState.tab === "all" ? {} : { source: namesState.tab }).then(function (done) {
        var byId = {};
        (done.matched || []).forEach(function (n) { byId[n.id] = n; });
        namesState.rows.forEach(function (r) {
          var n = byId[r.n.id];
          if (!n) return;
          r.decided = "Linked to " + (n.person || (r.n.best && r.n.best.name) || "an identity");
          r.n = n;
        });
        say(plural(done.count, "name") + " matched. The pages wait for Update the pages.");
        refreshPeopleNames();
        sayWaiting(); update();
        drawNames();
      }).catch(function (error) { say("Not matched: " + error.message); }).then(release, release);
    }
    function tabCounts() {  // the tabs say what the sidebar says
      sureCount();
      if (!namesState.tabs) return;
      var open = waiting();
      Array.prototype.forEach.call(namesState.tabs.querySelectorAll("button"), function (b) {
        var source = b.getAttribute("data-source");
        b.querySelector("b").textContent = open.filter(function (r) { return source === "all" || r.n.source === source; }).length.toLocaleString();
      });
    }
    function hints() {  // "Or type a few letters of a name…" once, on the topmost open row
      var top = null;
      Array.prototype.forEach.call(namesBody.querySelectorAll(".row"), function (row) {
        var input = row.querySelector("input");
        if (!input) return;
        input.placeholder = top ? "" : "Or type a few letters of a name…";
        top = top || row;
      });
    }
    function fillName(r) {
      var n = r.n, box = r.box;
      box.textContent = "";
      box.classList.toggle("decided", !!r.decided);
      var name = el("div", "nc"); name.appendChild(el("b", "", n.name)); name.appendChild(el("div", "sub", itemsText(n)));
      if (n.first_document) {  // look at what the name came from before matching it
        var see = el("a", "view", "View a document");
        see.href = documentHref(n.first_document.file_path);
        see.title = n.first_document.title + (n.first_document.date ? " (" + n.first_document.date + ")" : "");
        see.addEventListener("click", function (event) { if (event.button || event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); peek(r); });
        name.appendChild(see);
      }
      var where = el("div", "nc"); where.appendChild(el("span", "where", NAME_WHERE[n.source] || n.source));
      var best = el("div", "nc");
      if (n.best) { best.appendChild(document.createTextNode(n.best.name)); best.appendChild(el("div", "sub", n.best.reason.charAt(0).toUpperCase() + n.best.reason.slice(1))); }
      else { best.appendChild(document.createTextNode("No match")); best.appendChild(el("div", "sub", "Not in the box yet")); }
      var who = el("div", "nc");
      if (r.decided) {
        who.appendChild(el("span", "decision", r.decided));
        var undo = el("button", "undo", "Undo"); undo.type = "button";
        undo.addEventListener("click", function () { undoName(r); });
        who.appendChild(undo);
      } else {
        var pick = el("div", "pick");
        if (n.best) {
          var go = el("button", "go", "Match " + n.best.name); go.type = "button";
          go.addEventListener("click", function () { decide(r, "identities.match", { found: n.id, person: n.best.person_id }, "Linked to " + n.best.name); });
          pick.appendChild(go);
        }
        var input = el("input"); input.type = "text"; input.value = r.typed || ""; input.setAttribute("aria-label", "Identity for " + n.name); input.autocomplete = "off";
        var options = el("div", "options"); options.hidden = true;
        input.addEventListener("input", function () { r.typed = input.value; suggestNames(r, options); });
        pick.appendChild(input); pick.appendChild(options);
        who.appendChild(pick);
        suggestNames(r, options);
      }
      [name, where, best, who].forEach(function (c) { box.appendChild(c); });
    }
    // The first document of a name, over the page, with the way to confirm: Match the best match, or Close.
    function documentHref(path) { return encodeURI(path).replace(/#/g, "%23"); }
    var peeking = null;
    function peek(r) {
      var d = r.n.first_document;
      if (!d) return;
      if (!peeking) {
        peeking = el("dialog", "names-peek");
        peeking.setAttribute("aria-label", "A document of this name");
        peeking.innerHTML = '<div class="bar"><span class="what"></span><span class="grow"></span>' +
          '<button type="button" class="confirm"></button><a class="away" target="_blank" rel="noopener">Open in its own window</a>' +
          '<button type="button" class="close">Close</button></div><iframe title="Document"></iframe>';
        document.body.appendChild(peeking);
        peeking.querySelector(".close").addEventListener("click", function () { peeking.close(); });
        peeking.addEventListener("close", function () { peeking.querySelector("iframe").src = "about:blank"; });
        peeking.addEventListener("click", function (event) { if (event.target === peeking) peeking.close(); });
      }
      var href = documentHref(d.path || d.file_path);
      peeking.querySelector(".what").textContent = r.n.name + ": " + d.title + (d.date ? " (" + d.date + ")" : "");
      peeking.querySelector("iframe").src = href;
      peeking.querySelector(".away").href = href;
      var confirm = peeking.querySelector(".confirm"), best = r.n.best;
      var again = confirm.cloneNode(false);  // (a fresh button: no old click handler)
      confirm.parentNode.replaceChild(again, confirm);
      again.hidden = !best || !!r.decided;
      if (best && !r.decided) {
        again.textContent = "Match " + best.name;
        again.addEventListener("click", function () {
          peeking.close();
          decide(r, "identities.match", { found: r.n.id, person: best.person_id }, "Linked to " + best.name);
        });
      }
      peeking.showModal();
      (again.hidden ? peeking.querySelector(".close") : again).focus();
    }
    function suggestNames(r, options) {
      options.textContent = "";
      var typed = (r.typed || "").trim(), key = fold(typed);
      options.hidden = !typed;
      if (!typed) return;
      namesState.people.filter(function (p) { return fold(p.name).indexOf(key) >= 0; }).slice(0, 4).forEach(function (p) {
        var b = el("button", "", p.name); b.type = "button"; b.appendChild(el("small", "", "Merge into this identity"));
        b.addEventListener("click", function () { decide(r, "identities.match", { found: r.n.id, person: p.id }, "Linked to " + p.name); });
        options.appendChild(b);
      });
      var make = el("button", "", "Create “" + typed + "” as a new identity"); make.type = "button"; make.style.fontWeight = "600";
      make.appendChild(el("small", "", "New"));
      make.addEventListener("click", function () {
        decide(r, "identities.new", { found: r.n.id, name: typed }, "New identity: " + typed);
      });
      options.appendChild(make);
    }
    function decide(r, method, params, text) {
      if (blocked()) return;
      var release = hold();
      say("Saving…");
      rpc(method, params).then(function (result) {
        r.decided = text;
        r.n = result.name || r.n;
        if (method === "identities.new" && params.name) namesState.people = namesState.people.concat([{ id: -1 - namesState.people.length, name: params.name, items: 0 }]);
        say(r.n.name + " " + (method === "identities.new" ? "is now an identity." : "is matched.") + " The pages wait for Update the pages.");
        refreshPeopleNames();
        sayWaiting(); tabCounts(); update(); fillName(r); hints();
        if (namesState.tab !== "all" && !waiting().some(function (x) { return x.n.source === namesState.tab; })) drawNames();
      }).catch(function (error) { say("Not saved: " + error.message); }).then(release, release);
    }
    function undoName(r) {
      if (blocked()) return;
      var release = hold();
      rpc("identities.undo", { found: r.n.id }).then(function (result) {
        r.decided = null; r.n = result.name || r.n; r.typed = "";
        refreshPeopleNames();
        sayWaiting(); update(); drawNames();
      }).catch(function (error) { say("Not undone: " + error.message); }).then(release, release);
    }
    function refreshPeopleNames() {  // the identities to merge into: one made a moment ago is among them
      rpc("people.list", {}).then(function (found) { namesState.people = (found.people || []).filter(function (p) { return !p.is_owner; }); });
    }
    Array.prototype.forEach.call(document.querySelectorAll(".sidebar [data-served], #names[data-served]"), function (el2) { el2.hidden = !CAIXA; });

    marks();
    show((location.hash || (overview ? "#dashboard" : "#all")).slice(1));

    // --- The rest of the long lists -------------------------------------------------------------
    function piecesOf(root) {
      try { return JSON.parse((root && root.getAttribute("data-pieces")) || "[]"); } catch (e) { return []; }
    }
    var peopleRoot = document.getElementById("people"), groupsRoot = document.querySelector("#groups .gallery"), mailRoot = document.getElementById("mail");
    var morePeople = piecesOf(peopleRoot), moreGroups = piecesOf(groupsRoot), moreMail = piecesOf(mailRoot);
    if (morePeople.length || moreGroups.length || moreMail.length) {
      complete = false;
      update();
      Promise.all([
        morePeople.length ? loadRows("identities", morePeople) : [],
        moreGroups.length ? loadRows("groups", moreGroups) : [],
        moreMail.length ? loadRows("mail", moreMail) : []
      ]).then(function (parts) {
        elementsOf(parts[0]).forEach(function (tile) {
          tile.setAttribute("data-order", String(tiles.length));
          tiles.push(tile);
          wrap(tile);
        });
        groupAll = groupAll.concat(elementsOf(parts[1]));
        mailAll = mailAll.concat(elementsOf(parts[2]));
        bigPeople = tiles.length > LIMIT; bigGroups = groupAll.length > LIMIT; bigMail = mailAll.length > LIMIT;
        if (bigPeople) {
          tiles.forEach(function (tile) { cell(tile).hidden = false; });  // (the wall decides what is on the page, not this)
          peopleWall = makeWall(peopleRoot, "grid", function () { tools(); });
          peopleRoot.textContent = "";
        }
        if (bigGroups) { groupsWall = makeWall(groupsRoot, "grid"); groupsRoot.textContent = ""; }
        if (bigMail) {
          var rowsList = document.createElement("ul");
          rowsList.className = "rows";
          Array.prototype.slice.call(mailRoot.querySelectorAll("h3.account, ul")).forEach(function (el) { el.parentNode.removeChild(el); });
          mailRoot.classList.add("big");
          var note = mailRoot.querySelector(".more");
          mailRoot.insertBefore(rowsList, note);
          mailWall = makeWall(rowsList, "list");
        }
        if (!bigGroups) groupAll.forEach(function (tile) { if (!tile.parentNode) groupsRoot.appendChild(tile); });
        if (!bigMail) {  // (the rest of a mail list that is not long: after the first screen's rows)
          var firstList = mailRoot.querySelector("ul");
          mailAll.forEach(function (li) { if (!li.parentNode && firstList) firstList.appendChild(li); });
        }
        if (!bigPeople) {
          tiles.forEach(function (tile) { if (!cell(tile).parentNode) peopleRoot.appendChild(cell(tile)); });
        }
        complete = true;
        syncCategories();
        if (!CAIXA) learnKnown(tiles.filter(function (t) { return t.getAttribute("data-name") !== null; })
          .map(function (t) { return { name: t.getAttribute("data-name"), detail: "" }; }));
        show(view);
      });
    }
    var queued = false;
    function layOut(force) {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () {
        queued = false;
        if (peopleWall) { if (force) peopleWall.reset(); else peopleWall.draw(false); }
        if (groupsWall) { if (force) groupsWall.reset(); else groupsWall.draw(false); }
        if (mailWall) { if (force) mailWall.reset(); else mailWall.draw(false); }
      });
    }
    window.addEventListener("scroll", function () { layOut(false); }, { passive: true });
    window.addEventListener("resize", function () { layOut(true); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
