# Klasifikasi Penutup Lahan Kota Surabaya Menggunakan Sentinel-2 dan Random Forest di Google Earth Engine

| | |
|---|---|
| **Nama** | Nur Faatihah Ashar |
| **NIM** | V126421002 |
| **Mata Kuliah** | Pemrograman Spasial |
| **Lokasi Kajian** | Kota Surabaya, Jawa Timur |

## Tautan Penting

- **Script GEE:** (https://code.earthengine.google.com/9cf55855549b5b717b8e41c52e1ab591)
- **Salinan script:** [`script/klasifikasi_rf.js`](script/klasifikasi_rf.js)
---
# 🗺️ Klasifikasi LULC Kota Surabaya 2025

Klasifikasi penutup lahan Surabaya tahun 2025 menggunakan **Sentinel-2** dan **Random Forest** di **Google Earth Engine**.

## Ringkasan

| Item | Keterangan |
|------|------------|
| Citra | `COPERNICUS/S2_SR_HARMONIZED`, 2025-01-01 s.d. 2025-10-30 |
| Pra-proses | Cloud Score+ (`cs_cdf` ≥ 0,65), komposit median |
| Fitur | NDVI, NDREI, DBSI, MBI, BLFEI, MNDWI + elevasi, slope, aspect, landform |
| Model | Random Forest, grid search (pohon 100–500, variablesPerSplit 2–10) |
| Resolusi / CRS | 20 m / EPSG:32749 |

## Kelas

| ID | Kelas |
|----|-------|
| 1 | Vegetasi |
| 2 | Lahan Terbangun |
| 3 | Badan Air |
| 4 | Lahan Terbuka |

## Data

Asset GEE di `projects/pemograman-spasial2/assets/`:
`admin_surabaya` (AOI), `sampel_latih_surabaya`, `sampel_validasi_surabaya` (atribut `ID_Kelas`).

## Alur

1. Filter & masking awan, lalu komposit median
2. Hitung indeks spektral dan fitur topografi
3. Split sampel latih 70/30, grid search RF
4. Latih model final, klasifikasi, uji akurasi dengan data validasi independen (OA, Kappa, PA, UA, F1)
5. Feature importance, luas per kelas, ekspor

## Cara Menjalankan

1. Buka [GEE Code Editor](https://code.earthengine.google.com/)
2. Salin skrip `lulc_surabaya_2025.js`, ubah `PROJECT` jika memakai asset sendiri
3. Klik **Run**, lalu jalankan ekspor lewat tab **Tasks**

## Keluaran

Komposit Sentinel-2 (GeoTIFF), peta klasifikasi (GeoTIFF), tabel akurasi (CSV), tabel luas (CSV), dan model RF (asset).

## Hasil

- Overall Accuracy: –
- Kappa: –
- Parameter terbaik: –

<!-- ![Peta LULC](images/peta_lulc.png) -->
