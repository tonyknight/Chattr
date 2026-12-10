/* The box's find box: at the top of the sidebar, on the index and the box's other pages. From disk it
   finds names, other names, titles and tags in the find index (`.data/find-<letter>-<n>.js`, see
   find.py), loading only the pieces for the letter typed. When Caixa serves the page it also looks
   inside messages, mail and documents and says what each result is. Without this script the box
   does not show: it only works with it. */
(function () {
  var form = document.querySelector("form.find");
  if (!form) return;
  var input = form.querySelector(".find-input"), results = form.querySelector(".find-results"), label = form.querySelector("label");
  var Caixa = window.Caixa = window.Caixa || {};
  var waiting = Caixa.waiting = Caixa.waiting || {};  // (shared with the index's own list pieces)
  if (!Caixa.piece) Caixa.piece = function (data) {
    var resolve = waiting[data.key + "#" + data.n];
    if (resolve) { delete waiting[data.key + "#" + data.n]; resolve(data); }
  };
  var SERVED = /^https?:$/.test(location.protocol), CAIXA = SERVED && location.pathname.indexOf("/box/") === 0;
  var home = form.getAttribute("data-home") || "index.html";
  var base = home.slice(0, Math.max(0, home.length - "index.html".length));
  var FOUND = [["identity", "Identities"], ["group", "Group Texts"], ["document", "Documents"], ["tag", "Tags"],
               ["post", "Posts"], ["album", "Albums"]];
  var SHOWN = 8, PREFIX = "Caixa.piece(";
  form.hidden = false;
  document.body.appendChild(results);  // (out of the sidebar, whose own link styles are not for these)
  if (CAIXA) {
    if (label) label.firstChild.textContent = "Search everything";
    input.placeholder = "Names, titles, words…";
  }
  function fold(text) { return String(text || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }
  function letterOf(word) {
    var c = fold(word).charAt(0);
    if (c >= "a" && c <= "z") return c;
    return /[0-9]/.test(c) ? "0" : "_";
  }
  function onePiece(key, href, n) {
    if (SERVED) {
      return fetch(href, { credentials: "same-origin" }).then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.text();
      }).then(function (text) {
        if (text.slice(0, PREFIX.length) !== PREFIX) throw new Error("not a piece");
        return JSON.parse(text.slice(PREFIX.length, text.lastIndexOf(")")));
      });
    }
    return new Promise(function (resolve, reject) {
      waiting[key + "#" + n] = resolve;
      var script = document.createElement("script");
      script.src = href;
      script.onerror = function () { delete waiting[key + "#" + n]; reject(new Error("missing")); };
      document.head.appendChild(script);
    });
  }
  function load(key, hrefs) {
    return Promise.all(hrefs.map(function (href, i) {
      return onePiece(key, href, i + 1).then(function (data) { return data.rows || []; }, function () { return []; });
    })).then(function (parts) { return [].concat.apply([], parts); });
  }
  var manifest = null, letters = {}, asked = 0, timer = null;
  function pieces() {
    if (!manifest) manifest = load("find", [base + ".data/find-1.js"]).then(function (rows) {
      var found = {};
      rows.forEach(function (row) { found[row.l] = row.p; });
      return found;
    });
    return manifest;
  }
  function rowsFor(letter) {  // only the letter typed is loaded
    if (!letters[letter]) letters[letter] = pieces().then(function (found) {
      var hrefs = (found[letter] || []).map(function (href) { return base + href; });
      return hrefs.length ? load("find-" + letter, hrefs) : [];
    });
    return letters[letter];
  }
  function matches(row, words) {
    var have = [row.n].concat(row.a || []).join(" ").split(/\s+/).map(fold);
    return words.every(function (word) { return have.some(function (h) { return h.indexOf(word) === 0; }); });
  }
  function el(tag, className, text) {
    var e = document.createElement(tag);
    if (className) e.className = className;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function marked(text) {  // a snippet, its matches between [ and ]
    var span = el("small");
    String(text || "").split(/(\[[^\]]*\])/).forEach(function (part) {
      if (/^\[.*\]$/.test(part)) span.appendChild(el("mark", "", part.slice(1, -1)));
      else if (part) span.appendChild(document.createTextNode(part));
    });
    return span;
  }
  function group(name, items) {
    var section = el("section", "find-group");
    section.appendChild(el("h3", "", name));
    var list = el("ul");
    items.slice(0, SHOWN).forEach(function (item) {
      var li = el("li"), link = el("a", "", item.label);
      link.href = item.href;
      li.appendChild(link);
      if (item.under) li.appendChild(typeof item.under === "string" ? el("small", "", item.under) : item.under);
      list.appendChild(li);
    });
    if (items.length > SHOWN) list.appendChild(el("li", "more", "and " + (items.length - SHOWN).toLocaleString() + " more"));
    section.appendChild(list);
    return section;
  }
  function place() {  // beside the sidebar (below the box on a narrow window)
    var side = form.closest(".sidebar") || form, at = input.getBoundingClientRect(), edge = side.getBoundingClientRect();
    var narrow = window.innerWidth < 760;
    results.style.left = (narrow ? 12 : edge.right + 10) + "px";
    results.style.top = (narrow ? at.bottom + 6 : Math.max(8, at.top)) + "px";
    results.style.width = Math.min(36 * 16, window.innerWidth - (narrow ? 24 : edge.right + 24)) + "px";
    results.style.maxHeight = (window.innerHeight - parseFloat(results.style.top) - 16) + "px";
  }
  function show(found, inside) {
    results.textContent = "";
    FOUND.forEach(function (kind) {
      var items = found.filter(function (row) { return row.k === kind[0]; })
        .map(function (row) { return { label: row.n, href: base + row.h, under: row.s }; });
      if (items.length) results.appendChild(group(kind[1], items));
    });
    if (inside) {
      if (inside.texts.length) results.appendChild(group("Inside messages and mail", inside.texts.map(function (hit) {
        return { label: hit.service + " · " + hit.date, href: hit.file_path ? base + encodeURI(hit.file_path) + (hit.anchor || "") : "#", under: marked(hit.snippet) };
      })));
      if (inside.documents.length) results.appendChild(group("Inside documents", inside.documents.map(function (hit) {
        return { label: (hit.title || hit.original_filename || "Document") + ", page " + hit.page,
                 href: base + encodeURI(hit.file_path || "") + "#page=" + hit.page, under: marked(hit.snippet) };
      })));
    }
    if (!results.childNodes.length) results.appendChild(el("p", "find-none", inside === undefined ? "Nothing is called that." : "Nothing found."));
    place();
    results.hidden = false;
  }
  function rpc(method, params) {
    return fetch("/api/caixa/rpc", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
      body: JSON.stringify({ method: method, params: params }) }).then(function (r) { return r.json(); }).then(function (reply) {
      if (!reply.ok) throw new Error("refused");
      return reply.result;
    });
  }
  function run() {
    var text = input.value.trim(), n = ++asked;
    clearTimeout(timer);
    if (!text) { results.hidden = true; results.textContent = ""; return Promise.resolve(null); }
    var words = fold(text).split(/\s+/).filter(Boolean);
    var local = rowsFor(letterOf(words[0])).then(function (rows) { return rows.filter(function (row) { return matches(row, words); }); });
    return local.then(function (found) {
      if (n !== asked) return null;
      show(found, CAIXA ? { texts: [], documents: [] } : undefined);
      if (!CAIXA) return found;
      return new Promise(function (resolve) {
        timer = setTimeout(function () {  // (inside the texts: asked of Caixa once typing pauses)
          Promise.all([
            rpc("search.text", { query: text, limit: 10 }).then(function (r) { return r.hits || []; }, function () { return []; }),
            rpc("documents.search", { query: text, limit: 10 }).then(function (r) { return r.hits || []; }, function () { return []; })
          ]).then(function (both) {
            if (n === asked) show(found, { texts: both[0], documents: both[1] });
            resolve(found);
          });
        }, 250);
      });
    });
  }
  input.addEventListener("input", function () { run(); });
  input.addEventListener("keydown", function (event) { if (event.key === "Escape") { input.value = ""; run(); } });
  input.addEventListener("focus", function () { if (input.value.trim()) run(); });
  form.addEventListener("submit", function (event) { event.preventDefault(); run(); });
  document.addEventListener("click", function (event) { if (!form.contains(event.target) && !results.contains(event.target)) results.hidden = true; });
  window.addEventListener("resize", function () { if (!results.hidden) place(); });
})();
