# Peta web teras kontur — JB1 Hamparan Atas & LJ2 Afd-13 Hamparan Bawah (revisi 0.1)

Peta statis (leafmap / Leaflet) untuk GitHub Pages, tayang dari branch `gh-pages`:
https://pckor.github.io/teras-kontur-webmap/

**Panel Layer (kanan atas)** — tombol `–` / `▲` di judul untuk menyembunyikan / menampilkan panel.
Isinya dikelompokkan; tiap grup punya kotak centang untuk menyalakan/mematikan semua isinya sekaligus.

* **Basemap** (pilih satu): Basemap : Esri (citra satelit, default), Google, Google Hybrid, OpenStreetMap, OpenTopoMap.
* **Vektor — JB1** dan **Vektor — LJ2**: lintasan teras utama, lintasan teras sisip, sambungan celah,
  celah tak tersambung (default mati, garis putus berwarna menurut sebab), batas bukit teras (pokok terluar + 4 m),
  titik tanam & buffer kanopi 4,1 m (tampil mulai zoom 17), aliran D8 / Strahler, buffer aliran 2 m.
* **Raster**: Elevasi DTM LiDAR (warna + hillshade) dan Kelas lereng (0–14 % Non Terrace, 14–41 % Terrace,
  > 41 % Conservation Area), masing-masing dengan penggeser transparansi.

**Legenda (kanan bawah)** — simbologi semua layer, juga bisa disembunyikan / ditampilkan.

Data vektor dimuat saat layer pertama kali dicentang (label "memuat…" di judul panel).
Arahkan kursor ke lintasan / celah untuk info. Klik titik tanam atau batas bukit untuk popup.

Desain: beda tinggi per lintasan ≤ 1 m, jarak antar-teras & antar-pokok ≥ 8,2 m, buffer aliran 2 m dihindari.
Dibangun ulang dengan `python scripts/build_webmap.py` di proyek teras_kontur.
