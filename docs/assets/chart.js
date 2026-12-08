/* Vitalsol survival chart: share of launches still trading, by time since launch.
   Hand-drawn SVG, no dependencies. Time runs on a log axis because most of the
   action happens in the first hour. */
(function (root) {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";

  function svg(name, attrs, parent) {
    var node = document.createElementNS(NS, name);
    for (var k in attrs) node.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(node);
    return node;
  }
  function html(name, className, text) {
    var node = document.createElement(name);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function shortTime(m) {
    if (m < 60) return m + "m";
    if (m < 1440) return +(m / 60).toFixed(1) + "h";
    return +(m / 1440).toFixed(1) + "d";
  }
  function longTime(m) {
    function unit(v, name) { v = +v.toFixed(1); return v + " " + name + (v === 1 ? "" : "s"); }
    if (m < 60) return unit(m, "minute");
    if (m < 1440) return unit(m / 60, "hour");
    return unit(m / 1440, "day");
  }
  function pct(v) { return (Math.round(v * 10) / 10).toFixed(1) + "%"; }

  /* options: { series: [{id,name,slot,points:[{m,pct}]}], highlight: id|null, label: string } */
  function createChart(host, options) {
    var state = { idx: -1, width: 0, geo: null };
    host.classList.add("chart");
    var tip = html("div", "chart-tip"); tip.hidden = true;
    var live = html("div", "sr-only"); live.setAttribute("aria-live", "polite");
    var stage = html("div", "chart-stage");
    host.innerHTML = "";
    host.appendChild(stage); host.appendChild(tip); host.appendChild(live);

    function xs() {
      var set = {};
      options.series.forEach(function (s) { s.points.forEach(function (p) { set[p.m] = true; }); });
      return Object.keys(set).map(Number).sort(function (a, b) { return a - b; });
    }

    function draw() {
      var W = Math.max(280, Math.floor(host.clientWidth));
      state.width = W;
      var compact = W < 560;
      var multi = !options.highlight && options.series.length > 1;
      var endLabels = multi && !compact;
      var H = compact ? 300 : Math.round(Math.max(340, Math.min(430, W * 0.38)));
      var m = { top: 14, right: endLabels ? 132 : 18, bottom: 36, left: compact ? 40 : 48 };
      var iw = W - m.left - m.right, ih = H - m.top - m.bottom;
      var ticksM = xs();
      if (!ticksM.length) { stage.innerHTML = ""; return; }
      var lo = Math.log(ticksM[0]), hi = Math.log(ticksM[ticksM.length - 1]);
      var padX = 10;
      function X(v) { return m.left + padX + (hi === lo ? 0 : (Math.log(v) - lo) / (hi - lo)) * (iw - 2 * padX); }
      function Y(p) { return m.top + ih - (p / 100) * ih; }
      state.geo = { m: m, iw: iw, ih: ih, X: X, Y: Y, ticksM: ticksM, H: H };

      stage.innerHTML = "";
      var root = svg("svg", {
        "class": "chart-svg", viewBox: "0 0 " + W + " " + H, width: W, height: H,
        role: "group", tabindex: "0", "aria-roledescription": "line chart",
        "aria-label": options.label + " Use the left and right arrow keys to move between time points."
      }, stage);

      /* grid and y axis */
      [0, 25, 50, 75, 100].forEach(function (t) {
        svg("line", { "class": t === 0 ? "axis-line" : "grid-line", x1: m.left, x2: W - m.right, y1: Y(t), y2: Y(t) }, root);
        var lbl = svg("text", { "class": "tick-text", x: m.left - 8, y: Y(t), "text-anchor": "end", "dominant-baseline": "central" }, root);
        lbl.textContent = t + "%";
      });

      /* x ticks, thinned so labels never touch */
      var kept = [], lastX = -1e9;
      ticksM.forEach(function (v) { if (X(v) - lastX >= 42) { kept.push(v); lastX = X(v); } });
      var final = ticksM[ticksM.length - 1];
      if (kept[kept.length - 1] !== final) {
        if (X(final) - X(kept[kept.length - 1]) < 42 && kept.length > 1) kept.pop();
        kept.push(final);
      }
      kept.forEach(function (v) {
        svg("line", { "class": "axis-line", x1: X(v), x2: X(v), y1: Y(0), y2: Y(0) + 5 }, root);
        var t = svg("text", { "class": "tick-text", x: X(v), y: Y(0) + 20, "text-anchor": "middle" }, root);
        t.textContent = shortTime(v);
      });

      /* series: faint ones first, highlight / others on top */
      var ordered = options.series.slice().sort(function (a, b) {
        return (isFaint(a) ? 0 : 1) - (isFaint(b) ? 0 : 1);
      });
      function isFaint(s) { return options.highlight && s.id !== options.highlight; }

      ordered.forEach(function (s) {
        var g = svg("g", { "class": "series s" + s.slot + (isFaint(s) ? " faint" : "") }, root);
        var d = s.points.map(function (p, i) { return (i ? "L" : "M") + X(p.m).toFixed(1) + " " + Y(p.pct).toFixed(1); }).join("");
        svg("path", { "class": "series-line", d: d }, g);
        if (!isFaint(s)) {
          s.points.forEach(function (p) {
            svg("circle", { "class": "dot", "data-m": p.m, cx: X(p.m), cy: Y(p.pct), r: 4 }, g);
          });
        }
      });

      /* direct labels */
      if (endLabels) {
        var items = options.series.map(function (s) {
          var last = s.points[s.points.length - 1];
          return { s: s, y: Y(last.pct), x: X(last.m), ty: Y(last.pct) };
        }).sort(function (a, b) { return a.y - b.y; });
        var gap = 19, maxY = Y(0) - 4, minY = m.top + 6;
        for (var i = 1; i < items.length; i++) if (items[i].ty < items[i - 1].ty + gap) items[i].ty = items[i - 1].ty + gap;
        var over = items[items.length - 1].ty - maxY;
        if (over > 0) {
          items[items.length - 1].ty = maxY;
          for (var j = items.length - 2; j >= 0; j--) items[j].ty = Math.min(items[j].ty, items[j + 1].ty - gap);
        }
        if (items[0].ty < minY) items[0].ty = minY;
        items.forEach(function (it) {
          var g = svg("g", { "class": "s" + it.s.slot }, root);
          if (Math.abs(it.ty - it.y) > 3) svg("line", { "class": "leader", x1: it.x + 7, y1: it.y, x2: it.x + 15, y2: it.ty }, g);
          var t = svg("text", { "class": "end-label", x: it.x + 19, y: it.ty, "dominant-baseline": "central" }, g);
          t.textContent = it.s.name;
        });
      } else if (options.highlight) {
        var hs = options.series.filter(function (s) { return s.id === options.highlight; })[0];
        if (hs && hs.points.length) {
          var a = hs.points[0], z = hs.points[hs.points.length - 1];
          var t1 = svg("text", { "class": "value-label", x: X(a.m) + 2, y: Y(a.pct) - 12, "text-anchor": "start" }, root);
          t1.textContent = pct(a.pct);
          var t2 = svg("text", { "class": "value-label", x: X(z.m), y: Y(z.pct) - 12, "text-anchor": "end" }, root);
          t2.textContent = pct(z.pct);
        }
      }

      /* hover layer */
      var cross = svg("line", { "class": "crosshair", y1: m.top, y2: Y(0), x1: 0, x2: 0, visibility: "hidden" }, root);
      var hit = svg("rect", { x: m.left, y: 0, width: iw + (endLabels ? 0 : m.right), height: H - m.bottom + 8, fill: "transparent", "pointer-events": "all" }, root);

      function nearest(clientX) {
        var box = root.getBoundingClientRect();
        var px = (clientX - box.left) * (W / box.width);
        var best = 0, bd = 1e9;
        ticksM.forEach(function (v, i) { var d = Math.abs(X(v) - px); if (d < bd) { bd = d; best = i; } });
        return best;
      }
      function show(i, announce) {
        state.idx = i;
        var v = ticksM[i], x = X(v);
        cross.setAttribute("x1", x); cross.setAttribute("x2", x); cross.setAttribute("visibility", "visible");
        root.querySelectorAll(".dot").forEach(function (c) {
          var on = +c.getAttribute("data-m") === v;
          c.setAttribute("r", on ? 6 : 4);
        });
        tip.innerHTML = "";
        var textBits = [];
        tip.appendChild(html("div", "tip-head", "After " + longTime(v)));
        options.series.forEach(function (s) {
          var p = s.points.filter(function (q) { return q.m === v; })[0];
          if (!p) return;
          var row = html("div", "tip-row" + (isFaint(s) ? " dim" : ""));
          var key = html("span", "key s" + s.slot);
          row.appendChild(key);
          row.appendChild(html("strong", null, pct(p.pct)));
          row.appendChild(html("span", "name", s.name));
          tip.appendChild(row);
          textBits.push(s.name + " " + pct(p.pct));
        });
        tip.hidden = false;
        var w = tip.offsetWidth, left = x + 16;
        if (left + w > W - 4) left = x - w - 16;
        if (left < 4) left = 4;
        tip.style.left = left + "px";
        tip.style.top = (m.top + 8) + "px";
        if (announce) live.textContent = "After " + longTime(v) + ": " + textBits.join(", ");
      }
      function hide() {
        state.idx = -1; tip.hidden = true; cross.setAttribute("visibility", "hidden");
        root.querySelectorAll(".dot").forEach(function (c) { c.setAttribute("r", 4); });
      }

      hit.addEventListener("pointermove", function (e) { show(nearest(e.clientX), false); });
      hit.addEventListener("pointerdown", function (e) { show(nearest(e.clientX), false); });
      hit.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") hide(); });
      root.addEventListener("keydown", function (e) {
        var n = ticksM.length, i = state.idx;
        if (e.key === "ArrowRight") i = i < 0 ? 0 : Math.min(n - 1, i + 1);
        else if (e.key === "ArrowLeft") i = i < 0 ? n - 1 : Math.max(0, i - 1);
        else if (e.key === "Home") i = 0;
        else if (e.key === "End") i = n - 1;
        else if (e.key === "Escape") { hide(); return; }
        else return;
        e.preventDefault(); show(i, true);
      });
      root.addEventListener("blur", hide);
      document.addEventListener("pointerdown", function onDoc(e) {
        if (!document.body.contains(host)) { document.removeEventListener("pointerdown", onDoc); return; }
        if (!host.contains(e.target)) hide();
      });
    }

    var raf = 0;
    function schedule() { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }
    if (root.ResizeObserver) {
      new ResizeObserver(function () {
        if (Math.floor(host.clientWidth) !== state.width) schedule();
      }).observe(host);
    } else {
      root.addEventListener("resize", schedule);
    }
    draw();

    return {
      update: function (next) {
        options.series = next.series; if ("highlight" in next) options.highlight = next.highlight;
        if (next.label) options.label = next.label;
        draw();
      }
    };
  }

  root.VitalsolChart = { create: createChart, shortTime: shortTime, longTime: longTime, pct: pct };
})(window);
