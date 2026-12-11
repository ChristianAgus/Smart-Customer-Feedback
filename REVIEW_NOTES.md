# Code Review & Pre-Release Regression Notes (Laravel)

**Target File:** `App\Http\Controllers\OrderStatusController::updateStatus`  
**Konteks PR:** Menambahkan integrasi `$this->aiTriageClient->notifyIncident(...)` ke layanan AI Triage pada alur perubahan status pesanan.  
**Keputusan Review:** **Request Changes** (belum layak rilis ke production sebelum risiko blocking, konflik notifikasi ganda, dan validasi diperbaiki).

---

## 1. Validasi Alur Logika & Risiko Production

Jika `$this->aiTriageClient->notifyIncident(...)` dirilis langsung seperti kode PR saat ini, terdapat beberapa risiko teknis serius terhadap fitur inti `updateStatus`:

1. **Synchronous Blocking & Cascading Failure**
   - Pemanggilan `notifyIncident(...)` dilakukan secara *synchronous* di dalam HTTP request utama `updateStatus` tanpa `try-catch`, tanpa timeout eksplisit di controller, dan tanpa mekanisme queue.
   - **Skenario AI Triage lambat:** Waktu respons endpoint `updateStatus` ikut membengkak sesuai latensi AI Triage (ditambah potensi retry internal). Jika traffic tinggi, worker PHP-FPM akan cepat habis (*worker pool exhaustion*) sehingga endpoint lain ikut terkena dampak.
   - **Skenario AI Triage down / error (500 / timeout):** Exception dari `aiTriageClient` akan menggagalkan seluruh request dan mengembalikan HTTP `500` ke client/operator, **padahal `$order->save()` sudah ter-commit ke database** dan WhatsApp sudah sempat terkirim. Ini menciptakan inkonsistensi state: UI/client mengira update gagal dan melakukan retry, sementara di database status sudah berubah.

2. **Over-Triggering ke Layanan AI Triage**
   - `notifyIncident(...)` dipanggil untuk **setiap** pemanggilan `updateStatus`, termasuk transisi status normal (misal `pending -> paid`, `processing -> completed`) atau bahkan ketika status tidak berubah (`$order->status === $oldStatus`).
   - Dampaknya: pemborosan kuota/biaya LLM, lonjakan traffic yang tidak relevan, dan risiko terkena rate limit (`HTTP 429`) yang justru menghambat insiden sungguhan.

3. **Tidak Ada Validasi Input & Transisi Status**
   - `$request->input('status')` langsung disimpan tanpa validasi (`$request->validate(...)`). Nilai `null`, kosong, atau status tidak dikenal akan tersimpan langsung ke tabel `orders`.
   - Tidak ada pengecekan validitas transisi status (misal pesanan yang sudah `completed` atau `cancelled` seharusnya tidak bisa diubah sembarangan menjadi `delayed`).

4. **Tanpa Idempotency Key ke AI Triage**
   - Payload yang dikirim hanya berisi `order_id`, `customer_phone`, dan `status`. Jika terjadi retry dari sisi client atau network glitch, layanan AI Triage dapat memproses insiden yang sama berulang kali dan membuat tiket duplikat.

---

## 2. Dampak Regresi & Pengalaman Pelanggan

Integrasi ini berpotensi menimbulkan regresi nyata pada alur notifikasi WhatsApp existing:

1. **Konflik Double WhatsApp Notification (Spam)**
   - Pada kode existing, ketika status berubah ke `delayed` (`$order->status === 'delayed' && $oldStatus !== 'delayed'`), Laravel sudah langsung mengirim pesan WhatsApp melalui `NotificationService::sendWhatsApp(...)`.
   - Tepat di baris berikutnya, `aiTriageClient->notifyIncident(...)` juga dipanggil dengan `customer_phone` yang sama. Jika layanan AI Triage mengklasifikasikan insiden tersebut sebagai `High` atau `Critical`, AI Triage akan otomatis memicu **WhatsApp Auto-Reply** ke nomor pelanggan yang sama.
   - **Akibatnya:** Pelanggan menerima **2 pesan WhatsApp berturut-turut** dalam hitungan detik untuk satu kejadian yang sama, dengan isi/nada pesan yang berpotensi tidak sinkron (satu informasi keterlambatan pesanan, satu balasan otomatis tiket insiden). Ini menurunkan kepercayaan pelanggan dan meningkatkan risiko blokir/laporan spam pada nomor WhatsApp bisnis.

2. **Regresi pada Skenario Retry Operator**
   - Jika percobaan pertama `updateStatus` berhasil menyimpan status `delayed` dan mengirim WA via `NotificationService`, lalu gagal di `notifyIncident` (melempar 500), operator yang mencoba submit ulang tidak akan memicu `NotificationService` lagi (karena `$oldStatus` sudah `'delayed'`), tetapi tetap memicu `notifyIncident` secara tak terduga.

3. **Observasi Bug Minor pada Kode Existing**
   - Pada string pesan existing:
     ```php
     "Halo{$order->customer_name}, pesanan #{$order->id} mengalami keterlambatan."
     ```
     Kurang spasi setelah kata `Halo`, sehingga pesan yang diterima pelanggan menjadi `"HaloBudi, pesanan #123..."`. Sebaiknya diperbaiki sekalian menjadi `"Halo {$order->customer_name}, ..."`.

---

## 3. Checklist Validasi Pre-Release & Saran Perbaikan Arsitektur

### Saran Perbaikan Arsitektur (untuk Developer Laravel)
1. **Pindahkan Side-Effect ke Asynchronous Queue / Event-Listener**
   - Jangan panggil `aiTriageClient->notifyIncident(...)` (maupun `sendWhatsApp`) secara synchronous di controller.
   - Dispatch Laravel Event (misal `OrderStatusUpdated`) atau Queued Job (`ShouldQueue`) dengan **`->afterCommit()`** sehingga integrasi hanya berjalan setelah transaksi DB benar-benar sukses dan tidak pernah memblokir response `updateStatus`.
2. **Batasi Kondisi Trigger (Filtering)**
   - Kirim ke AI Triage hanya jika status benar-benar berubah (`$order->status !== $oldStatus`) **dan** termasuk kategori insiden (misal `delayed`, `failed`, `payment_issue`), bukan untuk status normal seperti `completed`.
3. **Hilangkan Konflik Double WhatsApp (Single Source of Truth)**
   - Sepakati kontrak yang jelas antara Laravel dan AI Triage:
     - **Opsi A (disarankan):** Sertakan flag seperti `suppress_auto_reply: true` (atau `notification_already_sent: true`) pada payload ke AI Triage ketika Laravel sudah mengirim notifikasi WA untuk status `delayed`, sehingga AI Triage tetap membuat tiket Notion tanpa mengirim WA ganda.
     - **Opsi B:** Pusatkan seluruh pengiriman WA insiden di satu layanan saja agar tidak ada dua sistem yang mengirim pesan paralel ke pelanggan yang sama.
4. **Hardening `AiTriageClient`**
   - Terapkan timeout ketat (misal 2–3 detik), retry dengan exponential backoff di level queue worker (`$tries`, `$backoff`), logging terstruktur pada kegagalan (`failed()` hook / dead-letter monitoring), dan sertakan **idempotency key** (misal `order-{id}-{status}-{timestamp}`).
5. **Validasi Request & Perbaikan Minor**
   - Gunakan `FormRequest` atau `$request->validate(['status' => ['required', Rule::in(...)]])`.
   - Perbaiki typo spasi pada template pesan `"Halo {$order->customer_name}, ..."`.

### Checklist Validasi Pre-Release (Wajib Centang Sebelum Merge)
- [ ] **Input & State Validation:** Request dengan status invalid ditolak `422`; update ke status yang sama tidak memicu notifikasi/insiden ulang.
- [ ] **Non-Blocking Guarantee:** Simulasi AI Triage down (HTTP 500) dan lambat (delay 10 detik) membuktikan endpoint `updateStatus` tetap mengembalikan `200 OK` dalam < 300ms dan data `orders` tersimpan konsisten.
- [ ] **No Double WhatsApp Regression:** Feature test memastikan perubahan status ke `delayed` hanya menghasilkan tepat **1 pesan WhatsApp** ke nomor pelanggan (tidak ada pengiriman ganda antara `NotificationService` dan AI Triage).
- [ ] **Idempotency & Queue Retry:** Job yang gagal karena 429/500 masuk retry queue sesuai backoff, tidak membuat tiket duplikat saat sukses, dan tercatat di `failed_jobs` + alert jika retry habis.
- [ ] **Observability & Rollback:** Tersedia log terstruktur (`order_id`, `old_status`, `new_status`, `correlation_id`) dan feature flag/env toggle untuk menonaktifkan pengiriman ke AI Triage secara instan jika terjadi insiden di production.
