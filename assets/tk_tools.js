/* Terrace Contour Mechanization — alat tambahan peta web (rev 0.3)
 * Alat ukur (jarak / luas / titik), cari BLOK, cetak (print layout ala NextGIS), tema tampilan,
 * buka halaman terlindungi password, dan peluncur tampilan 3D / 2D (tk3d.js).
 * Butuh window.TK dari index.html. Dipakai bersama tk3d.js lewat window.TKX. */
(function () {
  "use strict";
  function start() {
    var TK = window.TK, map = TK.map, CFG = TK.CFG, el = TK.el;
    var TKX = window.TKX = window.TKX || {};
    var LS = TK.LS;
    function fmt(v, d) { return Number(v).toLocaleString("id-ID", {minimumFractionDigits: d, maximumFractionDigits: d}); }
    function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]; }); }
    function stop(box) { L.DomEvent.disableClickPropagation(box); L.DomEvent.disableScrollPropagation(box); }

    // ------------------------------------------------------------------ proyeksi UTM (WGS84, Snyder) + DMS
    var A = 6378137.0, F = 1 / 298.257223563, E2 = F * (2 - F), EP2 = E2 / (1 - E2), K0 = 0.9996;
    function utmZone(lon) { return Math.floor((lon + 180) / 6) + 1; }
    function utm(lat, lon, zone) {
      zone = zone || 50; var l0 = ((zone - 1) * 6 - 180 + 3) * Math.PI / 180;
      var p = lat * Math.PI / 180, l = lon * Math.PI / 180;
      var N = A / Math.sqrt(1 - E2 * Math.sin(p) * Math.sin(p)), T = Math.tan(p) * Math.tan(p);
      var C = EP2 * Math.cos(p) * Math.cos(p), Aa = Math.cos(p) * (l - l0);
      var e4 = E2 * E2, e6 = e4 * E2;
      var M = A * ((1 - E2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * p - (3 * E2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * Math.sin(2 * p)
        + (15 * e4 / 256 + 45 * e6 / 1024) * Math.sin(4 * p) - (35 * e6 / 3072) * Math.sin(6 * p));
      var x = K0 * N * (Aa + (1 - T + C) * Math.pow(Aa, 3) / 6 + (5 - 18 * T + T * T + 72 * C - 58 * EP2) * Math.pow(Aa, 5) / 120);
      var y = K0 * (M + N * Math.tan(p) * (Aa * Aa / 2 + (5 - T + 9 * C + 4 * C * C) * Math.pow(Aa, 4) / 24
        + (61 - 58 * T + T * T + 600 * C - 330 * EP2) * Math.pow(Aa, 6) / 720));
      var k = K0 * (1 + (1 + C) * Aa * Aa / 2 + (5 - 4 * T + 42 * C + 13 * C * C - 28 * EP2) * Math.pow(Aa, 4) / 24);
      return {E: x + 500000, N: lat < 0 ? y + 10000000 : y, k: k, zone: zone, south: lat < 0};
    }
    function utmInv(E, N, zone, south) {
      zone = zone || 50; var l0 = ((zone - 1) * 6 - 180 + 3) * Math.PI / 180;
      var x = E - 500000, y = south ? N - 10000000 : N;
      var e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2)), M = y / K0;
      var mu = M / (A * (1 - E2 / 4 - 3 * E2 * E2 / 64 - 5 * E2 * E2 * E2 / 256));
      var p1 = mu + (3 * e1 / 2 - 27 * Math.pow(e1, 3) / 32) * Math.sin(2 * mu) + (21 * e1 * e1 / 16 - 55 * Math.pow(e1, 4) / 32) * Math.sin(4 * mu)
        + (151 * Math.pow(e1, 3) / 96) * Math.sin(6 * mu) + (1097 * Math.pow(e1, 4) / 512) * Math.sin(8 * mu);
      var C1 = EP2 * Math.cos(p1) * Math.cos(p1), T1 = Math.tan(p1) * Math.tan(p1);
      var N1 = A / Math.sqrt(1 - E2 * Math.sin(p1) * Math.sin(p1)), R1 = A * (1 - E2) / Math.pow(1 - E2 * Math.sin(p1) * Math.sin(p1), 1.5);
      var D = x / (N1 * K0);
      var lat = p1 - (N1 * Math.tan(p1) / R1) * (D * D / 2 - (5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * EP2) * Math.pow(D, 4) / 24
        + (61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * EP2 - 3 * C1 * C1) * Math.pow(D, 6) / 720);
      var lon = l0 + (D - (1 + 2 * T1 + C1) * Math.pow(D, 3) / 6 + (5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * EP2 + 24 * T1 * T1) * Math.pow(D, 5) / 120) / Math.cos(p1);
      return {lat: lat * 180 / Math.PI, lon: lon * 180 / Math.PI};
    }
    function dms(v, pos, neg) {
      var h = v < 0 ? neg : pos; v = Math.abs(v); var d = Math.floor(v), mf = (v - d) * 60, m = Math.floor(mf), s = (mf - m) * 60;
      if (s >= 59.995) { s = 0; m += 1; } if (m >= 60) { m = 0; d += 1; }
      return d + "°" + String(m).padStart(2, "0") + "′" + s.toFixed(2).padStart(5, "0") + "″ " + h;
    }
    TKX.utm = utm; TKX.utmInv = utmInv; TKX.dms = dms;

    // ------------------------------------------------------------------ grid DTM (dipakai alat ukur Z & tampilan 3D)
    var DEMS = {};
    TKX.dem = function (site) {
      var m = CFG.dem.filter(function (d) { return d.site === site; })[0]; if (!m) return Promise.reject(new Error("tanpa DTM"));
      if (!DEMS[site]) DEMS[site] = fetch(m.url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then(function (buf) {
          var q = new Uint16Array(buf); var g = {meta: m, q: q};
          g.z = function (E, N) {  // bilinear; NaN di luar / nodata
            var fx = (E - m.x0) / m.cx - 0.5, fy = (m.y0 - N) / m.cy - 0.5;
            var i = Math.floor(fx), j = Math.floor(fy); if (i < 0 || j < 0 || i >= m.nx - 1 || j >= m.ny - 1) return NaN;
            var a = q[j * m.nx + i], b = q[j * m.nx + i + 1], c = q[(j + 1) * m.nx + i], d = q[(j + 1) * m.nx + i + 1];
            if (!a || !b || !c || !d) { var s = 0, n = 0; [a, b, c, d].forEach(function (v) { if (v) { s += v; n++; } }); if (!n) return NaN; return m.zmin + (s / n - 1) * m.scale; }
            var tx = fx - i, ty = fy - j;
            var v = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
            return m.zmin + (v - 1) * m.scale; };
          return g; })
        .catch(function (e) { delete DEMS[site]; throw e; });
      return DEMS[site];
    };
    TKX.siteAt = function (E, N) {
      var r = null; CFG.dem.forEach(function (m) { if (E >= m.x0 && E <= m.x0 + m.nx * m.cx && N <= m.y0 && N >= m.y0 - m.ny * m.cy) r = r || m.site; });
      return r; };
    function zAt(E, N) { var s = TKX.siteAt(E, N); if (!s) return Promise.resolve(NaN);
      return TKX.dem(s).then(function (g) { return g.z(E, N); }, function () { return NaN; }); }

    // ------------------------------------------------------------------ perhitungan ukur (dipakai 2D & 3D)
    // titik = [lat, lon]; jarak & luas di UTM zona 50 dikoreksi faktor skala k (hasil = di permukaan elipsoid)
    function proj(pts) { var z = 50; return pts.map(function (p) { return utm(p[0], p[1], z); }); }
    TKX.measureCalc = function (type, pts) {
      var u = proj(pts), r = {type: type, n: pts.length};
      var len = 0, segs = [];
      for (var i = 1; i < u.length; i++) { var k = (u[i].k + u[i - 1].k) / 2;
        var d = Math.hypot(u[i].E - u[i - 1].E, u[i].N - u[i - 1].N) / k; segs.push(d); len += d; }
      r.length = len; r.segs = segs;
      if (type === "area" && u.length >= 3) {
        var s = 0, km = 0; for (i = 0; i < u.length; i++) { var j = (i + 1) % u.length; s += u[i].E * u[j].N - u[j].E * u[i].N; km += u[i].k; }
        km /= u.length; r.area = Math.abs(s) / 2 / (km * km);
        r.perimeter = len + Math.hypot(u[0].E - u[u.length - 1].E, u[0].N - u[u.length - 1].N) / ((u[0].k + u[u.length - 1].k) / 2);
      }
      return r;
    };
    // nilai 3D dari grid DTM: panjang permukaan, luas permukaan, Z titik, beda tinggi
    TKX.measure3d = function (type, pts) {
      var u = proj(pts); if (!u.length) return Promise.resolve({});
      var s = TKX.siteAt(u[0].E, u[0].N); if (!s) return Promise.resolve({out: true});
      return TKX.dem(s).then(function (g) {
        var m = g.meta, res = {site: s};
        if (type === "point") { res.z = g.z(u[0].E, u[0].N); return res; }
        var step = Math.min(m.cx, m.cy) / 2, l3 = 0, zs = [], zmin = Infinity, zmax = -Infinity;
        var path = type === "area" ? u.concat([u[0]]) : u;
        for (var i = 1; i < path.length; i++) {
          var a = path[i - 1], b = path[i], d = Math.hypot(b.E - a.E, b.N - a.N), n = Math.max(1, Math.ceil(d / step));
          var pz = g.z(a.E, a.N);
          for (var t = 1; t <= n; t++) { var E = a.E + (b.E - a.E) * t / n, N = a.N + (b.N - a.N) * t / n, z = g.z(E, N);
            if (isFinite(z) && isFinite(pz)) l3 += Math.hypot(d / n, z - pz); else l3 += d / n;
            if (isFinite(z)) { zmin = Math.min(zmin, z); zmax = Math.max(zmax, z); }
            pz = z; }
        }
        res.length3d = l3; res.zmin = zmin; res.zmax = zmax;
        res.z0 = g.z(u[0].E, u[0].N); res.z1 = g.z(u[u.length - 1].E, u[u.length - 1].N);
        if (type === "area" && u.length >= 3) {  // luas permukaan: sel grid di dalam poligon x sqrt(1 + gx² + gy²)
          var minE = Infinity, maxE = -Infinity, minN = Infinity, maxN = -Infinity;
          u.forEach(function (p) { minE = Math.min(minE, p.E); maxE = Math.max(maxE, p.E); minN = Math.min(minN, p.N); maxN = Math.max(maxN, p.N); });
          var i0 = Math.max(1, Math.floor((minE - m.x0) / m.cx)), i1 = Math.min(m.nx - 2, Math.ceil((maxE - m.x0) / m.cx));
          var j0 = Math.max(1, Math.floor((m.y0 - maxN) / m.cy)), j1 = Math.min(m.ny - 2, Math.ceil((m.y0 - minN) / m.cy));
          var sa = 0, pa = 0, ca = m.cx * m.cy;
          if ((i1 - i0) * (j1 - j0) < 4e6) for (var jj = j0; jj <= j1; jj++) for (var ii = i0; ii <= i1; ii++) {
            var E = m.x0 + (ii + 0.5) * m.cx, N = m.y0 - (jj + 0.5) * m.cy; if (!inPoly(E, N, u)) continue;
            var q = g.q, w = m.nx, c = q[jj * w + ii], l = q[jj * w + ii - 1], rr = q[jj * w + ii + 1], up = q[(jj - 1) * w + ii], dn = q[(jj + 1) * w + ii];
            pa += ca;
            if (c && l && rr && up && dn) { var gx = (rr - l) * m.scale / (2 * m.cx), gy = (up - dn) * m.scale / (2 * m.cy); sa += ca * Math.sqrt(1 + gx * gx + gy * gy); }
            else sa += ca; }
          if (pa > 0) res.surfRatio = sa / pa;
        }
        return res; }, function () { return {out: true}; });
    };
    function inPoly(x, y, u) { var c = false; for (var i = 0, j = u.length - 1; i < u.length; j = i++) {
      if ((u[i].N > y) !== (u[j].N > y) && x < (u[j].E - u[i].E) * (y - u[i].N) / (u[j].N - u[i].N) + u[i].E) c = !c; } return c; }
    function fLen(m) { return m >= 1000 ? fmt(m / 1000, 3) + " km (" + fmt(m, 1) + " m)" : fmt(m, 2) + " m (" + fmt(m / 1000, 4) + " km)"; }
    function fArea(a) { return fmt(a, 1) + " m² = " + fmt(a / 10000, 4) + " ha"; }
    TKX.fLen = fLen; TKX.fArea = fArea;
    TKX.describe = function (type, pts, d3) {  // HTML hasil ukur (2D & 3D sama)
      var r = TKX.measureCalc(type, pts), h = "";
      if (type === "point") { var p = pts[0], u = utm(p[0], p[1], 50);
        h = "<b>Titik / koordinat</b><table class='tkm-t'>" +
          "<tr><td>Lat, Lon (DD)</td><td>" + p[0].toFixed(7) + ", " + p[1].toFixed(7) + "</td></tr>" +
          "<tr><td>DMS</td><td>" + dms(p[0], "LU", "LS") + "<br>" + dms(p[1], "BT", "BB") + "</td></tr>" +
          "<tr><td>UTM 50N (EPSG:32650)</td><td>E " + fmt(u.E, 2) + "<br>N " + fmt(u.N, 2) + "</td></tr>" +
          "<tr><td>Z DTM</td><td>" + (d3 && isFinite(d3.z) ? fmt(d3.z, 2) + " m" : (d3 && d3.out ? "di luar DTM" : "…")) + "</td></tr></table>";
        return h; }
      if (type === "line") {
        h = "<b>Jarak / panjang</b><table class='tkm-t'><tr><td>Total (datar)</td><td><b>" + fLen(r.length) + "</b></td></tr>" +
          "<tr><td>Segmen</td><td>" + r.segs.length + (r.segs.length ? " (terakhir " + fmt(r.segs[r.segs.length - 1], 2) + " m)" : "") + "</td></tr>";
        if (d3 && d3.length3d) h += "<tr><td>Panjang permukaan 3D</td><td>" + fLen(d3.length3d) + "</td></tr>" +
          "<tr><td>Z awal → akhir</td><td>" + fmt(d3.z0, 2) + " → " + fmt(d3.z1, 2) + " m (Δ " + fmt(d3.z1 - d3.z0, 2) + " m)</td></tr>" +
          "<tr><td>Z min – maks</td><td>" + fmt(d3.zmin, 2) + " – " + fmt(d3.zmax, 2) + " m</td></tr>";
        return h + "</table>"; }
      h = "<b>Luas & keliling</b><table class='tkm-t'><tr><td>Luas (datar)</td><td><b>" + (r.area !== undefined ? fArea(r.area) : "min. 3 titik") + "</b></td></tr>" +
        "<tr><td>Keliling</td><td>" + (r.perimeter !== undefined ? fLen(r.perimeter) : fLen(r.length)) + "</td></tr>";
      if (d3 && d3.surfRatio && r.area !== undefined) h += "<tr><td>Luas permukaan 3D</td><td>" + fArea(r.area * d3.surfRatio) + "</td></tr>";
      if (d3 && d3.length3d && r.area !== undefined) h += "<tr><td>Keliling permukaan 3D</td><td>" + fLen(d3.length3d) + "</td></tr>";
      return h + "</table>";
    };

    // ------------------------------------------------------------------ hasil ukur bersama (2D & 3D)
    TKX.meas = []; var measId = 0; var measListeners = [];
    TKX.onMeas = function (f) { measListeners.push(f); };
    function measChanged() { measListeners.forEach(function (f) { try { f(); } catch (e) { console.warn(e); } }); renderMeasList(); draw2d(); }
    TKX.addMeas = function (type, pts) { var m = {id: ++measId, type: type, pts: pts}; TKX.meas.push(m);
      TKX.measure3d(type, pts).then(function (d) { m.d3 = d; measChanged(); }); measChanged(); return m; };
    TKX.delMeas = function (id) { TKX.meas = TKX.meas.filter(function (m) { return m.id !== id; }); measChanged(); };
    TKX.clearMeas = function () { TKX.meas = []; measChanged(); };

    var MC = {line: "#ffd400", area: "#00e5ff", point: "#ff3d00"};
    var measLayer = L.layerGroup().addTo(map), liveLayer = L.layerGroup().addTo(map);
    map.createPane("tk_meas").style.zIndex = 650;
    function draw2d() {
      measLayer.clearLayers();
      TKX.meas.forEach(function (m) {
        var c = MC[m.type], o = {pane: "tk_meas", interactive: false};
        if (m.type === "point") { L.circleMarker(m.pts[0], Object.assign({radius: 6, color: "#000", weight: 2, fillColor: c, fillOpacity: 1}, o)).addTo(measLayer); }
        else {
          L.polyline(m.pts.concat(m.type === "area" ? [m.pts[0]] : []), Object.assign({color: "#000", weight: 5, opacity: 0.55}, o)).addTo(measLayer);
          if (m.type === "area") L.polygon(m.pts, Object.assign({color: c, weight: 2.5, fillColor: c, fillOpacity: 0.18}, o)).addTo(measLayer);
          else L.polyline(m.pts, Object.assign({color: c, weight: 2.5}, o)).addTo(measLayer);
          m.pts.forEach(function (p) { L.circleMarker(p, Object.assign({radius: 3.5, color: "#000", weight: 1, fillColor: "#fff", fillOpacity: 1}, o)).addTo(measLayer); });
        }
        var r = TKX.measureCalc(m.type, m.pts), t;
        if (m.type === "point") { var u = utm(m.pts[0][0], m.pts[0][1], 50); t = "E " + fmt(u.E, 1) + " N " + fmt(u.N, 1) + (m.d3 && isFinite(m.d3.z) ? " Z " + fmt(m.d3.z, 2) : ""); }
        else if (m.type === "line") t = r.length >= 1000 ? fmt(r.length / 1000, 3) + " km" : fmt(r.length, 1) + " m";
        else t = r.area !== undefined ? fmt(r.area / 10000, 4) + " ha" : "";
        var at = m.type === "area" ? L.polygon(m.pts).getBounds().getCenter() : m.pts[m.pts.length - 1];
        L.marker(at, {pane: "tk_meas", interactive: false, icon: L.divIcon({className: "tkm-lab", iconSize: null,
          html: "<span>" + (m.type === "point" ? "" : "#" + m.id + " ") + t + "</span>"})}).addTo(measLayer);
      });
    }

    // ------------------------------------------------------------------ toolbar kiri (ukur, cari, cetak, 3D)
    var SVG = {
      ruler: '<svg viewBox="0 0 24 24" width="19" height="19"><path d="M3 17 17 3l4 4L7 21z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2" stroke="currentColor" stroke-width="1.6"/></svg>',
      search: '<svg viewBox="0 0 24 24" width="19" height="19"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m15.5 15.5 5 5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
      print: '<svg viewBox="0 0 24 24" width="19" height="19"><path d="M7 9V3h10v6M7 17H4v-7a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v7h-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M7 14h10v7H7z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
      cube: '<svg viewBox="0 0 24 24" width="19" height="19"><path d="M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5 M12 12v10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>'
    };
    var TB = L.Control.extend({options: {position: "topleft"}, onAdd: function () {
      var bar = el("div", "leaflet-bar tk-tb"); stop(bar);
      [["ruler", "Ukur jarak, luas, titik koordinat", function () { toggleMeasure(); }],
       ["search", "Cari BLOK (zoom ke blok)", function () { toggleFind(); }],
       ["print", "Cetak peta (layout kertas, skala, legenda)", function () { openPrint(); }],
       ["cube", "Tampilan 3D / 2D (DTM + semua data)", function () { open3d(); }]].forEach(function (b) {
        var a = el("a", "tk-tbb tk-tb-" + b[0], SVG[b[0]]); a.href = "#"; a.title = b[1]; a.setAttribute("role", "button"); a.setAttribute("aria-label", b[1]);
        a.onclick = function (e) { e.preventDefault(); b[2](); }; bar.appendChild(a); });
      return bar; }});
    new TB().addTo(map);
    function tbOn(k, on) { var a = document.querySelector(".tk-tb-" + k); if (a) a.classList.toggle("on", on); }

    // ------------------------------------------------------------------ alat ukur 2D
    var mc = null;  // kartu ukur
    var ms = {mode: null, pts: []};
    function ensureCard() {
      if (mc) return mc;
      mc = el("div", "tk-card tkm"); stop(mc);
      mc.innerHTML = '<div class="tkc-h"><span>' + SVG.ruler + '</span><b>Ukur</b><button type="button" class="tkc-x" title="Tutup">×</button></div>' +
        '<div class="tkm-modes"><button type="button" data-m="line">Jarak / panjang</button><button type="button" data-m="area">Luas &amp; keliling</button>' +
        '<button type="button" data-m="point">Titik / koordinat</button></div>' +
        '<div class="tkm-help"></div><div class="tkm-live"></div>' +
        '<div class="tkm-act"><button type="button" class="tkm-fin">Selesai</button><button type="button" class="tkm-undo">Hapus titik terakhir</button>' +
        '<button type="button" class="tkm-cancel">Batal</button></div><div class="tkm-list"></div>' +
        '<div class="tkm-foot"><button type="button" class="tkm-clear">Hapus semua hasil</button></div>';
      map.getContainer().appendChild(mc);
      mc.querySelector(".tkc-x").onclick = function () { setMode(null); mc.classList.remove("show"); tbOn("ruler", false); };
      mc.querySelectorAll("[data-m]").forEach(function (b) { b.onclick = function () { setMode(ms.mode === b.dataset.m ? null : b.dataset.m); }; });
      mc.querySelector(".tkm-fin").onclick = finish;
      mc.querySelector(".tkm-undo").onclick = function () { ms.pts.pop(); live(); };
      mc.querySelector(".tkm-cancel").onclick = function () { ms.pts = []; live(); };
      mc.querySelector(".tkm-clear").onclick = function () { TKX.clearMeas(); };
      return mc;
    }
    function toggleMeasure() { ensureCard(); var on = !mc.classList.contains("show"); mc.classList.toggle("show", on); tbOn("ruler", on);
      if (on) { closeFind(); if (!ms.mode) setMode("line"); } else setMode(null); }
    var HELP = {line: "Klik titik-titik sepanjang jalan/lintasan, <b>klik ganda</b> (atau tombol Selesai) untuk mengakhiri. Satuan m &amp; km.",
      area: "Klik sudut-sudut poligon, <b>klik ganda</b> untuk menutup. Luas m² &amp; ha, keliling m.",
      point: "Klik satu titik: lat/lon (DD &amp; DMS), UTM 50N, dan Z dari DTM."};
    function setMode(m) {
      ms.mode = m; ms.pts = []; liveLayer.clearLayers();
      var c = map.getContainer(); c.classList.toggle("tk-measuring", !!m);
      if (m) map.doubleClickZoom.disable(); else map.doubleClickZoom.enable();
      if (mc) { mc.querySelectorAll("[data-m]").forEach(function (b) { b.classList.toggle("on", b.dataset.m === m); });
        mc.querySelector(".tkm-help").innerHTML = m ? HELP[m] : "Pilih jenis ukuran.";
        mc.querySelector(".tkm-act").style.display = m && m !== "point" ? "" : "none"; }
      live();
    }
    TKX.setMeasureMode = setMode;
    function live(cursor) {
      liveLayer.clearLayers(); if (!mc) return;
      var pts = ms.pts.slice(); if (cursor && ms.mode !== "point") pts.push(cursor);
      if (ms.mode && ms.mode !== "point" && pts.length) {
        var c = MC[ms.mode], o = {pane: "tk_meas", interactive: false};
        if (ms.mode === "area" && pts.length >= 3) L.polygon(pts, Object.assign({color: c, weight: 2, dashArray: "6 4", fillColor: c, fillOpacity: 0.12}, o)).addTo(liveLayer);
        else L.polyline(pts, Object.assign({color: c, weight: 2.5, dashArray: "6 4"}, o)).addTo(liveLayer);
        ms.pts.forEach(function (p) { L.circleMarker(p, Object.assign({radius: 4, color: "#000", weight: 1, fillColor: c, fillOpacity: 1}, o)).addTo(liveLayer); });
      }
      var lv = mc.querySelector(".tkm-live");
      lv.innerHTML = ms.mode && ms.mode !== "point" && pts.length >= 2 ? TKX.describe(ms.mode, pts) : "";
    }
    function samePx(a, b) { var p = map.latLngToContainerPoint(a), q = map.latLngToContainerPoint(b); return Math.abs(p.x - q.x) < 4 && Math.abs(p.y - q.y) < 4; }
    map.on("click", function (e) {
      if (!ms.mode) return; var ll = [e.latlng.lat, e.latlng.lng];
      if (ms.mode === "point") { TKX.addMeas("point", [ll]); return; }
      if (ms.pts.length && samePx(ms.pts[ms.pts.length - 1], ll)) return;
      ms.pts.push(ll); live(); });
    map.on("mousemove", function (e) { if (ms.mode && ms.mode !== "point" && ms.pts.length) live([e.latlng.lat, e.latlng.lng]); });
    map.on("dblclick", function () { if (ms.mode && ms.mode !== "point") finish(); });
    function finish() {
      if (ms.mode === "line" && ms.pts.length >= 2) TKX.addMeas("line", ms.pts.slice());
      else if (ms.mode === "area" && ms.pts.length >= 3) TKX.addMeas("area", ms.pts.slice());
      ms.pts = []; live(); }
    TKX.finishMeasure = finish;
    document.addEventListener("keydown", function (e) {
      if (!ms.mode || /INPUT|SELECT|TEXTAREA/.test((e.target || {}).tagName || "")) return;
      if (e.key === "Escape") { ms.pts = []; live(); } else if (e.key === "Enter") finish();
      else if (e.key === "Backspace") { ms.pts.pop(); live(); e.preventDefault(); } });
    function renderMeasList() {
      if (!mc) return; var L0 = mc.querySelector(".tkm-list");
      L0.innerHTML = TKX.meas.length ? "" : '<div class="tkm-empty">Belum ada hasil.</div>';
      TKX.meas.slice().reverse().forEach(function (m) {
        var it = el("div", "tkm-it"); it.innerHTML = '<div class="tkm-ih"><span class="tkm-n">#' + m.id + '</span><span class="tkm-sw" style="background:' + MC[m.type] + '"></span>' +
          '<button type="button" class="tkm-z" title="Zoom">⌖</button><button type="button" class="tkm-c" title="Salin">⧉</button><button type="button" class="tkm-d" title="Hapus">×</button></div>' +
          TKX.describe(m.type, m.pts, m.d3);
        it.querySelector(".tkm-d").onclick = function () { TKX.delMeas(m.id); };
        it.querySelector(".tkm-z").onclick = function () { if (m.type === "point") map.setView(m.pts[0], Math.max(map.getZoom(), 17)); else map.fitBounds(L.latLngBounds(m.pts), {padding: [60, 60]}); };
        it.querySelector(".tkm-c").onclick = function () { var t = it.innerText.replace(/[⌖⧉×]/g, "").trim(); if (navigator.clipboard) navigator.clipboard.writeText(t); };
        L0.appendChild(it); });
    }

    // ------------------------------------------------------------------ cari BLOK
    var fc = null, hl = L.layerGroup().addTo(map);
    function blokSites() { return CFG.sites.filter(function (s) { return s.blokFields && s.blokFields.length; }); }
    function loadBlok() { return Promise.all(blokSites().map(function (s) { return TK.load(s.id, "blok").then(function (d) { return {site: s.id, data: d}; }); })); }
    function closeFind() { if (fc) fc.classList.remove("show"); tbOn("search", false); }
    function toggleFind() {
      if (!fc) {
        fc = el("div", "tk-card tkf"); stop(fc);
        var fields = []; blokSites().forEach(function (s) { s.blokFields.forEach(function (f) { if (fields.indexOf(f) < 0) fields.push(f); }); });
        fc.innerHTML = '<div class="tkc-h"><span>' + SVG.search + '</span><b>Cari blok</b><button type="button" class="tkc-x" title="Tutup">×</button></div>' +
          '<div class="tkf-r"><select class="tkf-f" title="Field">' + fields.map(function (f) { return '<option' + (f === "BLOK" ? " selected" : "") + '>' + esc(f) + '</option>'; }).join("") +
          '</select><input class="tkf-q" list="tkf-dl" placeholder="tulis BLOK, mis. A13R" autocomplete="off"><button type="button" class="tkf-go">Cari</button></div>' +
          '<datalist id="tkf-dl"></datalist><div class="tkf-res"></div>';
        map.getContainer().appendChild(fc);
        fc.querySelector(".tkc-x").onclick = closeFind;
        var fsel = fc.querySelector(".tkf-f"), q = fc.querySelector(".tkf-q");
        function fill() { loadBlok().then(function (arr) { var vals = {}; var f = fsel.value;
          arr.forEach(function (a) { a.data.features.forEach(function (ft) { var v = ft.properties[f]; if (v !== null && v !== undefined) vals[String(v)] = 1; }); });
          fc.querySelector("#tkf-dl").innerHTML = Object.keys(vals).sort().map(function (v) { return '<option value="' + esc(v) + '">'; }).join(""); }); }
        fsel.onchange = fill; fill();
        fc.querySelector(".tkf-go").onclick = function () { TKX.find(q.value, fsel.value); };
        q.onkeydown = function (e) { if (e.key === "Enter") TKX.find(q.value, fsel.value); };
        q.addEventListener("change", function () { if (q.value) TKX.find(q.value, fsel.value); });
      }
      var on = !fc.classList.contains("show"); fc.classList.toggle("show", on); tbOn("search", on);
      if (on) { if (mc && mc.classList.contains("show")) { mc.classList.remove("show"); setMode(null); tbOn("ruler", false); }
        setTimeout(function () { fc.querySelector(".tkf-q").focus(); }, 50); }
    }
    TKX.find = function (query, field) {
      field = field || "BLOK"; var qq = String(query || "").trim().toUpperCase(); var res = fc ? fc.querySelector(".tkf-res") : null;
      if (!qq) return Promise.resolve([]);
      return loadBlok().then(function (arr) {
        var exact = [], part = [];
        arr.forEach(function (a) { a.data.features.forEach(function (f) { var v = f.properties[field]; if (v === null || v === undefined) return;
          var s = String(v).toUpperCase(); if (s === qq) exact.push({site: a.site, f: f}); else if (s.indexOf(qq) >= 0) part.push({site: a.site, f: f}); }); });
        var hits = exact.length ? exact : part; hl.clearLayers();
        if (!hits.length) { if (res) res.innerHTML = '<span class="tkf-no">Tidak ditemukan: ' + esc(query) + '</span>'; return hits; }
        var g = L.geoJSON({type: "FeatureCollection", features: hits.map(function (h) { return h.f; })},
          {interactive: false, style: {color: "#ffea00", weight: 4, fillColor: "#ffea00", fillOpacity: 0.15}}).addTo(hl);
        map.fitBounds(g.getBounds(), {padding: [50, 50], maxZoom: 18});
        if (res) res.innerHTML = hits.slice(0, 12).map(function (h, i) { var p = h.f.properties;
          return '<a href="#" data-i="' + i + '">' + esc(h.site) + " · " + esc(p[field]) + (p.AFDELING ? " · " + esc(p.AFDELING) : "") +
            (p.HA_GIS || p.LUAS ? " · " + fmt(p.HA_GIS || p.LUAS, 2) + " ha" : "") + '</a>'; }).join("") + (hits.length > 12 ? "<i>… " + hits.length + " hasil</i>" : "");
        if (res) res.querySelectorAll("a").forEach(function (a) { a.onclick = function (e) { e.preventDefault(); var h = hits[+a.dataset.i];
          map.fitBounds(L.geoJSON(h.f).getBounds(), {padding: [50, 50], maxZoom: 18}); }; });
        return hits; });
    };

    // ------------------------------------------------------------------ tema tampilan
    var THEMES = [["default", "Default (terang)"], ["dark", "Dark (hitam)"], ["sawit", "Hijau sawit"], ["ocean", "Biru laut"],
      ["sepia", "Sepia / kertas"], ["contrast", "Kontras tinggi"]];
    TKX.THEMES = THEMES;
    TKX.setTheme = function (t) { document.documentElement.setAttribute("data-tk-theme", t); try { LS && LS.setItem("tk_theme", t); } catch (e) {}
      document.querySelectorAll("input[name=tk-theme]").forEach(function (r) { r.checked = r.value === t; });
      document.dispatchEvent(new CustomEvent("tk-theme", {detail: t})); };
    TKX.theme = function () { return document.documentElement.getAttribute("data-tk-theme") || "default"; };
    (function () {
      var body = TK.panelBody; if (!body) return;
      var det = TK.section(body, "Tampilan (tema)", false);
      THEMES.forEach(function (th) { var row = el("label", "tk-item tk-ind"); var r = el("input"); r.type = "radio"; r.name = "tk-theme"; r.value = th[0];
        r.onchange = function () { TKX.setTheme(th[0]); }; row.appendChild(r); row.appendChild(el("span", null, th[1])); det.appendChild(row); });
      var info = [].slice.call(body.querySelectorAll("details.tk-sec")).filter(function (d) { return /Info/.test(d.querySelector("summary").textContent); })[0];
      if (info) body.insertBefore(det, info);
      var t0 = "default"; try { t0 = (LS && LS.getItem("tk_theme")) || "default"; } catch (e) {}
      TKX.setTheme(t0);
    })();

    // ------------------------------------------------------------------ halaman terlindungi password
    function b64(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
    TKX.checkPassword = function (pw) {
      if (!CFG.pw) return Promise.resolve(true);
      if (!window.crypto || !crypto.subtle) return Promise.reject(new Error("crypto"));
      var E = CFG.pw;
      return crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]).then(function (km) {
        return crypto.subtle.deriveKey({name: "PBKDF2", salt: b64(E.salt), iterations: E.iter, hash: "SHA-256"}, km, {name: "AES-GCM", length: 256}, false, ["decrypt"]); })
        .then(function (k) { return crypto.subtle.decrypt({name: "AES-GCM", iv: b64(E.iv)}, k, b64(E.ct)); })
        .then(function (pt) { return new TextDecoder().decode(pt) === "tk-ok"; }, function () { return false; });
    };
    TKX.openProtected = function (url, label) {
      var md = el("div", "tk-modal"); md.innerHTML = '<div class="tk-mbox" role="dialog" aria-modal="true"><div class="tkc-h"><span>&#128274;</span><b>Password diperlukan</b>' +
        '<button type="button" class="tkc-x" title="Tutup">×</button></div><p>' + esc(String(label || url).replace(/^\W+/, "")) + '</p>' +
        '<form><input type="password" class="tkp-i" placeholder="Password" aria-label="Password" autocomplete="off"><button type="submit">Buka</button></form>' +
        '<p class="tkp-m" role="alert"></p></div>';
      document.body.appendChild(md);
      var inp = md.querySelector(".tkp-i"), msg = md.querySelector(".tkp-m");
      function close() { md.remove(); }
      md.querySelector(".tkc-x").onclick = close; md.onclick = function (e) { if (e.target === md) close(); };
      md.querySelector("form").onsubmit = function (e) {
        e.preventDefault(); msg.textContent = "Memeriksa…"; var pw = inp.value;
        TKX.checkPassword(pw).then(function (ok) {
          if (!ok) { msg.textContent = "Password salah — link gagal dibuka."; inp.select(); return; }
          try { sessionStorage.setItem("tk_pw", pw); } catch (x) {}
          var w = window.open(url, "_blank");
          if (!w) { msg.innerHTML = 'Password benar. <a href="' + url + '" target="_blank">Klik untuk membuka</a>'; return; }
          close(); }, function () { msg.textContent = "Browser tidak mendukung pemeriksaan password (butuh https)."; });
      };
      setTimeout(function () { inp.focus(); }, 30);
    };

    // ------------------------------------------------------------------ cetak (print layout ala NextGIS Web)
    var PAPER = {A5: [148, 210], A4: [210, 297], A3: [297, 420], A2: [420, 594], Letter: [215.9, 279.4], Legal: [215.9, 355.6]};
    var pc = null, prev = null;
    var PX = 96 / 25.4;  // px per mm (CSS)
    function mpp() { var c = map.getCenter(); return 40075016.686 * Math.cos(c.lat * Math.PI / 180) / (256 * Math.pow(2, map.getZoom())); }
    function curScale() { return mpp() / (0.0254 / 96); }
    function niceLen(m) { var p = Math.pow(10, Math.floor(Math.log10(m))), f = m / p; return (f >= 5 ? 5 : f >= 2 ? 2 : 1) * p; }
    function openPrint() {
      if (pc) return; var c = map.getContainer();
      prev = {center: map.getCenter(), zoom: map.getZoom(), snap: map.options.zoomSnap, style: c.getAttribute("style") || ""};
      document.documentElement.classList.add("tk-printing");
      pc = el("div", "tk-card tkp"); stop(pc);
      var tt = TK.CFG.sites.map(function (s) { return s.id; }).join(" & ");
      pc.innerHTML = '<div class="tkc-h"><span>' + SVG.print + '</span><b>Cetak peta</b><button type="button" class="tkc-x" title="Tutup">×</button></div>' +
        '<label class="tk-f"><span>Kertas</span><select class="pp-p">' + Object.keys(PAPER).map(function (k) { return '<option' + (k === "A4" ? " selected" : "") + '>' + k + '</option>'; }).join("") + '</select></label>' +
        '<label class="tk-f"><span>Orientasi</span><select class="pp-o"><option value="landscape" selected>Lanskap</option><option value="portrait">Potret</option></select></label>' +
        '<label class="tk-f"><span>Margin (mm)</span><input class="pp-m" type="number" min="0" max="30" value="10"></label>' +
        '<label class="tk-f"><span>Skala 1:</span><select class="pp-s"><option value="0">sesuai tampilan</option>' +
        [500, 1000, 2000, 2500, 5000, 10000, 15000, 20000, 25000, 50000].map(function (s) { return '<option value="' + s + '">' + fmt(s, 0) + '</option>'; }).join("") + '</select></label>' +
        '<label class="tk-f"><span>Judul</span><input class="pp-t" value="Terrace Contour Mechanization — ' + esc(tt) + '"></label>' +
        '<label class="tk-f"><span>Subjudul</span><input class="pp-u" value="Desain lintasan teras kontur (KLG &amp; RNA Team)"></label>' +
        '<div class="pp-c"><label><input type="checkbox" class="pp-l" checked> Legenda</label><label><input type="checkbox" class="pp-b" checked> Skala batang</label>' +
        '<label><input type="checkbox" class="pp-n" checked> Panah utara</label><label><input type="checkbox" class="pp-h" checked> Judul &amp; logo</label>' +
        '<label><input type="checkbox" class="pp-g" checked> Koordinat tepi</label></div>' +
        '<div class="pp-i"></div><div class="tkm-act"><button type="button" class="pp-go">Cetak / Simpan PDF</button><button type="button" class="pp-x">Tutup</button></div>' +
        '<div class="tk-hint">Geser/zoom peta di pratinjau untuk mengatur area. Pilih "Simpan sebagai PDF" di dialog cetak untuk berkas PDF.</div>';
      document.body.appendChild(pc);
      pc.querySelector(".tkc-x").onclick = pc.querySelector(".pp-x").onclick = closePrint;
      pc.querySelector(".pp-go").onclick = function () { layout(); setTimeout(function () { window.print(); }, 400); };
      pc.querySelectorAll("select, input").forEach(function (i) { i.addEventListener("change", layout); i.addEventListener("input", function () { if (i.type === "text" || i.className === "pp-t" || i.className === "pp-u") deco(); }); });
      map.options.zoomSnap = 0;
      map.on("moveend zoomend", deco);
      layout();
    }
    var styleEl = null, decoBox = null;
    function opt(c) { return pc.querySelector(c); }
    function layout() {
      if (!pc) return; var p = PAPER[opt(".pp-p").value], land = opt(".pp-o").value === "landscape", mg = Math.max(0, +opt(".pp-m").value || 0);
      var W = land ? p[1] : p[0], H = land ? p[0] : p[1];
      var w = (W - 2 * mg) * PX, h = (H - 2 * mg) * PX;
      var c = map.getContainer(), center = map.getCenter();
      var avW = window.innerWidth - (window.innerWidth > 760 ? 330 : 20), avH = window.innerHeight - (window.innerWidth > 760 ? 20 : 260);
      var sc = Math.min(1, avW / w, avH / h);
      c.style.cssText = prev.style + ";position:fixed;left:" + (window.innerWidth > 760 ? 320 + (avW - w * sc) / 2 : (window.innerWidth - w * sc) / 2) +
        "px;top:" + ((avH - h * sc) / 2 + 10) + "px;width:" + w + "px;height:" + h + "px;transform:scale(" + sc + ");transform-origin:0 0;z-index:3000;";
      if (!styleEl) { styleEl = document.createElement("style"); document.head.appendChild(styleEl); }
      styleEl.textContent = "@page{size:" + opt(".pp-p").value.replace("Letter", "letter").replace("Legal", "legal") + " " + (land ? "landscape" : "portrait") + ";margin:" + mg + "mm}" +
        "@media print{html.tk-printing .tk-print-map{left:0!important;top:0!important;transform:none!important;width:" + w + "px!important;height:" + h + "px!important}}";
      c.classList.add("tk-print-map");
      map.invalidateSize({pan: false}); map.setView(center, map.getZoom(), {animate: false});
      var s = +opt(".pp-s").value;
      if (s > 0) { var m = s * 0.0254 / 96, z = Math.log2(40075016.686 * Math.cos(center.lat * Math.PI / 180) / (256 * m)); map.setView(center, z, {animate: false}); }
      deco();
    }
    function deco() {
      if (!pc) return; var c = map.getContainer();
      if (!decoBox) { decoBox = el("div", "tkp-deco"); c.appendChild(decoBox); }
      var s = curScale(), m = mpp(), bw = niceLen(m * 140), bpx = bw / m;
      var b = map.getBounds(), sw = utm(b.getSouth(), b.getWest(), 50), ne = utm(b.getNorth(), b.getEast(), 50);
      var lg = document.querySelector(".tk-legend .tk-body");
      var today = new Date().toLocaleDateString("id-ID", {day: "2-digit", month: "long", year: "numeric"});
      var h = "";
      if (opt(".pp-h").checked) h += '<div class="tkp-ttl">' + (CFG.logo ? '<img src="' + CFG.logo + '" alt="">' : "") + '<div><div class="tkp-t1">' + esc(opt(".pp-t").value) +
        '</div><div class="tkp-t2">' + esc(opt(".pp-u").value) + '</div></div></div>';
      if (opt(".pp-n").checked) h += '<div class="tkp-n"><svg viewBox="0 0 40 56" width="34" height="48"><path d="M20 2 34 46 20 38 6 46z" fill="#000"/><path d="M20 2 20 38 6 46z" fill="#fff" stroke="#000" stroke-width="1.5"/><text x="20" y="55" text-anchor="middle" font-size="11" font-weight="700" font-family="Arial">U</text></svg></div>';
      if (opt(".pp-l").checked && lg) h += '<div class="tkp-lg"><b>Legenda</b>' + lg.innerHTML + '</div>';
      if (opt(".pp-b").checked) h += '<div class="tkp-sb"><div class="tkp-bar" style="width:' + bpx.toFixed(1) + 'px"><span></span><span></span></div><div class="tkp-bl"><span>0</span><span>' +
        (bw >= 1000 ? fmt(bw / 1000, bw % 1000 ? 1 : 0) + " km" : fmt(bw, 0) + " m") + '</span></div><div class="tkp-sc">Skala 1:' + fmt(Math.round(s), 0) + '</div></div>';
      if (opt(".pp-g").checked) h += '<div class="tkp-g tkp-gw">E ' + fmt(sw.E, 0) + '</div><div class="tkp-g tkp-ge">E ' + fmt(ne.E, 0) + '</div>' +
        '<div class="tkp-g tkp-gs">N ' + fmt(sw.N, 0) + '</div><div class="tkp-g tkp-gn">N ' + fmt(ne.N, 0) + '</div>';
      h += '<div class="tkp-ft">UTM zona 50N (EPSG:32650) · Skala 1:' + fmt(Math.round(s), 0) + ' · ' + today + ' · DTM LiDAR DSNG · © KLG &amp; RNA Team</div>';
      decoBox.innerHTML = h;
      opt(".pp-i").innerHTML = "Skala aktual 1:" + fmt(Math.round(s), 0) + " · lebar area " + fmt(map.getSize().x * m, 0) + " m";
    }
    function closePrint() {
      if (!pc) return; var c = map.getContainer();
      map.off("moveend zoomend", deco);
      pc.remove(); pc = null; if (decoBox) { decoBox.remove(); decoBox = null; } if (styleEl) { styleEl.remove(); styleEl = null; }
      c.classList.remove("tk-print-map"); c.setAttribute("style", prev.style);
      document.documentElement.classList.remove("tk-printing");
      map.options.zoomSnap = prev.snap; map.invalidateSize({pan: false}); map.setView(prev.center, Math.round(map.getZoom()), {animate: false});
    }
    TKX.openPrint = openPrint; TKX.closePrint = closePrint; TKX.printLayout = layout;

    // ------------------------------------------------------------------ 3D / 2D
    var v3 = null;
    function open3d() {
      tbOn("cube", true);
      if (v3) { v3.show(); return; }
      var ld = el("div", "tk-busy", "<div>Memuat tampilan 3D…</div>"); document.body.appendChild(ld);
      import("./tk3d.js?v=" + (CFG.version || "")).then(function (mod) { ld.remove(); v3 = mod.create(TK, TKX); v3.show(); })
        .catch(function (e) { ld.remove(); tbOn("cube", false); alert("Tampilan 3D gagal dimuat: " + e.message); console.error(e); });
    }
    TKX.open3d = open3d; TKX.view3d = function () { return v3; }; TKX.on3dClose = function () { tbOn("cube", false); };
    TKX.ready = true;
    document.dispatchEvent(new Event("tkx-ready"));
  }
  if (window.TK) start(); else document.addEventListener("tk-ready", start);
})();
