# Smart Customer Feedback & Incident Triage System

Sistem otomatis untuk menerima pesan keluhan pelanggan melalui webhook, menganalisis pesan dengan pipeline AI Triage (LLM atau keyword mock fallback), menyimpannya ke PostgreSQL, serta secara otomatis membuat tiket insiden (Notion) dan mengirim balasan otomatis (WhatsApp) khusus untuk insiden berurgensi **High** atau **Critical**—dilengkapi Operational Monitoring Dashboard berbasis React.

---

## Arsitektur Singkat

```text
Customer Message
       │
       ▼
POST /api/webhooks/incoming-message
       │
       ├─► Validasi Zod (gagal -> HTTP 400)
       ├─► Cek Idempotency via message_id (duplikat -> HTTP 200)
       ├─► Simpan raw_payload ke PostgreSQL terlebih dahulu
       │
       ▼
AI Triage Pipeline (LLM OpenAI/Gemini/OpenRouter atau Keyword Mock)
       │   • Defensive JSON parser (tahan JSON rusak / markdown fence / enum invalid)
       │   • Output: category, sentiment, urgency, summary (maks 2 kalimat)
       ▼
Urgency == High / Critical ?
       ├── Tidak ──► Selesai (tampil di Dashboard)
       └── Ya ─────► Paralel dengan Timeout + Exponential Backoff Retry (429 / 500 / timeout):
                       ├─► Notion Sync (buat tiket insiden)
                       └─► WhatsApp Auto-Reply (ke sender_phone)
                               │
                               ▼
                 Status per provider tersimpan di tabel integration_syncs
                 (pending / success / failed, attempts, last_error)
                               │
                               ▼
         React Operational Dashboard (Metrics, Feed, Filter, Override, Retry Sync)
```

### Keputusan Desain Utama
- **Raw-first persistence:** Payload webhook mentah selalu disimpan ke tabel `incidents` sebelum pemanggilan AI/eksternal agar laporan pelanggan tidak pernah hilang meskipun layanan hilir bermasalah.
- **Idempotency:** Kolom `message_id` bersifat `UNIQUE`. Pengiriman ulang webhook yang sama tidak akan membuat insiden atau notifikasi ganda.
- **Status sinkronisasi per integrasi:** Tabel `integration_syncs` menyimpan status `notion` dan `whatsapp` secara terpisah (`pending` / `success` / `failed`, `attempts`, `last_error`, `external_id`). Jika hanya WhatsApp yang gagal, tombol **Retry** hanya mengulang WhatsApp tanpa membuat tiket Notion ganda.
- **Defensive AI parsing:** Output LLM diekstrak dari markdown code fence bila perlu, divalidasi terhadap enum resmi secara case-insensitive, dibatasi maksimal 2 kalimat pada `summary`, dan jatuh ke default aman jika JSON rusak.

---

## Tech Stack

- **Backend:** Node.js 22, TypeScript, Express, Prisma ORM, PostgreSQL 16, Zod
- **Frontend:** React 18, TypeScript, Vite, Nginx (production container)
- **Testing:** Jest, ts-jest, Supertest (di folder root `/tests`)
- **Containerization:** Docker & Docker Compose

---

## Cara Menjalankan (Docker Compose — Direkomendasikan)

1. *(Opsional)* Salin `.env.example` menjadi `.env` jika ingin mengisi `LLM_API_KEY` atau konfigurasi live Notion/WhatsApp. Tanpa `.env`, sistem otomatis memakai nilai default dan **keyword mock mode**.
   ```bash
   cp .env.example .env
   ```
2. Jalankan seluruh stack (PostgreSQL, Backend, Frontend):
   ```bash
   docker compose up --build
   ```
3. Akses aplikasi:
   - **Operational Dashboard (React):** http://localhost:3000
   - **Backend API:** http://localhost:4000
   - **Health Check:** http://localhost:4000/health

> Di dalam Dashboard, klik tombol **+ Simulate Webhook** di kanan atas untuk langsung mencoba preset *Critical Bug*, *Low / Feature*, *Billing + Notion 429*, dan *Bug + WA Timeout* tanpa perlu membuka Postman/curl.

---

## Cara Menjalankan Secara Lokal (Tanpa Container untuk App)

Pastikan PostgreSQL sudah berjalan (bisa menyalakan DB saja via `docker compose up -d db`), lalu salin `.env.example` ke `.env`.

```bash
# 1. Install dependencies
npm install
cd backend && npm install && npx prisma generate && npx prisma db push && cd ..
cd frontend && npm install && cd ..

# 2. Jalankan backend (port 4000)
cd backend && npm run dev

# 3. Di terminal lain, jalankan frontend (port 5173)
cd frontend && npm run dev
```

---

## Menjalankan Automated Tests

Seluruh test berada di folder `/tests` di root repository:

```bash
npm test
```

Cakupan test (`4 suites, 18 tests`):
- `tests/webhook.validation.test.ts` — validasi payload webhook (valid `201`, duplikat idempotent `200`, field kurang `400`, format nomor HP/timestamp invalid `400`, malformed JSON `400`)
- `tests/aiTriage.parser.test.ts` — parsing output AI (JSON valid, markdown fence, case-insensitive enum, JSON rusak/terpotong, field hilang/enum invalid, batas maks 2 kalimat, keyword mock)
- `tests/integrations.retry.test.ts` — retry exponential backoff untuk HTTP `429`, `500`, `timeout`, non-retryable `400`, serta simulasi kegagalan Notion & WhatsApp
- `tests/health.test.ts` — verifikasi endpoint `GET /health`

---

## Daftar API Endpoints & Contoh `curl`

| Method | Endpoint | Deskripsi |
|---|---|---|
| `GET` | `/health` | Cek status service backend |
| `POST` | `/api/webhooks/incoming-message` | Terima pesan webhook, simpan raw, jalankan AI Triage & integrasi |
| `GET` | `/api/metrics` | Total pesan, jumlah High/Critical, failed syncs, distribusi kategori |
| `GET` | `/api/incidents?urgency=Critical` | Daftar insiden + status sync (opsional filter urgensi) |
| `GET` | `/api/incidents/:id` | Detail 1 insiden |
| `PATCH` | `/api/incidents/:id/category` | Override kategori secara manual |
| `POST` | `/api/incidents/:id/retry-sync` | Retry integrasi yang gagal (opsional body `{"provider":"notion"}`) |

### 1. Kirim Webhook Normal (Critical -> Trigger Notion & WhatsApp)
```bash
curl -X POST http://localhost:4000/api/webhooks/incoming-message \
  -H "Content-Type: application/json" \
  -d '{
    "message_id": "MSG-2026-001",
    "sender_phone": "+6281234567890",
    "customer_name": "Budi Santoso",
    "message_text": "Aplikasi selalu force close saat saya klik tombol bayar!",
    "timestamp": "2026-11-30T10:00:00Z"
  }'
```

### 2. Simulasi Kegagalan Integrasi (Notion HTTP 429)
Gunakan header `x-simulate-notion-failure` / `x-simulate-whatsapp-failure` / `x-simulate-failure` dengan nilai `429`, `500`, atau `timeout` (atau sisipkan tag `[SIMULATE_NOTION_429]` pada `message_text`):
```bash
curl -X POST http://localhost:4000/api/webhooks/incoming-message \
  -H "Content-Type: application/json" \
  -H "x-simulate-notion-failure: 429" \
  -d '{
    "message_id": "MSG-2026-002",
    "sender_phone": "+6281122334455",
    "customer_name": "Andi Wijaya",
    "message_text": "Saldo saya terpotong double charge saat transaksi gagal!",
    "timestamp": "2026-11-30T10:05:00Z"
  }'
```

### 3. Manual Override Kategori & Retry Sync
```bash
# Override kategori
curl -X PATCH http://localhost:4000/api/incidents/<INCIDENT_ID>/category \
  -H "Content-Type: application/json" \
  -d '{"category": "Billing"}'

# Retry integrasi yang gagal
curl -X POST http://localhost:4000/api/incidents/<INCIDENT_ID>/retry-sync \
  -H "Content-Type: application/json" \
  -d '{}'
```

---

## Struktur Repository

```text
├── backend/               # REST API, AI Triage pipeline, Prisma schema & Dockerfile
├── frontend/              # Operational Monitoring Dashboard (React + Vite + Nginx)
├── tests/                 # Automated test suites (Jest + Supertest)
├── docker-compose.yml     # Orkestrasi PostgreSQL, backend, dan frontend
├── .env.example           # Contoh environment variables (tanpa secret)
├── README.md              # Panduan instalasi, arsitektur, dan API
├── REVIEW_NOTES.md        # Hasil code review & analisis regresi Laravel (Bagian C)
└── AI_USAGE.md            # Dokumentasi transparansi kolaborasi AI (Bagian D3)
```
