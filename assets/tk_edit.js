/* Terrace Contour Design — pilih & ekspor lintasan, edit poligon batas bukit teras + desain ulang di browser (rev 0.5).
 *
 * Desain ulang (setelah poligon batas bukit diedit) memakai DTM 1 m yang sama dengan kontur (tile data3d/<situs>_t1) dan
 * aturan pengguna: lintasan = garis kontur (beda tinggi 0 <= 1 m), lereng 14–41 % (kantong < 14 % <= 25 m di tengah),
 * menghindari buffer aliran 2 m, jarak antar-lintasan >= 8,2 m (dicek eksak) dan diupayakan 8,2–11 m (teras UTAMA dari
 * kaki bukit ke atas, lalu SISIP di celah >= 16,4 m), jalur tanam offset 1,5 m ke arah bawah, titik tanam >= 8,2 m dari
 * semua pokok lain, pokok >= 4 m di dalam batas. Ini PRATINJAU CEPAT — desain final tetap diverifikasi dengan
 * teraskontur + terasverify (unduh poligon & hasil). */
export function create(TK, TKX) {
  const map = TK.map, CFG = TK.CFG, el = TK.el, LS = TK.LS;
  const utm = (lat, lon) => TKX.utm(lat, lon, 50), inv = (E, N) => TKX.utmInv(E, N, 50);
  const fmt = (v, d) => Number(v).toLocaleString("id-ID", {minimumFractionDigits: d, maximumFractionDigits: d});
  const esc = TK.esc, tick = () => new Promise(r => setTimeout(r, 0));
  const RULE = {spMin: 8.2, spMax: 11, spSisip: 16.4, slopeMin: 14, slopeMax: 41, lowRun: 25, inLin: 2.5, inPalm: 4.0, rowOff: 1.5,
    palmSp: 8.2, palmFirst: 3.0, band: 0.45, minSeg: 8, minUtama: 30, minSisip: 20, kanopiR: CFG.kanopiR || 4.1, step: 0.1};
  if (!map.getPane("tk_edit")) map.createPane("tk_edit").style.zIndex = 655;
  const SITES = CFG.sites.map(s => s.id);
  const LINKEYS = ["lin_utama", "lin_sisip"];
  const data = (site, file) => TK.load(site, file);

  // ------------------------------------------------------------------ UI umum
  let card = null, mode = null;
  function ensureCard() {
    if (card) return card;
    card = el("div", "tk-card tke"); L.DomEvent.disableClickPropagation(card); L.DomEvent.disableScrollPropagation(card);
    card.innerHTML = '<div class="tkc-h"><b class="tke-t"></b><button type="button" class="tkc-x" title="Tutup">×</button></div><div class="tke-b"></div>';
    map.getContainer().appendChild(card); TKX.draggable(card, card.querySelector(".tkc-h"));
    card.querySelector(".tkc-x").onclick = () => close();
    return card; }
  function close() { if (mode === "select") selStop(); if (mode === "edit") edStop(true); mode = null; if (card) card.classList.remove("show");
    TKX.tbOn("select", false); TKX.tbOn("edit", false); }
  function open(m) {
    if (mode === m && card && card.classList.contains("show")) { close(); return; }
    if (mode) close(); ensureCard(); mode = m; card.classList.add("show"); TKX.tbOn(m, true);
    if (m === "select") selStart(); else edStart(); }
  function measuringOff() { const c = map.getContainer(); c.classList.add("tk-measuring"); map.doubleClickZoom.disable(); }
  function measuringOn() { const c = map.getContainer(); c.classList.remove("tk-measuring"); map.doubleClickZoom.enable(); }
  // progress 1–100 %
  let prog = null;
  function progShow(title) { prog = el("div", "tk-modal tk-prog", '<div class="tk-mbox"><b>' + esc(title) + '</b><div class="tkpg-bar"><span></span></div>' +
      '<div class="tkpg-t"><span class="tkpg-p">1 %</span> <span class="tkpg-s"></span></div></div>'); document.body.appendChild(prog); progSet(1, ""); }
  function progSet(p, s) { if (!prog) return; p = Math.max(1, Math.min(100, Math.round(p))); prog.querySelector(".tkpg-bar span").style.width = p + "%";
    prog.querySelector(".tkpg-p").textContent = p + " %"; if (s !== undefined) prog.querySelector(".tkpg-s").textContent = s; TKX.lastProgress = p; }
  function progHide() { if (prog) { prog.remove(); prog = null; } }

  // ------------------------------------------------------------------ geometri dasar (UTM, meter)
  function ringU(r) { return r.map(c => { const u = utm(c[1], c[0]); return [u.E, u.N]; }); }  // GeoJSON [lon,lat] -> [E,N]
  function inRing(x, y, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; } return c; }
  function inRings(x, y, R) { let c = false; R.forEach(r => { if (inRing(x, y, r)) c = !c; }); return c; }
  function polyRings(g) { return g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []; }
  function areaU(r) { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return s / 2; }
  function lenU(p) { let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return s; }
  function lineParts(g) { return g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : []; }
  function toLL(pts) { return pts.map(p => { const g = inv(p[0], p[1]); return [+g.lon.toFixed(7), +g.lat.toFixed(7)]; }); }
  function circleU(E, N, r, n) { const o = []; for (let i = 0; i <= n; i++) { const a = 2 * Math.PI * i / n; o.push([E + r * Math.cos(a), N + r * Math.sin(a)]); } return o; }
  // indeks segmen / titik (grid 10 m) untuk jarak eksak
  function SegIdx() { this.g = new Map(); this.c = 10; }
  SegIdx.prototype.add = function (a, b, id) { const c = this.c, i0 = Math.floor(Math.min(a[0], b[0]) / c), i1 = Math.floor(Math.max(a[0], b[0]) / c),
    j0 = Math.floor(Math.min(a[1], b[1]) / c), j1 = Math.floor(Math.max(a[1], b[1]) / c);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i + ":" + j; let L0 = this.g.get(k); if (!L0) this.g.set(k, L0 = []); L0.push([a[0], a[1], b[0], b[1], id]); } };
  SegIdx.prototype.addLine = function (p, id) { for (let i = 1; i < p.length; i++) this.add(p[i - 1], p[i], id); };
  SegIdx.prototype.dist = function (x, y, skip) { const c = this.c, i0 = Math.floor(x / c), j0 = Math.floor(y / c); let best = Infinity;
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) { const L0 = this.g.get(i + ":" + j); if (!L0) continue;
      for (const s of L0) { if (skip !== undefined && s[4] === skip) continue; const dx = s[2] - s[0], dy = s[3] - s[1], l2 = dx * dx + dy * dy;
        const t = l2 ? Math.max(0, Math.min(1, ((x - s[0]) * dx + (y - s[1]) * dy) / l2)) : 0, d = Math.hypot(x - s[0] - t * dx, y - s[1] - t * dy); if (d < best) best = d; } }
    return best; };
  function PtIdx() { this.g = new Map(); this.c = 10; }
  PtIdx.prototype.add = function (x, y) { const k = Math.floor(x / this.c) + ":" + Math.floor(y / this.c); let L0 = this.g.get(k); if (!L0) this.g.set(k, L0 = []); L0.push(x, y); };
  PtIdx.prototype.dist = function (x, y) { const c = this.c, i0 = Math.floor(x / c), j0 = Math.floor(y / c); let best = Infinity;
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) { const L0 = this.g.get(i + ":" + j); if (!L0) continue;
      for (let n = 0; n < L0.length; n += 2) { const d = Math.hypot(L0[n] - x, L0[n + 1] - y); if (d < best) best = d; } } return best; };

  // ------------------------------------------------------------------ PILIH & EKSPOR LINTASAN
  const SEL = new Map(); let selHL = L.layerGroup(), boxSt = null;
  function selKey(site, f) { return site + "|" + f.properties.kode; }
  function selStart() {
    card.querySelector(".tke-t").textContent = "Pilih lintasan & ekspor";
    selHL.addTo(map); measuringOff(); selRender(); }
  function selStop() { measuringOn(); boxSt = null; selHL.remove(); }
  function nearestLin(ll, tolM) { const u = utm(ll[0], ll[1]); let best = null, bd = tolM;
    const jobs = [];
    SITES.forEach(site => LINKEYS.forEach(key => { const v = TK.VL[site][key]; if (!v || !v.data || !v.layer || !map.hasLayer(v.layer)) return;
      v.data.features.forEach(f => { if (TK.FILTER[key] && !TK.FILTER[key](f)) return;
        lineParts(f.geometry).forEach(p => { for (let i = 1; i < p.length; i++) {
          const a = p[i - 1], b = p[i]; if (Math.min(a[1], b[1]) > ll[0] + 0.0004 || Math.max(a[1], b[1]) < ll[0] - 0.0004 || Math.min(a[0], b[0]) > ll[1] + 0.0004 || Math.max(a[0], b[0]) < ll[1] - 0.0004) continue;
          const A = utm(a[1], a[0]), B = utm(b[1], b[0]), dx = B.E - A.E, dy = B.N - A.N, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((u.E - A.E) * dx + (u.N - A.N) * dy) / l2)) : 0;
          const d = Math.hypot(u.E - A.E - t * dx, u.N - A.N - t * dy); if (d < bd) { bd = d; best = {site, key, f}; } } }); }); }));
    return best; }
  function selToggle(hit) { const k = selKey(hit.site, hit.f); if (SEL.has(k)) SEL.delete(k); else SEL.set(k, {site: hit.site, key: hit.key, f: hit.f}); selRender(); }
  function selBox(a, b) { const s0 = Math.min(a[0], b[0]), s1 = Math.max(a[0], b[0]), w0 = Math.min(a[1], b[1]), w1 = Math.max(a[1], b[1]); let n = 0;
    SITES.forEach(site => LINKEYS.forEach(key => { const v = TK.VL[site][key]; if (!v || !v.data || !v.layer || !map.hasLayer(v.layer)) return;
      v.data.features.forEach(f => { if (TK.FILTER[key] && !TK.FILTER[key](f)) return;
        if (lineParts(f.geometry).some(p => p.some(c => c[1] >= s0 && c[1] <= s1 && c[0] >= w0 && c[0] <= w1))) { SEL.set(selKey(site, f), {site, key, f}); n++; } }); }));
    selRender(); return n; }
  TKX.selectLintasan = function (kodes, site) { (kodes || []).forEach(k => { LINKEYS.forEach(key => { const v = TK.VL[site][key]; if (!v || !v.data) return;
    v.data.features.forEach(f => { if (f.properties.kode === k && (!TK.FILTER[key] || TK.FILTER[key](f))) SEL.set(selKey(site, f), {site, key, f}); }); }); }); selRender(); return SEL.size; };
  TKX.selection = () => [...SEL.values()];
  function selRender() {
    selHL.clearLayers(); const items = [...SEL.values()];
    if (items.length) L.geoJSON({type: "FeatureCollection", features: items.map(i => i.f)}, {pane: "tk_meas", interactive: false,
      style: {color: "#00e5ff", weight: 7, opacity: 0.55}}).addTo(selHL);
    if (mode !== "select") return;
    let len = 0, pk = 0; items.forEach(i => { len += +i.f.properties.panjang_m || 0; pk += +i.f.properties.n_pokok || 0; });
    const b = card.querySelector(".tke-b");
    b.innerHTML = '<div class="tk-hint">Klik lintasan untuk memilih / membatalkan (bisa lebih dari satu). <b>Pilih kotak</b>: klik dua sudut.</div>' +
      '<div class="tke-row"><button type="button" class="tke-box">Pilih kotak</button><button type="button" class="tke-clr">Kosongkan</button></div>' +
      '<div class="tke-sum"><b>' + items.length + '</b> lintasan · ' + fmt(len, 0) + ' m · ' + fmt(pk, 0) + ' pokok</div>' +
      '<div class="tke-list">' + items.slice(0, 60).map(i => '<span>' + esc(i.site) + " " + esc(i.f.properties.kode) + " (" + (i.f.properties.jenis || "").charAt(0) + ")</span>").join("") +
      (items.length > 60 ? "<i>… " + items.length + "</i>" : "") + '</div>' +
      '<div class="pp-c"><label><input type="checkbox" class="tke-lin" checked> Lintasan</label><label><input type="checkbox" class="tke-tt" checked> Titik tanam</label>' +
      '<label><input type="checkbox" class="tke-kn" checked> Buffer kanopi 4,1 m</label></div>' +
      '<label class="tk-f"><span>Format</span><select class="tke-fmt"><option value="shp">Shapefile ZIP (UTM 50N)</option><option value="geojson">GeoJSON ZIP (WGS84)</option>' +
      '<option value="csv">CSV titik tanam (UTM + lat/lon)</option></select></label>' +
      '<div class="tke-row"><button type="button" class="tke-exp"' + (items.length ? "" : " disabled") + '>Ekspor pilihan</button></div><div class="tke-st"></div>';
    b.querySelector(".tke-box").onclick = () => { boxSt = []; b.querySelector(".tke-st").textContent = "Klik sudut pertama kotak…"; };
    b.querySelector(".tke-clr").onclick = () => { SEL.clear(); selRender(); };
    b.querySelector(".tke-exp").onclick = () => exportSel({lin: b.querySelector(".tke-lin").checked, titik: b.querySelector(".tke-tt").checked,
      kanopi: b.querySelector(".tke-kn").checked, fmt: b.querySelector(".tke-fmt").value}).then(r => { b.querySelector(".tke-st").textContent = r; }); }
  map.on("click", e => {
    if (mode === "select") {
      if (boxSt) { boxSt.push([e.latlng.lat, e.latlng.lng]);
        if (boxSt.length === 2) { const n = selBox(boxSt[0], boxSt[1]); boxSt = null; const st = card.querySelector(".tke-st"); if (st) st.textContent = n + " lintasan dalam kotak dipilih."; }
        else card.querySelector(".tke-st").textContent = "Klik sudut seberang…"; return; }
      const p = map.latLngToContainerPoint(e.latlng), q = map.containerPointToLatLng([p.x + (L.Browser.mobile ? 14 : 8), p.y]);
      const hit = nearestLin([e.latlng.lat, e.latlng.lng], map.distance(e.latlng, q)); if (hit) selToggle(hit); }
    else if (mode === "edit") edClick(e); });
  // ---- penulis berkas: Shapefile (shp/shx/dbf/prj/cpg) & GeoJSON
  const PRJ = 'PROJCS["WGS_1984_UTM_Zone_50N",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",117.0],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]';
  function shp(type, geoms, rows, fields) {  // type 1 point / 3 polyline / 5 polygon; geoms: point [x,y] | parts [[[x,y]..]..]
    const recs = geoms.map(g => { if (type === 1) return {len: 20, g};
      const np = g.reduce((s, p) => s + p.length, 0); return {len: 44 + 4 * g.length + 16 * np, g, np}; });
    const total = 100 + recs.reduce((s, r) => s + 8 + r.len, 0), B = new DataView(new ArrayBuffer(total)), X = new DataView(new ArrayBuffer(100 + 8 * recs.length));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    geoms.forEach(g => (type === 1 ? [[g]] : g).forEach(p => p.forEach(c => { x0 = Math.min(x0, c[0]); y0 = Math.min(y0, c[1]); x1 = Math.max(x1, c[0]); y1 = Math.max(y1, c[1]); })));
    if (!geoms.length) { x0 = y0 = x1 = y1 = 0; }
    function head(V, len) { V.setInt32(0, 9994); V.setInt32(24, len / 2); V.setInt32(28, 1000, true); V.setInt32(32, type, true);
      [x0, y0, x1, y1].forEach((v, i) => V.setFloat64(36 + 8 * i, v, true)); }
    head(B, total); head(X, 100 + 8 * recs.length);
    let o = 100; recs.forEach((r, i) => { X.setInt32(100 + 8 * i, o / 2); X.setInt32(104 + 8 * i, r.len / 2);
      B.setInt32(o, i + 1); B.setInt32(o + 4, r.len / 2); let q = o + 8; B.setInt32(q, type, true); q += 4;
      if (type === 1) { B.setFloat64(q, r.g[0], true); B.setFloat64(q + 8, r.g[1], true); }
      else { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; r.g.forEach(p => p.forEach(t => { a = Math.min(a, t[0]); b = Math.min(b, t[1]); c = Math.max(c, t[0]); d = Math.max(d, t[1]); }));
        [a, b, c, d].forEach((v, k) => B.setFloat64(q + 8 * k, v, true)); q += 32; B.setInt32(q, r.g.length, true); B.setInt32(q + 4, r.np, true); q += 8;
        let s = 0; r.g.forEach(p => { B.setInt32(q, s, true); q += 4; s += p.length; });
        r.g.forEach(p => p.forEach(t => { B.setFloat64(q, t[0], true); B.setFloat64(q + 8, t[1], true); q += 16; })); }
      o += 8 + r.len; });
    // DBF
    const te = new TextEncoder(), rl = 1 + fields.reduce((s, f) => s + f.len, 0), hl = 32 + 32 * fields.length + 1;
    const D = new Uint8Array(hl + rl * rows.length + 1), V = new DataView(D.buffer), now = new Date();
    D[0] = 3; D[1] = now.getFullYear() - 1900; D[2] = now.getMonth() + 1; D[3] = now.getDate(); V.setInt32(4, rows.length, true); V.setInt16(8, hl, true); V.setInt16(10, rl, true);
    fields.forEach((f, i) => { const b = te.encode(f.name.slice(0, 10)); D.set(b, 32 + 32 * i); D[32 + 32 * i + 11] = f.type.charCodeAt(0); D[32 + 32 * i + 16] = f.len; D[32 + 32 * i + 17] = f.dec || 0; });
    D[hl - 1] = 0x0D;
    rows.forEach((row, n) => { let q = hl + n * rl; D[q++] = 0x20;
      fields.forEach(f => { let v = row[f.name], s;
        if (f.type === "N") { s = v === null || v === undefined || v === "" || !isFinite(+v) ? "" : (+v).toFixed(f.dec || 0); s = s.slice(0, f.len).padStart(f.len, " "); }
        else { s = v === null || v === undefined ? "" : String(v); }
        let b = te.encode(s); if (b.length > f.len) b = b.slice(0, f.len); const pad = new Uint8Array(f.len).fill(0x20); pad.set(b, f.type === "N" ? f.len - b.length : 0); D.set(pad, q); q += f.len; }); });
    D[D.length - 1] = 0x1A;
    return {shp: new Uint8Array(B.buffer), shx: new Uint8Array(X.buffer), dbf: D}; }
  function fieldsOf(rows) { const F = {}; rows.forEach(r => Object.keys(r).forEach(k => { if (k.charAt(0) === "_") return; const v = r[k];
    const t = typeof v === "number" ? "N" : "C", f = F[k] || (F[k] = {name: k.slice(0, 10), key: k, type: t, len: 1, dec: 0});
    if (t === "C" || f.type === "C") { f.type = "C"; f.len = Math.min(254, Math.max(f.len, new TextEncoder().encode(String(v === null ? "" : v)).length)); }
    else if (v !== null) { const dec = Number.isInteger(v) ? 0 : 3; f.dec = Math.max(f.dec, dec); f.len = Math.max(f.len, Math.abs(v).toFixed(f.dec).length + 2, 4); } }));
    return Object.values(F).map(f => Object.assign(f, {len: Math.min(f.type === "N" ? 19 : 254, Math.max(f.len, 1))})); }
  function shpLayer(name, type, feats, files) { const te = new TextEncoder();
    const geoms = feats.map(f => { const g = f.geometry;
      if (type === 1) { const u = utm(g.coordinates[1], g.coordinates[0]); return [u.E, u.N]; }
      if (type === 3) return lineParts(g).map(ringU);
      const parts = []; polyRings(g).forEach(pl => pl.forEach((r, i) => { let u = ringU(r); const a = areaU(u); if ((i === 0 && a > 0) || (i > 0 && a < 0)) u = u.reverse(); parts.push(u); })); return parts; });
    const rows = feats.map(f => { const o = {}; Object.keys(f.properties || {}).forEach(k => { if (k.charAt(0) !== "_") o[k.slice(0, 10)] = f.properties[k]; }); return o; });
    const r = shp(type, geoms, rows, fieldsOf(rows));
    files.push({name: name + ".shp", data: r.shp}, {name: name + ".shx", data: r.shx}, {name: name + ".dbf", data: r.dbf},
      {name: name + ".prj", data: te.encode(PRJ)}, {name: name + ".cpg", data: te.encode("UTF-8")}); }
  function kanopiFeats(titik) { return titik.map(f => { const u = utm(f.geometry.coordinates[1], f.geometry.coordinates[0]);
    return {type: "Feature", properties: {palm_id: f.properties.palm_id, kode: f.properties.kode, status: f.properties.status || "OK", r_m: RULE.kanopiR},
      geometry: {type: "Polygon", coordinates: [toLL(circleU(u.E, u.N, RULE.kanopiR, 32))]}}; }); }
  TKX.exportFeatures = function (base, sets, fmtK) {  // sets: {lintasan:[], titik_tanam:[], buffer_kanopi:[], batas_bukit:[]}
    const files = [], te = new TextEncoder();
    if (fmtK === "csv") { const t = sets.titik_tanam || []; let s = "palm_id,kode,jenis,no_pokok,z,E_utm50n,N_utm50n,lat,lon\n";
      t.forEach(f => { const c = f.geometry.coordinates, u = utm(c[1], c[0]), p = f.properties;
        s += [p.palm_id, p.kode, p.jenis, p.no_pokok, p.z, u.E.toFixed(3), u.N.toFixed(3), c[1], c[0]].join(",") + "\n"; });
      files.push({name: base + "_titik_tanam.csv", data: te.encode(s)}); }
    else Object.keys(sets).forEach(k => { const fs = sets[k]; if (!fs || !fs.length) return;
      if (fmtK === "geojson") files.push({name: base + "_" + k + ".geojson", data: te.encode(JSON.stringify({type: "FeatureCollection",
        crs: {type: "name", properties: {name: "urn:ogc:def:crs:OGC:1.3:CRS84"}}, features: fs.map(f => ({type: "Feature", properties: Object.fromEntries(Object.entries(f.properties).filter(e => e[0].charAt(0) !== "_")), geometry: f.geometry}))}))});
      else shpLayer(base + "_" + k, fs[0].geometry.type === "Point" ? 1 : /Line/.test(fs[0].geometry.type) ? 3 : 5, fs, files); });
    const blob = TKX.zip(files), name = base + "_" + fmtK + ".zip"; TKX.saveBlob(blob, name); TKX.lastFeatureExport = {name, files: files.map(f => f.name), blob}; return name; };
  async function exportSel(o) {
    const items = [...SEL.values()]; if (!items.length) return "Belum ada lintasan terpilih.";
    const sets = {lintasan: [], titik_tanam: [], buffer_kanopi: []};
    for (const site of SITES) { const its = items.filter(i => i.site === site); if (!its.length) continue;
      const kodes = new Set(its.map(i => i.f.properties.kode));
      if (o.lin) its.forEach(i => sets.lintasan.push({type: "Feature", properties: Object.assign({situs: site}, i.f.properties), geometry: i.f.geometry}));
      if (o.titik || o.kanopi || o.fmt === "csv") { const d = await data(site, "titik_tanam");
        const t = d.features.filter(f => kodes.has(f.properties.kode)).map(f => ({type: "Feature", properties: Object.assign({situs: site}, f.properties), geometry: f.geometry}));
        if (o.titik || o.fmt === "csv") sets.titik_tanam.push(...t); if (o.kanopi) sets.buffer_kanopi.push(...kanopiFeats(t).map(f => (f.properties.situs = site, f))); } }
    const name = TKX.exportFeatures("lintasan_pilih_" + new Date().toISOString().slice(0, 10), sets, o.fmt);
    return "Diekspor: " + name + " (" + sets.lintasan.length + " lintasan, " + sets.titik_tanam.length + " pokok, " + sets.buffer_kanopi.length + " kanopi)"; }

  // ------------------------------------------------------------------ EDIT POLIGON BATAS BUKIT (ala ArcMap: edit vertices)
  const ED = {site: null, bid: null, feat: null, ring: null, holes: [], hist: [], redo: [], sel: -1, ly: L.layerGroup(), pick: false};
  function edStart() { card.querySelector(".tke-t").textContent = "Edit batas bukit teras"; ED.ly.addTo(map); ED.pick = true; measuringOff();
    ["JB1", "LJ2"].concat(SITES).forEach(s => { if (TK.VL[s] && TK.VL[s].batas && !TK.VL[s].batas.on) { TK.VL[s].batas.on = true; TK.refresh(s, "batas"); } });
    edRender(); }
  function edStop(discard) { ED.ly.clearLayers(); ED.ly.remove(); ED.pick = false; ED.feat = null; ED.ring = null; measuringOn(); }
  async function edClick(e) {
    if (!ED.pick) return; const ll = [e.latlng.lat, e.latlng.lng];
    for (const site of SITES) { const d = await data(site, "batas_bukit"); const u = utm(ll[0], ll[1]);
      for (const f of d.features) { const rings = polyRings(f.geometry); for (const pl of rings) { if (inRings(u.E, u.N, pl.map(ringU))) { edBegin(site, f, pl); return; } } } }
    const st = card.querySelector(".tke-st"); if (st) st.textContent = "Klik DI DALAM poligon batas bukit teras (garis oranye)."; }
  // Douglas-Peucker (toleransi 0,5 m, di UTM) -> vertex batas yang rapat (busur buffer) jadi mudah diedit
  function simplify(ring, tol) {
    const U = ring.map(p => { const u = utm(p[0], p[1]); return [u.E, u.N]; }), keep = new Uint8Array(U.length); keep[0] = keep[U.length - 1] = 1;
    const st = [[0, U.length - 1]];
    while (st.length) { const [a, b] = st.pop(); let md = 0, mi = -1; const ax = U[a][0], ay = U[a][1], dx = U[b][0] - ax, dy = U[b][1] - ay, l2 = dx * dx + dy * dy;
      for (let i = a + 1; i < b; i++) { const t = l2 ? Math.max(0, Math.min(1, ((U[i][0] - ax) * dx + (U[i][1] - ay) * dy) / l2)) : 0, d = Math.hypot(U[i][0] - ax - t * dx, U[i][1] - ay - t * dy);
        if (d > md) { md = d; mi = i; } }
      if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
    const out = ring.filter((_, i) => keep[i]); return out.length >= 3 ? out : ring; }
  function edBegin(site, f, pl) {
    ED.site = site; ED.bid = f.properties.batas_id; ED.feat = f; ED.ring = simplify(pl[0].slice(0, -1).map(c => [c[1], c[0]]), 0.5); ED.n0 = pl[0].length - 1; ED.holes = pl.slice(1); ED.hist = []; ED.redo = []; ED.sel = -1; ED.pick = false;
    map.fitBounds(L.latLngBounds(ED.ring).pad(0.15), {animate: false}); edDraw(); edRender(); }
  TKX.editBegin = async function (site, bid) { const d = await data(site, "batas_bukit"); const f = d.features.find(x => x.properties.batas_id === bid); if (!f) return false;
    if (mode !== "edit") open("edit"); edBegin(site, f, polyRings(f.geometry)[0]); return true; };
  TKX.editState = () => ED;
  function snap() { ED.hist.push(ED.ring.map(p => p.slice())); if (ED.hist.length > 100) ED.hist.shift(); ED.redo = []; }
  function edDraw() {
    ED.ly.clearLayers(); if (!ED.ring) return;
    L.polygon([ED.ring].concat(ED.holes.map(h => h.map(c => [c[1], c[0]]))), {pane: "tk_edit", color: "#d50000", weight: 2.5, dashArray: "6 4", fillColor: "#ff9800", fillOpacity: 0.08, interactive: false}).addTo(ED.ly);
    const n = ED.ring.length;
    ED.ring.forEach((p, i) => {
      const m = L.marker(p, {pane: "tk_edit", draggable: true, keyboard: false, icon: L.divIcon({className: "tke-v" + (i === ED.sel ? " on" : ""), iconSize: n > 150 ? [9, 9] : [12, 12]})}).addTo(ED.ly);
      m.on("dragstart", () => snap());
      m.on("drag", ev => { const q = ev.target.getLatLng(); ED.ring[i] = [q.lat, q.lng]; ED.ly.eachLayer(l => { if (l instanceof L.Polygon) l.setLatLngs([ED.ring].concat(ED.holes.map(h => h.map(c => [c[1], c[0]])))); }); });
      m.on("dragend", () => { edDraw(); edRender(); });
      m.on("click", ev => { L.DomEvent.stop(ev); ED.sel = i; edDraw(); edRender(); });
      m.on("contextmenu", ev => { L.DomEvent.stop(ev); edDelete(i); }); });
    ED.ring.forEach((p, i) => { const q = ED.ring[(i + 1) % n], mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      if (map.latLngToContainerPoint(p).distanceTo(map.latLngToContainerPoint(q)) < 26) return;  // ruas pendek di layar: tanpa titik tengah (perbesar peta)
      const m = L.marker(mid, {pane: "tk_edit", keyboard: false, icon: L.divIcon({className: "tke-m", iconSize: [10, 10]})}).addTo(ED.ly);
      m.on("click", ev => { L.DomEvent.stop(ev); snap(); ED.ring.splice(i + 1, 0, mid); ED.sel = i + 1; edDraw(); edRender(); }); }); }
  map.on("zoomend", () => { if (mode === "edit" && ED.ring) edDraw(); });
  function edDelete(i) { if (ED.ring.length <= 3) return false; snap(); ED.ring.splice(i, 1); ED.sel = -1; edDraw(); edRender(); return true; }
  TKX.editMoveVertex = function (i, lat, lon) { snap(); ED.ring[i] = [lat, lon]; edDraw(); edRender(); };
  TKX.editInsertVertex = function (i, lat, lon) { snap(); ED.ring.splice(i, 0, [lat, lon]); edDraw(); edRender(); };
  TKX.editDeleteVertex = i => edDelete(i);
  document.addEventListener("keydown", e => { if (mode !== "edit" || !ED.ring || /INPUT|SELECT|TEXTAREA/.test((e.target || {}).tagName || "")) return;
    if ((e.key === "Delete" || e.key === "Backspace") && ED.sel >= 0) { e.preventDefault(); edDelete(ED.sel); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); edUndo(); } });
  function edUndo() { if (!ED.hist.length) return; ED.redo.push(ED.ring.map(p => p.slice())); ED.ring = ED.hist.pop(); ED.sel = -1; edDraw(); edRender(); }
  function edRedo() { if (!ED.redo.length) return; ED.hist.push(ED.ring.map(p => p.slice())); ED.ring = ED.redo.pop(); ED.sel = -1; edDraw(); edRender(); }
  function edArea() { if (!ED.ring) return 0; return Math.abs(areaU(ED.ring.map(p => { const u = utm(p[0], p[1]); return [u.E, u.N]; }))) / 1e4; }
  function edRender(res) {
    if (mode !== "edit") return; const b = card.querySelector(".tke-b"), edits = storedList();
    if (!ED.ring) { b.innerHTML = '<div class="tk-hint">Klik poligon <b>batas bukit teras</b> (JB1 atau LJ2) untuk mulai mengedit.</div>' +
      (edits.length ? '<div class="tke-sum">' + edits.length + ' edit tersimpan di browser ini.</div><div class="tke-row"><button type="button" class="tke-dl-all">Unduh semua hasil edit</button>' +
        '<button type="button" class="tke-reset">Kembalikan semua (hapus edit)</button></div>' : "") + (res || "") + '<div class="tke-st"></div>';
      const r = b.querySelector(".tke-reset"); if (r) r.onclick = () => { if (confirm("Hapus semua edit batas bukit di browser ini dan muat ulang peta?")) { LS.removeItem("tk_edit_v1"); location.reload(); } };
      const dl = b.querySelector(".tke-dl-all"); if (dl) dl.onclick = () => downloadEdits(null);
      return; }
    b.innerHTML = '<div class="tke-sum">' + esc(ED.site) + ' · batas ' + esc(ED.bid) + ' · ' + ED.ring.length + ' vertex · ' + fmt(edArea(), 2) + ' ha</div>' +
      '<div class="tk-hint">Seret <b>vertex</b> (kotak) untuk memindah · klik <b>titik tengah</b> (lingkaran) untuk menambah vertex · klik vertex lalu <b>Hapus vertex</b> ' +
      '(atau klik kanan / tombol Delete) · Ctrl+Z = undo · perbesar peta untuk titik tengah di ruas pendek.</div>' +
      '<div class="tke-row"><button type="button" class="tke-undo"' + (ED.hist.length ? "" : " disabled") + '>Undo</button><button type="button" class="tke-redo"' + (ED.redo.length ? "" : " disabled") + '>Redo</button>' +
      '<button type="button" class="tke-del"' + (ED.sel >= 0 ? "" : " disabled") + '>Hapus vertex</button></div>' +
      '<div class="tke-row"><button type="button" class="tke-save">Simpan &amp; proses desain</button><button type="button" class="tke-cancel">Batal</button></div>' +
      '<div class="tk-hint">Simpan = lintasan, titik tanam & buffer kanopi di bagian yang diedit dibuat ulang otomatis (pratinjau cepat di browser; verifikasi final dengan teraskontur/terasverify).</div><div class="tke-st"></div>';
    b.querySelector(".tke-undo").onclick = edUndo; b.querySelector(".tke-redo").onclick = edRedo;
    b.querySelector(".tke-del").onclick = () => { if (ED.sel >= 0) edDelete(ED.sel); };
    b.querySelector(".tke-cancel").onclick = () => { ED.ring = null; ED.ly.clearLayers(); ED.pick = true; edRender(); };
    b.querySelector(".tke-save").onclick = () => edSave(); }
  async function edSave() {
    if (!ED.ring || ED.ring.length < 3) return;
    const P = [ED.ring.map(p => [p[1], p[0]]).concat([[ED.ring[0][1], ED.ring[0][0]]])].concat(ED.holes);  // GeoJSON rings
    progShow("Desain ulang " + ED.site + " batas " + ED.bid);
    try {
      const rec = await redesign(ED.site, ED.bid, ED.feat.geometry, P, (p, s) => progSet(p, s));
      progSet(97, "Menerapkan ke peta…"); await tick();
      await applyRecord(ED.site, rec); saveRecord(ED.site, rec); progSet(100, "Selesai"); await tick();
      ED.ring = null; ED.ly.clearLayers(); ED.pick = true; TKX.lastEdit = rec;
      edRender(summaryHtml(rec));
      card.querySelectorAll(".tke-dl").forEach(btn => btn.onclick = () => downloadEdits(rec, btn.dataset.f));
    } catch (e) { console.error(e); const st = card.querySelector(".tke-st"); if (st) st.textContent = "Gagal: " + e.message; }
    finally { setTimeout(progHide, 350); } }
  function summaryHtml(rec) { const q = rec.qc;
    const row = (a, b, ok) => '<tr><td>' + a + '</td><td>' + b + (ok === undefined ? "" : (ok ? ' <span class="tke-ok">✓</span>' : ' <span class="tke-bad">✗</span>')) + '</td></tr>';
    return '<div class="tke-res"><b>Hasil desain ulang ' + esc(rec.site) + ' batas ' + esc(rec.bid) + '</b><table class="tkm-t">' +
      row("Lintasan", q.nU + " utama + " + q.nS + " sisip · " + fmt(q.len, 0) + " m") + row("Titik tanam", fmt(q.nP, 0) + " pokok · SPH " + fmt(q.sph, 1)) +
      row("Luas batas", fmt(q.ha, 2) + " ha") + row("Jarak antar-teras 8,2–11 m", fmt(q.pctOk, 1) + " %") +
      row("Jarak min antar-lintasan", fmt(q.minLin, 2) + " m", q.minLin >= RULE.spMin - 1e-6) + row("Jarak min antar-pokok", fmt(q.minPalm, 2) + " m", q.minPalm >= RULE.palmSp - 1e-6) +
      row("Beda tinggi maks per lintasan", fmt(q.zr, 2) + " m", q.zr <= 1) + row("Pokok ≥ 4 m di dalam batas", q.palmIn ? "ya" : "tidak", q.palmIn) +
      row("Memotong buffer aliran", q.flowHit + " titik", q.flowHit === 0) + '</table>' +
      '<div class="tke-row"><button type="button" class="tke-dl" data-f="shp">Unduh hasil (SHP)</button><button type="button" class="tke-dl" data-f="geojson">GeoJSON</button></div></div>'; }

  // ------------------------------------------------------------------ simpan/terapkan edit (localStorage)
  function storedAll() { try { return JSON.parse(LS.getItem("tk_edit_v1") || "{}"); } catch (e) { return {}; } }
  function storedList() { const A = storedAll(); const o = []; Object.keys(A).forEach(s => (A[s] || []).forEach(r => o.push(r))); return o; }
  function saveRecord(site, rec) { const A = storedAll(); A[site] = (A[site] || []).filter(r => r.bid !== rec.bid).concat([rec]);
    try { LS.setItem("tk_edit_v1", JSON.stringify(A)); } catch (e) { console.warn("edit tidak tersimpan (kuota)", e); } }
  async function applyRecord(site, rec) {
    const lin = await data(site, "lintasan"), tt = await data(site, "titik_tanam"), bt = await data(site, "batas_bukit");
    const rmL = new Set(rec.removedLin), rmP = new Set(rec.removedPalm);
    lin.features = lin.features.filter(f => !rmL.has(f.properties.kode)).concat(rec.lintasan);
    tt.features = tt.features.filter(f => !rmP.has(f.properties.palm_id)).concat(rec.titik);
    bt.features = bt.features.map(f => f.properties.batas_id === rec.bid ? rec.batas : f);
    for (const file of ["sambungan", "celah"]) { try { const d = await data(site, file); d.features = d.features.filter(f => !rmL.has(f.properties.kode)); } catch (e) {} }
    ["lin_utama", "lin_sisip", "titik", "kanopi", "batas", "sambungan", "celah"].forEach(k => { if (TK.VL[site][k]) TK.refreshLayer(site, k); });
    if (TKX.snapReset) TKX.snapReset(); TK.refreshLabels(); }
  async function applyStored() { const A = storedAll(); for (const s of Object.keys(A)) { if (!TK.VL[s]) continue; for (const r of A[s]) await applyRecord(s, r); } }
  function downloadEdits(rec, fmtK) { const recs = rec ? [rec] : storedList(); const sets = {batas_bukit: [], lintasan: [], titik_tanam: [], buffer_kanopi: []};
    recs.forEach(r => { sets.batas_bukit.push(r.batas); sets.lintasan.push(...r.lintasan); sets.titik_tanam.push(...r.titik); sets.buffer_kanopi.push(...kanopiFeats(r.titik)); });
    return TKX.exportFeatures("edit_batas_" + (rec ? rec.site + "_" + rec.bid : "semua") + "_" + new Date().toISOString().slice(0, 10), sets, fmtK || "shp"); }

  // ------------------------------------------------------------------ MESIN DESAIN ULANG (grid DTM 1 m)
  function edt(F, nx, ny) {  // jarak Euclid (sel) ke sel F=1 (Felzenszwalb)
    const INF = 1e20, D = new Float64Array(nx * ny), n = Math.max(nx, ny), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    function dt(len) { let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
      for (let q = 1; q < len; q++) { let s; while (true) { const p = v[k]; s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p); if (s <= z[k]) { k--; if (k < 0) { k = 0; break; } } else break; }
        k++; v[k] = q; z[k] = s; z[k + 1] = INF; }
      k = 0; for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; const p = v[k]; d[q] = (q - p) * (q - p) + f[p]; } }
    for (let i = 0; i < nx; i++) { for (let j = 0; j < ny; j++) f[j] = F[j * nx + i] ? 0 : INF; dt(ny); for (let j = 0; j < ny; j++) D[j * nx + i] = d[j]; }
    for (let j = 0; j < ny; j++) { for (let i = 0; i < nx; i++) f[i] = D[j * nx + i]; dt(nx); for (let i = 0; i < nx; i++) D[j * nx + i] = Math.sqrt(d[i]); }
    return D; }
  function fillRings(G, rings, M, val) {  // rasterisasi poligon (even-odd, pusat sel)
    const ys = new Float64Array(64);
    for (let j = 0; j < G.ny; j++) { const y = G.y0 - (j + 0.5) * G.c, xs = [];
      rings.forEach(r => { for (let i = 0, k = r.length - 1; i < r.length; k = i++) { const a = r[k], b = r[i];
        if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); } });
      if (xs.length < 2) continue; xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2) { const i0 = Math.max(0, Math.ceil((xs[q] - G.x0) / G.c - 0.5)), i1 = Math.min(G.nx - 1, Math.floor((xs[q + 1] - G.x0) / G.c - 0.5));
        for (let i = i0; i <= i1; i++) M[j * G.nx + i] = val; } } }
  function cellOf(G, x, y) { const i = Math.floor((x - G.x0) / G.c), j = Math.floor((G.y0 - y) / G.c); return i < 0 || j < 0 || i >= G.nx || j >= G.ny ? -1 : j * G.nx + i; }
  function zAt(G, x, y) { const fx = (x - G.x0) / G.c - 0.5, fy = (G.y0 - y) / G.c - 0.5, i = Math.floor(fx), j = Math.floor(fy);
    if (i < 0 || j < 0 || i >= G.nx - 1 || j >= G.ny - 1) return NaN; const t = fx - i, u = fy - j, Z = G.Z, n = G.nx;
    return (Z[j * n + i] * (1 - t) + Z[j * n + i + 1] * t) * (1 - u) + (Z[(j + 1) * n + i] * (1 - t) + Z[(j + 1) * n + i + 1] * t) * u; }
  function rasterLine(G, M, p) { for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.4));
    for (let t = 0; t <= n; t++) { const c = cellOf(G, a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n); if (c >= 0) M[c] = 1; } } }
  // kontur satu level -> polyline [E,N] (sel diambil dari indeks ember per 0,1 m)
  function contourAt(G, Lv, bucket) {
    const Z = G.Z, nx = G.nx, cells = G.buckets.get(bucket); if (!cells) return [];
    const segs = [];
    for (const c of cells) { const i = c % nx, j = (c - i) / nx; if (i >= nx - 1 || j >= G.ny - 1) continue;
      const a = Z[c], b = Z[c + 1], cc = Z[c + nx + 1], d = Z[c + nx];
      const code = (a > Lv ? 8 : 0) | (b > Lv ? 4 : 0) | (cc > Lv ? 2 : 0) | (d > Lv ? 1 : 0); if (code === 0 || code === 15) continue;
      const T0 = 2 * c, B0 = 2 * (c + nx), L0 = 2 * c + 1, R0 = 2 * (c + 1) + 1;
      switch (code) { case 1: case 14: segs.push(L0, B0); break; case 2: case 13: segs.push(B0, R0); break; case 3: case 12: segs.push(L0, R0); break;
        case 4: case 11: segs.push(T0, R0); break; case 6: case 9: segs.push(T0, B0); break; case 7: case 8: segs.push(L0, T0); break;
        case 5: case 10: { const cen = (a + b + cc + d) / 4 > Lv; if ((code === 5) === cen) segs.push(L0, T0, B0, R0); else segs.push(L0, B0, T0, R0); } } }
    const adj = new Map(), used = new Uint8Array(segs.length / 2);
    for (let k = 0; k < segs.length; k++) { const e = segs[k], l = adj.get(e); if (l) l.push(k >> 1); else adj.set(e, [k >> 1]); }
    function pt(e) { const idx = e >> 1, vert = e & 1, i = idx % nx, j = (idx - i) / nx, i2 = vert ? i : i + 1, j2 = vert ? j + 1 : j;
      const z1 = Z[j * nx + i], z2 = Z[j2 * nx + i2], t = (Lv - z1) / (z2 - z1); return [G.x0 + (i + (i2 - i) * t + 0.5) * G.c, G.y0 - (j + (j2 - j) * t + 0.5) * G.c]; }
    function walk(s, from) { const out = []; let e = from; for (;;) { used[s] = 1; const e2 = segs[2 * s] === e ? segs[2 * s + 1] : segs[2 * s]; out.push(e2);
      const nx2 = (adj.get(e2) || []).find(x => !used[x]); if (nx2 === undefined) break; s = nx2; e = e2; } return out; }
    const lines = [];
    for (let g = 0; g < used.length; g++) { if (used[g]) continue; const fw = walk(g, segs[2 * g]); used[g] = 0; const bw = walk(g, segs[2 * g + 1]);
      const ch = bw.slice().reverse().concat(fw); if (ch.length >= 3) lines.push(ch.map(pt)); }
    return lines; }
  // potong garis pada titik yang tidak lolos `ok`, buang potongan pendek
  function splitBy(p, ok, minLen) { const out = []; let cur = [];
    for (let i = 0; i < p.length; i++) { if (ok(p[i], i)) cur.push(p[i]); else { if (cur.length > 1 && lenU(cur) >= minLen) out.push(cur); cur = []; } }
    if (cur.length > 1 && lenU(cur) >= minLen) out.push(cur); return out; }
  function densify(p, step) { const o = [p[0]]; for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let t = 1; t <= n; t++) o.push([a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n]); } return o; }
  // aturan lereng: < 14 % di ujung dipangkas, di tengah boleh <= 25 m; > 41 % tidak boleh
  function slopeRule(G, p) { const n = p.length, low = new Uint8Array(n), cd = [0];
    for (let i = 0; i < n; i++) { const c = cellOf(G, p[i][0], p[i][1]); low[i] = c >= 0 && G.S[c] < RULE.slopeMin ? 1 : 0; if (i) cd.push(cd[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); }
    const keep = new Uint8Array(n).fill(1); let i = 0;
    while (i < n) { if (!low[i]) { i++; continue; } let k = i; while (k + 1 < n && low[k + 1]) k++;
      const L0 = cd[k] - cd[i], atEnd = i === 0 || k === n - 1; if (atEnd || L0 > RULE.lowRun) for (let q = i; q <= k; q++) keep[q] = 0; i = k + 1; }
    return splitBy(p, (_, q) => keep[q], RULE.minSeg); }
  async function buildGrid(site, Pu, rmU) {
    const T = TKX.t1(site); if (!T) throw new Error("tile DTM 1 m tidak ada untuk " + site);
    let E0 = Infinity, E1 = -Infinity, N0 = Infinity, N1 = -Infinity; Pu[0].forEach(p => { E0 = Math.min(E0, p[0]); E1 = Math.max(E1, p[0]); N0 = Math.min(N0, p[1]); N1 = Math.max(N1, p[1]); });
    const m = 14, c = T.cell, i0 = Math.floor((E0 - m - T.x0) / c), i1 = Math.ceil((E1 + m - T.x0) / c), j0 = Math.floor((T.y0 - N1 - m) / c), j1 = Math.ceil((T.y0 - N0 + m) / c);
    const G = {x0: T.x0 + i0 * c, y0: T.y0 - j0 * c, c, nx: i1 - i0 + 1, ny: j1 - j0 + 1};
    if (G.nx * G.ny > 4e6) throw new Error("poligon terlalu besar (> 400 ha) untuk desain di browser");
    G.Z = new Float32Array(G.nx * G.ny).fill(NaN);
    const ti0 = Math.floor(i0 / T.n), ti1 = Math.floor(i1 / T.n), tj0 = Math.floor(j0 / T.n), tj1 = Math.floor(j1 / T.n), N = T.n + 1;
    for (let ti = ti0; ti <= ti1; ti++) for (let tj = tj0; tj <= tj1; tj++) { const key = ti + "_" + tj; if (T.tiles.indexOf(key) < 0) continue;
      const q = await TKX.demTile(site, key);
      for (let jj = 0; jj < N; jj++) { const gj = tj * T.n + jj - j0; if (gj < 0 || gj >= G.ny) continue;
        for (let ii = 0; ii < N; ii++) { const gi = ti * T.n + ii - i0; if (gi < 0 || gi >= G.nx) continue; const v = q[jj * N + ii];
          if (v) G.Z[gj * G.nx + gi] = T.zmin + (v - 1) * T.scale; } } }
    // lereng (%)
    G.S = new Float32Array(G.nx * G.ny).fill(999);
    for (let j = 1; j < G.ny - 1; j++) for (let i = 1; i < G.nx - 1; i++) { const k = j * G.nx + i, Z = G.Z;
      const gx = (Z[k + 1] - Z[k - 1]) / (2 * c), gy = (Z[k - G.nx] - Z[k + G.nx]) / (2 * c), s = Math.hypot(gx, gy) * 100; if (s === s) G.S[k] = s; }
    return G; }
  async function redesign(site, bid, oldGeom, Pll, cb) {
    const t0 = performance.now(); cb(3, "Memuat data…");
    const [lin, tt, bfa] = await Promise.all([data(site, "lintasan"), data(site, "titik_tanam"), data(site, "buffer_aliran").catch(() => ({features: []}))]);
    const Pu = Pll.map(ringU), Ou = polyRings(oldGeom).map(pl => pl.map(ringU));
    const inP = (x, y) => inRings(x, y, Pu), inO = (x, y) => Ou.some(pl => inRings(x, y, pl));
    // lintasan & pokok yang diganti: >= 50 % vertex di poligon lama atau baru
    const removedLin = [], keepLin = [];
    lin.features.forEach(f => { const pts = []; lineParts(f.geometry).forEach(p => p.forEach(cn => pts.push(utm(cn[1], cn[0]))));
      const k = pts.filter(u => inP(u.E, u.N) || inO(u.E, u.N)).length; if (pts.length && k / pts.length >= 0.5) removedLin.push(f.properties.kode); else keepLin.push(f); });
    const rmL = new Set(removedLin), removedPalm = [];
    tt.features.forEach(f => { const c = f.geometry.coordinates, u = utm(c[1], c[0]); if (rmL.has(f.properties.kode) || inP(u.E, u.N)) removedPalm.push(f.properties.palm_id); });
    const rmP = new Set(removedPalm);
    cb(8, "Membaca DTM 1 m…"); const G = await buildGrid(site, Pu); await tick();
    cb(18, "Masker batas, aliran, lereng…");
    const n = G.nx * G.ny, MP = new Uint8Array(n); fillRings(G, Pu, MP, 1);
    const OUT = new Uint8Array(n); for (let k = 0; k < n; k++) OUT[k] = MP[k] ? 0 : 1; const DIN = edt(OUT, G.nx, G.ny);
    const FL = new Uint8Array(n); const bb = [G.x0, G.y0 - G.ny * G.c, G.x0 + G.nx * G.c, G.y0];
    bfa.features.forEach(f => polyRings(f.geometry).forEach(pl => { const R = pl.map(ringU); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      R[0].forEach(p => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
      if (x1 < bb[0] || x0 > bb[2] || y1 < bb[1] || y0 > bb[3]) return; fillRings(G, R, FL, 1); }));
    const VL = new Uint8Array(n); let zs = [];
    for (let k = 0; k < n; k++) if (MP[k] && DIN[k] >= RULE.inLin && !FL[k] && G.Z[k] === G.Z[k] && G.S[k] <= RULE.slopeMax) { VL[k] = 1; if (G.S[k] >= RULE.slopeMin) zs.push(G.Z[k]); }
    if (zs.length < 50) throw new Error("hampir tidak ada lereng 14–41 % di dalam poligon (atau di luar cakupan DTM)");
    zs.sort((a, b) => a - b); const zFoot = zs[Math.floor(zs.length * 0.01)], zTop = zs[Math.floor(zs.length * 0.995)]; zs = null;
    // indeks ember sel per 0,1 m (kontur cepat)
    G.buckets = new Map();
    for (let j = 0; j < G.ny - 1; j++) for (let i = 0; i < G.nx - 1; i++) { const c = j * G.nx + i, a = G.Z[c], b = G.Z[c + 1], cc = G.Z[c + G.nx + 1], d = G.Z[c + G.nx];
      if (!(a === a && b === b && cc === cc && d === d)) continue; if (!(VL[c] || VL[c + 1] || VL[c + G.nx] || VL[c + G.nx + 1])) continue;
      const lo = Math.floor(Math.min(a, b, cc, d) * 10), hi = Math.floor(Math.max(a, b, cc, d) * 10);
      for (let q = lo; q <= hi; q++) { let L0 = G.buckets.get(q); if (!L0) G.buckets.set(q, L0 = []); L0.push(c); } }
    // lintasan yang dipertahankan di sekitar -> jarak awal
    const keepIdx = new SegIdx(), LM = new Uint8Array(n);
    keepLin.forEach((f, id) => lineParts(f.geometry).forEach(p => { const u = ringU(p); if (!u.some(q => q[0] > bb[0] - 30 && q[0] < bb[2] + 30 && q[1] > bb[1] - 30 && q[1] < bb[3] + 30)) return;
      keepIdx.addLine(u, -1 - id); rasterLine(G, LM, u); }));
    let D = LM.some(v => v) ? edt(LM, G.nx, G.ny) : new Float64Array(n).fill(1e9);
    const okCell = q => { const c = cellOf(G, q[0], q[1]); return c >= 0 && VL[c] === 1; };
    function pieces(lv) {  // potongan kandidat pada elevasi lv
      const out = []; contourAt(G, lv + 0.0005, Math.floor(lv * 10 + 1e-6)).forEach(l => splitBy(densify(l, 1.0), okCell, RULE.minSeg).forEach(p => slopeRule(G, p).forEach(q => out.push(q))));
      return out; }
    const dAt = q => { const c = cellOf(G, q[0], q[1]); return c < 0 ? 0 : D[c] * G.c; };
    // nilai potongan: bagian yang >= 8,2 m dari lintasan lain (run >= minSeg), skor seperti mesin Python (w_ok/w_wide/w_free)
    // geser horizontal yang tersedia dalam pita +-0,45 m (band 0,9 x beda tinggi 1 m / 2) = 0,45 / lereng
    const shiftAt = q => { const c = cellOf(G, q[0], q[1]); return c < 0 ? 0 : Math.min(3, RULE.band / Math.max(0.05, G.S[c] / 100)); };
    function evalPiece(c) { const p = c.p, runs = []; let cur = [], s = 0, ok = 0, len = 0;
      const flush = () => { if (cur.length > 1) { const l = lenU(cur); if (l >= RULE.minSeg) runs.push(cur); } cur = []; };
      for (let i = 0; i < p.length; i++) { const d = dAt(p[i]); if (d >= RULE.spMin || d >= RULE.spMin - shiftAt(p[i]) + 0.3) cur.push(p[i]); else flush(); } flush();
      runs.forEach(r => { for (let i = 1; i < r.length; i++) { const l = Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]), d = dAt(r[i]); len += l;
        if (d <= RULE.spMax) { s += l; ok += l; } else if (d < RULE.spSisip) s -= 0.7 * l; else s += 0.15 * l; } });
      c.runs = runs; c.s = s; c.ok = ok; c.len = len; return c; }
    const lines = [];
    // relaksasi (seperti mesin Python): vertex yang < 8,2 m digeser menjauhi lintasan terdekat (arah gradien jarak) selama
    // |z - elevasi acuan| <= 0,45 m; dihaluskan; sisa yang tetap < 8,2 m dipotong
    function relax(p, lv) {
      const n = p.length, dx = new Float64Array(n), dy = new Float64Array(n);
      for (let i = 0; i < n; i++) { const q = p[i], d0 = dAt(q); if (d0 >= RULE.spMin + 0.15) continue;
        const c = cellOf(G, q[0], q[1]); if (c < 0) continue; const nx = G.nx;
        let gx = (D[c + 1] || 0) - (D[c - 1] || 0), gy = (D[c - nx] || 0) - (D[c + nx] || 0); const gl = Math.hypot(gx, gy); if (!gl) continue; gx /= gl; gy /= gl;
        for (let t = 0.25; t <= 3.0; t += 0.25) { const x = q[0] + gx * t, y = q[1] + gy * t, z = zAt(G, x, y);
          if (!(Math.abs(z - lv) <= RULE.band) || !okCell([x, y])) break; if (dAt([x, y]) >= RULE.spMin + 0.15) { dx[i] = gx * t; dy[i] = gy * t; break; } } }
      const sx = new Float64Array(n), sy = new Float64Array(n), w = 3;  // haluskan perpindahan (jendela ~7 m)
      for (let i = 0; i < n; i++) { let ax = 0, ay = 0, m = 0, mx = 0, my = 0; for (let k = Math.max(0, i - w); k <= Math.min(n - 1, i + w); k++) { ax += dx[k]; ay += dy[k]; m++;
          if (Math.hypot(dx[k], dy[k]) > Math.hypot(mx, my)) { mx = dx[k]; my = dy[k]; } }
        const hx = ax / m, hy = ay / m; sx[i] = Math.hypot(dx[i], dy[i]) > Math.hypot(hx, hy) ? dx[i] : hx; sy[i] = Math.hypot(dx[i], dy[i]) > Math.hypot(hx, hy) ? dy[i] : hy; }
      const out = p.map((q, i) => [q[0] + sx[i], q[1] + sy[i]]);
      return splitBy(out, q => { const z = zAt(G, q[0], q[1]); return Math.abs(z - lv) <= RULE.band + 0.025 && okCell(q) && dAt(q) >= RULE.spMin; }, RULE.minSeg); }
    function accept(c, jenis) { const rs = []; c.runs.forEach(r => relax(r, c.lv).forEach(x => rs.push(x)));
      const tot = rs.reduce((s, p) => s + lenU(p), 0); c.dead = true;
      if (tot < (jenis === "UTAMA" ? RULE.minUtama : RULE.minSisip)) return false;
      lines.push({lv: c.lv, jenis, ps: rs}); rs.forEach(p => rasterLine(G, LM, p)); D = edt(LM, G.nx, G.ny); return true; }
    // kumpulan semua potongan kontur (tiap 0,1 m) di dalam batas
    cb(22, "Kandidat kontur…"); await tick();
    const pool = []; let k = 0;
    for (let lv = Math.round(zFoot * 10) / 10; lv <= zTop; lv = Math.round((lv + RULE.step) * 10) / 10, k++) {
      pieces(lv).forEach(p => pool.push({lv, p, L: lenU(p)}));
      if (k % 25 === 0) { cb(22 + 10 * (lv - zFoot) / Math.max(0.1, zTop - zFoot), "Kandidat kontur… " + pool.length); await tick(); } }
    // ---- UTAMA: teras 1 = potongan terpanjang di kaki bukit, lalu potongan dengan jarak 8,2–11 m terbaik (naik & melebar)
    cb(33, "Lintasan utama…"); await tick();
    const hasKeep = LM.some(v => v);
    { let seed = null; pool.forEach(c => { if (c.lv <= zFoot + 3 && evalPiece(c).len >= RULE.minUtama && (!seed || c.len > seed.len)) seed = c; });
      if (!seed) pool.forEach(c => { if (evalPiece(c).len >= RULE.minUtama && (!seed || c.lv < seed.lv)) seed = c; });
      if (seed && (!hasKeep || seed.ok < 0.35 * seed.len)) accept(seed, "UTAMA"); }
    for (let it = 0; it < 600; it++) {
      let best = null;
      for (const c of pool) { if (c.dead) continue; evalPiece(c); if (c.len < RULE.minSeg) { c.dead = true; continue; }
        if (c.len >= RULE.minUtama && c.ok >= 0.35 * c.len && (!best || c.s > best.s || (c.s === best.s && c.lv < best.lv))) best = c; }
      if (!best || best.s <= 5) break;
      accept(best, "UTAMA");
      if (it % 2 === 0) { cb(33 + Math.min(32, it * 0.6), "Lintasan utama… " + lines.length); await tick(); } }
    // ---- SISIP: celah >= 16,4 m: potongan yang masih >= 8,2 m dari semua lintasan (terpanjang dulu)
    cb(66, "Lintasan sisip…"); await tick();
    for (let it = 0; it < 800; it++) {
      let best = null;
      for (const c of pool) { if (c.dead) continue; evalPiece(c); if (c.len < RULE.minSisip) { if (c.len < RULE.minSeg) c.dead = true; continue; }
        const v = c.ok + 0.5 * c.len; if (!best || v > best.v) { best = c; best.v = v; } }
      if (!best) break; accept(best, "SISIP");
      if (it % 3 === 0) { cb(66 + Math.min(14, it * 0.3), "Lintasan sisip… " + lines.filter(l => l.jenis === "SISIP").length); await tick(); } }
    // ---- potong eksak >= 8,2 m (urut diterima) terhadap lintasan lain
    cb(81, "Cek jarak eksak ≥ 8,2 m…"); await tick();
    const idx = new SegIdx(); keepIdx.g.forEach((v, k) => idx.g.set(k, v.slice()));
    const fin = [];
    lines.forEach((ln, id) => { const out = []; ln.ps.forEach(p => splitBy(densify(p, 0.5), q => idx.dist(q[0], q[1]) >= RULE.spMin + 0.01, RULE.minSeg).forEach(x => out.push(x)));
      const tot = out.reduce((s, p) => s + lenU(p), 0); if (tot < (ln.jenis === "UTAMA" ? RULE.minUtama : RULE.minSisip)) return;
      out.forEach(p => idx.addLine(p, id)); fin.push({lv: ln.lv, jenis: ln.jenis, ps: out, id}); });
    fin.sort((a, b) => (a.jenis === b.jenis ? 0 : a.jenis === "UTAMA" ? -1 : 1) || a.lv - b.lv);
    // ---- titik tanam: jalur offset 1,5 m ke bawah, >= 8,2 m dari semua pokok, >= 4 m di dalam batas
    cb(86, "Titik tanam…"); await tick();
    const PI = new PtIdx(); tt.features.forEach(f => { if (rmP.has(f.properties.palm_id)) return; const c = f.geometry.coordinates, u = utm(c[1], c[0]);
      if (u.E > bb[0] - 20 && u.E < bb[2] + 20 && u.N > bb[1] - 20 && u.N < bb[3] + 20) PI.add(u.E, u.N); });
    const palmOk = q => { const c = cellOf(G, q[0], q[1]); return c >= 0 && MP[c] && DIN[c] * G.c >= RULE.inPalm && !FL[c] && G.Z[c] === G.Z[c]; };
    let pid = tt.features.reduce((m, f) => Math.max(m, +f.properties.palm_id || 0), 0);
    const outLin = [], outPalm = [], code = (i) => "E" + bid + "-T" + String(i).padStart(3, "0");
    const order = fin.slice().sort((a, b) => a.lv - b.lv); order.forEach((ln, i) => { ln.kode = code(i + 1); });
    fin.forEach(ln => {  // utama dulu, lalu sisip
      const palms = [];
      ln.ps.forEach(p => { const d = densify(p, 0.5); let vote = 0; const nrm = [];
        for (let i = 0; i < d.length; i++) { const a = d[Math.max(0, i - 2)], b = d[Math.min(d.length - 1, i + 2)], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
          nrm.push([-ty / l, tx / l]); const z1 = zAt(G, d[i][0] - ty / l * RULE.rowOff, d[i][1] + tx / l * RULE.rowOff), z2 = zAt(G, d[i][0] + ty / l * RULE.rowOff, d[i][1] - tx / l * RULE.rowOff);
          if (z1 === z1 && z2 === z2) vote += z1 < z2 ? 1 : -1; }
        const sgn = vote >= 0 ? 1 : -1, jal = d.map((q, i) => [q[0] + sgn * nrm[i][0] * RULE.rowOff, q[1] + sgn * nrm[i][1] * RULE.rowOff]);
        const cd = [0]; for (let i = 1; i < jal.length; i++) cd.push(cd[i - 1] + Math.hypot(jal[i][0] - jal[i - 1][0], jal[i][1] - jal[i - 1][1]));
        const at = s => { let i = 1; while (i < cd.length - 1 && cd[i] < s) i++; const f = (s - cd[i - 1]) / ((cd[i] - cd[i - 1]) || 1); return [jal[i - 1][0] + (jal[i][0] - jal[i - 1][0]) * f, jal[i - 1][1] + (jal[i][1] - jal[i - 1][1]) * f]; };
        const Lt = cd[cd.length - 1]; let bestP = null;
        const SP = RULE.palmSp + 0.02;  // +2 cm: koordinat disimpan 7 desimal (~1 cm)
        for (let ph = 0; ph < RULE.palmSp; ph += 0.25) { const got = [], tmp = new PtIdx();
          for (let s = RULE.palmFirst + ph; s <= Lt - 0.5;) { const q = at(s);
            if (palmOk(q) && PI.dist(q[0], q[1]) >= SP && tmp.dist(q[0], q[1]) >= SP) { got.push(q); tmp.add(q[0], q[1]); s += SP; } else s += 0.1; }
          if (!bestP || got.length > bestP.length) bestP = got; }
        (bestP || []).forEach(q => { palms.push(q); PI.add(q[0], q[1]); }); });
      const zz = []; ln.ps.forEach(p => p.forEach(q => { const z = zAt(G, q[0], q[1]); if (z === z) zz.push(z); }));
      const len = ln.ps.reduce((s, p) => s + lenU(p), 0);
      ln.feature = {type: "Feature", properties: {kode: ln.kode, jenis: ln.jenis, hill_id: "E" + bid, elev_acuan: Math.round(ln.lv * 100) / 100, n_segmen: ln.ps.length,
        panjang_m: Math.round(len * 100) / 100, z_min: Math.round(Math.min(...zz) * 100) / 100, z_max: Math.round(Math.max(...zz) * 100) / 100,
        z_range: Math.round((Math.max(...zz) - Math.min(...zz)) * 100) / 100, pct_jarak_ok: 0, n_pokok: palms.length,
        jarak_pokok_rata_m: palms.length > 1 ? Math.round(len / palms.length * 100) / 100 : null, _ed: 1},
        geometry: {type: "MultiLineString", coordinates: ln.ps.map(toLL)}};
      palms.forEach((q, i) => { const g = inv(q[0], q[1]); outPalm.push({type: "Feature", properties: {palm_id: ++pid, kode: ln.kode, jenis: ln.jenis, no_pokok: i + 1,
        z: Math.round(zAt(G, q[0], q[1]) * 100) / 100, status: "OK", _ed: 1}, geometry: {type: "Point", coordinates: [+g.lon.toFixed(7), +g.lat.toFixed(7)]}}); });
      outLin.push(ln.feature); });
    // ---- QC (terasverify ringkas)
    cb(93, "QC hasil…"); await tick();
    const all = new SegIdx(); keepIdx.g.forEach((v, k) => all.g.set(k, v.slice())); fin.forEach((ln, i) => ln.ps.forEach(p => all.addLine(p, 1000 + i)));
    let ok = 0, tot = 0, minLin = Infinity, zr = 0, flowHit = 0;
    fin.forEach((ln, i) => { zr = Math.max(zr, ln.feature.properties.z_range); let lok = 0, lt = 0;
      ln.ps.forEach(p => densify(p, 1).forEach(q => { const d = all.dist(q[0], q[1], 1000 + i); minLin = Math.min(minLin, d);
        const c = cellOf(G, q[0], q[1]); if (c >= 0 && FL[c]) flowHit++; if (d <= RULE.spSisip * 1.5) { lt++; tot++; if (d >= RULE.spMin && d <= RULE.spMax) { lok++; ok++; } } }));
      ln.feature.properties.pct_jarak_ok = lt ? Math.round(lok / lt * 1000) / 10 : 0; });
    let minPalm = Infinity, palmIn = true; const PA = new PtIdx();
    tt.features.forEach(f => { if (rmP.has(f.properties.palm_id)) return; const c = f.geometry.coordinates, u = utm(c[1], c[0]); if (u.E > bb[0] - 20 && u.E < bb[2] + 20 && u.N > bb[1] - 20 && u.N < bb[3] + 20) PA.add(u.E, u.N); });
    outPalm.forEach(f => { const c = f.geometry.coordinates, u = utm(c[1], c[0]); minPalm = Math.min(minPalm, PA.dist(u.E, u.N)); PA.add(u.E, u.N);
      const cc = cellOf(G, u.E, u.N); if (cc < 0 || !MP[cc] || DIN[cc] * G.c < RULE.inPalm - 0.75) palmIn = false; });
    const ha = Math.abs(areaU(Pu[0])) / 1e4 - Pu.slice(1).reduce((s, r) => s + Math.abs(areaU(r)) / 1e4, 0);
    const props = Object.assign({}, (await data(site, "batas_bukit")).features.find(f => f.properties.batas_id === bid).properties,
      {luas_ha: Math.round(ha * 100) / 100, n_pokok: outPalm.length, n_lintasan: outLin.length, sph_bersih: ha > 0 ? Math.round(outPalm.length / ha * 10) / 10 : 0, diedit: 1});
    const batas = {type: "Feature", properties: props, geometry: {type: "Polygon", coordinates: Pll}};
    const qc = {nU: fin.filter(l => l.jenis === "UTAMA").length, nS: fin.filter(l => l.jenis === "SISIP").length, len: outLin.reduce((s, f) => s + f.properties.panjang_m, 0),
      nP: outPalm.length, ha, sph: props.sph_bersih, pctOk: tot ? ok / tot * 100 : 0, minLin: isFinite(minLin) ? minLin : 0, minPalm: isFinite(minPalm) ? minPalm : 99,
      zr, palmIn, flowHit, ms: Math.round(performance.now() - t0)};
    return {site, bid, at: new Date().toISOString(), lintasan: outLin, titik: outPalm, batas, removedLin, removedPalm, qc}; }
  TKX.redesign = (site, bid, oldGeom, Pll, cb) => redesign(site, bid, oldGeom, Pll, cb || (() => {}));

  return {open, close, applyStored, state: ED};
}
