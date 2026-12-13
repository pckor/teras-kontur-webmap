/* Terrace Contour Design — alat tambahan peta web (rev 0.5)
 * Alat ukur (jarak / luas / titik + snapping), cari BLOK, cetak & ekspor bergeoreferensi (PDF/PNG/JPG, UTM 50N),
 * kontur interval kecil dari tile DTM 1 m, tema & latar judul,
 * buka halaman terlindungi password, dan peluncur tampilan 3D / 2D (tk3d.js).
 * Butuh window.TK dari index.html. Dipakai bersama tk3d.js lewat window.TKX. */
(function () {
  "use strict";
  function start() {
    var TK = window.TK, map = TK.map, CFG = TK.CFG, el = TK.el;
    var TKX = window.TKX = window.TKX || {};
    var LS = TK.LS, rgba = TK.rgba;
    function fmt(v, d) { return Number(v).toLocaleString("id-ID", {minimumFractionDigits: d, maximumFractionDigits: d}); }
    function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]; }); }
    function stop(box) { L.DomEvent.disableClickPropagation(box); L.DomEvent.disableScrollPropagation(box); }
    // kartu bisa digeser (rev 0.5): seret judul kartu; posisi dibatasi di dalam induknya
    TKX.draggable = function (card, handle) {
      if (!card || !handle || card._drag) return; card._drag = true; handle.classList.add("tk-drag"); handle.title = handle.title || "Seret untuk memindahkan";
      handle.addEventListener("pointerdown", function (e) {
        if (e.button !== 0 || e.target.closest("button, input, select, a")) return;
        var par = card.offsetParent || document.body, pr = par.getBoundingClientRect(), cr = card.getBoundingClientRect(), dx = e.clientX - cr.left, dy = e.clientY - cr.top;
        e.preventDefault(); handle.setPointerCapture && handle.setPointerCapture(e.pointerId); card.classList.add("tk-dragging");
        function mv(ev) { var x = Math.max(0, Math.min(pr.width - cr.width, ev.clientX - pr.left - dx)), y = Math.max(0, Math.min(pr.height - 40, ev.clientY - pr.top - dy));
          card.style.left = x + "px"; card.style.top = y + "px"; card.style.right = "auto"; card.style.bottom = "auto"; card.style.transform = "none"; }
        function up() { handle.removeEventListener("pointermove", mv); handle.removeEventListener("pointerup", up); handle.removeEventListener("pointercancel", up); card.classList.remove("tk-dragging"); }
        handle.addEventListener("pointermove", mv); handle.addEventListener("pointerup", up); handle.addEventListener("pointercancel", up); }); };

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

    // ------------------------------------------------------------------ snapping alat ukur (vertex/titik, tepi garis & poligon)
    // indeks grid di UTM 50N per (situs, layer); dipakai peta 2D dan tampilan 3D
    TKX.snapOpt = {on: true, vtx: true, edge: true, tol: 12};
    try { var so = JSON.parse((LS && LS.getItem("tk_snap_v1")) || "null"); if (so) Object.keys(TKX.snapOpt).forEach(function (k) { if (typeof so[k] === typeof TKX.snapOpt[k]) TKX.snapOpt[k] = so[k]; }); } catch (e) {}
    TKX.saveSnap = function () { try { LS && LS.setItem("tk_snap_v1", JSON.stringify(TKX.snapOpt)); } catch (e) {} };
    var SIDX = {}, SC = 25; TKX.snapReset = function () { SIDX = {}; };
    function snapIndex(site, key, data, tag) {
      var k = site + "/" + key + "/" + (tag || ""); if (SIDX[k] && SIDX[k].data === data) return SIDX[k];
      var V = {}, G = {}, filt = key === "kontur" ? TK.konFilter(site) : TK.FILTER[key];
      function cellK(E, N) { return Math.floor(E / SC) + ":" + Math.floor(N / SC); }
      function addV(p) { var c = cellK(p.E, p.N); (V[c] = V[c] || []).push(p.E, p.N); }
      function addS(a, b) { var i0 = Math.floor(Math.min(a.E, b.E) / SC), i1 = Math.floor(Math.max(a.E, b.E) / SC),
        j0 = Math.floor(Math.min(a.N, b.N) / SC), j1 = Math.floor(Math.max(a.N, b.N) / SC);
        if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) return;
        for (var i = i0; i <= i1; i++) for (var j = j0; j <= j1; j++) { var c = i + ":" + j; (G[c] = G[c] || []).push(a.E, a.N, b.E, b.N); } }
      function line(cs, closed) { var u = cs.map(function (c) { return utm(c[1], c[0], 50); });
        u.forEach(addV); for (var i = 1; i < u.length; i++) addS(u[i - 1], u[i]); if (closed && u.length > 2) addS(u[u.length - 1], u[0]); }
      (data.features || []).forEach(function (f) { if (filt && !filt(f)) return; var g = f.geometry; if (!g) return;
        if (g.type === "Point") addV(utm(g.coordinates[1], g.coordinates[0], 50));
        else if (g.type === "MultiPoint") g.coordinates.forEach(function (c) { addV(utm(c[1], c[0], 50)); });
        else if (g.type === "LineString") line(g.coordinates);
        else if (g.type === "MultiLineString") g.coordinates.forEach(function (l) { line(l); });
        else if (g.type === "Polygon") g.coordinates.forEach(function (r) { line(r, true); });
        else if (g.type === "MultiPolygon") g.coordinates.forEach(function (p) { p.forEach(function (r) { line(r, true); }); }); });
      return (SIDX[k] = {data: data, V: V, G: G}); }
    // layers: [{site, key, data, tag}]; ll = [lat, lon]; tolM = toleransi (m). Hasil: {ll, kind: "vertex"|"edge", key} atau null
    TKX.snap = function (ll, tolM, layers) {
      var o = TKX.snapOpt; if (!o.on || (!o.vtx && !o.edge)) return null;
      var u = utm(ll[0], ll[1], 50), best = null, bd = tolM, i0 = Math.floor((u.E - tolM) / SC), i1 = Math.floor((u.E + tolM) / SC),
        j0 = Math.floor((u.N - tolM) / SC), j1 = Math.floor((u.N + tolM) / SC);
      if ((i1 - i0 + 1) * (j1 - j0 + 1) > 900) return null;
      var extra = [];  // titik hasil ukur lain juga bisa di-snap
      TKX.meas.forEach(function (m) { m.pts.forEach(function (p) { extra.push(utm(p[0], p[1], 50)); }); });
      if (o.vtx) { extra.forEach(function (p) { var d = Math.hypot(p.E - u.E, p.N - u.N); if (d <= bd) { bd = d; best = {E: p.E, N: p.N, kind: "vertex", key: "ukur"}; } });
        layers.forEach(function (Ly) { var I = snapIndex(Ly.site, Ly.key, Ly.data, Ly.tag);
          for (var i = i0; i <= i1; i++) for (var j = j0; j <= j1; j++) { var a = I.V[i + ":" + j]; if (!a) continue;
            for (var n = 0; n < a.length; n += 2) { var d = Math.hypot(a[n] - u.E, a[n + 1] - u.N); if (d <= bd) { bd = d; best = {E: a[n], N: a[n + 1], kind: "vertex", key: Ly.key}; } } } }); }
      if (o.edge && !best) { bd = tolM;
        layers.forEach(function (Ly) { var I = snapIndex(Ly.site, Ly.key, Ly.data, Ly.tag);
          for (var i = i0; i <= i1; i++) for (var j = j0; j <= j1; j++) { var a = I.G[i + ":" + j]; if (!a) continue;
            for (var n = 0; n < a.length; n += 4) { var ax = a[n], ay = a[n + 1], dx = a[n + 2] - ax, dy = a[n + 3] - ay, l2 = dx * dx + dy * dy;
              var t = l2 ? Math.max(0, Math.min(1, ((u.E - ax) * dx + (u.N - ay) * dy) / l2)) : 0, x = ax + t * dx, y = ay + t * dy, d = Math.hypot(x - u.E, y - u.N);
              if (d <= bd) { bd = d; best = {E: x, N: y, kind: "edge", key: Ly.key}; } } } }); }
      if (!best) return null;
      var g = utmInv(best.E, best.N, 50); return {ll: [g.lat, g.lon], kind: best.kind, key: best.key, d: bd}; };
    // layer yang tampil di peta 2D
    TKX.snapLayers2d = function () { var out = [];
      CFG.sites.forEach(function (s) { Object.keys(TK.VL[s.id]).forEach(function (k) { var v = TK.VL[s.id][k];
        if (v.layer && map.hasLayer(v.layer) && v.data) out.push({site: s.id, key: k, data: v.data, tag: k === "kontur" ? "iv" + TK.KON[s.id].iv : ""});
        if (v.gen && map.hasLayer(v.gen) && v.genData) out.push({site: s.id, key: k, data: v.genData, tag: "gen" + TK.KON[s.id].iv}); }); });
      return out; };
    function snapUI(holder, onChange) {
      var o = TKX.snapOpt, d = el("div", "tkm-snap");
      d.innerHTML = '<label title="Snap ke titik/vertex dan tepi garis/poligon layer yang tampil"><input type="checkbox" class="sn-on"> <b>Snap</b></label>' +
        '<label><input type="checkbox" class="sn-v"> titik/vertex</label><label><input type="checkbox" class="sn-e"> garis/tepi poligon</label>' +
        '<label>toleransi <input type="number" class="sn-t" min="2" max="40" step="1" style="width:46px"> px</label>';
      var on = d.querySelector(".sn-on"), vv = d.querySelector(".sn-v"), ee = d.querySelector(".sn-e"), tt = d.querySelector(".sn-t");
      function sync() { on.checked = o.on; vv.checked = o.vtx; ee.checked = o.edge; tt.value = o.tol; }
      sync(); on.onchange = function () { o.on = on.checked; TKX.saveSnap(); onChange && onChange(); };
      vv.onchange = function () { o.vtx = vv.checked; TKX.saveSnap(); }; ee.onchange = function () { o.edge = ee.checked; TKX.saveSnap(); };
      tt.onchange = function () { o.tol = Math.max(2, Math.min(40, +tt.value || 12)); TKX.saveSnap(); };
      document.addEventListener("tk-snap", sync); holder.appendChild(d); return d; }
    TKX.snapUI = snapUI;
    var snapMk = L.circleMarker([0, 0], {pane: "tk_meas", radius: 7, color: "#ff00ff", weight: 2.5, fill: false, interactive: false});
    function snap2d(latlng) {
      if (!TKX.snapOpt.on) { if (map.hasLayer(snapMk)) map.removeLayer(snapMk); return [latlng.lat, latlng.lng]; }
      var p = map.latLngToContainerPoint(latlng), q = map.containerPointToLatLng([p.x + TKX.snapOpt.tol, p.y]);
      var tolM = map.distance(latlng, q), r = TKX.snap([latlng.lat, latlng.lng], tolM, TKX.snapLayers2d());
      if (r) { snapMk.setLatLng(r.ll); snapMk.setStyle({color: r.kind === "vertex" ? "#ff00ff" : "#00c853"}); if (!map.hasLayer(snapMk)) snapMk.addTo(map); return r.ll; }
      if (map.hasLayer(snapMk)) map.removeLayer(snapMk); return [latlng.lat, latlng.lng]; }
    TKX.snap2d = snap2d;

    // ------------------------------------------------------------------ kontur interval kecil (0,1 / 0,25 m) dari tile DTM 1 m
    // tile: uint16 ((z - zmin) / scale + 1, 0 = nodata), prediktor bidang lalu zlib (build_webmap.export_dem_tiles)
    var KT = {};  // KT[site] = {tile: {key: Promise<Uint16Array>}, lines: {key|ivcm: Promise<features>}, job}
    function t1(site) { var m = CFG.dem.filter(function (d) { return d.site === site; })[0]; return m && m.t1; }
    function inflate(buf) {
      if (typeof DecompressionStream === "undefined") return Promise.reject(new Error("DecompressionStream"));
      var ds = new DecompressionStream("deflate"); var w = ds.writable.getWriter(); w.write(new Uint8Array(buf)); w.close();
      return new Response(ds.readable).arrayBuffer(); }
    function demTile(site, key) {
      var K = KT[site] = KT[site] || {tile: {}, lines: {}}, T = t1(site);
      if (!K.tile[key]) K.tile[key] = fetch(T.url + key + ".bin").then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then(inflate).then(function (ab) { var d = new Uint16Array(ab), N = T.n + 1;  // balik prediktor bidang
          for (var i = 1; i < N; i++) d[i] = (d[i - 1] + d[i]) & 0xFFFF;
          for (var j = 1; j < N; j++) { var o = j * N, u = o - N; d[o] = (d[u] + d[o]) & 0xFFFF;
            for (i = 1; i < N; i++) d[o + i] = (d[o + i] + d[o + i - 1] + d[u + i] - d[u + i - 1]) & 0xFFFF; }
          return d; }).catch(function (e) { delete K.tile[key]; throw e; });
      return K.tile[key]; }
    // marching squares per tile, semua level sekaligus; garis disambung lewat id tepi sel
    function contourTile(site, key, ivcm) {  // ivcm = interval dalam cm
      var K = KT[site] = KT[site] || {tile: {}, lines: {}}, ck = key + "|" + ivcm;
      if (K.lines[ck]) return K.lines[ck];
      return (K.lines[ck] = demTile(site, key).then(function (q) {
        var T = t1(site), N = T.n + 1, ij = key.split("_"), ti = +ij[0], tj = +ij[1], cell = T.cell, ivr = Math.round(ivcm * 0.01 / T.scale);
        var ox = T.x0 + ti * T.n * cell, oy = T.y0 - tj * T.n * cell, segs = {};
        for (var j = 0; j < N - 1; j++) for (var i = 0; i < N - 1; i++) {
          var a = q[j * N + i], b = q[j * N + i + 1], c = q[(j + 1) * N + i + 1], d = q[(j + 1) * N + i];
          if (!a || !b || !c || !d) continue;
          var lo = Math.min(a, b, c, d) - 1, hi = Math.max(a, b, c, d) - 1;
          for (var Lv = Math.ceil((lo - 0.01) / ivr) * ivr; Lv + 0.01 < hi; Lv += ivr) {
            var Lf = Lv + 1.01, code = (a > Lf ? 8 : 0) | (b > Lf ? 4 : 0) | (c > Lf ? 2 : 0) | (d > Lf ? 1 : 0);
            if (code === 0 || code === 15) continue;
            var T0 = 2 * (j * N + i), B0 = 2 * ((j + 1) * N + i), L0 = 2 * (j * N + i) + 1, R0 = 2 * (j * N + i + 1) + 1, s = segs[Lv] = segs[Lv] || [];
            switch (code) {
              case 1: case 14: s.push(L0, B0); break;  case 2: case 13: s.push(B0, R0); break;
              case 3: case 12: s.push(L0, R0); break;  case 4: case 11: s.push(T0, R0); break;
              case 6: case 9: s.push(T0, B0); break;   case 7: case 8: s.push(L0, T0); break;
              case 5: case 10: var cen = (a + b + c + d) / 4 > Lf;
                if ((code === 5) === cen) { s.push(L0, T0); s.push(B0, R0); } else { s.push(L0, B0); s.push(T0, R0); } break; }
          } }
        var feats = [];
        Object.keys(segs).forEach(function (lv) {
          var s = segs[lv], Lf = +lv + 1.01, adj = new Map(), used = new Uint8Array(s.length / 2);
          for (var k = 0; k < s.length; k++) { var e = s[k], l = adj.get(e); if (l) l.push(k >> 1); else adj.set(e, [k >> 1]); }
          function pt(e) { var idx = e >> 1, vert = e & 1, i = idx % N, j = (idx - i) / N, i2 = vert ? i : i + 1, j2 = vert ? j + 1 : j;
            var z1 = q[j * N + i], z2 = q[j2 * N + i2], t = (Lf - z1) / (z2 - z1);
            var E = ox + (i + (i2 - i) * t + 0.5) * cell, Nn = oy - (j + (j2 - j) * t + 0.5) * cell, g = utmInv(E, Nn, 50); return [g.lon, g.lat]; }
          function walk(seg, from) { var out = [], e = from;
            while (true) { used[seg] = 1; var e2 = s[2 * seg] === e ? s[2 * seg + 1] : s[2 * seg]; out.push(e2);
              var nx = (adj.get(e2) || []).filter(function (x) { return !used[x]; }); if (!nx.length) break; seg = nx[0]; e = e2; }
            return out; }
          for (var g = 0; g < s.length / 2; g++) { if (used[g]) continue;
            var fw = walk(g, s[2 * g]); used[g] = 0; var bw = walk(g, s[2 * g + 1]);
            var chain = bw.slice().reverse().concat(fw);
            if (chain.length < 4) continue;
            feats.push({type: "Feature", properties: {elev: Math.round((T.zmin + (+lv) * T.scale) * 100) / 100, _gen: 1},
              geometry: {type: "LineString", coordinates: chain.map(pt)}}); } });
        return feats; }).catch(function (e) { delete K.lines[ck]; throw e; }));
    }
    var konNote = {};
    TKX.konturSync = function (site) {
      var v = TK.VL[site] && TK.VL[site].kontur, T = t1(site); if (!v) return;
      var gen = TK.konGen(site) && v.on;
      function drop() { if (v.gen && map.hasLayer(v.gen)) map.removeLayer(v.gen); }
      if (!gen || !T) { drop(); return; }
      if (map.getZoom() < CFG.konGenZoom) { drop(); TKX.konMsg(site, "Kontur " + TK.KON[site].iv + " m: perbesar ke zoom ≥ " + CFG.konGenZoom); return; }
      var b = map.getBounds(), pts = [[b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()], [b.getSouth(), b.getEast()], [b.getNorth(), b.getWest()]].map(function (p) { return utm(p[0], p[1], 50); });
      var E0 = Math.min.apply(null, pts.map(function (p) { return p.E; })), E1 = Math.max.apply(null, pts.map(function (p) { return p.E; }));
      var N0 = Math.min.apply(null, pts.map(function (p) { return p.N; })), N1 = Math.max.apply(null, pts.map(function (p) { return p.N; }));
      var sz = T.n * T.cell, i0 = Math.floor((E0 - T.x0) / sz), i1 = Math.floor((E1 - T.x0) / sz), j0 = Math.floor((T.y0 - N1) / sz), j1 = Math.floor((T.y0 - N0) / sz);
      var keys = []; for (var i = i0; i <= i1; i++) for (var j = j0; j <= j1; j++) if (T.tiles.indexOf(i + "_" + j) >= 0) keys.push(i + "_" + j);
      if (keys.length > 40) { drop(); TKX.konMsg(site, "Area terlalu luas untuk kontur " + TK.KON[site].iv + " m — perbesar peta"); return; }
      var ivcm = Math.round(TK.KON[site].iv * 100), job = (KT[site] = KT[site] || {tile: {}, lines: {}}).job = keys.join(",") + "|" + ivcm;
      if (v.gen && v.genJob === job) { if (!map.hasLayer(v.gen)) { v.gen.addTo(map); TK.order(); } return; }
      TKX.konMsg(site, "Membuat kontur " + TK.KON[site].iv + " m dari DTM 1 m…");
      Promise.all(keys.map(function (k) { return contourTile(site, k, ivcm); })).then(function (arr) {
        if (KT[site].job !== job || !TK.konGen(site) || !v.on) return;
        var fc = {type: "FeatureCollection", features: [].concat.apply([], arr)};
        fc.features.forEach(function (f) { f.properties._mj = TK.konMajor(site, f.properties.elev); });
        var old = v.gen; v.gen = TK.build(site, "kontur", fc); v.genJob = job; v.genData = fc;
        if (old && map.hasLayer(old)) map.removeLayer(old);
        v.gen.addTo(map); TK.order(); TK.refreshLabels(); TKX.konMsg(site, "");
      }).catch(function (e) { TKX.konMsg(site, "Kontur gagal dibuat: " + e.message); console.warn(e); });
    };
    TKX.konMsg = function (site, t) { konNote[site] = t; var e = document.querySelector('.tk-layers [data-kon="' + site + '"]');
      if (!e) return; var n = e.parentNode.querySelector(".tk-knote"); if (!n) { n = el("i", "tk-note tk-knote"); e.parentNode.appendChild(n); } n.textContent = t ? " " + t : ""; };
    var konTimer = null;
    map.on("moveend", function () { clearTimeout(konTimer); konTimer = setTimeout(function () {
      CFG.sites.forEach(function (s) { if (TK.konGen(s.id) && TK.VL[s.id].kontur && TK.VL[s.id].kontur.on) TKX.konturSync(s.id); }); }, 250); });
    CFG.sites.forEach(function (s) { if (TK.konGen(s.id)) TK.refresh(s.id, "kontur"); });
    TKX.contourTile = contourTile; TKX.demTile = demTile; TKX.t1 = t1;

    // ------------------------------------------------------------------ toolbar kiri (ukur, cari, cetak, 3D)
    var SVG = {
      ruler: '<svg viewBox="0 0 24 24" width="19" height="19"><path d="M3 17 17 3l4 4L7 21z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2" stroke="currentColor" stroke-width="1.6"/></svg>',
      search: '<svg viewBox="0 0 24 24" width="19" height="19"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m15.5 15.5 5 5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
      print: '<svg viewBox="0 0 24 24" width="19" height="19"><path d="M7 9V3h10v6M7 17H4v-7a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v7h-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M7 14h10v7H7z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
      loc: '<svg viewBox="0 0 24 24" width="19" height="19"><circle cx="12" cy="12" r="4" fill="currentColor"/><circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
      select: '<svg viewBox="0 0 24 24" width="19" height="19"><path d="M5 3l12 8-5.2 1.1L15 19l-2.4 1-3.2-6.9L5 17z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M15 4h5v5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2 1.6"/></svg>',
      edit: '<svg viewBox="0 0 24 24" width="19" height="19"><path d="M4 20l1-4L16 5l3 3L8 19z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><rect x="2.5" y="18.5" width="3.5" height="3.5" fill="currentColor"/><rect x="17.5" y="2.5" width="3.5" height="3.5" fill="currentColor"/></svg>',
      cube: '<svg viewBox="0 0 24 24" width="19" height="19"><path d="M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5 M12 12v10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>'
    };
    var TB = L.Control.extend({options: {position: "topleft"}, onAdd: function () {
      var bar = el("div", "leaflet-bar tk-tb"); stop(bar);
      [["loc", "Lokasi saya (GPS): titik biru, akurasi, ikuti posisi, blok & lintasan terdekat", function () { toggleGeo(); }],
       ["ruler", "Ukur jarak, luas, titik koordinat", function () { toggleMeasure(); }],
       ["search", "Cari BLOK (zoom ke blok)", function () { toggleFind(); }],
       ["print", "Cetak peta (layout kertas, skala, legenda)", function () { openPrint(); }],
       ["cube", "Tampilan 3D / 2D (DTM + semua data)", function () { open3d(); }],
       ["select", "Pilih lintasan (1 atau lebih) lalu ekspor lintasan, titik tanam, kanopi", function () { openEdit("select"); }],
       ["edit", "Edit poligon batas bukit teras (desain ulang lintasan, titik tanam, kanopi otomatis)", function () { openEdit("edit"); }]].forEach(function (b) {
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
        '<button type="button" data-m="point">Titik / koordinat</button></div><div class="tkm-snaph"></div>' +
        '<div class="tkm-help"></div><div class="tkm-live"></div>' +
        '<div class="tkm-act"><button type="button" class="tkm-fin">Selesai</button><button type="button" class="tkm-undo">Hapus titik terakhir</button>' +
        '<button type="button" class="tkm-cancel">Batal</button></div><div class="tkm-list"></div>' +
        '<div class="tkm-foot"><button type="button" class="tkm-clear">Hapus semua hasil</button></div>';
      map.getContainer().appendChild(mc); TKX.draggable(mc, mc.querySelector(".tkc-h"));
      snapUI(mc.querySelector(".tkm-snaph"), function () { if (map.hasLayer(snapMk)) map.removeLayer(snapMk); });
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
      ms.mode = m; ms.pts = []; liveLayer.clearLayers(); if (!m && map.hasLayer(snapMk)) map.removeLayer(snapMk);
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
      if (!ms.mode) return; var ll = snap2d(e.latlng);
      if (ms.mode === "point") { TKX.addMeas("point", [ll]); return; }
      if (ms.pts.length && samePx(ms.pts[ms.pts.length - 1], ll)) return;
      ms.pts.push(ll); live(); });
    map.on("mousemove", function (e) { if (!ms.mode) return; var ll = snap2d(e.latlng); if (ms.mode !== "point" && ms.pts.length) live(ll); });
    map.on("dblclick", function () { if (ms.mode && ms.mode !== "point") finish(); });
    function finish() {
      if (ms.mode === "line" && ms.pts.length >= 2) TKX.addMeas("line", ms.pts.slice());
      else if (ms.mode === "area" && ms.pts.length >= 3) TKX.addMeas("area", ms.pts.slice());
      ms.pts = []; live(); }
    TKX.finishMeasure = finish; TKX.measState = function () { return ms; };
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
        map.getContainer().appendChild(fc); TKX.draggable(fc, fc.querySelector(".tkc-h"));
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
      var det = TK.section(body, "Interface (Theme)", false);
      THEMES.forEach(function (th) { var row = el("label", "tk-item tk-ind"); var r = el("input"); r.type = "radio"; r.name = "tk-theme"; r.value = th[0];
        r.onchange = function () { TKX.setTheme(th[0]); }; row.appendChild(r); row.appendChild(el("span", null, th[1])); det.appendChild(row); });
      // latar judul: transparan (default) .. putih
      var hr = el("div", "tk-row tk-ind tk-hdrop"); hr.appendChild(el("span", "tk-lt", "Latar judul (transparan ↔ putih)"));
      var hs = el("input", "tk-op"); hs.type = "range"; hs.min = 0; hs.max = 100; hs.title = "0 = transparan, 100 = putih";
      var h0 = 0; try { var hv = LS && LS.getItem("tk_hdr_a"); if (hv !== null && hv !== undefined && hv !== "") h0 = +hv; } catch (e) {}
      TKX.setHeaderBg = function (a) { a = Math.max(0, Math.min(100, +a || 0)); hs.value = a;
        document.documentElement.style.setProperty("--tk-hdr-a", (a / 100).toFixed(2)); try { LS && LS.setItem("tk_hdr_a", String(a)); } catch (e) {} };
      hs.oninput = function () { TKX.setHeaderBg(hs.value); }; hr.appendChild(hs); det.appendChild(hr); TKX.setHeaderBg(h0);
      var info = [].slice.call(body.querySelectorAll("details.tk-sec")).filter(function (d) { return /Info/.test(d.querySelector("summary").textContent); })[0];
      if (info) body.insertBefore(det, info);
      var t0 = "default"; try { t0 = (LS && LS.getItem("tk_theme")) || "default"; } catch (e) {}
      TKX.setTheme(t0);
    })();

    // ------------------------------------------------------------------ halaman terlindungi password
    function b64(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
    // verifikasi password: teks penanda terenkripsi AES-GCM (kunci PBKDF2 dari password) -> password tidak ada di situs
    function verifyPw(pw, E, mark) {
      if (!E) return Promise.resolve(true);
      if (!window.crypto || !crypto.subtle) return Promise.reject(new Error("crypto"));
      return crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]).then(function (km) {
        return crypto.subtle.deriveKey({name: "PBKDF2", salt: b64(E.salt), iterations: E.iter, hash: "SHA-256"}, km, {name: "AES-GCM", length: 256}, false, ["decrypt"]); })
        .then(function (k) { return crypto.subtle.decrypt({name: "AES-GCM", iv: b64(E.iv)}, k, b64(E.ct)); })
        .then(function (pt) { return new TextDecoder().decode(pt) === mark; }, function () { return false; }); }
    TKX.checkPassword = function (pw) { return verifyPw(pw, CFG.pw, "tk-ok"); };
    TKX.checkEditPassword = function (pw) { return verifyPw(pw, CFG.epw, "tk-edit-ok"); };
    // pop-up password umum: "Need Password" + tombol "Open"
    TKX.askPassword = function (o) {  // {title, label, check(pw)->Promise<bool>, fail, ok(pw)}
      var md = el("div", "tk-modal"); md.innerHTML = '<div class="tk-mbox" role="dialog" aria-modal="true"><div class="tkc-h"><span>&#128274;</span><b class="tkp-ttl"></b>' +
        '<button type="button" class="tkc-x" title="Tutup">×</button></div><p class="tkp-lb"></p>' +
        '<form><input type="password" class="tkp-i" placeholder="Password" aria-label="Password" autocomplete="off"><button type="submit" class="tkp-go">Open</button></form>' +
        '<p class="tkp-m" role="alert"></p></div>';
      md.querySelector(".tkp-ttl").textContent = o.title; md.querySelector(".tkp-lb").textContent = o.label || "";
      document.body.appendChild(md);
      var inp = md.querySelector(".tkp-i"), msg = md.querySelector(".tkp-m");
      function close() { md.remove(); }
      md.querySelector(".tkc-x").onclick = close; md.onclick = function (e) { if (e.target === md) close(); };
      md.querySelector("form").onsubmit = function (e) {
        e.preventDefault(); msg.textContent = "Memeriksa…"; var pw = inp.value;
        o.check(pw).then(function (ok) { if (!ok) { msg.textContent = o.fail; inp.select(); return; } if (o.ok(pw, msg) !== false) close(); },
          function () { msg.textContent = "Browser tidak mendukung pemeriksaan password (butuh https)."; }); };
      setTimeout(function () { inp.focus(); }, 30);
      return md; };
    TKX.openProtected = function (url, label) {
      return TKX.askPassword({title: "Need Password (Don\u2019t ask KORSUES)", label: String(label || url).replace(/^\W+/, ""), check: TKX.checkPassword,
        fail: "Password salah — link gagal dibuka.",
        ok: function (pw, msg) { try { sessionStorage.setItem("tk_pw", pw); } catch (x) {}
          var w = window.open(url, "_blank");
          if (!w) { msg.innerHTML = 'Password benar. <a href="' + url + '" target="_blank">Klik untuk membuka</a>'; return false; } } }); };

    // ------------------------------------------------------------------ cetak & ekspor (rev 0.4)
    // Peta digambar ULANG di kanvas dalam UTM 50N (EPSG:32650) pada DPI pilihan: tile basemap/raster di-warp per tile,
    // vektor dari GeoJSON dengan simbologi aktif, label ditempatkan ulang (rapi, tanpa tabrakan). Hasil: PDF
    // bergeoreferensi (ISO 32000 GEO measure), PNG/JPG + world file (.pgw/.jgw) + .prj + .aux.xml (ZIP).
    var PAPER = {A5: [148, 210], A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841], Letter: [215.9, 279.4], Legal: [215.9, 355.6]};
    var pc = null, prev = null, area = {type: "view", ll: null}, areaLy = L.layerGroup(), drawSt = null;
    var PX = 96 / 25.4;  // px per mm (CSS)
    var WKT_OGC = 'PROJCS["WGS 84 / UTM zone 50N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563,AUTHORITY["EPSG","7030"]],AUTHORITY["EPSG","6326"]],PRIMEM["Greenwich",0,AUTHORITY["EPSG","8901"]],UNIT["degree",0.0174532925199433,AUTHORITY["EPSG","9122"]],AUTHORITY["EPSG","4326"]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",117],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1,AUTHORITY["EPSG","9001"]],AXIS["Easting",EAST],AXIS["Northing",NORTH],AUTHORITY["EPSG","32650"]]';
    var WKT_ESRI = 'PROJCS["WGS_1984_UTM_Zone_50N",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",117.0],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]';
    function mpp() { var c = map.getCenter(); return 40075016.686 * Math.cos(c.lat * Math.PI / 180) / (256 * Math.pow(2, map.getZoom())); }
    function niceLen(m) { var p = Math.pow(10, Math.floor(Math.log10(m))), f = m / p; return (f >= 5 ? 5 : f >= 2 ? 2 : 1) * p; }
    function opt(c) { return pc.querySelector(c); }
    function parseScale(t) { t = String(t || "").trim(); if (!t || /^auto|otomatis/i.test(t)) return 0;
      var m = t.replace(/^1\s*:\s*/, "").replace(/[.,\s]/g, ""); var v = parseInt(m, 10); return v >= 50 && v <= 5e6 ? v : -1; }
    function page() {  // spesifikasi halaman (mm)
      var p = PAPER[opt(".pp-p").value], land = opt(".pp-o").value === "landscape", mg = Math.max(0, Math.min(40, +opt(".pp-m").value || 0));
      var W = land ? p[1] : p[0], H = land ? p[0] : p[1];
      return {W: W, H: H, mg: mg, fw: W - 2 * mg, fh: H - 2 * mg, land: land, dpi: +opt(".pp-d").value || 200}; }
    // jangkauan bingkai peta di UTM 50N + skala
    function frameExt() {
      var P = page(), S = parseScale(opt(".pp-s").value), cE, cN;
      var au = area.ll && area.type !== "view" ? area.ll.map(function (p) { return utm(p[0], p[1], 50); }) : null;
      if (au) { var E0 = Math.min.apply(null, au.map(function (u) { return u.E; })), E1 = Math.max.apply(null, au.map(function (u) { return u.E; }));
        var N0 = Math.min.apply(null, au.map(function (u) { return u.N; })), N1 = Math.max.apply(null, au.map(function (u) { return u.N; }));
        cE = (E0 + E1) / 2; cN = (N0 + N1) / 2;
        if (S <= 0) S = Math.max((E1 - E0) / (P.fw / 1000), (N1 - N0) / (P.fh / 1000)) * 1.06; }
      else { var c = map.getCenter(), u = utm(c.lat, c.lng, 50); cE = u.E; cN = u.N;
        if (S <= 0) { var sz = map.getSize(), a = map.containerPointToLatLng([0, sz.y / 2]), b = map.containerPointToLatLng([sz.x, sz.y / 2]);
          S = (utm(b.lat, b.lng, 50).E - utm(a.lat, a.lng, 50).E) / (P.fw / 1000); } }
      var w = P.fw / 1000 * S, h = P.fh / 1000 * S;
      return {E0: cE - w / 2, E1: cE + w / 2, N0: cN - h / 2, N1: cN + h / 2, S: S, P: P}; }
    function openPrint() {
      if (pc) return; var c = map.getContainer();
      prev = {center: map.getCenter(), zoom: map.getZoom(), snap: map.options.zoomSnap, style: c.getAttribute("style") || ""};
      document.documentElement.classList.add("tk-printing");
      pc = el("div", "tk-card tkp"); stop(pc);
      var tt = TK.CFG.sites.map(function (s) { return s.id; }).join(" & ");
      pc.innerHTML = '<div class="tkc-h"><span>' + SVG.print + '</span><b>Cetak &amp; ekspor peta</b><button type="button" class="tkc-x" title="Tutup">×</button></div>' +
        '<div class="pp-g2"><label class="tk-f"><span>Kertas</span><select class="pp-p">' + Object.keys(PAPER).map(function (k) { return '<option' + (k === "A4" ? " selected" : "") + '>' + k + '</option>'; }).join("") + '</select></label>' +
        '<label class="tk-f"><span>Orientasi</span><select class="pp-o"><option value="landscape" selected>Lanskap</option><option value="portrait">Potret</option></select></label>' +
        '<label class="tk-f"><span>Margin (mm)</span><input class="pp-m" type="number" min="0" max="40" value="10"></label>' +
        '<label class="tk-f"><span>Resolusi</span><select class="pp-d"><option value="96">96 dpi</option><option value="150">150 dpi</option><option value="200" selected>200 dpi</option><option value="300">300 dpi</option></select></label></div>' +
        '<label class="tk-f"><span>Skala 1:</span><input class="pp-s" list="pp-sl" placeholder="otomatis (sesuai area)" inputmode="numeric" autocomplete="off"></label>' +
        '<datalist id="pp-sl">' + [500, 1000, 2000, 2500, 5000, 7500, 10000, 15000, 20000, 25000, 50000].map(function (s) { return '<option value="1:' + s + '">'; }).join("") + '</datalist>' +
        '<div class="pp-area"><span>Area</span><button type="button" data-a="view" class="on">Tampilan</button><button type="button" data-a="box">Gambar kotak</button>' +
        '<button type="button" data-a="poly">Gambar poligon</button></div><div class="pp-ah"></div>' +
        '<label class="tk-f"><span>Judul</span><input class="pp-t" value="' + esc(CFG.title) + ' — ' + esc(tt) + '"></label>' +
        '<label class="tk-f"><span>Subjudul</span><input class="pp-u" value="Desain lintasan teras kontur · © KLG &amp; RNA Team"></label>' +
        '<div class="pp-c"><label><input type="checkbox" class="pp-l" checked> Legenda</label><label><input type="checkbox" class="pp-b" checked> Skala batang</label>' +
        '<label><input type="checkbox" class="pp-n" checked> Panah utara</label><label><input type="checkbox" class="pp-h" checked> Judul &amp; logo</label>' +
        '<label><input type="checkbox" class="pp-gr" checked> Koordinat tepi</label><label><input type="checkbox" class="pp-gl"> Grid UTM</label>' +
        '<label><input type="checkbox" class="pp-me" checked> Hasil ukur</label><label><input type="checkbox" class="pp-wf" checked> World file + .prj (ZIP)</label></div>' +
        '<div class="pp-i"></div><div class="pp-out"><button type="button" data-f="pdf" class="pp-go">PDF (georeferensi)</button><button type="button" data-f="png">PNG</button>' +
        '<button type="button" data-f="jpg">JPG</button><button type="button" data-f="print">Cetak ke printer</button></div><div class="pp-st" role="status"></div>' +
        '<div class="tk-hint">Geser/zoom peta di pratinjau atau gambar area (kotak/poligon). Skala bisa diketik, mis. 1:7500. ' +
        'Hasil digambar ulang di UTM 50N (EPSG:32650): PDF memuat georeferensi (QGIS/ArcGIS/Avenza), PNG/JPG disertai world file + .prj.</div>';
      document.body.appendChild(pc); TKX.draggable(pc, pc.querySelector(".tkc-h"));
      pc.querySelector(".tkc-x").onclick = closePrint;
      pc.querySelectorAll(".pp-out button").forEach(function (b) { b.onclick = function () { doExport(b.dataset.f); }; });
      pc.querySelectorAll(".pp-area button").forEach(function (b) { b.onclick = function () { startArea(b.dataset.a); }; });
      pc.querySelectorAll("select, input").forEach(function (i) { i.addEventListener("change", layout);
        i.addEventListener("input", function () { if (i.className === "pp-t" || i.className === "pp-u") deco(); }); });
      map.options.zoomSnap = 0; areaLy.addTo(map);
      map.on("moveend zoomend", deco);
      layout();
    }
    var styleEl = null, decoBox = null;
    function layout() {
      if (!pc) return; var P = page();
      var w = P.fw * PX, h = P.fh * PX;
      var c = map.getContainer(), center = map.getCenter();
      var avW = window.innerWidth - (window.innerWidth > 760 ? 330 : 20), avH = window.innerHeight - (window.innerWidth > 760 ? 20 : Math.round(window.innerHeight * 0.44) + 16);
      var sc = Math.min(1, avW / w, avH / h);
      c.style.cssText = prev.style + ";position:fixed;left:" + (window.innerWidth > 760 ? 320 + (avW - w * sc) / 2 : (window.innerWidth - w * sc) / 2) +
        "px;top:" + ((avH - h * sc) / 2 + 10) + "px;width:" + w + "px;height:" + h + "px;transform:scale(" + sc + ");transform-origin:0 0;z-index:3000;";
      c.classList.add("tk-print-map");
      map.invalidateSize({pan: false}); map.setView(center, map.getZoom(), {animate: false});
      var S = parseScale(opt(".pp-s").value);
      opt(".pp-s").classList.toggle("bad", S < 0);
      if (area.ll && area.type !== "view") {
        var f = frameExt(), a = utmInv(f.E0, f.N0, 50), b = utmInv(f.E1, f.N1, 50);
        map.fitBounds([[a.lat, a.lon], [b.lat, b.lon]], {animate: false, padding: [0, 0]});
      } else if (S > 0) { var m = S * 0.0254 / 96, z = Math.log2(40075016.686 * Math.cos(center.lat * Math.PI / 180) / (256 * m)); map.setView(center, z, {animate: false}); }
      deco();
    }
    function deco() {
      if (!pc) return; var c = map.getContainer();
      if (!decoBox) { decoBox = el("div", "tkp-deco"); c.appendChild(decoBox); }
      var f = frameExt(), P = f.P, s = f.S, m = mpp(), bw = niceLen(s * 0.035), bpx = bw / m;
      var lg = document.querySelector(".tk-legend .tk-body"), h = "";
      if (opt(".pp-h").checked) h += '<div class="tkp-ttl">' + (CFG.logo ? '<img src="' + CFG.logo + '" alt="">' : "") + '<div><div class="tkp-t1">' + esc(opt(".pp-t").value) +
        '</div><div class="tkp-t2">' + esc(opt(".pp-u").value) + '</div></div></div>';
      if (opt(".pp-n").checked) h += '<div class="tkp-n"><svg viewBox="0 0 40 56" width="34" height="48"><path d="M20 2 34 46 20 38 6 46z" fill="#000"/><path d="M20 2 20 38 6 46z" fill="#fff" stroke="#000" stroke-width="1.5"/><text x="20" y="55" text-anchor="middle" font-size="11" font-weight="700" font-family="Arial">U</text></svg></div>';
      if (opt(".pp-l").checked && lg) h += '<div class="tkp-lg"><b>Legenda</b>' + lg.innerHTML + '</div>';
      if (opt(".pp-b").checked) h += '<div class="tkp-sb"><div class="tkp-bar" style="width:' + bpx.toFixed(1) + 'px"><span></span><span></span></div><div class="tkp-bl"><span>0</span><span>' +
        (bw >= 1000 ? fmt(bw / 1000, bw % 1000 ? 1 : 0) + " km" : fmt(bw, 0) + " m") + '</span></div><div class="tkp-sc">Skala 1:' + fmt(Math.round(s), 0) + '</div></div>';
      if (opt(".pp-gr").checked) h += '<div class="tkp-g tkp-gw">E ' + fmt(f.E0, 0) + '</div><div class="tkp-g tkp-ge">E ' + fmt(f.E1, 0) + '</div>' +
        '<div class="tkp-g tkp-gs">N ' + fmt(f.N0, 0) + '</div><div class="tkp-g tkp-gn">N ' + fmt(f.N1, 0) + '</div>';
      decoBox.innerHTML = h;
      var k = P.dpi / 25.4, wpx = Math.round(P.W * k), hpx = Math.round(P.H * k);
      opt(".pp-i").innerHTML = "Skala 1:" + fmt(Math.round(s), 0) + " · area " + fmt(f.E1 - f.E0, 0) + " × " + fmt(f.N1 - f.N0, 0) + " m · " +
        P.W + "×" + P.H + " mm · " + fmt(wpx, 0) + "×" + fmt(hpx, 0) + " px" + (area.type !== "view" && area.ll ? " · area " + (area.type === "box" ? "kotak" : "poligon") : "");
    }
    // ---- area: kotak (2 klik) / poligon (klik, klik ganda untuk menutup)
    function startArea(t) {
      pc.querySelectorAll(".pp-area button").forEach(function (b) { b.classList.toggle("on", b.dataset.a === t); });
      areaLy.clearLayers(); drawSt = null; map.doubleClickZoom.enable();
      var ah = opt(".pp-ah");
      if (t === "view") { area = {type: "view", ll: null}; ah.textContent = ""; layout(); return; }
      area = {type: t, ll: null}; drawSt = {type: t, pts: []}; map.doubleClickZoom.disable(); map.getContainer().classList.add("tk-measuring");
      ah.innerHTML = t === "box" ? "Klik sudut pertama lalu sudut seberang kotak." :
        'Klik sudut-sudut poligon, <b>klik ganda</b> untuk menutup. <button type="button" class="pp-af">Selesai</button>';
      var fb = ah.querySelector(".pp-af"); if (fb) fb.onclick = function () { finishArea(); };
    }
    function drawArea(cur) { areaLy.clearLayers(); if (!drawSt) { if (area.ll) shape(area.ll, false); return; }
      var p = drawSt.pts.slice(); if (cur) p.push(cur); if (!p.length) return;
      if (drawSt.type === "box" && p.length >= 2) shape(boxLL(p[0], p[1]), true);
      else if (p.length >= 2) shape(p, true); }
    function shape(ll, live) { L.polygon(ll, {pane: "tk_meas", color: "#d50000", weight: 2.5, dashArray: live ? "6 4" : null, fillOpacity: 0.04, interactive: false}).addTo(areaLy); }
    function boxLL(a, b) { var u = utm(a[0], a[1], 50), v = utm(b[0], b[1], 50);
      return [[u.E, u.N], [v.E, u.N], [v.E, v.N], [u.E, v.N]].map(function (q) { var g = utmInv(q[0], q[1], 50); return [g.lat, g.lon]; }); }
    function finishArea() {
      if (!drawSt) return; var p = drawSt.pts;
      if (drawSt.type === "box" && p.length >= 2) area = {type: "box", ll: boxLL(p[0], p[1])};
      else if (drawSt.type === "poly" && p.length >= 3) area = {type: "poly", ll: p.slice()};
      else return;
      drawSt = null; map.doubleClickZoom.enable(); map.getContainer().classList.remove("tk-measuring");
      opt(".pp-ah").textContent = area.type === "box" ? "Area kotak siap (hanya isi kotak yang dicetak)." : "Area poligon siap (hanya isi poligon yang dicetak)."; drawArea(); layout(); }
    TKX.printAreaState = function () { return area; };
    TKX.printArea = function (type, ll) { area = {type: type, ll: ll}; drawSt = null; if (pc) { drawArea(); layout(); } };
    map.on("click", function (e) { if (!drawSt) return; var ll = [e.latlng.lat, e.latlng.lng]; drawSt.pts.push(ll);
      if (drawSt.type === "box" && drawSt.pts.length >= 2) finishArea(); else drawArea(); });
    map.on("mousemove", function (e) { if (drawSt && drawSt.pts.length) drawArea([e.latlng.lat, e.latlng.lng]); });
    map.on("dblclick", function () { if (drawSt && drawSt.type === "poly") { drawSt.pts.pop(); finishArea(); } });
    function closePrint() {
      if (!pc) return; var c = map.getContainer();
      map.off("moveend zoomend", deco); drawSt = null; areaLy.clearLayers(); map.removeLayer(areaLy); c.classList.remove("tk-measuring");
      pc.remove(); pc = null; if (decoBox) { decoBox.remove(); decoBox = null; } if (styleEl) { styleEl.remove(); styleEl = null; }
      c.classList.remove("tk-print-map"); c.setAttribute("style", prev.style);
      document.documentElement.classList.remove("tk-printing");
      map.options.zoomSnap = prev.snap; map.invalidateSize({pan: false}); map.setView(prev.center, Math.round(map.getZoom()), {animate: false});
    }

    // ---- penggambar kanvas
    function loadImg(src, cors) { return new Promise(function (res) { var im = new Image(); if (cors) im.crossOrigin = "anonymous";
      var t = setTimeout(function () { res(null); }, 20000); im.onload = function () { clearTimeout(t); res(im); }; im.onerror = function () { clearTimeout(t); res(null); }; im.src = src; }); }
    function lon2x(lon, z) { return (lon + 180) / 360 * Math.pow(2, z); }
    function lat2y(lat, z) { var r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z); }
    function x2lon(x, z) { return x / Math.pow(2, z) * 360 - 180; }
    function y2lat(y, z) { var n = Math.PI - 2 * Math.PI * y / Math.pow(2, z); return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); }
    function drawTiles(R, url, sub, minZ, maxZ, opacity, cors, llb, note, name, have) {
      var lat = (llb[0][0] + llb[1][0]) / 2, z = Math.ceil(Math.log2(156543.03 * Math.cos(lat * Math.PI / 180) / R.res));
      z = Math.max(minZ || 1, Math.min(maxZ || 19, z));
      var x0, x1, y0, y1;
      for (; z > 1; z--) { x0 = Math.floor(lon2x(llb[0][1], z)); x1 = Math.floor(lon2x(llb[1][1], z)); y0 = Math.floor(lat2y(llb[1][0], z)); y1 = Math.floor(lat2y(llb[0][0], z));
        if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 400) break; }
      var jobs = [];
      for (var x = x0; x <= x1; x++) for (var y = y0; y <= y1; y++) (function (x, y) {
        if (have && (!have[z] || have[z].indexOf(x + "/" + y) < 0)) return;  // tile raster yang tidak ada tidak diminta
        var s = sub ? sub[Math.abs(x + y) % sub.length] : "a";
        jobs.push(loadImg(url.replace("{z}", z).replace("{x}", x).replace("{y}", y).replace("{s}", s), cors).then(function (im) { return {x: x, y: y, im: im}; })); })(x, y);
      return Promise.all(jobs).then(function (arr) { var ctx = R.ctx, fail = 0, ok = 0;
        ctx.save(); R.clip(); ctx.globalAlpha = opacity;
        arr.forEach(function (t) { if (!t.im) { fail++; return; } ok++;
          var a = R.xy(y2lat(t.y, z), x2lon(t.x, z)), b = R.xy(y2lat(t.y, z), x2lon(t.x + 1, z)), c = R.xy(y2lat(t.y + 1, z), x2lon(t.x, z));
          ctx.setTransform((b[0] - a[0]) / 256, (b[1] - a[1]) / 256, (c[0] - a[0]) / 256, (c[1] - a[1]) / 256, a[0], a[1]);
          ctx.drawImage(t.im, -0.35, -0.35, 256.7, 256.7); });
        ctx.restore(); if (fail && !ok && name) note.push(name + ": tile tidak bisa dipakai (server tidak mengizinkan/CORS)"); }); }
    function dash(d, k) { return d ? String(d).split(/[\s,]+/).map(function (x) { return +x * k; }) : []; }
    function pathLine(ctx, R, cs) { for (var i = 0; i < cs.length; i++) { var p = R.xy(cs[i][1], cs[i][0]); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); } }
    function geomPath(ctx, R, g) { ctx.beginPath();
      if (g.type === "LineString") pathLine(ctx, R, g.coordinates);
      else if (g.type === "MultiLineString") g.coordinates.forEach(function (l) { pathLine(ctx, R, l); });
      else if (g.type === "Polygon") g.coordinates.forEach(function (r) { pathLine(ctx, R, r); ctx.closePath(); });
      else if (g.type === "MultiPolygon") g.coordinates.forEach(function (p) { p.forEach(function (r) { pathLine(ctx, R, r); ctx.closePath(); }); }); }
    function fbbox(f) { if (f._bb) return f._bb; var b = [Infinity, Infinity, -Infinity, -Infinity];
      (function scan(c) { if (!c || !c.length) return; if (typeof c[0] === "number") { if (c[0] < b[0]) b[0] = c[0]; if (c[0] > b[2]) b[2] = c[0]; if (c[1] < b[1]) b[1] = c[1]; if (c[1] > b[3]) b[3] = c[1]; }
        else for (var i = 0; i < c.length; i++) scan(c[i]); })(f.geometry.coordinates);
      return (f._bb = b); }
    function eqZoom(R) { return Math.log2(156543.03 * Math.cos(R.lat * Math.PI / 180) / (R.res * R.k)); }
    function layerData(site, key) { var v = TK.VL[site][key];
      if (key === "kontur" && TK.konGen(site)) return Promise.resolve(v.genData || {features: []});
      return v.data ? Promise.resolve(v.data) : TK.load(site, TK.FILE[key]).then(function (d) { v.data = v.data || d; return v.data; }); }
    function drawVectors(R, note) {
      var ze = eqZoom(R), want = [];
      CFG.sites.forEach(function (s) { Object.keys(TK.VL[s.id]).forEach(function (key) { var v = TK.VL[s.id][key];
        if (!v.on) return; if (v.minZoom && ze < v.minZoom - 2) { note.push(key + " tidak dicetak pada skala ini (terlalu rapat)"); return; }
        want.push({site: s.id, key: key}); }); });
      return Promise.all(want.map(function (w) { return layerData(w.site, w.key).then(function (d) { w.data = d; return w; }, function () { return w; }); })).then(function (ws) {
        var ctx = R.ctx, k = R.k, zfe = ze >= 20 ? 2 : (ze >= 19 ? 1.5 : (ze >= 18 ? 1 : 0.67));
        ctx.save(); R.clip(); ctx.lineJoin = "round";
        var seq = ["buf_aliran", "kanopi", "#casing", "blok", "kontur", "batas", "aliran", "celah", "lin_sisip", "lin_utama", "sambungan", "titik"];
        seq.forEach(function (key) {
          ws.forEach(function (w) { var casing = key === "#casing"; if (!w.data || (!casing && w.key !== key)) return;
            var S = TK.SYM[w.site][w.key]; if (casing && !(TK.GK[w.key] === "line" && S.casingW > 0)) return;
            var filt = w.key === "kontur" ? TK.konFilter(w.site) : TK.FILTER[w.key];
            w.data.features.forEach(function (f) { if (!f.geometry || (filt && !filt(f))) return; var bb = fbbox(f);
              if (bb[2] < R.llb[0][1] || bb[0] > R.llb[1][1] || bb[3] < R.llb[0][0] || bb[1] > R.llb[1][0]) return;
              var st = casing ? TK.casingSty(w.key, f, S) : TK.sty(w.key, f, S);
              if (w.key === "kanopi") { var c0 = f.geometry.coordinates, p0 = R.xy(c0[1], c0[0]);
                ctx.beginPath(); ctx.arc(p0[0], p0[1], TK.CFG.kanopiR / R.res, 0, 2 * Math.PI);
                if (st.fill && st.fillOpacity > 0) { ctx.fillStyle = rgba(st.fillColor, st.fillOpacity); ctx.fill(); }
                if (st.stroke !== false && st.weight > 0) { ctx.lineWidth = st.weight * k; ctx.strokeStyle = rgba(st.color, st.opacity); ctx.setLineDash([]); ctx.stroke(); } return; }
              if (w.key === "titik") { var c = f.geometry.coordinates, p = R.xy(c[1], c[0]), r = Math.max(0.5, S.size * zfe) * k;
                ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 2 * Math.PI);
                if (st.fill !== false) { ctx.fillStyle = rgba(st.fillColor, st.fillOpacity); ctx.fill(); }
                if (st.stroke) { ctx.lineWidth = st.weight * k; ctx.strokeStyle = rgba(st.color, st.opacity); ctx.setLineDash([]); ctx.stroke(); } return; }
              geomPath(ctx, R, f.geometry);
              if (st.fill && st.fillOpacity > 0) { ctx.fillStyle = rgba(st.fillColor, st.fillOpacity); ctx.fill("evenodd"); }
              if (st.stroke !== false && st.weight > 0) { ctx.lineWidth = st.weight * k; ctx.strokeStyle = rgba(st.color, st.opacity);
                ctx.setLineDash(dash(st.dashArray, k)); ctx.lineCap = st.lineCap || "round"; ctx.stroke(); } }); }); });
        ctx.setLineDash([]); ctx.restore(); return ws; }); }
    function drawMeas(R) { var ctx = R.ctx, k = R.k; ctx.save(); R.clip();
      TKX.meas.forEach(function (m) { var c = MC[m.type];
        if (m.type === "point") { var p = R.xy(m.pts[0][0], m.pts[0][1]); ctx.beginPath(); ctx.arc(p[0], p[1], 5 * k, 0, 7); ctx.fillStyle = c; ctx.fill(); ctx.lineWidth = 1.5 * k; ctx.strokeStyle = "#000"; ctx.stroke(); }
        else { ctx.beginPath(); m.pts.forEach(function (q, i) { var p = R.xy(q[0], q[1]); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); if (m.type === "area") ctx.closePath();
          ctx.lineWidth = 4.5 * k; ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.stroke(); ctx.lineWidth = 2.5 * k; ctx.strokeStyle = c; ctx.stroke();
          if (m.type === "area") { ctx.fillStyle = rgba(c, 0.15); ctx.fill(); } }
        var r = TKX.measureCalc(m.type, m.pts), t = m.type === "point" ? (m.d3 && isFinite(m.d3.z) ? "Z " + fmt(m.d3.z, 2) + " m" : "") :
          (m.type === "line" ? (r.length >= 1000 ? fmt(r.length / 1000, 3) + " km" : fmt(r.length, 1) + " m") : (r.area !== undefined ? fmt(r.area / 1e4, 4) + " ha" : ""));
        if (!t) return; var q = m.type === "area" ? m.pts.reduce(function (a, b) { return [a[0] + b[0] / m.pts.length, a[1] + b[1] / m.pts.length]; }, [0, 0]) : m.pts[m.pts.length - 1];
        var p2 = R.xy(q[0], q[1]); ctx.font = "700 " + 11 * k + "px Arial"; var tw = ctx.measureText(t).width;
        ctx.fillStyle = "rgba(0,0,0,.78)"; ctx.fillRect(p2[0] + 6 * k, p2[1] - 9 * k, tw + 8 * k, 16 * k); ctx.fillStyle = "#fff"; ctx.textBaseline = "middle"; ctx.fillText(t, p2[0] + 10 * k, p2[1] - 1 * k); });
      ctx.restore(); }
    function drawLabels(R, ws) {  // label SEMUA layer (rev 0.5) memakai mesin & pengaturan yang sama dengan peta
      var ze = eqZoom(R), k = R.k, jobs = [], r = [R.fx, R.fy, R.fx + R.fw, R.fy + R.fh];
      ws.forEach(function (w) { if (!w.data) return; var o = TK.LBL[w.site][w.key];
        if (!o || !o.field || !TK.lblOn(w.site, w.key) || ze < o.minZoom - 1) return;
        var filt = w.key === "kontur" ? TK.konFilter(w.site) : TK.FILTER[w.key];
        w.data.features.forEach(function (f) { if (!f.geometry || (filt && !filt(f))) return; var bb = fbbox(f);
          if (bb[2] < R.llb[0][1] || bb[0] > R.llb[1][1] || bb[3] < R.llb[0][0] || bb[1] > R.llb[1][0]) return;
          var p = f.properties, g = f.geometry, geo;
          if (w.key === "kontur" && !TK.isMajor(p) && ze < o.minorZoom - 1) return;
          if (g.type === "Point") { var c = R.xy(g.coordinates[1], g.coordinates[0]);
            geo = {pt: c, rad: w.key === "kanopi" ? TK.CFG.kanopiR / R.res : Math.max(0.5, TK.SYM[w.site].titik.size) * k}; }
          else { var rings = [], cs = g.type === "LineString" || g.type === "Polygon" ? [g.coordinates] : g.coordinates;
            if (g.type === "LineString" || g.type === "MultiLineString") cs.forEach(function (l) { rings.push(l.map(function (q) { return R.xy(q[1], q[0]); })); });
            else (g.type === "Polygon" ? [g.coordinates] : g.coordinates).forEach(function (pl) { pl.forEach(function (rg) { rings.push(rg.map(function (q) { return R.xy(q[1], q[0]); })); }); });
            geo = {rings: rings, anchor: p._lx !== undefined ? R.xy(p._ly, p._lx) : null}; }
          var j = TK.labelJob(w.site, w.key, p, geo, o, r); if (j) jobs.push(j); }); });
      jobs.forEach(function (j, i) { j.i = i; }); jobs.sort(function (a, b) { return a.pr - b.pr || a.i - b.i; });
      var pl = TK.LE.place(jobs, r, new TK.LE.Coll(64 * k), k, 6000), ctx = R.ctx;
      ctx.save(); R.clip();
      pl.forEach(function (q) { var o = q.o; ctx.save(); ctx.translate(q.x, q.y); if (q.a) ctx.rotate(q.a);
        ctx.font = q.f; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
        if (o.bg) { ctx.fillStyle = rgba(o.bgC, o.bgO); ctx.fillRect(-q.w / 2, -q.h / 2, q.w, q.h); }
        var n = q.lines.length; q.lines.forEach(function (t, i) { var y = (i - (n - 1) / 2) * q.lh;
          if (o.halo && o.haloW > 0) { ctx.lineWidth = 2 * o.haloW * k; ctx.strokeStyle = rgba(o.haloC, o.haloO); ctx.strokeText(t, 0, y); }
          ctx.fillStyle = rgba(q.color || o.color || "#000", o.opacity); ctx.fillText(t, 0, y);
          if (o.underline || o.strike) { var tw = ctx.measureText(t).width, sz = o.size * k; ctx.fillRect(-tw / 2, y + (o.underline ? sz * 0.42 : -sz * 0.06), tw, Math.max(1, sz * 0.07));
            if (o.underline && o.strike) ctx.fillRect(-tw / 2, y - sz * 0.06, tw, Math.max(1, sz * 0.07)); } });
        ctx.restore(); });
      ctx.restore(); return pl; }
    function legendItems() { var it = [], seen = {};
      CFG.sites.forEach(function (s) { s.layers.forEach(function (l) { var v = TK.VL[s.id][l.key]; if (!v.on || seen[l.key]) return; seen[l.key] = 1;
        var lab = l.key === "kontur" ? TK.konLabel(s.id) + " (indeks tebal)" : l.label.replace(/\s*\([\d.,]+[^)]*\)\s*$/, "").replace(/ — .*$/, "");
        it.push({key: l.key, S: TK.SYM[s.id][l.key], label: lab}); }); });
      CFG.rasters.forEach(function (r) { if (TK.RAS[r.id].on) it.push({raster: r.id, label: r.name}); });
      return it; }
    function drawDeco(R, f) {
      var ctx = R.ctx, k = R.k, mmp = R.pxmm, P = f.P, pad = 3 * mmp;
      function box(x, y, w, h) { ctx.fillStyle = "rgba(255,255,255,.93)"; ctx.fillRect(x, y, w, h); ctx.lineWidth = 0.6 * k; ctx.strokeStyle = "#555"; ctx.strokeRect(x, y, w, h); }
      ctx.save(); ctx.textBaseline = "alphabetic";
      // bingkai
      ctx.lineWidth = 1.2 * k; ctx.strokeStyle = "#000"; ctx.strokeRect(R.fx, R.fy, R.fw, R.fh);
      // grid UTM + koordinat tepi
      var gs = niceLen(f.S * 0.04);
      if (opt(".pp-gl").checked || opt(".pp-gr").checked) {
        ctx.font = "600 " + 7.5 * k + "px Arial"; ctx.fillStyle = "#000";
        for (var E = Math.ceil(f.E0 / gs) * gs; E < f.E1; E += gs) { var x = R.fx + (E - f.E0) / R.res;
          if (opt(".pp-gl").checked) { ctx.strokeStyle = "rgba(0,0,0,.35)"; ctx.lineWidth = 0.5 * k; ctx.beginPath(); ctx.moveTo(x, R.fy); ctx.lineTo(x, R.fy + R.fh); ctx.stroke(); }
          if (opt(".pp-gr").checked) { ctx.strokeStyle = "#000"; ctx.lineWidth = 0.8 * k; ctx.beginPath(); ctx.moveTo(x, R.fy); ctx.lineTo(x, R.fy + 2 * mmp); ctx.moveTo(x, R.fy + R.fh); ctx.lineTo(x, R.fy + R.fh - 2 * mmp); ctx.stroke();
            ctx.textAlign = "center"; halo(String(Math.round(E)), x, R.fy + 2 * mmp + 8 * k); } }
        for (var N = Math.ceil(f.N0 / gs) * gs; N < f.N1; N += gs) { var y = R.fy + (f.N1 - N) / R.res;
          if (opt(".pp-gl").checked) { ctx.strokeStyle = "rgba(0,0,0,.35)"; ctx.lineWidth = 0.5 * k; ctx.beginPath(); ctx.moveTo(R.fx, y); ctx.lineTo(R.fx + R.fw, y); ctx.stroke(); }
          if (opt(".pp-gr").checked) { ctx.strokeStyle = "#000"; ctx.lineWidth = 0.8 * k; ctx.beginPath(); ctx.moveTo(R.fx, y); ctx.lineTo(R.fx + 2 * mmp, y); ctx.moveTo(R.fx + R.fw, y); ctx.lineTo(R.fx + R.fw - 2 * mmp, y); ctx.stroke();
            ctx.save(); ctx.translate(R.fx + 2 * mmp + 7 * k, y); ctx.rotate(-Math.PI / 2); ctx.textAlign = "center"; halo(String(Math.round(N)), 0, 0); ctx.restore(); } } }
      function halo(t, x, y) { ctx.lineWidth = 3 * k; ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.strokeText(t, x, y); ctx.fillStyle = "#000"; ctx.fillText(t, x, y); }
      // judul + logo
      if (opt(".pp-h").checked) { var t1 = opt(".pp-t").value, t2 = opt(".pp-u").value, lh = R.logo ? 14 * mmp : 0, lw = R.logo ? lh * R.logo.width / R.logo.height : 0;
        ctx.font = "800 " + 13 * k + "px Montserrat, Arial"; var w1 = ctx.measureText(t1).width; ctx.font = "600 " + 8.5 * k + "px Montserrat, Arial"; var w2 = ctx.measureText(t2).width;
        var bw = lw + (lw ? 3 * mmp : 0) + Math.max(w1, w2) + 2 * pad, bh = Math.max(lh, 20 * k) + 2 * pad, bx = R.fx + 4 * mmp, by = R.fy + 4 * mmp;
        box(bx, by, bw, bh); if (R.logo) ctx.drawImage(R.logo, bx + pad, by + pad, lw, lh);
        ctx.textAlign = "left"; ctx.fillStyle = "#000"; ctx.font = "800 " + 13 * k + "px Montserrat, Arial"; ctx.fillText(t1, bx + pad + lw + (lw ? 3 * mmp : 0), by + bh / 2 - 1 * k);
        ctx.font = "600 " + 8.5 * k + "px Montserrat, Arial"; ctx.fillStyle = "#333"; ctx.fillText(t2, bx + pad + lw + (lw ? 3 * mmp : 0), by + bh / 2 + 11 * k); }
      // panah utara (utara grid UTM)
      if (opt(".pp-n").checked) { var nx = R.fx + R.fw - 12 * mmp, ny = R.fy + 5 * mmp, s = 2.2 * mmp;
        box(nx - 2 * mmp, ny - 1 * mmp, 13 * mmp, 21 * mmp); ctx.save(); ctx.translate(nx + 4.5 * mmp, ny + 1 * mmp);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(2.4 * s, 7 * s); ctx.lineTo(0, 5.6 * s); ctx.closePath(); ctx.fillStyle = "#000"; ctx.fill();
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-2.4 * s, 7 * s); ctx.lineTo(0, 5.6 * s); ctx.closePath(); ctx.fillStyle = "#fff"; ctx.fill(); ctx.lineWidth = 0.8 * k; ctx.strokeStyle = "#000"; ctx.stroke();
        ctx.font = "700 " + 10 * k + "px Arial"; ctx.textAlign = "center"; ctx.fillStyle = "#000"; ctx.fillText("U", 0, 8.6 * s); ctx.restore(); }
      // skala batang
      var foot = "UTM zona 50N (EPSG:32650) · Skala 1:" + fmt(Math.round(f.S), 0) + " · " + new Date().toLocaleDateString("id-ID", {day: "2-digit", month: "long", year: "numeric"}) + " · DTM LiDAR DSNG · © KLG & RNA Team";
      if (opt(".pp-b").checked) { var bwm = niceLen(f.S * 0.04), bpx = bwm / R.res, sx = R.fx + 5 * mmp, sy = R.fy + R.fh - 16 * mmp;
        box(sx - 2 * mmp, sy - 4 * mmp, bpx + 12 * mmp, 15 * mmp);
        for (var q = 0; q < 4; q++) { ctx.fillStyle = q % 2 ? "#fff" : "#000"; ctx.fillRect(sx + q * bpx / 4, sy, bpx / 4, 1.6 * mmp); }
        ctx.lineWidth = 0.6 * k; ctx.strokeStyle = "#000"; ctx.strokeRect(sx, sy, bpx, 1.6 * mmp);
        ctx.font = "600 " + 7.5 * k + "px Arial"; ctx.fillStyle = "#000"; ctx.textAlign = "center";
        [0, 0.5, 1].forEach(function (t) { var v = bwm * t; ctx.fillText(v >= 1000 ? fmt(v / 1000, v % 1000 ? 1 : 0) + (t === 1 ? " km" : "") : fmt(v, 0) + (t === 1 ? " m" : ""), sx + bpx * t, sy - 1 * mmp); });
        ctx.font = "700 " + 8.5 * k + "px Arial"; ctx.textAlign = "left"; ctx.fillText("Skala 1:" + fmt(Math.round(f.S), 0), sx, sy + 6.5 * mmp); }
      // legenda
      if (opt(".pp-l").checked) { var items = legendItems(), fs = 7.5 * k, rh = 4.6 * mmp; ctx.font = "500 " + fs + "px Arial";
        var lw2 = 0; items.forEach(function (it) { lw2 = Math.max(lw2, ctx.measureText(it.label).width); });
        var LW = lw2 + 13 * mmp, LH = (items.length + 1) * rh + 3 * mmp, lx = R.fx + R.fw - LW - 4 * mmp, ly = R.fy + R.fh - LH - 8 * mmp;
        box(lx, ly, LW, LH); ctx.fillStyle = "#000"; ctx.font = "700 " + 8.5 * k + "px Arial"; ctx.textAlign = "left"; ctx.fillText("Legenda", lx + 2 * mmp, ly + rh);
        ctx.font = "500 " + fs + "px Arial";
        items.forEach(function (it, i) { var y = ly + rh * (i + 2) - 1 * mmp, x = lx + 2 * mmp, S = it.S;
          if (it.raster) { var g = ctx.createLinearGradient(x, 0, x + 7 * mmp, 0);
            var cols = it.raster === "lereng" ? (CFG.slopeClasses || []).map(function (c) { return c[0]; }) : (CFG.elevGrad || ["#888", "#eee"]);
            cols.forEach(function (c, n) { g.addColorStop(n / Math.max(1, cols.length - 1), c); }); ctx.fillStyle = g; ctx.fillRect(x, y - 2.4 * mmp, 7 * mmp, 2.6 * mmp); }
          else if (TK.GK[it.key] === "line") { ctx.strokeStyle = rgba(S.color, S.opacity); ctx.lineWidth = Math.max(1, S.weight) * k; ctx.setLineDash(dash(TK.DASH[S.dash], k));
            ctx.beginPath(); ctx.moveTo(x, y - 1.1 * mmp); ctx.lineTo(x + 7 * mmp, y - 1.1 * mmp); ctx.stroke(); ctx.setLineDash([]); }
          else if (TK.GK[it.key] === "poly") { ctx.fillStyle = rgba(S.fill, Math.max(S.fillOpacity, 0.05)); ctx.fillRect(x, y - 2.4 * mmp, 7 * mmp, 2.6 * mmp);
            ctx.strokeStyle = S.color === "#ffffff" ? "#777" : rgba(S.color, S.opacity); ctx.lineWidth = Math.max(0.8, S.weight) * k; ctx.strokeRect(x, y - 2.4 * mmp, 7 * mmp, 2.6 * mmp); }
          else { ctx.beginPath(); ctx.arc(x + 3.5 * mmp, y - 1.1 * mmp, 1.1 * mmp, 0, 7); ctx.fillStyle = rgba(S.fill, S.fillOpacity); ctx.fill(); ctx.strokeStyle = rgba(S.color, S.opacity); ctx.lineWidth = 0.8 * k; ctx.stroke(); }
          ctx.fillStyle = "#000"; ctx.fillText(it.label, x + 9 * mmp, y); }); }
      // kaki
      ctx.font = "500 " + 7 * k + "px Arial"; var fw2 = ctx.measureText(foot).width; ctx.fillStyle = "rgba(255,255,255,.88)";
      ctx.fillRect(R.fx + R.fw / 2 - fw2 / 2 - 2 * mmp, R.fy + R.fh - 5 * mmp, fw2 + 4 * mmp, 5 * mmp);
      ctx.fillStyle = "#000"; ctx.textAlign = "center"; ctx.fillText(foot, R.fx + R.fw / 2, R.fy + R.fh - 1.6 * mmp);
      ctx.restore(); }
    // render halaman lengkap -> {canvas, ...georeferensi}
    TKX.renderPrint = function (status) {
      var f = frameExt(), P = f.P, note = [], MAXPX = TK.isSmall() || L.Browser.mobile ? 16e6 : 45e6, dpi = P.dpi;
      while ((P.W * dpi / 25.4) * (P.H * dpi / 25.4) > MAXPX && dpi > 72) dpi -= 10;
      if (dpi !== P.dpi) note.push("resolusi diturunkan ke " + dpi + " dpi (batas memori browser)");
      var pxmm = dpi / 25.4, Wp = Math.round(P.W * pxmm), Hp = Math.round(P.H * pxmm), fx = P.mg * pxmm, fy = P.mg * pxmm;
      var fwp = Wp - 2 * fx, fhp = Hp - 2 * fy, res = (f.E1 - f.E0) / fwp;
      var cv = document.createElement("canvas"); cv.width = Wp; cv.height = Hp; var ctx = cv.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, Wp, Hp);
      var cll = utmInv((f.E0 + f.E1) / 2, (f.N0 + f.N1) / 2, 50);
      var R = {ctx: ctx, k: dpi / 96, pxmm: pxmm, res: res, fx: fx, fy: fy, fw: fwp, fh: fhp, lat: cll.lat,
        xy: function (lat, lon) { var u = utm(lat, lon, 50); return [fx + (u.E - f.E0) / res, fy + (f.N1 - u.N) / res]; }};
      var cs = [[f.E0, f.N0], [f.E1, f.N0], [f.E1, f.N1], [f.E0, f.N1]].map(function (q) { return utmInv(q[0], q[1], 50); });
      R.llb = [[Math.min.apply(null, cs.map(function (c) { return c.lat; })), Math.min.apply(null, cs.map(function (c) { return c.lon; }))],
        [Math.max.apply(null, cs.map(function (c) { return c.lat; })), Math.max.apply(null, cs.map(function (c) { return c.lon; }))]];
      var poly = (area.type === "poly" || area.type === "box") && area.ll ? area.ll : null;  // rev 0.5: hanya isi area kotak/poligon yang dicetak
      R.clip = function () { ctx.beginPath(); ctx.rect(fx, fy, fwp, fhp); ctx.clip();
        if (poly) { ctx.beginPath(); poly.forEach(function (q, i) { var p = R.xy(q[0], q[1]); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath(); ctx.clip(); } };
      function st(t) { if (status) status(t); }
      st("Memuat basemap…");
      var bid = TK.baseOn(), b = CFG.basemaps.filter(function (x) { return x.id === bid; })[0], chain = Promise.resolve();
      if (b && b.url) chain = chain.then(function () { return drawTiles(R, b.url, b.subdomains || "abc", 1, b.maxNative || 19, 1, true, R.llb, note, "Basemap " + b.name); });
      CFG.rasters.forEach(function (r) { if (TK.RAS[r.id].on) chain = chain.then(function () { st("Memuat raster " + r.name + "…");
        return drawTiles(R, r.url, null, r.minNative, r.maxNative, TK.RAS[r.id].layer.options.opacity, false, R.llb, note, r.name, r.have); }); });
      return chain.then(function () { st("Menggambar vektor…"); return drawVectors(R, note); }).then(function (ws) {
        if (opt(".pp-me").checked) drawMeas(R);
        st("Menempatkan label…"); R.labels = drawLabels(R, ws);
        if (poly) { ctx.save(); ctx.beginPath(); poly.forEach(function (q, i) { var p = R.xy(q[0], q[1]); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath();
          ctx.lineWidth = 1.2 * R.k; ctx.strokeStyle = "#000"; ctx.stroke(); ctx.restore(); }
        return CFG.logo ? loadImg(CFG.logo, false) : null; }).then(function (logo) {
        R.logo = logo; drawDeco(R, f);
        var gt = [f.E0 - fx * res, res, 0, f.N1 + fy * res, 0, -res];  // GDAL GeoTransform (tepi kiri-atas piksel)
        return {canvas: cv, gt: gt, res: res, f: f, P: P, dpi: dpi, W: Wp, H: Hp, frame: [fx, fy, fwp, fhp], note: note, corners: cs,
          labels: R.labels.map(function (q) { return {t: q.lines.join(" "), x: q.x, y: q.y, w: q.w, h: q.h, a: q.a}; })}; }); };
    // ---- penulis berkas: ZIP (stored), PDF dengan georeferensi ISO 32000
    var CRC = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
    function crc32(u) { var c = 0xFFFFFFFF; for (var i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
    function zip(files) {  // files: [{name, data: Uint8Array}]
      var te = new TextEncoder(), parts = [], cen = [], off = 0;
      function u16(v) { return [v & 255, (v >>> 8) & 255]; } function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
      files.forEach(function (f) { var nm = te.encode(f.name), cr = crc32(f.data), sz = f.data.length;
        var h = new Uint8Array([].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(cr), u32(sz), u32(sz), u16(nm.length), u16(0)));
        parts.push(h, nm, f.data);
        cen.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(cr), u32(sz), u32(sz), u16(nm.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off))), nm);
        off += h.length + nm.length + sz; });
      var cs = 0; cen.forEach(function (c) { cs += c.length; });
      var end = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(cs), u32(off), u16(0)));
      return new Blob(parts.concat(cen).concat([end]), {type: "application/zip"}); }
    function pdfBlob(jpeg, out) {  // satu halaman, gambar JPEG penuh + Viewport GEO (ISO 32000) untuk bingkai peta
      var te = new TextEncoder(), Wpt = out.P.W * 72 / 25.4, Hpt = out.P.H * 72 / 25.4, sx = Wpt / out.W, sy = Hpt / out.H, fr = out.frame;
      var bb = [fr[0] * sx, Hpt - (fr[1] + fr[3]) * sy, (fr[0] + fr[2]) * sx, Hpt - fr[1] * sy].map(function (v) { return v.toFixed(3); });
      var f = out.f, g = [[f.E0, f.N0], [f.E0, f.N1], [f.E1, f.N1], [f.E1, f.N0]].map(function (q) { var l = utmInv(q[0], q[1], 50); return l.lat.toFixed(9) + " " + l.lon.toFixed(9); });
      function ps(s) { return "(" + s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)") + ")"; }
      var objs = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + Wpt.toFixed(3) + " " + Hpt.toFixed(3) + "] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R " +
          "/VP [<< /Type /Viewport /BBox [" + bb.join(" ") + "] /Name (Peta UTM 50N) /Measure << /Type /Measure /Subtype /GEO /Bounds [0 0 0 1 1 1 1 0] " +
          "/GPTS [" + g.join(" ") + "] /LPTS [0 0 0 1 1 1 1 0] /GCS << /Type /PROJCS /EPSG 32650 /WKT " + ps(WKT_OGC) + " >> >> >>] >>",
        null, null,
        "<< /Title " + ps(opt(".pp-t").value.replace(/[^\x20-\x7e]/g, "-")) + " /Producer (Terrace Contour Design web map) /Creator (KLG & RNA Team) >>"];
      var content = "q " + Wpt.toFixed(3) + " 0 0 " + Hpt.toFixed(3) + " 0 0 cm /Im0 Do Q";
      var chunks = [], pos = 0, xref = [];
      function push(x) { var u = typeof x === "string" ? te.encode(x) : x; chunks.push(u); pos += u.length; }
      push("%PDF-1.7\n%\xe2\xe3\xcf\xd3\n".replace(/[\u0080-ÿ]/g, "~"));
      for (var i = 0; i < 6; i++) { xref.push(pos); push((i + 1) + " 0 obj\n");
        if (i === 3) push("<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream");
        else if (i === 4) { push("<< /Type /XObject /Subtype /Image /Width " + out.W + " /Height " + out.H + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + jpeg.length + " >>\nstream\n"); push(jpeg); push("\nendstream"); }
        else push(objs[i]);
        push("\nendobj\n"); }
      var xp = pos, x = "xref\n0 7\n0000000000 65535 f \n"; xref.forEach(function (o) { x += String(o).padStart(10, "0") + " 00000 n \n"; });
      push(x + "trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n" + xp + "\n%%EOF\n");
      return new Blob(chunks, {type: "application/pdf"}); }
    function toBytes(cv, type, q) { return new Promise(function (res, rej) { cv.toBlob(function (b) { if (!b) return rej(new Error("kanvas")); b.arrayBuffer().then(function (a) { res(new Uint8Array(a)); }); }, type, q); }); }
    function save(blob, name) { var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
    function worldFile(out) { var gt = out.gt; return [gt[1], 0, 0, gt[5], gt[0] + gt[1] / 2, gt[3] + gt[5] / 2].map(function (v) { return v.toFixed(6); }).join("\n") + "\n"; }
    function auxXml(out) { return '<PAMDataset>\n  <SRS dataAxisToSRSAxisMapping="1,2">' + WKT_OGC + '</SRS>\n  <GeoTransform> ' + out.gt.map(function (v) { return v.toFixed(6); }).join(", ") +
      '</GeoTransform>\n  <Metadata><MDI key="SCALE">1:' + Math.round(out.f.S) + '</MDI><MDI key="DPI">' + out.dpi + '</MDI></Metadata>\n</PAMDataset>\n'; }
    TKX.lastExport = null; TKX.zip = zip; TKX.saveBlob = save;
    function doExport(fmtK) {
      var stEl = opt(".pp-st"), btns = pc.querySelectorAll(".pp-out button");
      if (parseScale(opt(".pp-s").value) < 0) { stEl.textContent = "Skala tidak valid. Contoh: 1:7500"; return; }
      btns.forEach(function (b) { b.disabled = true; });
      var base = "peta_" + CFG.sites.map(function (s) { return s.id; }).join("_") + "_1-" + Math.round(frameExt().S) + "_" + new Date().toISOString().slice(0, 10);
      TKX.renderPrint(function (t) { stEl.textContent = t; }).then(function (out) {
        stEl.textContent = "Menyimpan…"; var te = new TextEncoder();
        if (fmtK === "pdf") return toBytes(out.canvas, "image/jpeg", 0.92).then(function (j) { var b = pdfBlob(j, out); TKX.lastExport = {fmt: "pdf", blob: b, out: out}; save(b, base + ".pdf"); return out; });
        if (fmtK === "print") return toBytes(out.canvas, "image/png").then(function (pngb) { printImage(new Blob([pngb], {type: "image/png"}), out); return out; });
        var ext = fmtK === "jpg" ? "jpg" : "png", wext = fmtK === "jpg" ? "jgw" : "pgw";
        return toBytes(out.canvas, fmtK === "jpg" ? "image/jpeg" : "image/png", 0.92).then(function (img) {
          var b; if (opt(".pp-wf").checked) b = zip([{name: base + "." + ext, data: img}, {name: base + "." + wext, data: te.encode(worldFile(out))},
            {name: base + ".prj", data: te.encode(WKT_ESRI)}, {name: base + "." + ext + ".aux.xml", data: te.encode(auxXml(out))}]);
          else b = new Blob([img], {type: fmtK === "jpg" ? "image/jpeg" : "image/png"});
          TKX.lastExport = {fmt: fmtK, blob: b, out: out, zip: opt(".pp-wf").checked}; save(b, base + (opt(".pp-wf").checked ? "_" + ext + ".zip" : "." + ext)); return out; }); })
      .then(function (out) { stEl.textContent = "Selesai: " + fmt(out.W, 0) + "×" + fmt(out.H, 0) + " px, " + out.dpi + " dpi, skala 1:" + fmt(Math.round(out.f.S), 0) +
          (out.note.length ? " · catatan: " + out.note.join("; ") : ""); })
      .catch(function (e) { stEl.textContent = "Gagal: " + e.message; console.error(e); })
      .then(function () { btns.forEach(function (b) { b.disabled = false; }); }); }
    function printImage(blob, out) {
      var u = URL.createObjectURL(blob), fr = document.createElement("iframe"); fr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
      document.body.appendChild(fr); var d = fr.contentWindow.document;
      d.open(); d.write('<!DOCTYPE html><html><head><style>@page{size:' + out.P.W + 'mm ' + out.P.H + 'mm;margin:0}html,body{margin:0}img{width:' + out.P.W + 'mm;height:' + out.P.H + 'mm;display:block}</style></head><body><img src="' + u + '"></body></html>'); d.close();
      var im = d.querySelector("img"); im.onload = function () { fr.contentWindow.focus(); fr.contentWindow.print(); setTimeout(function () { fr.remove(); URL.revokeObjectURL(u); }, 60000); }; }
    TKX.openPrint = openPrint; TKX.closePrint = closePrint; TKX.printLayout = layout; TKX.exportMap = doExport; TKX.frameExt = function () { return frameExt(); };

    // ------------------------------------------------------------------ 3D / 2D
    var v3 = null;
    function open3d() {
      tbOn("cube", true);
      if (v3) { v3.show(); return; }
      var ld = el("div", "tk-busy", "<div>Memuat tampilan 3D…</div>"); document.body.appendChild(ld);
      import("./tk3d.js?v=" + (CFG.version || "")).then(function (mod) { ld.remove(); v3 = mod.create(TK, TKX); v3.show(); })
        .catch(function (e) { ld.remove(); tbOn("cube", false); alert("Tampilan 3D gagal dimuat: " + e.message); console.error(e); });
    }
    // ---- pilih/ekspor lintasan & edit batas bukit (modul tk_edit.js dimuat saat dibutuhkan)
    var edMod = null;
    function edLoad() { if (!edMod) edMod = import("./tk_edit.js?v=" + (CFG.version || "")).then(function (m) { return m.create(TK, TKX); });
      return edMod; }
    function openEditNow(mode) { edLoad().then(function (E) { E.open(mode); }).catch(function (e) { alert("Modul edit gagal dimuat: " + e.message); console.error(e); }); }
    // alat Edit batas bukit dikunci password (rev 0.7); berlaku selama tab terbuka
    function openEdit(mode) {
      var ok = false; try { ok = sessionStorage.getItem("tk_epw_ok") === "1"; } catch (e) {}
      if (mode !== "edit" || !CFG.epw || ok || (edMod && document.querySelector(".tke.show"))) { openEditNow(mode); return; }
      TKX.askPassword({title: "Need Password", label: "Edit poligon batas bukit teras", check: TKX.checkEditPassword,
        fail: "Password salah — editor tidak dibuka.",
        ok: function () { try { sessionStorage.setItem("tk_epw_ok", "1"); } catch (e) {} openEditNow(mode); } }); }
    TKX.openEdit = openEdit; TKX.editModule = edLoad; TKX.tbOn = tbOn;
    try { if (LS && LS.getItem("tk_edit_v1")) edLoad().then(function (E) { E.applyStored(); }); } catch (e) {}
    // ------------------------------------------------------------------ lokasi saya (GPS) — rev 0.6, terutama untuk HP di lapangan
    // titik biru + lingkaran akurasi, arah (kompas/heading), ikuti posisi; info: koordinat, UTM, Z DTM, blok, batas bukit,
    // lintasan & pokok terdekat. Butuh https (GitHub Pages) dan izin lokasi browser.
    var GEO = {watch: null, follow: true, last: null, mk: null, acc: null, card: null, head: null, t: 0, first: true};
    var geoLy = L.layerGroup();
    function geoIcon(h) { return L.divIcon({className: "tkg-dot", iconSize: [22, 22], iconAnchor: [11, 11],
      html: '<span class="tkg-h" style="display:' + (h === null || h === undefined || isNaN(h) ? "none" : "block") + ';transform:rotate(' + (h || 0) + 'deg)"></span><span class="tkg-c"></span>'}); }
    function geoCard() {
      if (GEO.card) return GEO.card;
      var c = GEO.card = el("div", "tk-card tkg"); stop(c);
      c.innerHTML = '<div class="tkc-h"><span>' + SVG.loc + '</span><b>Lokasi saya</b><button type="button" class="tkc-x" title="Matikan lokasi">×</button></div>' +
        '<div class="tkg-st">Mencari sinyal GPS…</div><div class="tkg-i"></div>' +
        '<div class="tkm-act"><button type="button" class="tkg-f">Ikuti posisi</button><button type="button" class="tkg-z">Ke lokasi saya</button>' +
        '<button type="button" class="tkg-m">Simpan titik</button></div>';
      map.getContainer().appendChild(c); TKX.draggable(c, c.querySelector(".tkc-h"));
      c.querySelector(".tkc-x").onclick = function () { geoStop(); };
      c.querySelector(".tkg-f").onclick = function () { GEO.follow = !GEO.follow; geoUI(); if (GEO.follow && GEO.last) geoCenter(GEO.last.ll, undefined, true); };
      c.querySelector(".tkg-z").onclick = function () { if (GEO.last) { GEO.follow = true; geoUI(); geoCenter(GEO.last.ll, Math.max(map.getZoom(), 17)); } };
      c.querySelector(".tkg-m").onclick = function () { if (GEO.last) { TKX.addMeas("point", [GEO.last.ll.slice()]); c.querySelector(".tkg-st").textContent = "Titik disimpan ke hasil ukur (alat Ukur)."; } };
      return c; }
    // pusatkan ke posisi; di HP (kartu di bawah) posisi diletakkan di ~30 % dari atas agar tidak tertutup kartu
    function geoY() { return TK.isSmall() && GEO.card && GEO.card.classList.contains("show") ? 0.3 : 0.5; }
    function geoCenter(ll, z, anim) { if (z !== undefined) map.setView(ll, z, {animate: false}); var s = map.getSize(), fy = geoY();
      var p = map.latLngToContainerPoint(ll), c = map.containerPointToLatLng([s.x / 2 + (p.x - s.x / 2), p.y + s.y * (0.5 - fy)]);
      map.panTo(c, {animate: !!anim}); }
    TKX.geoY = geoY;
    function geoUI() { if (!GEO.card) return; var b = GEO.card.querySelector(".tkg-f"); b.classList.toggle("on", GEO.follow); b.textContent = GEO.follow ? "Ikuti posisi: ON" : "Ikuti posisi: OFF"; }
    // atribut di lokasi: blok, batas, lintasan & pokok terdekat (dari data yang sudah/akan dimuat)
    var geoData = null;
    function geoLoad() { if (geoData) return geoData;
      geoData = Promise.all(CFG.sites.map(function (s) { return Promise.all(["blok", "batas_bukit", "lintasan", "titik_tanam"].map(function (f) {
        return (s.blokFields || f !== "blok") ? TK.load(s.id, f).catch(function () { return {features: []}; }) : Promise.resolve({features: []}); }))
        .then(function (a) { return {site: s.id, blok: a[0], batas: a[1], lin: a[2], titik: a[3]}; }); }));
      return geoData; }
    function ringsOf(g) { return g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []; }
    function inPolyLL(lat, lon, g) { return ringsOf(g).some(function (pl) { var c = false; pl.forEach(function (r) { for (var i = 0, j = r.length - 1; i < r.length; j = i++) {
      if ((r[i][1] > lat) !== (r[j][1] > lat) && lon < (r[j][0] - r[i][0]) * (lat - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; } }); return c; }); }
    function geoInfo(ll) {
      var u = utm(ll[0], ll[1], 50), d = 0.0015;  // ~170 m
      return geoLoad().then(function (S) { var r = {blok: null, batas: null, lin: null, palm: null};
        S.forEach(function (s) {
          s.blok.features.forEach(function (f) { if (!r.blok && inPolyLL(ll[0], ll[1], f.geometry)) r.blok = {site: s.site, p: f.properties}; });
          s.batas.features.forEach(function (f) { if (!r.batas && inPolyLL(ll[0], ll[1], f.geometry)) r.batas = {site: s.site, p: f.properties}; });
          s.lin.features.forEach(function (f) { var g = f.geometry, ls = g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : [];
            ls.forEach(function (l) { for (var i = 1; i < l.length; i++) { var a = l[i - 1], b = l[i];
              if (Math.min(a[1], b[1]) > ll[0] + d || Math.max(a[1], b[1]) < ll[0] - d || Math.min(a[0], b[0]) > ll[1] + d || Math.max(a[0], b[0]) < ll[1] - d) continue;
              var A = utm(a[1], a[0], 50), B = utm(b[1], b[0], 50), dx = B.E - A.E, dy = B.N - A.N, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((u.E - A.E) * dx + (u.N - A.N) * dy) / l2)) : 0;
              var dd = Math.hypot(u.E - A.E - t * dx, u.N - A.N - t * dy); if (!r.lin || dd < r.lin.d) r.lin = {site: s.site, p: f.properties, d: dd}; } }); });
          s.titik.features.forEach(function (f) { var c = f.geometry.coordinates; if (Math.abs(c[1] - ll[0]) > d || Math.abs(c[0] - ll[1]) > d) return;
            var P = utm(c[1], c[0], 50), dd = Math.hypot(P.E - u.E, P.N - u.N); if (!r.palm || dd < r.palm.d) r.palm = {site: s.site, p: f.properties, d: dd, E: P.E, N: P.N}; }); });
        return r; }); }
    function geoRender(pos) {
      var c = geoCard(), ll = pos.ll, u = utm(ll[0], ll[1], 50), now = Date.now();
      c.querySelector(".tkg-st").innerHTML = "Akurasi ± " + fmt(pos.acc, 0) + " m" + (pos.acc > 30 ? ' <span class="tkg-w">(lemah — tunggu / ke tempat terbuka)</span>' : "") +
        (pos.heading !== null && !isNaN(pos.heading) ? " · arah " + fmt(pos.heading, 0) + "°" : "") + (pos.speed ? " · " + fmt(pos.speed * 3.6, 1) + " km/j" : "");
      if (now - GEO.t < 900 && !pos.force) return; GEO.t = now;
      var coord = "<tr><td>Lat, Lon</td><td>" + ll[0].toFixed(7) + ", " + ll[1].toFixed(7) + "</td></tr>" +
        "<tr><td>DMS</td><td>" + dms(ll[0], "LU", "LS") + "<br>" + dms(ll[1], "BT", "BB") + "</td></tr>" +
        "<tr><td>UTM 50N</td><td>E " + fmt(u.E, 1) + "<br>N " + fmt(u.N, 1) + "</td></tr>";
      var site = TKX.siteAt(u.E, u.N), zP = site ? TKX.dem(site).then(function (g) { return g.z(u.E, u.N); }, function () { return NaN; }) : Promise.resolve(NaN);
      Promise.all([zP, geoInfo(ll)]).then(function (a) { var z = a[0], r = a[1], h = "<table class='tkm-t'>";
        var zr = "<tr><td>Z DTM</td><td>" + (isFinite(z) ? fmt(z, 2) + " m" : "di luar DTM") + (pos.alt !== null && pos.alt !== undefined ? "<br><small>GPS " + fmt(pos.alt, 1) + " m</small>" : "") + "</td></tr>";
        h += "<tr><td>Blok</td><td>" + (r.blok ? esc(r.site || r.blok.site) + " " + esc(r.blok.p.BLOK || "") + (r.blok.p.AFDELING ? " · " + esc(r.blok.p.AFDELING) : "") : "—") + "</td></tr>";
        h += "<tr><td>Batas bukit teras</td><td>" + (r.batas ? esc(r.batas.site) + " no. " + esc(r.batas.p.batas_id) + " (" + fmt(r.batas.p.luas_ha, 2) + " ha)" : "di luar") + "</td></tr>";
        h += "<tr><td>Lintasan terdekat</td><td>" + (r.lin ? esc(r.lin.p.kode) + " (" + esc(r.lin.p.jenis) + ", Z " + fmt(r.lin.p.elev_acuan, 2) + " m) · " + fmt(r.lin.d, 1) + " m" : "> 150 m") + "</td></tr>";
        h += "<tr><td>Pokok terdekat</td><td>" + (r.palm ? esc(r.palm.p.kode) + " no. " + esc(r.palm.p.no_pokok) + " · " + fmt(r.palm.d, 1) + " m " + arah(u, r.palm) : "> 150 m") + "</td></tr>" + zr + "</table>";
        var op = c.querySelector(".tkg-co"); op = op ? op.open : !TK.isSmall();
        h += "<details class='tkg-co'" + (op ? " open" : "") + "><summary>Koordinat (DD, DMS, UTM 50N)</summary><table class='tkm-t'>" + coord + "</table></details>";
        c.querySelector(".tkg-i").innerHTML = h; TKX.geoLast = {ll: ll, acc: pos.acc, z: z, info: r}; }); }
    function arah(u, p) { var a = (Math.atan2(p.E - u.E, p.N - u.N) * 180 / Math.PI + 360) % 360, n = ["U", "TL", "T", "TG", "S", "BD", "B", "BL"];
      return "ke " + n[Math.round(a / 45) % 8] + " (" + fmt(a, 0) + "°)"; }
    function geoPos(p) {
      var pos = {ll: [p.coords.latitude, p.coords.longitude], acc: p.coords.accuracy || 0, alt: p.coords.altitude, speed: p.coords.speed,
        heading: p.coords.heading !== null && p.coords.heading !== undefined && !isNaN(p.coords.heading) ? p.coords.heading : (GEO.head !== null ? GEO.head : null)};
      GEO.last = pos;
      if (!GEO.mk) { GEO.acc = L.circle(pos.ll, {radius: pos.acc, pane: "tk_meas", color: "#1a73e8", weight: 1, fillColor: "#1a73e8", fillOpacity: 0.12, interactive: false}).addTo(geoLy);
        GEO.mk = L.marker(pos.ll, {pane: "tk_meas", icon: geoIcon(pos.heading), interactive: false, keyboard: false}).addTo(geoLy); }
      else { GEO.mk.setLatLng(pos.ll); GEO.acc.setLatLng(pos.ll).setRadius(pos.acc); geoHead(pos.heading); }
      if (GEO.first) { GEO.first = false; geoCenter(pos.ll, Math.max(map.getZoom(), 17)); }
      else if (GEO.follow) { var pt = map.latLngToContainerPoint(pos.ll), sz = map.getSize(), fy = geoY();
        if (pt.x < sz.x * 0.25 || pt.x > sz.x * 0.75 || pt.y < sz.y * (fy - 0.2) || pt.y > sz.y * (fy + 0.2)) geoCenter(pos.ll, undefined, true); }
      geoRender(pos); }
    function geoHead(h) { if (!GEO.mk) return; var e = GEO.mk.getElement && GEO.mk.getElement(); var s = e && e.querySelector(".tkg-h"); if (!s) return;
      if (h === null || h === undefined || isNaN(h)) { s.style.display = "none"; return; } s.style.display = "block"; s.style.transform = "rotate(" + h + "deg)"; }
    function geoErr(e) { var c = geoCard(); c.classList.add("show");
      c.querySelector(".tkg-st").innerHTML = '<span class="tkg-w">' + (e.code === 1 ? "Izin lokasi ditolak. Aktifkan izin Lokasi untuk situs ini di pengaturan browser/HP, lalu tekan tombol lokasi lagi." :
        e.code === 3 ? "Waktu tunggu GPS habis — mencoba lagi…" : "Lokasi tidak tersedia (" + esc(e.message || "GPS mati?") + ").") + "</span>";
      if (e.code === 1) { if (GEO.watch !== null) navigator.geolocation.clearWatch(GEO.watch); GEO.watch = null; tbOn("loc", false); } }
    // kompas perangkat (arah hadap) bila GPS tidak memberi heading (diam)
    function onOri(ev) { var h = ev.webkitCompassHeading !== undefined ? ev.webkitCompassHeading : (ev.absolute && ev.alpha !== null ? (360 - ev.alpha) % 360 : null);
      if (h === null || isNaN(h)) return; GEO.head = h; if (GEO.last && (GEO.last.heading === null || GEO.last.speed === null || GEO.last.speed < 0.5)) geoHead(h); }
    function geoStart() {
      var c = geoCard(); c.classList.add("show"); tbOn("loc", true); geoLy.addTo(map); GEO.first = !GEO.last; GEO.follow = true; geoUI();
      if (!window.isSecureContext) { geoErr({code: 2, message: "butuh https"}); return; }
      if (!navigator.geolocation) { geoErr({code: 2, message: "browser tidak mendukung geolokasi"}); return; }
      try { if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === "function")
        DeviceOrientationEvent.requestPermission().then(function (s) { if (s === "granted") window.addEventListener("deviceorientation", onOri); }).catch(function () {});
      else { window.addEventListener("deviceorientationabsolute", onOri); window.addEventListener("deviceorientation", onOri); } } catch (e) {}
      GEO.watch = navigator.geolocation.watchPosition(geoPos, geoErr, {enableHighAccuracy: true, maximumAge: 2000, timeout: 20000});
      geoLoad(); }
    function geoStop() { if (GEO.watch !== null) navigator.geolocation.clearWatch(GEO.watch); GEO.watch = null; geoLy.clearLayers(); GEO.mk = GEO.acc = null; GEO.last = null;
      geoLy.remove(); if (GEO.card) GEO.card.classList.remove("show"); tbOn("loc", false);
      window.removeEventListener("deviceorientation", onOri); window.removeEventListener("deviceorientationabsolute", onOri); }
    map.on("dragstart", function () { if (GEO.watch !== null && GEO.follow) { GEO.follow = false; geoUI(); } });
    TKX.geoStart = geoStart; TKX.geoStop = geoStop; TKX.geo = GEO;
    function toggleGeo() { if (GEO.watch !== null || (GEO.card && GEO.card.classList.contains("show"))) geoStop(); else geoStart(); }

    TKX.open3d = open3d; TKX.view3d = function () { return v3; }; TKX.on3dClose = function () { tbOn("cube", false); };
    TKX.ready = true;
    document.dispatchEvent(new Event("tkx-ready"));
  }
  if (window.TK) start(); else document.addEventListener("tk-ready", start);
})();
