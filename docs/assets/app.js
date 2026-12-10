/* Vitalsol — data loading and page rendering.
   Renders instantly from the bundled snapshot, then swaps in the live report
   written by the collector (the `data` branch of the repo). */
(function (root) {
  "use strict";

  var LIVE_URL = "https://raw.githubusercontent.com/amaylvia-gitseries/vitalsol/data/report.json";
  var LAUNCHPADS = [
    { id: "pump-fun", name: "Pump.fun", slot: 1 },
    { id: "meteora-dbc", name: "Meteora DBC", slot: 2 },
    { id: "raydium-launchlab", name: "Raydium LaunchLab", slot: 3 }
  ];
  var CHECKPOINTS = [[60, "1-hour"], [360, "6-hour"], [1440, "24-hour"], [4320, "72-hour"], [10080, "7-day"]];
  var C = root.VitalsolChart;

  /* ---------- helpers ---------- */
  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }
  function el(name, className, text) {
    var n = document.createElement(name);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }
  function fmtInt(n) { return Math.round(n).toLocaleString("en-US"); }
  function fmtPct(v) { return C.pct(v); }
  function fmtDuration(min) {
    if (min < 1) return { value: "<1", unit: "min" };
    if (min < 10) return { value: min.toFixed(1), unit: "min" };
    if (min < 120) return { value: String(Math.round(min)), unit: "min" };
    if (min < 2880) return { value: (min / 60).toFixed(1), unit: "hours" };
    return { value: (min / 1440).toFixed(1), unit: "days" };
  }
  function fmtDurationText(min) { var d = fmtDuration(min); return d.value + " " + d.unit; }
  function num(v) { return typeof v === "number" && isFinite(v) ? v : null; }
  function timeAgo(date) {
    var s = Math.max(0, (Date.now() - date.getTime()) / 1000);
    if (s < 90) return "just now";
    if (s < 3600) return Math.round(s / 60) + " minutes ago";
    if (s < 172800) { var h = Math.round(s / 3600); return h + (h === 1 ? " hour ago" : " hours ago"); }
    return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }
  function dateText(iso) {
    var d = new Date(iso + "T00:00:00Z");
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  }

  /* ---------- data ---------- */
  function normalize(raw) {
    var out = { launchpads: [], total: 0, generatedAt: null };
    if (!raw || typeof raw !== "object") return out;
    if (typeof raw.generated_at === "string") {
      var g = new Date(raw.generated_at);
      if (!isNaN(g)) out.generatedAt = g;
    }
    LAUNCHPADS.forEach(function (lp) {
      var r = raw[lp.id];
      if (!r || num(r.n) == null || !r.survival_pct) return;
      var points = Object.keys(r.survival_pct).map(Number).filter(function (m) {
        return isFinite(m) && num(r.survival_pct[m]) != null;
      }).sort(function (a, b) { return a - b; }).map(function (m) { return { m: m, pct: r.survival_pct[m] }; });
      if (!points.length) return;
      out.launchpads.push({
        id: lp.id, name: lp.name, slot: lp.slot, n: r.n, points: points,
        median: num(r.median_lifespan_min), v1k: num(r.vol24_ge_1k_pct),
        v10k: num(r.vol24_ge_10k_pct), grad: num(r.graduated_pct)
      });
      out.total += r.n;
    });
    return out;
  }
  function by(rep, id) { return rep.launchpads.filter(function (l) { return l.id === id; })[0]; }
  function pointAt(lp, m) { return lp.points.filter(function (p) { return p.m === m; })[0]; }
  function longest(rep) {
    var m = 0;
    rep.launchpads.forEach(function (l) { l.points.forEach(function (p) { if (p.m > m) m = p.m; }); });
    return m;
  }
  function chartSeries(rep) {
    return rep.launchpads.map(function (l) { return { id: l.id, name: l.name, slot: l.slot, points: l.points }; });
  }

  function start(render) {
    var snap = root.VITALSOL_SNAPSHOT;
    var base = normalize(snap && snap.report);
    base.asOf = snap && snap.as_of;
    render(base, "loading");
    var ctl = root.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 10000);
    fetch(LIVE_URL, { cache: "no-cache", signal: ctl ? ctl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error("status " + r.status); return r.json(); })
      .then(function (raw) {
        var rep = normalize(raw);
        if (!rep.launchpads.length) throw new Error("empty report");
        rep.asOf = base.asOf;
        render(rep, "live");
      })
      .catch(function () { render(base, "fallback"); })
      .then(function () { clearTimeout(timer); });
  }

  function statusText(rep, state) {
    if (state === "live") {
      return rep.generatedAt ? "Live data, updated " + timeAgo(rep.generatedAt) + "." : "Live data from the collector, refreshed about every ten minutes.";
    }
    var when = rep.asOf ? " from " + dateText(rep.asOf) : "";
    if (state === "fallback") return "Live data could not be loaded. Showing the saved snapshot" + when + ".";
    return "Loading the latest numbers. Showing the saved snapshot" + when + " for now.";
  }

  /* ---------- shared bits ---------- */
  function bind(map) {
    $$("[data-bind]").forEach(function (n) { var k = n.getAttribute("data-bind"); if (k in map) n.textContent = map[k]; });
  }
  function key(slot) { return el("span", "key s" + slot); }

  function renderTable(host, rep, caption) {
    var cps = [];
    rep.launchpads.forEach(function (l) { l.points.forEach(function (p) { if (cps.indexOf(p.m) < 0) cps.push(p.m); }); });
    cps.sort(function (a, b) { return a - b; });
    host.innerHTML = "";
    var table = el("table");
    table.appendChild(el("caption", null, caption));
    var thead = el("thead"), hr = el("tr");
    hr.appendChild(el("th", null, "Launchpad")).setAttribute("scope", "col");
    cps.forEach(function (m) { var th = el("th", null, "After " + C.longTime(m)); th.setAttribute("scope", "col"); hr.appendChild(th); });
    thead.appendChild(hr); table.appendChild(thead);
    var tbody = el("tbody");
    rep.launchpads.forEach(function (l) {
      var tr = el("tr"), th = el("th"); th.setAttribute("scope", "row");
      th.appendChild(key(l.slot)); th.appendChild(document.createTextNode(l.name));
      tr.appendChild(th);
      cps.forEach(function (m) { var p = pointAt(l, m); tr.appendChild(el("td", null, p ? fmtPct(p.pct) : "n/a")); });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody); host.appendChild(table);
  }

  function setupChart(host, rep, opts) {
    if (!host) return;
    var cfg = { series: chartSeries(rep), highlight: opts.highlight || null, label: opts.label };
    if (host._chart) host._chart.update(cfg);
    else host._chart = C.create(host, cfg);
  }

  /* ---------- pages ---------- */
  var pages = {};

  function checkpointsOf(rep) {
    var cps = [];
    rep.launchpads.forEach(function (l) { l.points.forEach(function (p) { if (cps.indexOf(p.m) < 0) cps.push(p.m); }); });
    return cps.sort(function (a, b) { return a - b; });
  }

  pages.overview = function (rep, state) {
    if (!rep.launchpads.length) return;
    bind({ total: fmtInt(rep.total), updated: statusText(rep, state) });
    var cps = checkpointsOf(rep);
    var lpSel = $("#pick-lp"), ageSel = $("#pick-age");
    var prevLp = lpSel.value, prevAge = ageSel.value;
    function opt(sel, value, label) { var o = el("option", null, label); o.value = value; sel.appendChild(o); }
    lpSel.innerHTML = ""; ageSel.innerHTML = "";
    rep.launchpads.forEach(function (l) { opt(lpSel, l.id, l.name); });
    opt(ageSel, "0", "less than " + C.longTime(cps[0]));
    cps.slice(0, -1).forEach(function (m) { opt(ageSel, String(m), C.longTime(m)); });
    lpSel.value = by(rep, prevLp) ? prevLp : rep.launchpads[0].id;
    var want = prevAge && prevAge !== "30 minutes" ? prevAge : (cps.indexOf(30) >= 0 ? "30" : String(cps[1] || cps[0]));
    ageSel.value = $$("option", ageSel).some(function (o) { return o.value === want; }) ? want : "0";

    function update() {
      var lp = by(rep, lpSel.value), age = +ageSel.value;
      var start = age === 0 ? { pct: 100 } : pointAt(lp, age);
      var bars = $("#bars"); bars.innerHTML = "";
      if (!start || start.pct <= 0) { $("#answer-head").textContent = "Not enough launches to say."; return; }
      $("#answer-head").textContent = age === 0
        ? "Out of 100 " + lp.name + " launches, this many were still trading after:"
        : "Out of 100 " + lp.name + " launches that were still trading after " + C.longTime(age) + ", this many were still trading after:";
      cps.filter(function (m) { return m > age; }).forEach(function (m) {
        var p = pointAt(lp, m); if (!p) return;
        var rate = Math.min(100, p.pct / start.pct * 100);
        var li = el("li");
        li.appendChild(el("span", "bar-label", C.longTime(m)));
        var track = el("span", "bar-track"), fill = el("span", "bar-fill");
        fill.style.width = rate.toFixed(1) + "%"; track.appendChild(fill); li.appendChild(track);
        var val = el("span", "bar-value"); val.appendChild(el("strong", null, rate < 1 ? "<1" : String(Math.round(rate))));
        val.appendChild(document.createTextNode(" of 100")); li.appendChild(val);
        bars.appendChild(li);
      });
      var math = $("#math"), m1 = cps.filter(function (m) { return m > age && pointAt(lp, m); })[0];
      if (math && m1 != null) {
        var q = pointAt(lp, m1), r1 = Math.min(100, q.pct / start.pct * 100);
        math.textContent = (age === 0
          ? fmtPct(q.pct) + " of " + fmtInt(lp.n) + " " + lp.name + " launches made a trade at least " + C.longTime(m1) + " after being created, so about " + Math.round(r1) + " in 100."
          : fmtPct(q.pct) + " of launches were still trading after " + C.longTime(m1) + ". Divided by the " + fmtPct(start.pct) + " that were still trading after " + C.longTime(age) + ", that is about " + Math.round(r1) + " in 100.")
          + " Each launch was followed from its first 12 minutes, so launches that died early are included.";
      }
      $("#answer-note").textContent = "Based on " + fmtInt(lp.n) + " " + lp.name + " launches followed since 5 December. This describes past launches. It cannot tell you what a particular token will do.";
    }
    lpSel.onchange = update; ageSel.onchange = update; update();

    $("#legend").innerHTML = "";
    rep.launchpads.forEach(function (l) {
      var li = el("li"); li.appendChild(key(l.slot)); li.appendChild(document.createTextNode(l.name));
      $("#legend").appendChild(li);
    });
    setupChart($("#chart"), rep, { label: "Share of launches still trading, by time since launch, for " + rep.launchpads.map(function (l) { return l.name; }).join(", ") + "." });
    renderTable($("#chart-table"), rep, "Share of launches still trading, by time since launch");

    var L = longest(rep);
    var cols = $("#findings"); cols.innerHTML = "";
    rep.launchpads.forEach(function (l) {
      var c = el("div", "column");
      var h = el("h3"); h.appendChild(key(l.slot)); h.appendChild(document.createTextNode(l.name)); c.appendChild(h);
      var md = fmtDuration(l.median || 0);
      c.appendChild(el("p", "big", md.value + " " + md.unit));
      c.appendChild(el("p", "big-label", "Half of launches stop trading within this time"));
      var ul = el("ul", "facts");
      function fact(v, text) { if (v == null) return; var li = el("li"); li.appendChild(el("strong", null, fmtPct(v))); li.appendChild(document.createTextNode(" " + text)); ul.appendChild(li); }
      var p1 = pointAt(l, 60), pl = pointAt(l, L);
      if (p1) fact(p1.pct, "are still trading after 1 hour");
      if (pl) fact(pl.pct, "are still trading after " + C.longTime(L));
      fact(l.v1k, "saw $1,000 or more traded in their first day");
      c.appendChild(ul);
      var a = el("a", "link-strong", l.name + " in detail"); a.href = "launchpads.html#" + l.id;
      c.appendChild(a);
      cols.appendChild(c);
    });
  };

  pages.launchpads = function (rep, state) {
    var L = longest(rep);
    bind({ updated: statusText(rep, state), total: fmtInt(rep.total) });
    var meteora = by(rep, "meteora-dbc"), pump = by(rep, "pump-fun");
    bind({
      "meteora-grad": meteora && meteora.grad != null ? fmtPct(meteora.grad) : "a high share",
      "pump-grad": pump && pump.grad != null ? fmtPct(pump.grad) : "a low share"
    });
    $$("[data-lp]").forEach(function (sec) {
      var lp = by(rep, sec.getAttribute("data-lp"));
      if (!lp) return;
      var f = $(".figures", sec); f.innerHTML = "";
      function fig(label, value) {
        var wrap = el("div"); wrap.appendChild(el("dt", null, label)); wrap.appendChild(el("dd", null, value)); f.appendChild(wrap);
      }
      $("[data-n]", sec).textContent = fmtInt(lp.n);
      fig("Half stop trading within", fmtDurationText(lp.median || 0));
      var p1 = pointAt(lp, 60), pl = pointAt(lp, L);
      if (p1) fig("Still trading after 1 hour", fmtPct(p1.pct));
      if (pl) fig("Still trading after " + C.longTime(L), fmtPct(pl.pct));
      if (lp.v1k != null) fig("Saw $1,000+ traded in first day", fmtPct(lp.v1k));
      if (lp.v10k != null) fig("Saw $10,000+ traded in first day", fmtPct(lp.v10k));
      if (lp.grad != null) fig("Graduated to a regular pool", fmtPct(lp.grad));
      setupChart($(".chart", sec), rep, { highlight: lp.id, label: "Share of " + lp.name + " launches still trading, by time since launch, with the other launchpads in grey." });
      renderTable($(".table-host", sec), rep, "Share of launches still trading, by time since launch");
    });
  };

  pages.method = function (rep) {
    var L = longest(rep), name = "24-hour";
    for (var i = 0; i < CHECKPOINTS.length; i++) { if (CHECKPOINTS[i][0] >= L) { name = CHECKPOINTS[i][1]; break; } }
    var meteora = by(rep, "meteora-dbc"), pump = by(rep, "pump-fun");
    bind({
      "latest-checkpoint": name,
      "meteora-grad": meteora && meteora.grad != null ? fmtPct(meteora.grad) : "a high share",
      "pump-grad": pump && pump.grad != null ? fmtPct(pump.grad) : "a low share"
    });
  };

  pages.data = function (rep, state) {
    bind({ updated: statusText(rep, state), total: fmtInt(rep.total) });
    var st = $("#status"); if (st) st.setAttribute("data-state", state === "live" ? "live" : state === "fallback" ? "fallback" : "loading");

    var host = $("#data-table"); host.innerHTML = "";
    var cps = [];
    rep.launchpads.forEach(function (l) { l.points.forEach(function (p) { if (cps.indexOf(p.m) < 0) cps.push(p.m); }); });
    cps.sort(function (a, b) { return a - b; });
    var table = el("table");
    table.appendChild(el("caption", null, "One row per launchpad. Survival columns show the share of launches still trading after that time."));
    var thead = el("thead");
    var r1 = el("tr");
    [["Launchpad", 1, 2], ["Launches", 1, 2], ["Half stop trading within", 1, 2]].forEach(function (c) {
      var th = el("th", null, c[0]); th.setAttribute("rowspan", c[2]); th.setAttribute("scope", "col"); r1.appendChild(th);
    });
    var g1 = el("th", null, "Still trading after"); g1.setAttribute("colspan", cps.length); g1.setAttribute("scope", "colgroup"); r1.appendChild(g1);
    var g2 = el("th", null, "Other measures"); g2.setAttribute("colspan", 3); g2.setAttribute("scope", "colgroup"); r1.appendChild(g2);
    thead.appendChild(r1);
    var r2 = el("tr");
    cps.forEach(function (m) { var th = el("th", null, C.longTime(m).replace(/ minutes?$/, " min")); th.setAttribute("scope", "col"); r2.appendChild(th); });
    ["Saw $1k+ traded", "Saw $10k+ traded", "Graduated"].forEach(function (t) { var th = el("th", null, t); th.setAttribute("scope", "col"); r2.appendChild(th); });
    thead.appendChild(r2);
    table.appendChild(thead);
    var tb = el("tbody");
    rep.launchpads.forEach(function (l) {
      var tr = el("tr"), th = el("th"); th.setAttribute("scope", "row");
      th.appendChild(key(l.slot)); th.appendChild(document.createTextNode(l.name)); tr.appendChild(th);
      tr.appendChild(el("td", null, fmtInt(l.n)));
      tr.appendChild(el("td", null, fmtDurationText(l.median || 0)));
      cps.forEach(function (m) { var p = pointAt(l, m); tr.appendChild(el("td", null, p ? fmtPct(p.pct) : "n/a")); });
      tr.appendChild(el("td", null, l.v1k != null ? fmtPct(l.v1k) : "n/a"));
      tr.appendChild(el("td", null, l.v10k != null ? fmtPct(l.v10k) : "n/a"));
      tr.appendChild(el("td", null, l.grad != null ? fmtPct(l.grad) : "n/a"));
      tb.appendChild(tr);
    });
    table.appendChild(tb); host.appendChild(table);

    /* CSV download built from the numbers on screen */
    var btn = $("#csv");
    if (btn) {
      var head = ["launchpad", "launches", "median_lifespan_min"];
      cps.forEach(function (m) { head.push("still_trading_after_" + m + "min_pct"); });
      head.push("vol24_ge_1k_pct", "vol24_ge_10k_pct", "completed_curve_pct");
      var rows = [head];
      rep.launchpads.forEach(function (l) {
        var row = [l.id, l.n, l.median == null ? "" : l.median];
        cps.forEach(function (m) { var p = pointAt(l, m); row.push(p ? p.pct : ""); });
        row.push(l.v1k == null ? "" : l.v1k, l.v10k == null ? "" : l.v10k, l.grad == null ? "" : l.grad);
        rows.push(row);
      });
      var csv = rows.map(function (r) { return r.join(","); }).join("\n") + "\n";
      if (btn._url) URL.revokeObjectURL(btn._url);
      btn._url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
      btn.href = btn._url;
    }
  };

  /* ---------- boot ---------- */
  function boot() {
    var page = document.body.getAttribute("data-page");
    var fn = pages[page];
    if (fn) start(fn);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();

  root.Vitalsol = { LIVE_URL: LIVE_URL };
})(window);
