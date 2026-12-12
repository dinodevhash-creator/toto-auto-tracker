# Toto Auto Tracker — Dasbor Analisis Statistik, Jam & Shio Harian (4 Pasaran)

Sistem pembaruan hasil otomatis dan dasbor analisis statistik/frekuensi + kalender **Shio Hari**, **Shio Jam (*Shichen*)**, **Trio Harmoni (*San He*)**, **Enam Harmoni (*Liu He*)**, serta opsi filter **Shio Ciong Hari** untuk 4 pasaran:

- **Toto Macau 4D** (6 putaran/hari: `00:01, 13:00, 16:00, 19:00, 22:00, 23:00 WIB` / `02:01, 15:00, 18:00, 21:00, 00:00, 01:00 WIT`)
- **Toto 5D / Macau 5D** (2 putaran/hari: `15:15, 21:15 WIB` / `17:15, 23:15 WIT`)
- **King Kong 4D** (2 putaran/hari: `17:00, 23:30 WIB` / `19:00, 01:30 WIT`) — sumber resmi `https://www.kingkongpools.com/results`
- **HongKong Lotto 4D** (1 putaran/hari: `23:00 WIB` / `01:00 WIT`) — sumber resmi `https://hongkonglotto.com/past_draw`

## Cara Kerja Otomatis 24 Jam

1. **GitHub Actions** (`.github/workflows/update-toto.yml`) otomatis menjalankan `node scripts/fetch_results.mjs` sekitar **15–20 menit setelah setiap jam keluar**.
2. Skrip membaca halaman publik resmi (tanpa login & tanpa melewati CAPTCHA), memvalidasi jumlah digit (`4D`/`5D`), tanggal, serta anti-duplikat, lalu menyimpannya ke `data/results.json`.
3. Halaman `index.html` otomatis diterbitkan ke **GitHub Pages** dan memuat `data/results.json` terbaru setiap kali dibuka, plus tetap memiliki cadangan **Input Cepat 1-Klik (`localStorage`)** dan **Export/Import JSON** di HP Anda.

## Menjalankan Manual Secara Lokal

```bash
node scripts/fetch_results.mjs
```

> **Catatan Statistik:** Setiap undian bersifat acak dan independen secara matematis. Dasbor ini adalah alat bantu analisis statistik dan kalender Shio, bukan jaminan ketepatan hasil undian berikutnya.
