# AI Usage & Engineering Transparency Log

Dokumen ini mencatat secara jujur bagaimana AI Coding Assistant digunakan selama pengerjaan **Smart Customer Feedback & Incident Triage System**, termasuk kesalahan atau kekurangan output AI yang ditemukan dan diperbaiki secara manual/iteratif.

---

## 1. AI Coding Assistant yang Digunakan

- **Assistant:** Google Antigravity (model Gemini)
- **Peran dalam workflow:** Pair programmer untuk menyusun arsitektur awal, men-generate boilerplate TypeScript/Express/Prisma/React/Docker, membantu menulis automated test, dan menyusun draft dokumentasi. Keputusan desain, review kode, pengujian runtime, serta perbaikan bug dilakukan secara iteratif bersama kandidat.

---

## 2. Contoh Prompt Utama Selama Development

Berikut beberapa prompt kunci yang digunakan selama pengerjaan bertahap:

1. **Perencanaan & Breakdown Penilaian**
   > *"baca task md ini. bantu gw untuk menyusun untuk penilaian fullstack developer coba bantu susun apa aja yang harus dilakukan baiknya"*
   - **Hasil:** Menyusun roadmap 6 fase (struktur monorepo, skema DB terpisah antara `incidents` dan `integration_syncs`, strategi defensive parsing, simulasi failure, testing di `/tests`, dan poin analisis Laravel).

2. **Setup Fondasi & Git History Terstruktur**
   > *"oke coba mulai dari fase 1"*  
   > *"tunggu dulu buat git nya juga kan. commit aja langsung terstruktur ya"*
   - **Hasil:** Inisialisasi repository Git dengan commit konvensional per fase, `.gitignore` (termasuk mengecualikan `.env` dan file kerja internal), `.env.example`, `docker-compose.yml`, serta skema Prisma.

3. **Implementasi Backend & AI Orchestration**
   > *"lanjut fase 2"*
   - **Hasil:** Membangun webhook receiver dengan validasi Zod, idempotency berbasis `message_id`, penyimpanan raw payload sebelum AI call, AI triage pipeline dengan defensive parser + keyword mock fallback, serta retry exponential backoff untuk Notion & WhatsApp.

4. **Verifikasi Runtime & Review Desain Frontend**
   > *"kaya nya bisa deh terus gw juga udah jalanin docker bisa cek langsung"*  
   > *"react nya jangan ai slop"*
   - **Hasil:** Memverifikasi build TypeScript, menjalankan seluruh stack via Docker Compose, lalu merombak desain dashboard React dari tampilan kartu pastel generik menjadi operational console monokrom yang ringkas dan fokus pada sinyal urgensi/status.

5. **Automated Testing & Dokumentasi Akhir**
   > *"fase 4 lanjut jangan lupa ya commitnya"*  
   > *"lanjut fase terakhir"*
   - **Hasil:** Menulis 4 suite automated test di `/tests` (18 test case hijau), menyusun `REVIEW_NOTES.md`, `AI_USAGE.md`, dan `README.md`.

---

## 3. Bagian Kode / Logika yang Dihasilkan dengan Bantuan AI

- **Database & Infra:** `backend/prisma/schema.prisma`, `docker-compose.yml`, `backend/Dockerfile`, `frontend/Dockerfile`, dan `frontend/nginx.conf`.
- **Backend API & Orchestration:** Validator Zod (`backend/src/validators/webhook.ts`), AI triage defensive parser & keyword mock (`backend/src/services/aiTriage.ts`), retry/timeout utility (`backend/src/utils/retry.ts`), adapter integrasi Notion/WhatsApp dengan mode simulasi (`backend/src/services/integrations.ts`), serta Express routes (`webhookRoutes`, `incidentRoutes`, `metricsRoutes`).
- **Frontend Dashboard:** API client (`frontend/src/api/client.ts`), komponen `MetricsOverview`, `IncidentTable`, `WebhookSimulatorModal`, dan stylesheet operational console (`frontend/src/index.css`).
- **Automated Testing:** Test suite Jest + Supertest di folder root `/tests`.

---

## 4. Bug & Kekurangan Hasil AI yang Ditemukan lalu Diperbaiki

Beberapa masalah nyata ditemukan saat menjalankan verifikasi lokal, Docker, dan inspeksi visual di browser:

1. **Konfigurasi Jest TypeScript membutuhkan `ts-node` yang belum terinstall**
   - *Masalah:* AI awalnya membuat `tests/jest.config.ts`. Saat `npm test` dijalankan, Jest gagal dengan error `Jest: 'ts-node' is required for the TypeScript configuration files`.
   - *Perbaikan:* Mengubah konfigurasi ke `tests/jest.config.cjs` (CommonJS biasa) sehingga test berjalan tanpa dependency `ts-node`, sekaligus men-commit `package-lock.json` agar perintah `npm ci` di dalam `Dockerfile` berjalan deterministik.

2. **Error TypeScript pada `import.meta.env` di Frontend**
   - *Masalah:* Saat menjalankan `tsc && vite build` di `frontend/`, muncul error `TS2339: Property 'env' does not exist on type 'ImportMeta'` karena file deklarasi tipe Vite belum disertakan saat scaffold awal.
   - *Perbaikan:* Menambahkan `frontend/src/vite-env.d.ts` (`/// <reference types="vite/client" />`) dan memverifikasi ulang build Vite hingga 0 error.

3. **Tampilan Awal Dashboard Terlihat Generik ("AI Slop")**
   - *Masalah:* Versi pertama dashboard yang dihasilkan AI memakai kartu membulat dengan banyak badge pastel warna-warni, kotak callout biru muda, dan duplikasi tampilan badge + dropdown kategori di setiap baris tabel.
   - *Perbaikan:* Berdasarkan review visual langsung di `http://localhost:3000`, seluruh UI dirombak menjadi operational console minimalis (palet monokrom dengan hairline border `1px`, font monospace untuk ID/timestamp/attempt, unified metrics strip, dan kontrol kategori inline tunggal tanpa duplikasi).

4. **Konflik Resolusi Module `mime@1` vs `mime@2` di Jest (`TypeError: mime.getType is not a function`)**
   - *Masalah:* AI menambahkan `moduleDirectories: ['node_modules', '<rootDir>/backend/node_modules']` di `tests/jest.config.cjs`. Saat test Supertest (`webhook.validation.test.ts`) mengirim JSON object, `superagent` gagal dengan `TypeError: mime.getType is not a function` karena resolusi global mengarah ke `mime@1` milik Express 4 di `backend/node_modules`, bukan `mime@2` di root `node_modules`.
   - *Perbaikan:* Menghapus override `moduleDirectories` dari `tests/jest.config.cjs` agar resolusi modul Node berjalan sesuai direktori masing-masing (`tests/` memakai root `node_modules`, `backend/src/` memakai `backend/node_modules`). Setelah diperbaiki, seluruh 4 test suite (18 test) lulus.
