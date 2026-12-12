# Peta web teras kontur — JB1 Hamparan Atas & LJ2 Afd-13 Hamparan Bawah

Peta statis (leafmap / Leaflet) untuk GitHub Pages. Aktifkan di Settings → Pages → *Deploy from a branch* →
`main` / `(root)`.

Layer (bisa dicentang on/off di kanan atas):

1. **Teras Kontur JB1**: lintasan teras utama (biru) & sisip (merah), titik tanam, buffer kanopi 4,1 m (poligon),
   aliran D8 (tebal = orde Strahler), buffer aliran 2 m (poligon).
2. **Teras Kontur LJ2**: isi sama.
3. **Elevasi DTM LiDAR** (tile XYZ z11–17, warna + hillshade).
4. **Kelas lereng (slope %)**: 0–14 % Non Terrace (kuning), 14–41 % Terrace (hijau), > 41 % Conservation Area (merah).

Titik tanam & buffer kanopi tampil mulai zoom 15 agar peta tetap ringan. Klik titik untuk info pokok;
arahkan kursor ke lintasan untuk kode, panjang dan beda tinggi.

Desain: beda tinggi per lintasan ≤ 1 m, jarak antar-teras & antar-pokok ≥ 8,2 m.
Dibangun ulang dengan `python scripts/build_webmap.py` di proyek teras_kontur.
