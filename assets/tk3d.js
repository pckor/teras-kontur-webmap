/* Terrace Contour Mechanization — tampilan 3D & Top (2D) berbasis three.js (rev 0.3).
 * Konsep dari "3D Vector Digitizer RNA GIS": permukaan DTM + exaggeration + hillshade, mode 3D (orbit) dan Top (2D),
 * semua layer peta web ditempel (drape) di permukaan, label, dan alat ukur jarak / luas / titik di 3D maupun Top.
 * Data: grid DTM data3d/<situs>_dem.bin (lihat build_webmap.export_dem_grid) + GeoJSON yang sama dengan peta 2D. */
import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {LineSegments2} from "three/addons/lines/LineSegments2.js";
import {LineSegmentsGeometry} from "three/addons/lines/LineSegmentsGeometry.js";
import {LineMaterial} from "three/addons/lines/LineMaterial.js";

export function create(TK, TKX) {
  const CFG = TK.CFG, map = TK.map, el = TK.el;
  const MOBILE = window.matchMedia("(max-width: 760px), (pointer: coarse)").matches;
  const fmt = (v, d) => Number(v).toLocaleString("id-ID", {minimumFractionDigits: d, maximumFractionDigits: d});

  // ---------------------------------------------------------------- DOM
  const root = el("div", "tk3"); document.body.appendChild(root);
  const cv = el("canvas", "tk3-cv"); root.appendChild(cv);
  const labs = el("div", "tk3-labs"); root.appendChild(labs);
  const bar = el("div", "tk3-bar"); root.appendChild(bar);
  const side = el("div", "tk3-side"); root.appendChild(side);
  const mp = el("div", "tk3-meas"); root.appendChild(mp);
  const st = el("div", "tk3-st"); root.appendChild(st);
  const msg = el("div", "tk3-msg", "Memuat DTM…"); root.appendChild(msg);
  const B = {};
  function btn(id, txt, title, fn) { const b = el("button", null, txt); b.type = "button"; b.title = title; b.onclick = fn; bar.appendChild(b); B[id] = b; return b; }
  btn("back", "⟵ Peta 2D", "Kembali ke peta 2D (Leaflet)", () => hide());
  const siteSel = el("select"); siteSel.title = "Situs";
  CFG.dem.forEach(d => { const o = el("option", null, d.site); o.value = d.site; siteSel.appendChild(o); });
  bar.appendChild(siteSel); siteSel.onchange = () => loadSite(siteSel.value, null);
  btn("v3d", "3D", "Tampilan 3D perspektif (P)", () => setView("3d"));
  btn("vtop", "Top (2D)", "Tampilan atas / 2D ortografis (T)", () => setView("top"));
  btn("fit", "⤢ Fit", "Zoom ke seluruh DTM (F)", () => fit());
  btn("meas", "📏 Ukur", "Ukur jarak, luas, titik di 3D / Top", () => toggleMeas());
  btn("lay", "☰ Layer", "Layer, exaggeration, warna permukaan", () => { side.classList.toggle("min"); const b = side.querySelector(".tk3-hd b"); if (b) b.textContent = side.classList.contains("min") ? "+" : "–"; });
  if (MOBILE) side.classList.add("min");

  // ---------------------------------------------------------------- three.js dasar
  const renderer = new THREE.WebGLRenderer({canvas: cv, antialias: !MOBILE, preserveDrawingBuffer: true, logarithmicDepthBuffer: false});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MOBILE ? 1.5 : 2));
  const scene = new THREE.Scene();
  const world = new THREE.Group(); scene.add(world);           // skala z = exaggeration
  const overlay = new THREE.Group(); world.add(overlay);       // hasil ukur
  scene.add(new THREE.HemisphereLight(0xffffff, 0x404040, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-1, 1, 1.4); scene.add(sun);
  const persp = new THREE.PerspectiveCamera(45, 1, 1, 200000); persp.up.set(0, 0, 1);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -100000, 100000); ortho.up.set(0, 1, 0);
  let cam = persp, view = "3d";
  const ctlP = new OrbitControls(persp, cv); ctlP.enableDamping = true; ctlP.dampingFactor = 0.12; ctlP.screenSpacePanning = false;
  ctlP.maxPolarAngle = Math.PI * 0.495; ctlP.zoomToCursor = true;
  ctlP.mouseButtons = {LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN};
  const ctlO = new OrbitControls(ortho, cv); ctlO.enableRotate = false; ctlO.screenSpacePanning = true; ctlO.zoomToCursor = true;
  ctlO.mouseButtons = {LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN};
  ctlO.touches = {ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN}; ctlO.enabled = false;
  function bg() { const c = getComputedStyle(document.documentElement).getPropertyValue("--tk-mapbg").trim() || "#f2f2ee"; renderer.setClearColor(new THREE.Color(c)); }
  bg(); document.addEventListener("tk-theme", bg);

  // ---------------------------------------------------------------- status
  const S = {dat: {}, labData: {}, labBusy: {}, site: null, g: null, exag: 1.5, color: "map", layers: {}, ghost: false, labB: true, labZ: true, objs: {}, terr: null,
    E0: 0, N0: 0, w: 0, h: 0, zr: 1, tex: null, texNote: ""};
  CFG.sites.forEach(s => { S.layers[s.id] = {}; s.layers.forEach(l => { S.layers[s.id][l.key] = null; }); });

  // ---------------------------------------------------------------- panel samping
  function sideUI() {
    const sc = CFG.sites.filter(s => s.id === S.site)[0]; if (!sc) return;
    const V = TK.VL[S.site];
    side.innerHTML = "";
    const hd = el("div", "tk3-hd", "<span>Layer & tampilan 3D</span><b></b>"); const hb = hd.querySelector("b");
    const sync = () => { hb.textContent = side.classList.contains("min") ? "+" : "–"; }; sync();
    hd.onclick = () => { side.classList.toggle("min"); sync(); }; side.appendChild(hd);
    const sb = el("div", "tk3-sb"); side.appendChild(sb);
    sb.appendChild(el("h4", null, "Permukaan"));
    const ex = el("label", null, "Exaggeration <input type='range' min='1' max='6' step='0.1' value='" + S.exag + "'> <b>" + S.exag.toFixed(1) + "×</b>");
    ex.querySelector("input").oninput = (e) => { S.exag = +e.target.value; ex.querySelector("b").textContent = S.exag.toFixed(1) + "×"; world.scale.z = S.exag; drawLabels(); };
    sb.appendChild(ex);
    const cs = el("label", null, "Warna <select><option value='map'>Peta 2D (basemap + raster aktif)</option><option value='elev'>Elevasi</option>" +
      "<option value='slope'>Kelas lereng (14 / 41 %)</option><option value='grey'>Abu-abu (hillshade)</option></select>");
    const sel = cs.querySelector("select"); sel.value = S.color; sel.onchange = () => { S.color = sel.value; paint(); }; sb.appendChild(cs);
    if (S.texNote) sb.appendChild(el("div", "tk-hint", S.texNote));
    sb.appendChild(el("h4", null, "Vector — " + sc.label));
    sc.layers.forEach(l => {
      const on = S.layers[S.site][l.key] !== null ? S.layers[S.site][l.key] : V[l.key].on;
      S.layers[S.site][l.key] = on;
      const sym = TK.SYM[S.site][l.key];
      const col = sym.color || sym.fill;
      const r = el("label", null, "<input type='checkbox'" + (on ? " checked" : "") + "> <span class='tk3-sw' style='background:" + col + ";border:1px solid #888'></span> " + l.label);
      r.querySelector("input").onchange = (e) => { S.layers[S.site][l.key] = e.target.checked; buildLayer(l.key); };
      sb.appendChild(r); });
    sb.appendChild(el("h4", null, "Label & opsi"));
    [["labB", "Label blok (field & gaya dari peta 2D)"], ["labZ", "Label Z lintasan/kontur (yang tombol Z aktif)"], ["ghost", "Garis tembus bukit (terlihat di balik bukit)"]].forEach(o => {
      const r = el("label", null, "<input type='checkbox'" + (S[o[0]] ? " checked" : "") + "> " + o[1]);
      r.querySelector("input").onchange = (e) => { S[o[0]] = e.target.checked; if (o[0] === "ghost") rebuildAll(); else drawLabels(); };
      sb.appendChild(r); });
    sb.appendChild(el("div", "tk-hint", "3D: kiri-geser = putar, kanan-geser = geser, roda = zoom. Top (2D): kiri-geser = geser. HP: 1 jari putar/geser, 2 jari zoom."));
  }

  // ---------------------------------------------------------------- DTM -> mesh
  let tmp = new THREE.Vector3();
  function hLocal(x, y) {  // tinggi lokal (m, tanpa exaggeration) di koordinat lokal; NaN di luar
    if (!S.g) return NaN; const z = S.g.z(x + S.E0, y + S.N0); return isFinite(z) ? z - S.g.meta.zmin : NaN; }
  function toLocal(lat, lon) { const u = TKX.utm(lat, lon, 50); return [u.E - S.E0, u.N - S.N0]; }
  function loadSite(site, focus) {
    msg.style.display = ""; msg.textContent = "Memuat DTM " + site + "…";
    return TKX.dem(site).then(g => {
      S.site = site; S.g = g; siteSel.value = site; const m = g.meta;
      S.w = m.nx * m.cx; S.h = m.ny * m.cy; S.E0 = m.x0 + S.w / 2; S.N0 = m.y0 - S.h / 2; S.zr = m.zmax - m.zmin;
      buildTerrain(); sideUI(); paint(); rebuildAll(); drawMeas();
      fit(focus); msg.style.display = "none"; }).catch(e => { msg.textContent = "DTM gagal dimuat: " + e.message; });
  }
  function buildTerrain() {
    if (S.terr) { world.remove(S.terr); S.terr.geometry.dispose(); S.terr.material.dispose(); }
    const m = S.g.meta, q = S.g.q;
    let st = 1; while ((m.nx / st) * (m.ny / st) > (MOBILE ? 450000 : 1800000)) st++;
    const nx = Math.floor((m.nx - 1) / st) + 1, ny = Math.floor((m.ny - 1) / st) + 1;
    const pos = new Float32Array(nx * ny * 3), uv = new Float32Array(nx * ny * 2), col = new Float32Array(nx * ny * 3), ok = new Uint8Array(nx * ny);
    S.slope = new Float32Array(nx * ny); S.mesh = {nx, ny, st};
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const gi = i * st, gj = j * st, k = j * nx + i, v = q[gj * m.nx + gi];
      const x = m.x0 + (gi + 0.5) * m.cx - S.E0, y = m.y0 - (gj + 0.5) * m.cy - S.N0;
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = v ? (v - 1) * m.scale : 0; ok[k] = v ? 1 : 0;
      uv[k * 2] = (x + S.w / 2) / S.w; uv[k * 2 + 1] = (y + S.h / 2) / S.h;
      // lereng % dari grid penuh (beda pusat), bukan dari mesh yang diringankan
      const l = q[gj * m.nx + Math.max(0, gi - 1)], r = q[gj * m.nx + Math.min(m.nx - 1, gi + 1)];
      const u = q[Math.max(0, gj - 1) * m.nx + gi], d = q[Math.min(m.ny - 1, gj + 1) * m.nx + gi];
      if (v && l && r && u && d) { const gx = (r - l) * m.scale / (2 * m.cx), gy = (u - d) * m.scale / (2 * m.cy); S.slope[k] = Math.hypot(gx, gy) * 100; } else S.slope[k] = -1;
    }
    const idx = [];
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      if (ok[a] && ok[b] && ok[c]) idx.push(a, c, b); if (ok[b] && ok[c] && ok[d]) idx.push(b, c, d); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setIndex(nx * ny > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    geo.computeVertexNormals(); geo.computeBoundingBox(); geo.computeBoundingSphere();
    const mat = new THREE.MeshLambertMaterial({vertexColors: true, side: THREE.DoubleSide});
    S.terr = new THREE.Mesh(geo, mat); world.add(S.terr); world.scale.z = S.exag; if (S.ov) S.ov.geometry = geo;
    S.tex = null;
  }
  function lerpC(stops, t) { t = Math.max(0, Math.min(1, t)); const n = stops.length - 1, i = Math.min(n - 1, Math.floor(t * n)), f = t * n - i;
    const a = new THREE.Color(stops[i]), b = new THREE.Color(stops[i + 1]); return a.lerp(b, f); }
  function paint() {
    if (!S.terr) return;
    const geo = S.terr.geometry, col = geo.attributes.color.array, pos = geo.attributes.position.array, mat = S.terr.material;
    const vr = CFG.vrange || [S.g.meta.zmin, S.g.meta.zmax], z0 = S.g.meta.zmin;
    const sc = (CFG.slopeClasses || []).map(c => new THREE.Color(c[0])), br = CFG.slopeBreaks || [14, 41];
    const n = col.length / 3, grey = new THREE.Color(0xd9d9d9);
    for (let k = 0; k < n; k++) {
      let c = grey;
      if (S.color === "elev") c = lerpC(CFG.elevGrad || ["#333", "#fff"], (pos[k * 3 + 2] + z0 - vr[0]) / (vr[1] - vr[0]));
      else if (S.color === "slope" && sc.length === 3) { const s = S.slope[k]; c = s < 0 ? grey : (s < br[0] ? sc[0] : (s <= br[1] ? sc[1] : sc[2])); }
      else if (S.color === "map") c = new THREE.Color(0xffffff);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b; }
    geo.attributes.color.needsUpdate = true;
    if (S.color === "map") { mat.map = S.tex || null; if (!S.tex) loadTexture(); } else mat.map = null;
    mat.needsUpdate = true;
  }

  // ---------------------------------------------------------------- tekstur dari tile peta 2D (basemap + raster aktif)
  function lon2x(lon, z) { return (lon + 180) / 360 * Math.pow(2, z); }
  function lat2y(lat, z) { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z); }
  function x2lon(x, z) { return x / Math.pow(2, z) * 360 - 180; }
  function y2lat(y, z) { const n = Math.PI - 2 * Math.PI * y / Math.pow(2, z); return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); }
  let texJob = 0;
  function loadTexture() {
    const job = ++texJob, m = S.g.meta, MAXP = MOBILE ? 2048 : 4096;
    const sw = TKX.utmInv(m.x0, m.y0 - S.h, 50), ne = TKX.utmInv(m.x0 + S.w, m.y0, 50);
    const layers = [];
    const bid = TK.baseOn(), bcfg = CFG.basemaps.filter(b => b.id === bid)[0];
    if (bcfg && bcfg.url) layers.push({url: bcfg.url, sub: bcfg.subdomains || "abc", max: bcfg.maxNative || 19, op: 1, name: bcfg.name, cors: !!bcfg.cors});
    CFG.rasters.forEach(r => { if (TK.RAS[r.id].on) layers.push({url: r.url, max: r.maxNative, op: TK.RAS[r.id].layer.options.opacity, name: r.name, cors: true}); });
    if (!layers.length) { S.texNote = "Tanpa basemap/raster aktif: permukaan abu-abu."; return; }
    let z = 19; while (z > 10 && (Math.max(lon2x(ne.lon, z) - lon2x(sw.lon, z), lat2y(sw.lat, z) - lat2y(ne.lat, z)) * 256 > MAXP)) z--;
    const W = Math.round(Math.min(MAXP, S.w / (S.w / ((lon2x(ne.lon, z) - lon2x(sw.lon, z)) * 256)))), H = Math.round(W * S.h / S.w);
    const can = document.createElement("canvas"); can.width = W; can.height = H; const cx = can.getContext("2d");
    cx.fillStyle = "#d9d9d9"; cx.fillRect(0, 0, W, H);
    const tex = new THREE.CanvasTexture(can); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    S.tex = tex; if (S.color === "map") { S.terr.material.map = tex; S.terr.material.needsUpdate = true; }
    let fails = 0, total = 0;
    const seq = layers.reduce((p, L0) => p.then(() => drawLayer(L0)), Promise.resolve());
    function drawLayer(L0) {
      const zz = Math.min(z, L0.max), x0 = Math.floor(lon2x(sw.lon, zz)), x1 = Math.floor(lon2x(ne.lon, zz)), y0 = Math.floor(lat2y(ne.lat, zz)), y1 = Math.floor(lat2y(sw.lat, zz));
      const jobs = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push([x, y]);
      let i = 0, done = 0;
      return new Promise(res => {
        function next() {
          if (job !== texJob) return res();
          if (i >= jobs.length) { if (done >= jobs.length) res(); return; }
          const [x, y] = jobs[i++]; total++;
          const img = new Image(); if (L0.cors) img.crossOrigin = "anonymous";
          const s = L0.sub ? L0.sub[(x + y) % L0.sub.length] : "a";
          img.onload = () => { if (job !== texJob) return;
            const a = TKX.utm(y2lat(y, zz), x2lon(x, zz), 50), b = TKX.utm(y2lat(y + 1, zz), x2lon(x + 1, zz), 50);
            const px = (a.E - m.x0) / S.w * W, py = (m.y0 - a.N) / S.h * H, pw = (b.E - a.E) / S.w * W, ph = (a.N - b.N) / S.h * H;
            cx.globalAlpha = L0.op; cx.drawImage(img, px, py, pw, ph); cx.globalAlpha = 1;
            done++; if (done % 12 === 0) tex.needsUpdate = true; if (done >= jobs.length) { tex.needsUpdate = true; res(); } next(); };
          img.onerror = () => { fails++; done++; if (done >= jobs.length) res(); next(); };
          img.src = L0.url.replace("{z}", zz).replace("{x}", x).replace("{y}", y).replace("{s}", s);
        }
        for (let k = 0; k < 6; k++) next();
        if (!jobs.length) res();
      });
    }
    seq.then(() => { if (job !== texJob) return; tex.needsUpdate = true;
      S.texNote = fails ? fails + " dari " + total + " tile tidak bisa dipakai di 3D (server tidak mengizinkan CORS, mis. Google) — pilih basemap Esri/OSM atau warna Elevasi." : "";
      if (fails) sideUI(); });
  }

  // ---------------------------------------------------------------- vektor -> 3D (drape)
  const LIFT = {kontur: 0.25, blok: 0.5, batas: 0.5, buf_aliran: 0.3, aliran: 0.4, celah: 0.6, lin_sisip: 0.6, lin_utama: 0.7, sambungan: 0.8, titik: 0.9, kanopi: 0.35};
  // ---------------------------------------------------------------- overlay poligon (rev 0.5): isi & garis poligon digambar ke
  // tekstur yang menempel tepat di permukaan DTM (mesh sama dengan terrain) -> buffer kanopi 4,1 m, batas, blok, buffer aliran ter-drape
  const OVK = ["buf_aliran", "batas", "blok", "kanopi"];
  let ovJob = 0;
  function drawOverlay() {
    if (!S.terr) return; const job = ++ovJob;
    setTimeout(() => { if (job !== ovJob) return;
      const m = S.g.meta, MAX = Math.min(renderer.capabilities.maxTextureSize, MOBILE ? 4096 : 8192);
      const W = S.w >= S.h ? MAX : Math.round(MAX * S.w / S.h), H = S.w >= S.h ? Math.round(MAX * S.h / S.w) : MAX, pxm = S.w / W;
      if (!S.ovCan || S.ovCan.width !== W || S.ovCan.height !== H) { S.ovCan = document.createElement("canvas"); S.ovCan.width = W; S.ovCan.height = H; }
      const cx = S.ovCan.getContext("2d"); cx.clearRect(0, 0, W, H); let n = 0;
      const XY = (lat, lon) => { const u = TKX.utm(lat, lon, 50); return [(u.E - m.x0) / pxm, (m.y0 - u.N) / pxm]; };
      OVK.forEach(key => { if (!S.layers[S.site][key]) return; const d = S.dat[S.site + "/" + key]; if (!d) return;
        const sym = TK.SYM[S.site][key], filt = TK.FILTER[key];
        d.features.forEach(f => { if (!f.geometry || (filt && !filt(f))) return; const st = TK.sty(key, f, sym), g = f.geometry;
          cx.beginPath();
          if (key === "kanopi") { const p = XY(g.coordinates[1], g.coordinates[0]); cx.arc(p[0], p[1], CFG.kanopiR / pxm, 0, 2 * Math.PI); }
          else (g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []).forEach(pl => pl.forEach(r => {
            r.forEach((c, i) => { const p = XY(c[1], c[0]); if (i) cx.lineTo(p[0], p[1]); else cx.moveTo(p[0], p[1]); }); cx.closePath(); }));
          if (st.fill && st.fillOpacity > 0) { cx.fillStyle = TK.rgba(st.fillColor, Math.min(1, st.fillOpacity * 1.3)); cx.fill("evenodd"); }
          if (key === "kanopi" && st.stroke !== false && st.weight > 0) { cx.lineWidth = Math.max(1, 0.35 / pxm); cx.strokeStyle = TK.rgba(st.color, st.opacity); cx.stroke(); }
          n++; }); });
      if (!S.ov) { S.ovTex = new THREE.CanvasTexture(S.ovCan); S.ovTex.colorSpace = THREE.SRGBColorSpace; S.ovTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
        S.ov = new THREE.Mesh(S.terr.geometry, new THREE.MeshBasicMaterial({map: S.ovTex, transparent: true, depthWrite: false,
          polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2})); S.ov.renderOrder = 1; world.add(S.ov); }
      else { if (S.ov.geometry !== S.terr.geometry) S.ov.geometry = S.terr.geometry; if (S.ovTex.image !== S.ovCan) { S.ovTex.dispose(); S.ovTex = new THREE.CanvasTexture(S.ovCan);
        S.ovTex.colorSpace = THREE.SRGBColorSpace; S.ov.material.map = S.ovTex; S.ov.material.needsUpdate = true; } }
      S.ovTex.needsUpdate = true; S.ovN = n; }, 30); }
  function rebuildAll() { CFG.sites.filter(s => s.id === S.site)[0].layers.forEach(l => buildLayer(l.key)); }
  function clearLayer(key) { const o = S.objs[key]; if (!o) return; o.forEach(x => { world.remove(x); x.geometry.dispose(); x.material.dispose(); }); delete S.objs[key]; }
  function circleTex(ring) {
    const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d");
    x.beginPath(); x.arc(32, 32, ring ? 29 : 28, 0, Math.PI * 2);
    if (ring) { x.fillStyle = "rgba(255,255,255,0.35)"; x.fill(); x.lineWidth = 4; x.strokeStyle = "#fff"; x.stroke(); }
    else { x.fillStyle = "#fff"; x.fill(); x.lineWidth = 6; x.strokeStyle = "rgba(0,0,0,0.85)"; x.stroke(); }
    const t = new THREE.CanvasTexture(c); return t; }
  function featLines(f, key) {  // daftar ring/garis koordinat [lon,lat]
    const g = f.geometry; if (!g) return [];
    if (g.type === "LineString") return [g.coordinates]; if (g.type === "MultiLineString") return g.coordinates;
    if (g.type === "Polygon") return g.coordinates; if (g.type === "MultiPolygon") return [].concat(...g.coordinates); return []; }
  function buildLayer(key) {
    clearLayer(key); const site = S.site;
    if (!S.layers[site][key]) { drawLabels(); return; }
    const file = TK.FILE[key]; if (!file) return;
    TK.load(site, file).then(d => { S.dat[site + "/" + key] = d;
      if (site !== S.site || !S.layers[site][key]) return;
      const sym = TK.SYM[site][key], filt = key === "kontur" ? TK.konFilter(site) : TK.FILTER[key], lift = LIFT[key] || 0.5, m = S.g.meta, step = Math.max(m.cx, m.cy);
      const feats = d.features.filter(f => !filt || filt(f)); const objs = [];
      if (OVK.indexOf(key) >= 0) drawOverlay();
      if (key === "kanopi") { S.objs[key] = objs; drawLabels(); return; }  // kanopi: lingkaran 4,1 m di tekstur overlay (drape DTM)
      if (key === "titik") {
        const pts = []; feats.forEach(f => { let c = f.geometry.type === "Point" ? f.geometry.coordinates : null;
          if (!c && f.geometry.type === "Polygon") { const r = f.geometry.coordinates[0]; let sx = 0, sy = 0; r.forEach(p => { sx += p[0]; sy += p[1]; }); c = [sx / r.length, sy / r.length]; }
          if (!c) return; const [x, y] = toLocal(c[1], c[0]); const h = hLocal(x, y); if (isFinite(h)) pts.push(x, y, h + lift); });
        const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
        const mat = new THREE.PointsMaterial({size: key === "kanopi" ? 8.2 : Math.max(1.2, sym.size * 0.8), sizeAttenuation: true,
          map: circleTex(key === "kanopi"), transparent: true, alphaTest: 0.2, depthWrite: key !== "kanopi",
          color: new THREE.Color(key === "kanopi" ? sym.color : sym.fill)});
        const P = new THREE.Points(geo, mat); P.renderOrder = 3; world.add(P); objs.push(P);
      } else {
        const pos = [], cols = []; const useCol = key === "celah" || key === "aliran";
        feats.forEach(f => {
          let c = new THREE.Color(sym.color);
          if (key === "celah" && sym.cat) c = new THREE.Color((CFG.celah[f.properties.kode_sebab] || [sym.color])[0]);
          featLines(f, key).forEach(line => {
            let prev = null;
            for (let i = 0; i < line.length; i++) {
              const [x, y] = toLocal(line[i][1], line[i][0]);
              if (prev) { const dx = x - prev[0], dy = y - prev[1], n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / step));
                let ph = hLocal(prev[0], prev[1]);
                for (let t = 1; t <= n; t++) { const qx = prev[0] + dx * t / n, qy = prev[1] + dy * t / n, qh = hLocal(qx, qy);
                  if (isFinite(ph) && isFinite(qh)) { pos.push(qx - dx / n, qy - dy / n, ph + lift, qx, qy, qh + lift); if (useCol) cols.push(c.r, c.g, c.b, c.r, c.g, c.b); }
                  ph = qh; } }
              prev = [x, y]; } }); });
        if (!pos.length) { S.objs[key] = objs; return; }
        let w = sym.weight || 1; if (key === "aliran" && sym.cat) w = sym.weight + 1.2; if (key === "kontur") w = Math.max(1, w);
        const mk = (ghost) => { const geo = new LineSegmentsGeometry(); geo.setPositions(pos); if (useCol) geo.setColors(cols);
          const mat = new LineMaterial({color: useCol ? 0xffffff : new THREE.Color(sym.color), linewidth: Math.max(1, w), vertexColors: useCol,
            transparent: ghost || sym.opacity < 1, opacity: ghost ? 0.28 : sym.opacity, depthTest: !ghost, depthWrite: !ghost});
          mat.resolution.set(cv.clientWidth, cv.clientHeight); const L2 = new LineSegments2(geo, mat); L2.renderOrder = ghost ? 1 : 2; return L2; };
        const a = mk(false); world.add(a); objs.push(a);
        if (S.ghost && key !== "kontur") { const b = mk(true); world.add(b); objs.push(b); }
      }
      S.objs[key] = objs; drawLabels();
    }).catch(e => console.warn("3D layer", key, e));
  }

  // ---------------------------------------------------------------- label HTML (blok + Z)
  let labReq = 0; const v3 = new THREE.Vector3();
  function drawLabels() { if (labReq) return; labReq = requestAnimationFrame(() => { labReq = 0; doLabels(); }); }
  function doLabels() {
    labs.innerHTML = ""; if (!S.g || !root.classList.contains("show")) return;
    const W = cv.clientWidth, H = cv.clientHeight, out = [];
    function proj(x, y, h) { v3.set(x, y, h * S.exag).project(cam); if (v3.z > 1 || v3.z < -1) return null;
      const sx = (v3.x + 1) / 2 * W, sy = (1 - v3.y) / 2 * H; if (sx < -50 || sy < -20 || sx > W + 50 || sy > H + 20) return null; return [sx, sy]; }
    const site = S.site, sc = CFG.sites.filter(s => s.id === site)[0];
    const dist = cam.isPerspectiveCamera ? cam.position.distanceTo(ctlP.target) : (S.w / cam.zoom);
    const coll = new TK.LE.Coll(48);
    function put(sx, sy, w, h, html, style) { const bb = TK.LE.box(sx, sy, w, h, 0); if (coll.hit(bb)) return false; coll.add(bb);
      out.push('<div style="left:' + sx + 'px;top:' + sy + 'px;text-align:center;line-height:1.15;' + style + '">' + html + '</div>'); return true; }
    const ob = TK.LBL[site] && TK.LBL[site].blok;
    if (S.labB && S.layers[site].blok && ob && TK.lblOn(site, "blok") && TK.VL[site].blok.data) {
      const css = TK.lblCss(ob, ob.color), f = TK.LE.font(ob, 1);
      TK.VL[site].blok.data.features.forEach(ft => { const p = ft.properties; if (p._lx === undefined) return;
        const [x, y] = toLocal(p._ly, p._lx), h = hLocal(x, y); if (!isFinite(h)) return; const s = proj(x, y, h + 3); if (!s) return;
        const lines = TK.lblLines(ob, p); if (!lines.length) return;
        const w = Math.max(...lines.map(t => TK.LE.tw(f, t))) + 8, hh = ob.size * 1.2 * lines.length + 4;
        put(s[0], s[1], w, hh, lines.map(TK.esc).join("<br>"), css); }); }
    if (S.labZ && dist < 2500) sc.layers.forEach(l => {
      const v = TK.VL[site][l.key]; if (!l.labFile || !v.lab || !S.layers[site][l.key]) return;
      const lk = site + "/" + l.labFile; if (!S.labData[lk]) { if (!S.labBusy[lk]) { S.labBusy[lk] = 1; TK.load(site, l.labFile).then(d => { S.labData[lk] = d; drawLabels(); }); } return; }
      const o = TK.LBL[site][l.key], col = TK.zColor(site, l.key, o), css = TK.lblCss(o, col), f = TK.LE.font(o, 1); let n = 0;
      for (const ft of S.labData[lk].features) { if (n > 350) break; const p = ft.properties; if (l.labFilter && p.j !== l.labFilter) continue;
        if (l.key === "kontur") { const K = TK.KON[site], q = p.z / K.iv; if (Math.abs(q - Math.round(q)) > 1e-6) continue;
          if (!TK.konMajor(site, p.z) && dist > 900) continue; }
        const c = ft.geometry.coordinates, [x, y] = toLocal(c[1], c[0]), h = hLocal(x, y); if (!isFinite(h)) continue;
        const s = proj(x, y, h + 1); if (!s) continue; const t = TK.ztext(o, p.z);
        if (put(s[0], s[1], TK.LE.tw(f, t) + 6, o.size * 1.2 + 4, TK.esc(t), css)) n++; } });
    // hasil ukur
    TKX.meas.forEach(mm => { const pts = mm.pts.map(p => toLocal(p[0], p[1])); let x = 0, y = 0;
      if (mm.type === "area") { pts.forEach(p => { x += p[0]; y += p[1]; }); x /= pts.length; y /= pts.length; } else { [x, y] = pts[pts.length - 1]; }
      const h = hLocal(x, y); if (!isFinite(h)) return; const s = proj(x, y, h + 4); if (!s) return;
      const r = TKX.measureCalc(mm.type, mm.pts);
      const t = mm.type === "point" ? "Z " + (mm.d3 && isFinite(mm.d3.z) ? fmt(mm.d3.z, 2) : "-") : mm.type === "line" ? (r.length >= 1000 ? fmt(r.length / 1000, 3) + " km" : fmt(r.length, 1) + " m") : (r.area !== undefined ? fmt(r.area / 1e4, 4) + " ha" : "");
      out.push('<div style="left:' + s[0] + 'px;top:' + s[1] + 'px;background:rgba(0,0,0,.78);color:#fff;padding:3px 6px;border-radius:4px">#' + mm.id + " " + t + '</div>'); });
    labs.innerHTML = out.join("");
  }

  // ---------------------------------------------------------------- kamera
  function fit(focus) {
    if (!S.g) return; const R = Math.max(S.w, S.h);
    let tx = 0, ty = 0, rad = R * 0.62;
    if (focus) { tx = focus.x; ty = focus.y; rad = focus.r; }
    const th = hLocal(tx, ty); const tz = (isFinite(th) ? th : S.zr / 2) * S.exag;
    ctlP.target.set(tx, ty, tz); persp.position.set(tx - rad * 0.35, ty - rad * 0.95, tz + rad * 0.75); persp.near = Math.max(0.5, rad / 2000); persp.far = R * 20; persp.updateProjectionMatrix(); ctlP.update();
    const W = cv.clientWidth || 1, H = cv.clientHeight || 1, a = W / H, half = rad * 0.9;
    ortho.left = -half * a; ortho.right = half * a; ortho.top = half; ortho.bottom = -half; ortho.zoom = 1;
    ortho.position.set(tx, ty, S.zr * S.exag + 5000); ctlO.target.set(tx, ty, 0); ortho.updateProjectionMatrix(); ctlO.update();
    drawLabels();
  }
  function setView(v) {
    view = v; B.v3d.classList.toggle("on", v === "3d"); B.vtop.classList.toggle("on", v === "top");
    if (!S.g) { cam = v === "top" ? ortho : persp; ctlP.enabled = v === "3d"; ctlO.enabled = v === "top"; return; }
    if (v === "top") { const t = ctlP.target; ortho.position.set(t.x, t.y, S.zr * S.exag + 5000); ctlO.target.set(t.x, t.y, 0);
      const d = persp.position.distanceTo(t); const half = d * Math.tan(persp.fov * Math.PI / 360); const a = cv.clientWidth / cv.clientHeight;
      ortho.left = -half * a; ortho.right = half * a; ortho.top = half; ortho.bottom = -half; ortho.zoom = 1; ortho.updateProjectionMatrix(); ctlO.update();
      cam = ortho; ctlP.enabled = false; ctlO.enabled = true; }
    else { const t = ctlO.target; const half = (ortho.top - ortho.bottom) / 2 / ortho.zoom; const d = half / Math.tan(persp.fov * Math.PI / 360);
      const th = hLocal(t.x, t.y), tz = (isFinite(th) ? th : 0) * S.exag; ctlP.target.set(t.x, t.y, tz);
      persp.position.set(t.x, t.y - d * 0.6, tz + d * 0.8); ctlP.update(); cam = persp; ctlP.enabled = true; ctlO.enabled = false; }
    drawLabels();
  }
  ctlP.addEventListener("change", drawLabels); ctlO.addEventListener("change", drawLabels);

  // ---------------------------------------------------------------- raycast ke permukaan heightfield (cepat, tanpa BVH)
  const rc = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(ev) {
    if (!S.g) return null; const r = cv.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); rc.setFromCamera(ndc, cam);
    const o = rc.ray.origin.clone(), d = rc.ray.direction.clone(); o.z /= S.exag; d.z /= S.exag; const L0 = d.length(); d.normalize();
    // potong dengan kotak [zmin, zmax]
    const zt = S.zr + 1; let t0 = 0; if (o.z > zt) { if (d.z >= 0) return null; t0 = (o.z - zt) / -d.z; }
    const stp = Math.min(S.g.meta.cx, S.g.meta.cy) * 0.5; let prev = null;
    for (let t = t0, k = 0; k < 40000; t += stp, k++) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; if (z < -5) break;
      const h = hLocal(x, y);
      if (isFinite(h) && z <= h) { let a = prev !== null ? prev : t - stp, b = t;
        for (let i = 0; i < 20; i++) { const mdl = (a + b) / 2, hx = hLocal(o.x + d.x * mdl, o.y + d.y * mdl); if (o.z + d.z * mdl > hx || !isFinite(hx)) a = mdl; else b = mdl; }
        const tt = (a + b) / 2, px = o.x + d.x * tt, py = o.y + d.y * tt; return {x: px, y: py, h: hLocal(px, py)}; }
      prev = t; }
    return null; }
  function llOf(p) { const g = TKX.utmInv(p.x + S.E0, p.y + S.N0, 50); return [g.lat, g.lon]; }
  // snapping 3D: toleransi piksel -> meter di kedalaman titik; layer = yang tampil di 3D
  function snapLL(p) { const ll = llOf(p); if (!TKX.snap || !TKX.snapOpt.on) { snapNote = ""; return ll; }
    let m; if (cam.isPerspectiveCamera) { tmp.set(p.x, p.y, p.h * S.exag); m = 2 * cam.position.distanceTo(tmp) * Math.tan(cam.fov * Math.PI / 360) / Math.max(1, cv.clientHeight); }
    else m = (cam.top - cam.bottom) / cam.zoom / Math.max(1, cv.clientHeight);
    const lys = []; Object.keys(S.layers[S.site] || {}).forEach(k => { const d = S.dat[S.site + "/" + k];
      if (S.layers[S.site][k] && d) lys.push({site: S.site, key: k, data: d, tag: k === "kontur" ? "3d" + TK.KON[S.site].iv : "3d"}); });
    const r = TKX.snap(ll, TKX.snapOpt.tol * m, lys); snapNote = r ? (r.kind === "vertex" ? "snap: vertex " : "snap: tepi ") + r.key : ""; return r ? r.ll : ll; }
  let snapNote = "";
  cv.addEventListener("pointermove", (e) => { const p = pick(e);
    if (p) { st.innerHTML = "<span>" + S.site + "</span><span>E " + fmt(p.x + S.E0, 2) + "</span><span>N " + fmt(p.y + S.N0, 2) + "</span><span>Z " + fmt(p.h + S.g.meta.zmin, 2) + " m</span><span>" + (view === "3d" ? "3D" : "Top (2D)") + " · exag " + S.exag.toFixed(1) + "×</span>";
      if (M.mode) { const sl = snapLL(p); if (snapNote) st.innerHTML += "<span class='tk3-snap'>" + snapNote + "</span>"; if (M.mode !== "point" && M.pts.length) liveMeas(sl); } } });

  // ---------------------------------------------------------------- alat ukur 3D (hasil dibagi dengan peta 2D lewat TKX.meas)
  const M = {mode: null, pts: []}; let liveObj = null, downAt = null;
  mp.innerHTML = '<div class="tkc-h"><b>Ukur di 3D / Top</b><button type="button" class="tkc-x">×</button></div>' +
    '<div class="tkm-modes"><button type="button" data-m="line">Jarak</button><button type="button" data-m="area">Luas</button><button type="button" data-m="point">Titik</button></div>' +
    '<div class="tkm-help">Klik di permukaan; klik ganda / Selesai untuk mengakhiri. Hasil juga tampil di peta 2D.</div><div class="tkm-live"></div>' +
    '<div class="tkm-act"><button type="button" class="m-fin">Selesai</button><button type="button" class="m-undo">Hapus titik</button><button type="button" class="m-clr">Hapus semua hasil</button></div><div class="tkm-list"></div>';
  if (TKX.snapUI) { const sh = el("div"); mp.querySelector(".tkm-help").before(sh); TKX.snapUI(sh, null); }
  mp.querySelector(".tkc-x").onclick = () => toggleMeas(false);
  if (TKX.draggable) TKX.draggable(mp, mp.querySelector(".tkc-h"));
  mp.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { M.mode = M.mode === b.dataset.m ? null : b.dataset.m; M.pts = []; measUI(); liveMeas(); });
  mp.querySelector(".m-fin").onclick = () => finishMeas(); mp.querySelector(".m-undo").onclick = () => { M.pts.pop(); liveMeas(); };
  mp.querySelector(".m-clr").onclick = () => TKX.clearMeas();
  function toggleMeas(on) { on = on === undefined ? !mp.classList.contains("show") : on; mp.classList.toggle("show", on); B.meas.classList.toggle("on", on);
    if (on && !M.mode) M.mode = "line"; if (!on) { M.mode = null; M.pts = []; liveMeas(); } measUI(); }
  function measUI() { mp.querySelectorAll("[data-m]").forEach(b => b.classList.toggle("on", b.dataset.m === M.mode)); cv.style.cursor = M.mode ? "crosshair" : "";
    const ls = mp.querySelector(".tkm-list"); ls.innerHTML = "";
    TKX.meas.slice().reverse().forEach(mm => { const it = el("div", "tkm-it", '<div class="tkm-ih"><span class="tkm-n">#' + mm.id + '</span><button type="button" class="tkm-d">×</button></div>' + TKX.describe(mm.type, mm.pts, mm.d3));
      it.querySelector(".tkm-d").onclick = () => TKX.delMeas(mm.id); ls.appendChild(it); }); }
  cv.addEventListener("pointerdown", (e) => { downAt = [e.clientX, e.clientY, performance.now()]; });
  cv.addEventListener("pointerup", (e) => {
    if (!M.mode || !downAt) return; const moved = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5; downAt = null; if (moved || e.button !== 0) return;
    const p = pick(e); if (!p) return; const ll = snapLL(p);
    if (M.mode === "point") { TKX.addMeas("point", [ll]); return; }
    M.pts.push(ll); liveMeas(); });
  cv.addEventListener("dblclick", () => { if (M.mode && M.mode !== "point") { M.pts.pop(); finishMeas(); } });
  function finishMeas() { if (M.mode === "line" && M.pts.length >= 2) TKX.addMeas("line", M.pts.slice()); else if (M.mode === "area" && M.pts.length >= 3) TKX.addMeas("area", M.pts.slice());
    M.pts = []; liveMeas(); }
  function lineObj(pts, color, closed, live) {
    const pos = []; const P = pts.map(p => { const [x, y] = toLocal(p[0], p[1]); const h = hLocal(x, y); return [x, y, (isFinite(h) ? h : 0) + 1.2]; });
    const seq = closed && P.length > 2 ? P.concat([P[0]]) : P;
    for (let i = 1; i < seq.length; i++) { const a = seq[i - 1], b = seq[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / S.g.meta.cx));
      let pa = a; for (let t = 1; t <= n; t++) { const x = a[0] + (b[0] - a[0]) * t / n, y = a[1] + (b[1] - a[1]) * t / n, h = hLocal(x, y); const pb = [x, y, (isFinite(h) ? h : pa[2] - 1.2) + 1.2];
        pos.push(pa[0], pa[1], pa[2], pb[0], pb[1], pb[2]); pa = pb; } }
    const g = new THREE.Group();
    if (pos.length) { const geo = new LineSegmentsGeometry(); geo.setPositions(pos);
      const mat = new LineMaterial({color: new THREE.Color(color), linewidth: 3, depthTest: false, transparent: true, opacity: live ? 0.8 : 1});
      mat.resolution.set(cv.clientWidth, cv.clientHeight); const l = new LineSegments2(geo, mat); l.renderOrder = 10; g.add(l); }
    const vg = new THREE.BufferGeometry(); vg.setAttribute("position", new THREE.Float32BufferAttribute([].concat(...P), 3));
    const vm = new THREE.PointsMaterial({size: 9, sizeAttenuation: false, color: 0xffffff, depthTest: false, map: circleTex(false), transparent: true, alphaTest: 0.2});
    const pv = new THREE.Points(vg, vm); pv.renderOrder = 11; g.add(pv); return g; }
  function disposeG(g) { g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
  const MC = {line: "#ffd400", area: "#00e5ff", point: "#ff3d00"};
  function liveMeas(cur) {
    if (liveObj) { overlay.remove(liveObj); disposeG(liveObj); liveObj = null; }
    const lv = mp.querySelector(".tkm-live");
    const pts = M.pts.slice(); if (cur) pts.push(cur);
    if (M.mode && M.mode !== "point" && pts.length && S.g) { liveObj = lineObj(pts, MC[M.mode], M.mode === "area", true); overlay.add(liveObj); }
    lv.innerHTML = M.mode && M.mode !== "point" && pts.length >= 2 ? TKX.describe(M.mode, pts) : ""; }
  let measObjs = [];
  function drawMeas() {
    measObjs.forEach(o => { overlay.remove(o); disposeG(o); }); measObjs = [];
    if (S.g) TKX.meas.forEach(mm => { const o = lineObj(mm.pts, MC[mm.type], mm.type === "area", false); overlay.add(o); measObjs.push(o); });
    measUI(); drawLabels(); }
  TKX.onMeas(drawMeas);

  // ---------------------------------------------------------------- loop & ukuran
  function resize() { const W = root.clientWidth, H = root.clientHeight; renderer.setSize(W, H, false);
    persp.aspect = W / H; persp.updateProjectionMatrix();
    const half = (ortho.top - ortho.bottom) / 2; ortho.left = -half * W / H; ortho.right = half * W / H; ortho.updateProjectionMatrix();
    world.traverse(o => { if (o.material && o.material.isLineMaterial) o.material.resolution.set(W, H); });
    drawLabels(); }
  window.addEventListener("resize", () => { if (root.classList.contains("show")) resize(); });
  let running = false;
  function loop() { if (!running) return; requestAnimationFrame(loop); (view === "3d" ? ctlP : ctlO).update(); renderer.render(scene, cam); }
  window.addEventListener("keydown", (e) => { if (!root.classList.contains("show") || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase(); if (k === "t") setView("top"); else if (k === "p") setView("3d"); else if (k === "f") fit();
    else if (k === "escape") { if (M.pts.length) { M.pts = []; liveMeas(); } else hide(); } else if (k === "enter") finishMeas(); });

  // ---------------------------------------------------------------- buka / tutup (sinkron dengan peta 2D)
  function focusFromMap() {
    const c = map.getCenter(), u = TKX.utm(c.lat, c.lng, 50); const site = TKX.siteAt(u.E, u.N);
    const b = map.getBounds(), a = TKX.utm(b.getSouth(), b.getWest(), 50), d = TKX.utm(b.getNorth(), b.getEast(), 50);
    return {site, E: u.E, N: u.N, r: Math.max(80, Math.max(d.E - a.E, d.N - a.N) * 0.6)}; }
  function show() {
    root.classList.add("show"); document.documentElement.classList.add("tk3-open"); running = true; resize(); loop();
    const f = focusFromMap(); const site = f.site || S.site || CFG.dem[0].site;
    const focus = () => ({x: f.E - S.E0, y: f.N - S.N0, r: f.r});
    if (site !== S.site) loadSite(site, f.site ? null : null).then(() => { if (f.site) fit(focus()); });
    else { sideUI(); paint(); rebuildAll(); if (f.site) fit(focus()); }
    setView(view); }
  function hide() {
    if (S.g) { const t = view === "3d" ? ctlP.target : ctlO.target; const g = TKX.utmInv(t.x + S.E0, t.y + S.N0, 50);
      const d = view === "3d" ? persp.position.distanceTo(ctlP.target) : (ortho.top - ortho.bottom) / ortho.zoom;
      const mpp = Math.max(0.05, d / Math.max(400, cv.clientHeight)); const z = Math.log2(40075016.686 * Math.cos(g.lat * Math.PI / 180) / (256 * mpp));
      map.setView([g.lat, g.lon], Math.max(12, Math.min(20, Math.round(z))), {animate: false}); }
    root.classList.remove("show"); document.documentElement.classList.remove("tk3-open"); running = false; labs.innerHTML = "";
    if (TKX.on3dClose) TKX.on3dClose(); }
  setView("3d");
  return {show, hide, setView, fit, state: S, pick, renderer, scene, get camera() { return cam; }, controls: () => (view === "3d" ? ctlP : ctlO), loadSite};
}
