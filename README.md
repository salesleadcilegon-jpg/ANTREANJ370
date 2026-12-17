# BUDDY QUEUE — Smart Retail Service Management

**Informa Cilegon Center Mall**  
Tagline: *"SMARTER QUEUE. BETTER SERVICE."*

Sistem manajemen antrian FIFO harian Sales Marketing Team (SMT) berbasis web full-stack dengan tampilan antrian 3D interaktif, pembukaan showroom 3D, rotasi entrance tetap (`L1-A → L1-B → L2-A`), pengumuman suara Bahasa Indonesia, analitik Recharts real-time, serta kebijakan closing otomatis pukul **22:10 WIB (`Asia/Jakarta`)**.

---

## Arsitektur & Aturan Operasional

1. **Global FIFO Queue**:
   - SMT baru masuk ke ekor antrian.
   - Hanya SMT urutan `#1` (`WAITING`) yang dapat memulai sesi buddy (`SEDANG BUDDY`).
   - Setelah sesi selesai (`TRANSAKSI BERHASIL` atau `TIDAK ADA TRANSAKSI`), SMT otomatis kembali ke ekor antrian dengan `Queue_Number` baru.
2. **Fixed Entrance Rotation Engine**:
   - 3 posisi standby permanen:
     - `L1-A`: Gate Entrance 1, Floor 1 (Posisi A)
     - `L1-B`: Gate Entrance 1, Floor 1 (Posisi B)
     - `L2-A`: Gate Entrance 2, Floor 2 (Posisi A)
   - Urutan rotasi tetap: `L1-A → L1-B → L2-A → L1-A`.
   - Pointer `next_dispatch_index` disimpan persisten di backend/database dan tidak di-reset saat ada SMT yang selesai lebih awal.
3. **Finish Closing Policy — 22:10 WIB**:
   - Tepat pukul `22:10` WIB (`Asia/Jakarta`), status berubah ke `CLOSING` (jika masih ada sesi aktif) atau langsung `CLOSED` (jika 0 sesi aktif).
   - Antrian tunggu dibekukan (`FROZEN`) dan sesi baru diblokir di backend maupun cron.
   - Sesi buddy yang sedang aktif tetap berjalan dan dapat menyelesaikan transaksi (`PENDING_RECONCILIATION`), lalu saat semua sesi selesai, `DAILY_REPORT` difinalisasi satu kali secara idempoten.
   - Pada hari operasional berikutnya, antrian baru dibuat dengan nomor urut reset ke `#1` dan rotasi reset ke `L1-A`, sementara seluruh riwayat transaksi dan laporan tetap tersimpan.

---

## Struktur Google Spreadsheet (7 Worksheet)

File workbook siap pakai sudah tersedia di `gas/BUDDY_QUEUE_Informa_Cilegon.xlsx` (dan dapat diunduh langsung dari tab **Admin**). Anda juga bisa membuat sheet otomatis menggunakan fungsi `setupSpreadsheet()` di `gas/Code.gs`:

1. `SMT_MASTER`: `Employee_ID, SMT_Name, Photo_URL, Active_Status, Role, Specialty`
2. `DAILY_QUEUE`: `Date, Queue_ID, Employee_ID, SMT_Name, Queue_Number, Queue_Status, Created_At, Updated_At`
3. `BUDDY_SESSIONS`: `Session_ID, Date, Employee_ID, SMT_Name, Entrance, Standby_Slot, Start_Time, End_Time, Duration, Session_Status, Transaction_Status`
4. `TRANSACTIONS`: `Transaction_ID, Session_ID, Date, Employee_ID, SMT_Name, Transaction_Value, Transaction_Time, Entrance`
5. `DAILY_REPORT`: `Date, Total_SMT, Total_Buddy, Successful_Transactions, No_Transactions, Total_Sales, Average_Duration, Closing_Time`
6. `SYSTEM_SETTINGS`: `Setting_Key, Setting_Value`
7. `AUDIT_LOG`: `Timestamp, User, Action, Previous_Value, New_Value`

---

## Setup Google Apps Script (`gas/Code.gs` & `gas/appsscript.json`)

1. Unggah `gas/BUDDY_QUEUE_Informa_Cilegon.xlsx` ke Google Drive lalu **Open with Google Sheets → Save as Google Sheets** (atau buat Spreadsheet kosong).
2. Buka **Extensions → Apps Script**, salin seluruh isi `gas/Code.gs` ke `Code.gs` (dan `gas/appsscript.json` jika manifest diaktifkan).
3. Jalankan fungsi `setupSpreadsheet` satu kali untuk inisialisasi/verifikasi 7 tab & header.
4. (Opsional keamanan) Pada **Project Settings → Script Properties**, tambahkan `GAS_SHARED_SECRET`.
5. Klik **Deploy → New deployment → Web app** (*Execute as: Me*, *Who has access: Anyone*), lalu salin URL Web App (`https://script.google.com/macros/s/.../exec`) ke `GAS_WEBAPP_URL` atau uji langsung dari panel **Admin**.

---

## Variabel Environment (Vercel / Server)

Konfigurasikan pada **Vercel Project Settings → Environment Variables** (jangan pernah menaruh secret di kode frontend):

- `GOOGLE_SHEETS_SPREADSHEET_ID`: ID Spreadsheet dari URL Google Sheets
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`: Email Service Account Google Cloud (berikan akses Editor ke email ini pada Spreadsheet)
- `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`: Private key Service Account (format PEM)
- `GAS_WEBAPP_URL`: URL Web App Google Apps Script (`LockService`)
- `GAS_SHARED_SECRET`: Secret yang sama dengan Script Properties di Apps Script
- `ADMIN_PASSCODE`: Passcode login Administrator (jika kosong pada preview lokal, modal login menyediakan form klaim Admin awal)
- `CRON_SECRET`: Token verifikasi untuk Vercel Cron `/api/cron/daily-closing`

---

## Pengembangan Lokal & Pengujian

```bash
npm install
npm test      # Menjalankan 5 unit test suite (12 skenario penerimaan FIFO, rotasi, 22:10 WIB, & daily reset)
npm run lint  # Pengecekan TypeScript
npm run dev   # Menjalankan Express API + Vite dev server di port 3000
```

---

## Deploy ke GitHub & Vercel

1. Inisialisasi & push ke GitHub:
   ```bash
   git init
   git add .
   git commit -m "feat: BUDDY QUEUE Smart Retail Service Management"
   git branch -M main
   git remote add origin https://github.com/<USERNAME>/<REPO>.git
   git push -u origin main
   ```
2. Masuk ke [Vercel](https://vercel.com) → **Add New Project** → pilih repository GitHub Anda.
3. Framework Preset: **Vite** (serverless API `/api/index.ts` & cron `10 15 * * *` UTC = `22:10 WIB` sudah terkonfigurasi di `vercel.json`).
4. Masukkan Environment Variables di atas lalu klik **Deploy**.
