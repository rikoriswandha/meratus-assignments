# Meratus Logistics

Aplikasi logistik minimal untuk membuat dan melacak pesanan pengiriman. Dilengkapi REST API dan UI kecil yang di-render di server. Pengguna dapat membuat pesanan, melihat dan menyaring daftar pesanan, melacak berdasarkan nomor resi, memperbarui status, serta membatalkan pesanan yang masih pending.

## Teknologi

- **Runtime:** Node.js 20+ dengan TypeScript ESM
- **Framework:** Express 4
- **Database:** PostgreSQL 16 (menggunakan `pg`)
- **Migrasi:** SQL dijalankan sendiri saat aplikasi mulai
- **Template:** edge.js
- **Validasi:** Zod
- **Testing:** Vitest + Supertest
- **Dokumentasi API:** Swagger UI dari spesifikasi OpenAPI inline

## Fitur

- `POST /api/orders` — buat pesanan baru dengan nomor resi otomatis `TRK-YYYY-XXXXXXXX`; status awal **Pending**.
- `GET /api/orders` — daftar semua pesanan, terbaru di atas, dengan filter opsional:
  - `status`
  - `sender` (pencarian substring, tidak case-sensitive)
  - `recipient` / `receipent` (alias, tidak case-sensitive)
- `GET /api/orders/track/:trackingNumber` — cari pesanan berdasarkan nomor resi.
- `PATCH /api/orders/:id/status` — ubah status menjadi **Pending**, **In Transit**, atau **Delivered**.
- `PATCH /api/orders/:id/cancel` — batalkan pesanan (hanya yang statusnya **Pending**).
- `GET /` — antarmuka HTML yang di-render dengan edge.js.
- `GET /api-docs` — Swagger UI interaktif.
- `GET /openapi.json` — spesifikasi OpenAPI mentah.
- `GET /health` — health check.

## Cara Menjalankan

1. Instal dependensi:

   ```bash
   npm install
   ```

2. Jalankan PostgreSQL:

   ```bash
   docker compose up -d
   ```

   PostgreSQL tersedia di `localhost:5433` dengan database, user, dan password bernama `logistics`.

3. Salin file environment dan sesuaikan jika perlu:

   ```bash
   cp .env.example .env
   ```

4. Jalankan mode pengembangan:

   ```bash
   npm run dev
   ```

   Server berjalan di `http://localhost:3000` (atau `$PORT` jika diatur).

## Build dan Produksi

```bash
npm run build   # kompilasi TypeScript dan menyalin views/ ke dist/
npm start       # menjalankan dist/src/server.js
```

Folder `views` disalin ke `dist/views` supaya mount edge.js dengan pola `new URL('../views', import.meta.url)` tetap berfungsi di produksi.

## Testing

Test membutuhkan PostgreSQL yang berjalan. Secara default menggunakan `DATABASE_URL` yang sama kecuali jika `TEST_DATABASE_URL` diatur.

```bash
# pastikan database sudah berjalan
npm test
```
## Environment Variables

| Variabel       | Default                                                    | Keterangan                          |
| -------------- | ---------------------------------------------------------- | ----------------------------------- |
| `PORT`         | `3000`                                                     | Port server HTTP                    |
| `DATABASE_URL` | `postgres://logistics:logistics@localhost:5433/logistics`    | DSN PostgreSQL                      |
| `NODE_ENV`     | —                                                          | Atur ke `production` untuk mengaktifkan caching template edge.js |

## Struktur Proyek

```
.
├── compose.yml              # Kontainer PostgreSQL
├── .env.example             # Template environment
├── package.json
├── scripts/copy-assets.mjs  # Menyalin views ke dist/ setelah build
├── src/
│   ├── app.ts               # Setup Express + rute
│   ├── database.ts          # Pool pg + migrasi
│   ├── errors.ts            # Helper AppError
│   ├── openapi.ts           # Spesifikasi OpenAPI
│   ├── orders.ts            # Order store + generator nomor resi
│   ├── server.ts            # Entry point
│   └── view.ts              # Renderer edge.js
├── tests/
│   └── orders-api.test.ts   # Tes API
└── views/
    └── index.edge           # UI yang di-render di server
```

## Siklus Status

- Setiap pesanan baru memiliki status **Pending**.
- Status yang diperbolehkan untuk update: `Pending`, `In Transit`, `Delivered`. Pesanan yang sudah dicancel tidak bisa diupdate lagi.
- Hanya pesanan dengan status **Pending** yang bisa dibatalkan.
