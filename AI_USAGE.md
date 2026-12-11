# AI Usage & Engineering Transparency

Dokumen ini menjelaskan bagaimana AI Coding Assistant dimanfaatkan selama pengembangan **Smart Customer Feedback & Incident Triage System**, termasuk bagian kode yang dihasilkan AI serta bug, konflik konfigurasi, dan perbaikan kualitas yang diidentifikasi serta diselesaikan secara iteratif.

---

## 1. AI Coding Assistant yang Digunakan

- **Assistant:** Google Antigravity (Gemini)
- **Peran dalam workflow:** Digunakan sebagai *pair programmer* untuk membantu perancangan struktur proyek, pembuatan boilerplate TypeScript/Express/Prisma/React/Docker, penyusunan skenario pengujian otomatis, serta penyusunan draft dokumentasi teknis. Validasi arsitektur, pengujian runtime di Docker, inspeksi antarmuka di browser, dan perbaikan bug tetap dikendalikan langsung oleh kandidat.

---

## 2. Contoh Prompt Utama Selama Development

Berikut ringkasan instruksi/prompt inti yang digunakan pada setiap tahap pengembangan:

1. **Perancangan Arsitektur & Skema Database**
   > *"Susun rencana implementasi dan struktur repository untuk sistem Customer Feedback & Incident Triage menggunakan Node.js, TypeScript, Express, Prisma, PostgreSQL, Zod, dan React. Pisahkan tabel insiden utama dan tabel status sinkronisasi per integrasi (Notion dan WhatsApp) agar retry bisa dilakukan secara independen tanpa duplikasi."*
   - **Output:** Struktur monorepo (`backend/`, `frontend/`, `tests/`), skema Prisma (`incidents` dengan `message_id` unique & `raw_payload` JSONB, serta `integration_syncs` per provider), konfigurasi Docker Compose, dan template `.env.example`.

2. **Implementasi Webhook, AI Triage Pipeline, dan Retry Policy**
   > *"Implementasikan endpoint `POST /api/webhooks/incoming-message` dengan validasi Zod dan idempotency berbasis `message_id`. Simpan payload mentah ke database sebelum memanggil AI Triage. Buat defensive JSON parser agar sistem tidak crash jika output LLM rusak atau di luar enum, sertakan fallback keyword mock bila API key tidak tersedia, serta retry exponential backoff dengan timeout untuk kegagalan HTTP 429, 500, dan timeout pada Notion & WhatsApp."*
   - **Output:** Validator Zod, `aiTriage.ts` (LLM + defensive parser + keyword mock), utility `retry.ts`, adapter integrasi dengan mode simulasi kegagalan (`429`/`500`/`timeout`), serta REST API pendukung dashboard.

3. **Pembangunan & Penyempurnaan Operational Dashboard (React)**
   > *"Bangun dashboard monitoring operasional React yang menampilkan metrics overview, distribusi kategori, tabel insiden dengan filter urgensi, override kategori manual, tombol retry sinkronisasi yang gagal, serta modal simulator webhook. Hindari tampilan template generik; gunakan desain operational console yang ringkas, monokrom, dengan aksen warna terbatas pada sinyal urgensi dan status sinkronisasi."*
   - **Output:** Komponen `MetricsOverview`, `IncidentTable`, `WebhookSimulatorModal`, API client, serta stylesheet operational console minimalis dengan tipografi monospace untuk ID, timestamp, dan metrik.

4. **Pengujian Otomatis (Jest & Supertest)**
   > *"Buat automated test suite di folder root `/tests` yang mencakup validasi payload webhook (sukses, gagal 400, duplikat idempotent, malformed JSON), defensive parsing output AI Triage, serta perilaku retry dan fallback saat API eksternal mengalami 429, 500, atau timeout."*
   - **Output:** 4 test suite (`18` test case) di `/tests` yang berjalan cepat dan deterministik tanpa bergantung pada layanan eksternal.

5. **Code Review Laravel & Dokumentasi Teknis**
   > *"Lakukan analisis code review dan regression check pada `OrderStatusController.php` terkait risiko synchronous blocking saat AI Triage down/lambat, potensi konflik pengiriman WhatsApp ganda, dan checklist validasi pre-release, lalu susun `REVIEW_NOTES.md` dan `README.md`."*
   - **Output:** Analisis teknis mendalam di `REVIEW_NOTES.md` serta panduan setup, arsitektur, dan contoh penggunaan API di `README.md`.

---

## 3. Bagian Kode dan Logika yang Dihasilkan AI

- **Infrastruktur & Skema Data:** `backend/prisma/schema.prisma`, `docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`, dan `frontend/nginx.conf`.
- **Backend API & Orchestration:** Skema validasi (`backend/src/validators/webhook.ts`), pipeline AI triage & defensive parser (`backend/src/services/aiTriage.ts`), retry/timeout wrapper (`backend/src/utils/retry.ts`), adapter Notion/WhatsApp (`backend/src/services/integrations.ts`), serta Express routes (`webhookRoutes`, `incidentRoutes`, `metricsRoutes`).
- **Frontend Dashboard:** API client (`frontend/src/api/client.ts`), komponen UI (`MetricsOverview`, `IncidentTable`, `WebhookSimulatorModal`), dan styling (`frontend/src/index.css`).
- **Automated Tests:** Seluruh file pengujian pada direktori `/tests`.

---

## 4. Bug & Kekurangan Output AI yang Ditemukan lalu Diperbaiki

Selama proses kompilasi, pengujian, dan inspeksi langsung di browser/Docker, ditemukan beberapa kendala pada kode awal hasil AI yang kemudian diperbaiki:

1. **Konfigurasi Jest TypeScript membutuhkan `ts-node` yang tidak tersedia**
   - *Temuan:* File awal `tests/jest.config.ts` gagal dieksekusi oleh Jest karena memerlukan package `ts-node`.
   - *Perbaikan:* Mengubah konfigurasi menjadi `tests/jest.config.cjs` (CommonJS standar) agar test dapat dijalankan tanpa dependency tambahan, sekaligus menyertakan `package-lock.json` agar `npm ci` di Docker berjalan deterministik.

2. **Error TypeScript pada `import.meta.env` di Frontend**
   - *Temuan:* Proses `tsc && vite build` gagal dengan error `TS2339: Property 'env' does not exist on type 'ImportMeta'` karena deklarasi tipe klien Vite belum dibuat.
   - *Perbaikan:* Menambahkan `frontend/src/vite-env.d.ts` (`/// <reference types="vite/client" />`) hingga build production lulus tanpa error.

3. **Kualitas Visual Awal Dashboard Terlalu Generik dan Padat**
   - *Temuan:* Desain awal yang dihasilkan AI menampilkan kartu membulat dengan banyak badge pastel serta duplikasi kontrol (badge kategori sekaligus dropdown di bawahnya) yang mengurangi keterbacaan operasional.
   - *Perbaikan:* Setelah inspeksi langsung di `http://localhost:3000`, antarmuka dirancang ulang menjadi *operational console* minimalis (palet monokrom dengan hairline border `1px`, unified metrics strip, kontrol kategori inline tunggal, dan font monospace untuk metadata teknis).

4. **Konflik Resolusi Modul `mime@1` vs `mime@2` pada Test Supertest**
   - *Temuan:* Pengaturan awal `moduleDirectories: ['node_modules', '<rootDir>/backend/node_modules']` di `tests/jest.config.cjs` menyebabkan `superagent` (yang membutuhkan `mime@2`) keliru me-resolve `mime@1` milik Express 4 di `backend/node_modules`, memicu `TypeError: mime.getType is not a function`.
   - *Perbaikan:* Menghapus override `moduleDirectories` agar resolusi modul Node berjalan sesuai scope folder masing-masing. Setelah diperbaiki, seluruh 4 test suite (`18` test) lulus.

5. **Peringatan Deprecation `moduleResolution: "Node"` pada TypeScript 6.0+**
   - *Temuan:* Language server TypeScript 6.0 melaporkan bahwa `moduleResolution: "Node"` (`node10`) sudah deprecated dan akan dihapus di TypeScript 7.0. Ketika dimigrasi ke `NodeNext`, `ts-jest` juga memunculkan peringatan `TS151002` terkait `isolatedModules`.
   - *Perbaikan:* Memperbarui `backend/tsconfig.json` dan `tests/tsconfig.json` ke `"module": "NodeNext"`, `"moduleResolution": "NodeNext"`, dan `"isolatedModules": true` sehingga kompilasi `tsc` maupun `npm test` berjalan bersih tanpa error maupun warning.
