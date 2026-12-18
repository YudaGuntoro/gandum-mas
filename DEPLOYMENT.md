# Deployment Gandum Mas OEE

Panduan ini melengkapi [README](README.md) dan [audit 18 Desember 2026](docs/AUDIT-2026-12-18.md). Perubahan audit belum dideploy ke produksi. Target saat ini masih .NET 8 yang telah berakhir dukungannya; migrasi framework, EF Core, dan provider MySQL yang kompatibel merupakan prasyarat sebelum persetujuan produksi.

## Konfigurasi proses

`.env.example` di root hanya referensi; ASP.NET Core dan Next.js tidak otomatis membaca file tersebut. Masukkan nilai ke environment service API atau secret store. Jangan menyimpan secret dalam source, frontend, command history, atau laporan.

| Variabel | Konfigurasi tujuan |
| --- | --- |
| `ASPNETCORE_ENVIRONMENT` | `Production` pada lingkungan produksi |
| `ConnectionStrings__DefaultConnection` | Akun aplikasi dengan hak minimum; host/database yang benar; gunakan TLS terverifikasi untuk koneksi jaringan |
| `Jwt__SigningKey` | Secret acak minimal 32 byte; semua instance memakai secret yang sama |
| `Jwt__Issuer`, `Jwt__Audience` | Identitas penerbit dan penerima yang konsisten |
| `Jwt__ExpiresHours` | 1 sampai 24 jam; default konfigurasi 8 |
| `Cors__AllowedOrigins__0` | Origin HTTPS frontend yang tepat, tanpa wildcard |
| `ForwardedHeaders__KnownProxies__0` | IP reverse proxy yang benar-benar dipercaya, jika memakai proxy |
| `RepairGuides__StoragePath` | Direktori persisten untuk PDF, di luar direktori release |
| `Swagger__Enabled` | `false` kecuali akses dokumentasi memang diperlukan dan dibatasi |
| `NEXT_PUBLIC_API_BASE_URL` | URL API publik, ditetapkan **sebelum build frontend**; bukan secret |

Gunakan frontend/API dalam site yang sama agar cookie `SameSite=Strict` dapat dikirim. Browser memakai cookie HttpOnly; request tulis membutuhkan origin yang diizinkan dan `X-Requested-With: XMLHttpRequest`. HTTPS wajib untuk cookie produksi. Konfigurasikan terminasi TLS dan pembatasan port di proxy/firewall; perubahan kode tidak membuktikan aturan jaringan server tujuan sudah benar. Binding development sekarang hanya `localhost`.

## Database dan storage

Instalasi baru memakai `database/gandum_mas_oee.sql`. Database lama membutuhkan inventaris skema dan migrasi incremental yang sesuai; jangan menjalankan seluruh skrip ALTER secara membabi buta karena beberapa kolom sudah tercakup dalam bootstrap. Backup database dan direktori PDF, lalu uji restore pada instance terpisah sebelum perubahan skema. Audit ini tidak menambah migrasi dan tidak mengubah data database pengembangan pengguna.

Tinjau Role Access sebelum rilis. Grant lama mempertahankan hak sebelumnya; `CanUpdate` mencakup create/update, `CanDelete` berdiri sendiri, dan role dasar tetap membatasi endpoint. Hak halaman bukan pemisahan data per mesin atau departemen. Delete catatan perbaikan tidak menghapus downtime; manual maintenance work terpisah dari failure MTTR.

## Build dan verifikasi

Gunakan Node.js 22.6+ untuk tes TypeScript bawaan Node. Dari root repository, saat proses frontend pengembangan berhenti:

```powershell
.\scripts\verify.ps1 -MySqlIntegration
dotnet publish GandumMasOee.WebAPI/GandumMasOee.WebAPI.csproj -c Release -o artifacts/api
```

Runner MySQL membutuhkan Windows, Python/PyMySQL, MySQL 8 binaries, dan port loopback 33318/5242 kosong. Lihat [tes integrasi](tests/integration/README.md). Runner membuat database sementara sendiri dan menutup process tree miliknya. Tidak memakai database tujuan. Publish adalah langkah operator; audit telah menguji build Release, tetapi belum memverifikasi paket deployment di server tujuan.

Frontend menghasilkan `.next/standalone`; sertakan `public` dan `.next/static` pada paket runtime sesuai struktur standalone Next.js. Jalankan di belakang reverse proxy HTTPS. Lakukan smoke test login, grant baca/update/delete, alur produksi sampai approve, ekspor, dan akses PDF pada paket yang benar-benar akan dirilis.

## Health dan observability

- `GET /health/live`: 200 jika proses melayani request, termasuk ketika database mati.
- `GET /health/ready`: 200 jika dapat terhubung ke database; 503 saat gagal. Ini bukan verifikasi kelengkapan skema/migrasi.
- Error tak tertangani memakai `application/problem+json`, pesan aman, `traceId`, dan header `X-Request-ID`; gunakan ID untuk korelasi investigasi.
- Alert pada 5xx, readiness gagal, latency, kapasitas disk database/PDF/log, dan kegagalan backup. Framework/provider tetap dapat menulis detail teknis ke log server; batasi akses serta retensinya dan jangan aktifkan sensitive-data logging.

Hindari retry otomatis untuk request tulis tanpa idempotency. API machine event mendukung external ID; operasi lain belum semuanya idempoten. Uji beban, kegagalan jaringan/proxy, pemulihan backup, dan concurrency update di staging sebelum menetapkan kapasitas layanan.

## Rollback

Simpan artifact dan konfigurasi release sebelumnya serta backup yang sudah diuji. Hentikan traffic tulis saat mengganti artifact, pertahankan storage PDF dan database, lalu jalankan smoke test. Tidak ada migrasi skema baru dalam audit ini.

**Kompatibilitas password:** hash baru/reset memakai prefix `pbkdf2-sha256$600000$`; kode lama hanya mengenal hash legacy. Jika ada akun baru/reset setelah rilis, rollback harus mempertahankan verifier yang mendukung kedua format. Jangan menimpa password pengguna dengan backup lama sebagai jalan pintas. Hash legacy masih diterima dan belum ditingkatkan otomatis.

Di workspace audit, snapshot `.verify-audit-20261218/before.zip` memuat source terpilih sebelum perubahan. Gunakan daftar file laporan untuk rollback selektif dan tinjau perubahan pengguna sesudah snapshot. `.env.example` tidak termasuk snapshot ekstensi source; bandingkan riwayat Git secara khusus. Jangan memakai `git reset --hard` atau menghapus seluruh file untracked karena repository sudah berisi pekerjaan pengguna sebelum audit.
