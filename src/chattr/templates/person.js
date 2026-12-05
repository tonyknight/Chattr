/* A person's page: the left bar's years and sources narrow the entries (together), the chips beside
   Reset say what is chosen, one calendar of months follows the choice and a click on a month goes to
   its entries; the choice is kept in the address. Served by Caixa, a search field looks inside the
   texts of this person's items too; from disk it says it needs Caixa. Without this script every
   entry and every link works as it always did. */
(function () {
  var bar = document.querySelector(".identity > .bar");
  if (!bar) return;
  document.documentElement.classList.add("js");  // (the page lays itself out as a left bar and a column)
  var entries = Array.prototype.slice.call(document.querySelectorAll("main article.entry"));
  var days = Array.prototype.slice.call(document.querySelectorAll("main .day"));
  var blocks = Array.prototype.slice.call(document.querySelectorAll("main .year-block, main .undated-docs"));
  var row = document.querySelector(".filter-row"), chipBox = row.querySelector(".chips"), count = row.querySelector(".count");
  var resetLink = row.querySelector(".reset-link");
  var calendar = document.querySelector(".week-calendar"), rows = calendar.querySelector(".rows"), calendarTitle = calendar.querySelector(".calendar-title");
  var search = document.querySelector(".search-row"), inside = search.querySelector(".inside"), note = search.querySelector(".inside-note");
  var panel = document.querySelector(".hits-panel");
  var CAIXA = /^https?:$/.test(location.protocol) && location.pathname.indexOf("/box/") === 0;
  var WRITABLE = CAIXA && !/(?:^|;\s*)caixa-mode=read-only(?:;|$)/.test(document.cookie);  // (a box open read-only offers no tool; reading still works)
  var title = document.querySelector("header h1").textContent;
  var state = { years: [], sources: [], days: null, shown: 0 };
  bar.hidden = false; row.hidden = false; calendar.hidden = false;
  function fold(text) { return (text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
  function yearOf(entry) { return (entry.getAttribute("data-date") || "").slice(0, 4); }
  function passes(entry, ignoreSources) {
    var year = yearOf(entry), source = entry.getAttribute("data-source");
    if (state.years.length && state.years.indexOf(year) < 0) return false;
    if (!ignoreSources && state.sources.length && state.sources.indexOf(source) < 0) return false;
    if (state.days && state.days.indexOf(entry.getAttribute("data-date")) < 0) return false;
    return true;
  }
  function filtered() { return state.years.length > 0 || state.sources.length > 0; }
  function address() {
    var query = [];
    if (state.years.length) query.push("years=" + state.years.join(","));
    if (state.sources.length) query.push("sources=" + state.sources.join(","));
    try { history.replaceState(null, "", location.pathname + (query.length ? "?" + query.join("&") : "") + location.hash); } catch (e) { /* (some browsers keep the address of a file) */ }
  }
  function chip(label, remove) {
    var button = document.createElement("button");
    button.type = "button"; button.className = "chip"; button.textContent = label + " ×";
    button.setAttribute("aria-label", "Remove " + label);
    button.addEventListener("click", remove);
    chipBox.appendChild(button);
  }
  function toggle(list, value) { var at = list.indexOf(value); if (at >= 0) list.splice(at, 1); else list.push(value); }
  function render() {
    // entries
    var shown = 0;
    entries.forEach(function (entry) { var ok = passes(entry); entry.hidden = !ok; if (ok) shown += 1; });
    days.forEach(function (day) { day.hidden = !day.querySelector("article.entry:not([hidden])"); });
    blocks.forEach(function (block) { block.hidden = !block.querySelector("article.entry:not([hidden])"); });
    // the bar's toggles and the chips
    Array.prototype.forEach.call(bar.querySelectorAll("[data-year]"), function (b) { b.setAttribute("aria-pressed", state.years.indexOf(b.getAttribute("data-year")) >= 0 ? "true" : "false"); });
    Array.prototype.forEach.call(bar.querySelectorAll("[data-source]"), function (b) { b.setAttribute("aria-pressed", state.sources.indexOf(b.getAttribute("data-source")) >= 0 ? "true" : "false"); });
    chipBox.textContent = "";
    state.years.forEach(function (y) { chip(y, function () { toggle(state.years, y); render(); }); });
    state.sources.forEach(function (s) {
      var button = bar.querySelector('[data-source="' + s + '"]');
      chip(button ? button.getAttribute("data-name") : s, function () { toggle(state.sources, s); render(); });
    });
    count.textContent = filtered() || state.days ? shown.toLocaleString() + " item" + (shown === 1 ? "" : "s") : "All " + shown.toLocaleString() + " items";
    resetLink.hidden = !(filtered() || state.days);
    // the search field appears once something is chosen
    search.hidden = !filtered();
    if (!CAIXA) { inside.disabled = true; note.textContent = "Opened from disk: years and sources filter; reading inside the texts needs Caixa."; }
    else note.textContent = "Narrows the entries to the days with a match.";
    weeks();
    address();
  }
  // one calendar: a row of months for each chosen year (or every year), darker for more entries, the
  // months named once beneath, each centred under its box
  var NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  function weeks() {
    var wanted = state.years.length ? state.years.slice().sort() : Array.prototype.map.call(bar.querySelectorAll("[data-year]"), function (b) { return b.getAttribute("data-year"); });
    calendarTitle.textContent = state.years.length ? "Month by month, the years you chose" : "Month by month, every year";
    var counts = {}, firsts = {};
    entries.forEach(function (entry) {
      var date = entry.getAttribute("data-date");
      if (!date || !passes(entry)) return;
      var key = date.slice(0, 4) + ":" + (Number(date.slice(5, 7)) - 1);
      counts[key] = (counts[key] || 0) + 1;
      if (!firsts[key]) firsts[key] = entry;
    });
    // seven shades, spread by how the months drawn are distributed: half where a count ranks among them (equal counts
    // share a shade; a few busy months do not turn the quiet ones into one colour), half how big it is on a log scale
    // between the smallest and the largest (a month of 371 stays apart from one of 6)
    var sorted = Object.keys(counts).map(function (k) { return counts[k]; }).sort(function (a, b) { return a - b; });
    var shades = {}, low = sorted.length ? Math.log(sorted[0]) : 0, high = sorted.length ? Math.log(sorted[sorted.length - 1]) : 0;
    sorted.forEach(function (n, at) {
      if (shades[n] !== undefined) return;
      var equal = sorted.lastIndexOf(n) - at + 1;
      var rank = (at + equal / 2) / sorted.length, size = high > low ? (Math.log(n) - low) / (high - low) : 0.5;
      shades[n] = Math.min(7, 1 + Math.floor((rank + size) / 2 * 7));
    });
    rows.textContent = "";
    wanted.forEach(function (year) {
      var line = document.createElement("div"); line.className = "row";
      var label = document.createElement("span"); label.className = "y"; label.textContent = year;
      var grid = document.createElement("div"); grid.className = "months";
      for (var m = 0; m < 12; m++) {
        var cell = document.createElement("button"); cell.type = "button";
        var n = counts[year + ":" + m];
        if (n) {
          cell.className = "l" + shades[n];
          cell.setAttribute("data-n", n);
          cell.title = FULL[m] + " " + year + ": " + n + " item" + (n === 1 ? "" : "s");
          (function (target) { cell.addEventListener("click", function () { target.scrollIntoView({ block: "start" }); }); })(firsts[year + ":" + m]);
        } else cell.tabIndex = -1;
        grid.appendChild(cell);
      }
      line.appendChild(label); line.appendChild(grid); rows.appendChild(line);
    });
    var footer = document.createElement("div"); footer.className = "row legend";
    var gap = document.createElement("span"); gap.className = "y";
    var names = document.createElement("div"); names.className = "months";
    NAMES.forEach(function (name) { var span = document.createElement("span"); span.textContent = name; names.appendChild(span); });
    footer.appendChild(gap); footer.appendChild(names); rows.appendChild(footer);
  }
  bar.addEventListener("click", function (event) {
    var y = event.target.closest("[data-year]"), s = event.target.closest("[data-source]");
    if (y) toggle(state.years, y.getAttribute("data-year"));
    else if (s) toggle(state.sources, s.getAttribute("data-source"));
    else if (event.target.closest(".all-years")) state.years = [];
    else if (event.target.closest(".all-sources")) state.sources = [];
    else if (event.target.closest(".reset")) clearAll();
    else return;
    state.days = null; panel.hidden = true; inside.value = "";
    render();
  });
  function clearAll() { state.years = []; state.sources = []; state.days = null; panel.hidden = true; inside.value = ""; }
  resetLink.addEventListener("click", function () { clearAll(); render(); });
  // the choice kept in the address
  (function () {
    var query = location.search.slice(1).split("&");
    query.forEach(function (part) {
      var pair = part.split("=");
      if (pair[0] === "years") state.years = decodeURIComponent(pair[1] || "").split(",").filter(Boolean);
      if (pair[0] === "sources") state.sources = decodeURIComponent(pair[1] || "").split(",").filter(Boolean);
    });
  })();
  // --- served: look inside the texts ---
  var timer = null;
  function rpc(method, params) {
    return fetch("/api/caixa/rpc", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
      body: JSON.stringify({ method: method, params: params }) }).then(function (r) { return r.json(); }).then(function (reply) {
      if (!reply.ok) throw new Error((reply.error && reply.error.message) || "Caixa refused."); return reply.result;
    });
  }
  function marked(parent, snippet) {
    String(snippet || "").split(/(\[[^\]]*\])/).forEach(function (part) {
      if (/^\[[^\]]*\]$/.test(part)) { var mark = document.createElement("mark"); mark.textContent = part.slice(1, -1); parent.appendChild(mark); }
      else if (part) parent.appendChild(document.createTextNode(part));
    });
  }
  function found(hits) {
    var set = {};
    hits.forEach(function (h) { if (h.date) set[h.date] = true; });
    state.days = Object.keys(set);
    panel.hidden = false; panel.textContent = "";
    var head = document.createElement("div");
    head.textContent = hits.length ? hits.length + " place" + (hits.length === 1 ? "" : "s") + " found inside the texts" : "Nothing found inside the texts.";
    panel.appendChild(head);
    var list = document.createElement("ul");
    hits.slice(0, 40).forEach(function (h) {
      var li = document.createElement("li");
      var link = document.createElement("a"); link.href = "#date-" + h.date; link.textContent = h.date;
      li.appendChild(link); li.appendChild(document.createTextNode(" · " + (h.service || "PDF") + " · ")); marked(li, h.snippet);
      list.appendChild(li);
    });
    panel.appendChild(list);
    if (!hits.length) state.days = [];
    render();
  }
  inside.addEventListener("input", function () {
    clearTimeout(timer);
    var query = inside.value.trim();
    if (!CAIXA) return;
    if (!query) { state.days = null; panel.hidden = true; render(); return; }
    timer = setTimeout(function () {
      var names = state.sources.map(function (s) { var b = bar.querySelector('[data-source="' + s + '"]'); return b ? b.getAttribute("data-name") : s; });
      var wantsDocuments = !state.sources.length || state.sources.indexOf("pdf") >= 0;
      var messages = names.filter(function (n) { return n !== "PDF"; });
      var calls = [];
      if (!state.sources.length || messages.length) calls.push(rpc("search.text", { query: query, person: title, years: state.years, sources: messages, limit: 300 }).then(function (r) { return r.hits; }));
      if (wantsDocuments) calls.push(rpc("documents.search", { query: query, author: title, limit: 100 }).then(function (r) {
        return r.hits.filter(function (h) { return !state.years.length || state.years.indexOf(String(h.date || "").slice(0, 4)) >= 0; }).map(function (h) { return { date: h.date, service: "PDF", snippet: h.snippet }; });
      }).catch(function () { return []; }));
      Promise.all(calls).then(function (parts) { found([].concat.apply([], parts)); })
        .catch(function (error) { panel.hidden = false; panel.textContent = "The search could not be done: " + error.message; });
    }, 350);
  });
  // --- served: the tools beside the name ---
  var tools = bar.querySelector(".tools");
  if (tools && WRITABLE) {
    tools.hidden = false;
    var said = tools.querySelector(".said"), toolPanel = tools.querySelector(".tool-panel");
    function after(text) { said.textContent = text; }
    function me() {
      return rpc("people.list", {}).then(function (r) {
        var found = (r.people || r).filter(function (p) { return p.name === title; })[0];
        if (!found) throw new Error("not found");
        return { mine: found, all: (r.people || r) };
      });
    }
    function field(label, placeholder) {
      toolPanel.textContent = ""; toolPanel.hidden = false;
      var input = document.createElement("input");
      input.type = "text"; input.placeholder = placeholder; input.setAttribute("aria-label", label); input.autocomplete = "off";
      toolPanel.appendChild(input); input.focus();
      return input;
    }
    function openMerge() {
      var input = field("Merge into", "Type a few letters of the name to merge into");
      var list = document.createElement("ul"); toolPanel.appendChild(list);
      var known = null;
      function show() {
        var typed = fold(input.value.trim());
        list.textContent = "";
        if (!typed || !known) return;
        known.all.filter(function (p) { return p.id !== known.mine.id && fold(p.name).indexOf(typed) >= 0; }).slice(0, 6).forEach(function (p) {
          var li = document.createElement("li"), button = document.createElement("button");
          button.type = "button"; button.textContent = p.name;
          var small = document.createElement("small"); small.textContent = " " + p.items + " items";
          button.appendChild(small);
          button.addEventListener("click", function () {
            if (!window.confirm("Merge " + title + " into " + p.name + "? " + title + " stops being a separate page; everything moves to " + p.name + ".")) return;
            rpc("people.merge", { source: known.mine.id, target: p.id }).then(function () {
              toolPanel.hidden = true; after("Merged into " + p.name + ". The pages wait for Update the pages.");
            }).catch(function (e) { after("Could not merge: " + e.message); });
          });
          li.appendChild(button); list.appendChild(li);
        });
      }
      input.addEventListener("input", show);
      me().then(function (loaded) { known = loaded; show(); })
        .catch(function (e) { after("Could not look up the people: " + e.message); });
    }
    function openHandles() {
      var input = field("Add a name or handle", "Another name, number or address this identity uses");
      var service = document.createElement("select"); service.setAttribute("aria-label", "On which service");
      Array.prototype.forEach.call(bar.querySelectorAll("[data-source][data-name]"), function (b) {
        if (b.getAttribute("data-name") === "PDF") return;
        var o = document.createElement("option"); o.textContent = b.getAttribute("data-name"); service.appendChild(o);
      });
      var add = document.createElement("button"); add.type = "button"; add.textContent = "Add";
      var list = document.createElement("ul");
      toolPanel.appendChild(service); toolPanel.appendChild(add); toolPanel.appendChild(list);
      me().then(function (known) {
        function load() {
          rpc("people.names", { person: known.mine.id }).then(function (r) {
            list.textContent = "";
            r.names.forEach(function (n) {
              var li = document.createElement("li"); li.textContent = n.value;
              var small = document.createElement("small"); small.textContent = " " + n.kind + (n.service ? " on " + n.service : "");
              li.appendChild(small); list.appendChild(li);
            });
          });
        }
        load();
        add.addEventListener("click", function () {
          var value = input.value.trim();
          if (!value) return;
          rpc("people.link", { service: service.value || "", identifier: value, person: known.mine.id }).then(function () {
            input.value = ""; after("Saved. The pages wait for Update the pages."); load();
          }).catch(function (e) { after("Could not save: " + e.message); });
        });
      }).catch(function (e) { after("Could not look up the names: " + e.message); });
    }
    tools.addEventListener("click", function (event) {
      var rename = event.target.closest(".rename");
      if (event.target.closest(".merge")) { openMerge(); return; }
      if (event.target.closest(".handles")) { openHandles(); return; }
      if (rename) {
        var name = window.prompt("Rename " + title + " to:", title);
        if (!name || !name.trim() || name.trim() === title) return;
        rpc("people.list", {}).then(function (r) {
          var me = (r.people || r).filter(function (p) { return p.name === title; })[0];
          if (!me) throw new Error("not found");
          return rpc("people.rename", { person: me.id, name: name.trim() });
        }).then(function () { after("Renamed. The pages wait for Update the pages."); }).catch(function (e) { after("Could not rename: " + e.message); });
      }
    });
  }
  render();
})();
