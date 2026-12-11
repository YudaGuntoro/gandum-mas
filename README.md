# Gandum Mas OEE

## Pembaruan UI 11 Desember 2026

UI tetap menggunakan bahasa Inggris. Alur utama: Planning → Operator Workstation → Production Results → Approvals. Pengiriman laporan tersedia di Production Results; detail perhitungan bersifat baca saja. Riwayat persetujuan berada di tab History pada Approvals. OEE Performance dan Summary Production digabung menjadi OEE Report, dengan grafik, hasil per shift, detail perhitungan, dan ekspor Excel. URL laporan lama diarahkan ke halaman penggantinya.

Operator Workstation (`/operator`) merupakan satu halaman penuh untuk memilih produksi, mengisi Problem / Details, memilih Downtime Category, dan mencatat waktu mulai/selesai Unplanned Downtime. Durasi dihitung otomatis. Panel kategori memakai master Unplanned Downtime yang sudah ada, menampilkan dampak OEE serta jumlah kejadian dan menit per shift. Riwayat masalah, verifikasi supervisor, timeline, Finish Production, dan akses Production Results tersedia dalam alur yang sama. Input ditolak jika waktunya di luar shift, bertabrakan dengan kejadian lain, break, atau planned stop; laporan yang dikunci hanya dapat dibaca. Perubahan ini memakai API dan skema downtime yang ada, tanpa migrasi database.

Dashboard menampilkan OEE harian beserta Availability, Performance, Quality, waktu produksi, dan tugas shift. Angka yang mencakup laporan belum disetujui ditandai provisional. OEE Report secara default menggunakan laporan APPROVED; filter status diterapkan pada backend, perhitungan ringkasan, rincian downtime, dan ekspor Excel. Satuan berbeda tetap tidak digabung untuk Quality/OEE. Rumus agregasi mengikuti total waktu dan jumlah produksi, sesuai [panduan perhitungan lintas produk Vorne](https://www.oee.com/faq/).

Ikon SVG mempertahankan viewBox pada build Webpack maupun Turbopack. Tombol dan navigasi memiliki area klik yang lebih besar; kartu metrik menggunakan dua kolom di ponsel. Kalimat pembuka yang berulang dihapus, sedangkan validasi dan petunjuk yang diperlukan untuk mengisi data tetap ditampilkan. Operating Standards yang tidak digunakan oleh penjadwalan saat ini dikeluarkan dari menu; data referensi lama tetap tersimpan.

Validasi perubahan: pengujian backend mencakup filter status dan kesesuaian ekspor Excel; pemeriksaan browser mencakup halaman utama, tautan lama, ikon, serta tampilan desktop dan ponsel.

Aplikasi pengembangan untuk mencatat rencana shift, produksi, kualitas dan downtime, menghitung OEE, dan mengekspor laporan XLSX. Frontend menggunakan Next.js dan komponen TailAdmin; backend menggunakan ASP.NET Core 8, EF Core, MySQL 8, dan ClosedXML.

## Persyaratan

- .NET SDK 8 atau lebih baru, Node.js 20+, Python 3 (untuk pembuatan akun), dan MySQL 8.
- Database dan user MySQL sendiri; jangan gunakan database lama.

## Persiapan database dan akun

Jalankan `database/gandum_mas_oee.sql` menggunakan klien MySQL dengan akun yang berhak membuat database. Skrip hanya membuat database/tabel bila belum ada dan tidak memasukkan kredensial. Periksa nama database sebelum menjalankan pada server bersama.

Jalankan `python database/buat_admin.py`, masukkan username dan password baru secara interaktif, kemudian jalankan perintah INSERT yang ditampilkan melalui klien MySQL pada `db_gandum_mas_oee`. Script menggunakan PBKDF2-SHA256 yang sesuai dengan login aplikasi. Jaga output hash dan akses database; jangan commit output tersebut.

Untuk database Gandum Mas yang dibuat sebelum pengamanan sesi, jalankan `database/20261207_user_sessions.sql` satu kali sebelum menjalankan versi terbaru. Skrip membuat tabel sesi tanpa menghapus data. Sesi dari versi lama tidak lagi berlaku.

## Struktur database OEE

Struktur memisahkan data pengguna dan sesi, master mesin, produk, shift, jenis downtime, rencana, hasil produksi, serta kejadian downtime. `oee_plans` memiliki foreign key ke master; `oee_production_results` memiliki satu baris per rencana dan foreign key ke rencana; `oee_downtimes` mengacu pada rencana dan jenis downtime. Identitas pembuat, pemeriksa, dan verifikator mengacu pada `users.username` yang unik. Username yang sudah dipakai dalam riwayat tidak dapat dihapus atau diganti tanpa menangani referensinya.

`IdealCycleSeconds` pada rencana adalah nilai historis yang dipilih saat rencana dibuat, bukan salinan nilai master yang harus terus disinkronkan. Snapshot ini mempertahankan hasil OEE lama saat standar produk berubah. Status dan peran disimpan sebagai nilai tunggal, sedangkan hasil turunan seperti OEE dan durasi downtime dihitung saat diperlukan. Normalisasi ini disesuaikan dengan alur saat ini; kebutuhan lebih dari satu produk per rencana atau histori standar terpisah memerlukan perluasan skema.

Untuk database yang memakai skema sebelumnya, hentikan API, buat backup, lalu jalankan `database/20261207_normalisasi_oee.sql`. Migrasi memindahkan hasil produksi, memeriksa kecocokan data, lalu menghapus kolom lama dan menambahkan foreign key. Migrasi berhenti jika nama pengguna yang tercatat tidak ada di tabel `users`; selesaikan ketidaksesuaian tersebut sebelum mengulang. DDL MySQL melakukan implicit commit sehingga backup diperlukan meskipun migrasi dapat diulang. Untuk database baru gunakan `database/gandum_mas_oee.sql`. Saat membuat rencana melalui SQL langsung, buat juga satu baris `oee_production_results` dalam transaksi yang sama; API melakukannya secara otomatis.

## Keamanan dan deployment

- Sesi browser menggunakan cookie HttpOnly dan SameSite Strict; logout mencabut sesi pada server. Perubahan status atau peran pengguna juga membatalkan akses sesi pada permintaan berikutnya.
- Gunakan HTTPS di produksi, sertifikat valid, dan host frontend/API pada situs yang sama agar cookie SameSite berfungsi. Untuk pengembangan gunakan `localhost` pada kedua alamat, bukan kombinasi `localhost` dan `127.0.0.1`.
- Atur `Cors:AllowedOrigins` secara eksplisit ke origin frontend yang diizinkan, contohnya variabel `Cors__AllowedOrigins__0=https://oee.example.com`. Tanpa daftar origin, akses lintas origin dinonaktifkan. Set `NEXT_PUBLIC_API_BASE_URL` ke URL API sebelum build frontend; kebijakan CSP dibuat berdasarkan URL tersebut.
- Header proxy diabaikan secara default. Jika menggunakan reverse proxy tepercaya, tentukan IP-nya secara eksplisit melalui `ForwardedHeaders__KnownProxies__0`; jangan gunakan alamat yang dapat dikendalikan klien. Limit login bergantung pada alamat IP yang diterima aplikasi dan berlaku per instance, sehingga deployment multi-instance memerlukan pembatasan terpusat pada proxy.
- Gunakan pengguna MySQL dengan hak minimum, koneksi terenkripsi sesuai lingkungan, secret acak di secret manager, backup teruji, dan monitoring. Jangan expose database ke jaringan publik.
- Akses laporan dibatasi hingga 5.000 rencana dan 20.000 downtime; persempit filter jika batas tercapai. Endpoint produksi template lama telah dihapus.
- CSP masih memerlukan `unsafe-inline` untuk runtime Next.js dan style TailAdmin; CSP ini mengurangi sebagian risiko tetapi bukan pengganti pengujian XSS. Peninjauan keamanan independen, manajemen akun lengkap, kebijakan penguncian akun, dan audit operasional tetap diperlukan sebelum produksi.

## Konfigurasi dan menjalankan

Untuk database yang sudah ada sebelum kolom standar produk dan mesin ditambahkan, jalankan `database/20261210_product_standards.sql` dan `database/20261210_machine_standard_speed.sql` masing-masing satu kali. Capacity dan setup pada produk serta standard speed pada mesin bersifat informasi; perhitungan OEE tetap menggunakan ideal cycle time. Kolom standard speed lama pada produk dipertahankan dalam database untuk menjaga data yang mungkin sudah diisi, karena produk tidak terkait dengan mesin tertentu.

Untuk database yang sudah ada, jalankan `database/20261210_downtime_categories.sql` satu kali sebelum menggunakan kategori Planned dan Unplanned Downtime. Jenis downtime lama tetap tersedia dan dapat dikelompokkan melalui halaman konfigurasi; pengelompokan tidak mengubah aturan OEE yang sudah tersimpan.

Untuk menambahkan kategori standar maintenance, changeover, cleaning, breakdown, process failure, dan starved/blocked, jalankan `database/20261211_standard_downtime_types.sql`. Skrip dapat dijalankan ulang dan tidak mengubah kategori atau laporan yang sudah ada. Planned downtime terjadwal dan break mengurangi planned production time; unplanned downtime yang dihitung untuk OEE mengurangi run time setelah verifikasi. Minor stop dan reduced speed tercermin dalam Performance melalui hasil produksi; aplikasi belum mengklasifikasikan minor stop secara otomatis.

Untuk database yang sudah ada, jalankan `database/20261211_downtime_machine_state.sql` satu kali sebelum memakai pilihan Machine State pada Operator Workstation. Status Idle, Held, Stopped, atau Aborted dicatat secara opsional pada kejadian downtime; data lama tetap kosong. Status ini adalah pilihan manual, bukan status mesin langsung atau implementasi state machine PackML, dan tidak mengubah perhitungan OEE.

Untuk Planner dengan downtime terencana, jalankan `database/20261210_planned_downtime.sql` satu kali pada database yang sudah ada. Atur jam mulai istirahat pada setiap preset shift lama yang memiliki durasi istirahat. Buat Downtime Plan sebelum Production Plan pada mesin dan shift tersebut; waktu istirahat dan downtime yang beririsan hanya dikurangi satu kali. Production Plan yang sudah tersimpan mempertahankan nilai historisnya dan menolak tambahan Downtime Plan pada shift tersebut.

Production Plan mendukung impor CSV hingga 100 rencana per file. Unduh template dari halaman Planner; tanggal menggunakan YYYY-MM-DD, nama mesin, shift, dan produk harus cocok tepat dengan master, dan OFF Production memerlukan Reason. Kolom Mode, Reason, dan Batch boleh dikosongkan untuk produksi biasa. Hasil ekspor CSV juga dapat digunakan sebagai sumber; Status dan waktu produksi pada file diabaikan, rencana baru dibuat sebagai draft dan waktu dihitung ulang. Impor bersifat satu transaksi: seluruh baris dibatalkan jika ada yang tidak valid atau sudah ada.

Untuk memilih beberapa break per shift, jalankan `database/20261210_break_schedules.sql` satu kali. Tambahkan jadwal di Configuration → Break schedules, lalu pilih jadwal pada Shift presets. Shift lama memakai konfigurasi istirahat sebelumnya sampai jadwal dipilih; waktu break disimpan sebagai snapshot saat Production Plan dibuat.

Untuk status produksi selesai dan halaman Quality, jalankan `database/20261210_production_finished.sql` satu kali sebelum memperbarui API pada database lama. Laporan lama yang sudah diajukan untuk review ditandai selesai; semua plan draft perlu ditandai selesai oleh operator. Instalasi baru memakai skema `database/gandum_mas_oee.sql` yang sudah diperbarui.

Untuk nomor Lot yang terpisah dari Batch, jalankan `database/20261211_plan_lot_number.sql` satu kali pada database lama sebelum memperbarui API. Nomor Lot pada jadwal lama tetap kosong sampai tersedia dalam data sumber.

Di PowerShell pada root proyek, atur variabel untuk proses API (gunakan password dan signing key Anda sendiri):

```powershell
$env:ConnectionStrings__DefaultConnection = 'Server=127.0.0.1;Port=3306;User ID=YOUR_USER;Password=YOUR_PASSWORD;Database=db_gandum_mas_oee;SslMode=Preferred;'
$env:Jwt__SigningKey = 'GANTI_DENGAN_SECRET_ACAK_MINIMAL_32_BYTE'
dotnet run --project GandumMasOee.WebAPI\GandumMasOee.WebAPI.csproj
```

Jangan gunakan contoh secret di atas pada instalasi nyata. Simpan secret di environment atau secret manager, dan gunakan TLS/sertifikat yang sesuai pada lingkungan produksi. `Jwt:Issuer` dan `Jwt:Audience` disediakan di appsettings. API berjalan di port yang ditentukan launch profile; periksa output `dotnet run`.

Pada terminal lain:

```powershell
cd Frontend
npm ci
$env:NEXT_PUBLIC_API_BASE_URL = 'http://localhost:5241'
npm run dev
```

Buka `http://localhost:3000`. Masuk dengan akun yang dibuat. Tambahkan master mesin, shift, produk (siklus ideal dalam detik per satuan produk), dan jenis downtime, lalu buat rencana. Operator memasukkan produksi dan downtime; supervisor memverifikasi downtime dan menyetujui atau menolak laporan. Peran ADMIN, SUPERVISOR, OPERATOR, dan VIEWER berasal dari tabel users. Pembuatan akun/perubahan peran dilakukan oleh administrator database; belum ada UI manajemen pengguna.

## Perhitungan dan asumsi

- Planner menghitung durasi preset shift, termasuk shift lintas tengah malam, lalu mengurangi pengecualian terencana. OFF Production menyimpan waktu produksi nol beserta alasan. Siklus ideal diambil dari produk saat rencana dibuat.
- Hanya downtime terverifikasi dengan jenis yang ditandai diperhitungkan dalam OEE yang dikurangi dari waktu rencana.
- Run time = waktu rencana - downtime. Availability = run time / waktu rencana; Performance = (siklus ideal detik × total produksi / 60) / run time; Quality = jumlah baik / total; OEE = perkalian ketiganya.
- Pembagian dengan nol menghasilkan nilai belum tersedia. Nilai di atas 100% tidak dibatasi. Agregat menggunakan jumlah waktu dan kuantitas dasar, termasuk penjumlahan waktu siklus ideal setiap produk.
- Dashboard dan ekspor mencakup semua status laporan, sehingga angka draft/pending bersifat sementara. Data waktu downtime dicatat sebagai waktu lokal pabrik tanpa offset; waktu audit dan persetujuan menggunakan UTC. Downtime harus berada dalam jam shift yang dipilih. Waktu dicatat menurut zona waktu pabrik yang digunakan pengguna.
- Export Excel mencakup performa, perhitungan, downtime, kualitas dan persetujuan, dengan filter yang sama dengan dashboard. Export perhitungan menyertakan ringkasan komponen dasar.

## Pengujian

```powershell
dotnet test tests\GandumMasOee.Tests\GandumMasOee.Tests.csproj
cd Frontend
npm run lint -- --quiet
npm run build
```

Lint penuh saat ini masih melaporkan aturan `react-hooks/set-state-in-effect` pada sejumlah komponen template lama setelah pembaruan konfigurasi ESLint. File OEE, login, sesi, dan konfigurasi keamanan yang diperbarui telah diperiksa secara terpisah.

Pengujian workbook otomatis memakai EF in-memory. Alur login, master, rencana, produksi, downtime, persetujuan, laporan, dan lima ekspor juga diuji pada instance MySQL 8 sementara yang terisolasi. Server MySQL utama tidak diubah. Uji kembali pada lingkungan tujuan dan tinjau aturan bisnis sebelum digunakan untuk operasional.

## Menu dan alur berdasarkan desain contoh

| Menu | Fungsi yang tersedia |
| --- | --- |
| Dashboard | Ringkasan OEE, status laporan, akses cepat alur kerja |
| Konfigurasi | Daftar dan tambah mesin/produk, satuan unit/kg, siklus ideal |
| Preset shift & standar | Jam shift, istirahat, standar cleaning/changeover |
| Jenis downtime | Klasifikasi dan penanda pengurangan run time |
| Planner | Rencana produksi/OFF Production, batch, waktu produksi bersih |
| Operator | Downtime manual, batas jam shift, verifikasi supervisor |
| Quality | Total produksi, reject BM/BC/lainnya, angka desimal kg, draft dan pengiriman |
| Persetujuan | Antrean pending, pemeriksaan, persetujuan/penolakan dengan catatan |
| Analitik & laporan | Tren per shift, Pareto downtime, detail rumus dan lima ekspor ClosedXML |
| Logs | 500 perubahan terbaru: waktu UTC, pengguna, jenis data, operasi |
| Support | Panduan alur dan informasi integrasi perangkat |

Semua halaman memakai layout, sidebar, breadcrumb, ComponentCard, input, date picker Flatpickr, tombol, badge, dan DataTable dari frontend TailAdmin. Warna mengikuti identitas Gandum Mas.

Untuk database lama yang sudah dinormalisasi, hentikan API, buat backup, kemudian jalankan `database/20261207_workflow_menus.sql` **satu kali**. Jangan jalankan migrasi ini setelah bootstrap skema terbaru karena kolomnya sudah tersedia. Skema baru menambahkan tabel jadwal, klasifikasi reject, standar operasional, dan log; jumlah produksi memakai DECIMAL(18,4). Gunakan `database/gandum_mas_oee.sql` untuk instalasi baru.

Produk dengan satuan berbeda tidak dijumlahkan untuk Quality/OEE agregat: pilih produk terlebih dahulu. Waktu dan performance tetap dihitung dari komponen dasar. Satuan dan siklus ideal pada rencana merupakan snapshot historis.

Validasi menu mencakup 19 pengujian backend, build TypeScript/Next.js, lint modul OEE, serta browser Edge headless untuk 16 halaman, Planner, Quality kg, verifikasi downtime, persetujuan, penguncian laporan, grafik dan unduhan Excel. Data sintetis pengujian browser dibersihkan setelah pengujian.

## Batas saat ini

Belum tersedia manajemen akun lewat UI, edit/hapus master atau rencana, dan pagination server-side. Tabel menggunakan pencarian/pagination lokal dengan batas laporan backend 5.000 rencana. Preset jam shift dan pengecualian saat ini berupa durasi total; belum ada rincian interval untuk setiap istirahat/maintenance. Satu rencana menggunakan satu produk. Logs mencatat aktivitas sejak fitur diaktifkan, belum menyimpan perbandingan nilai sebelum/sesudah atau histori lama. Data baru ditandai referensi ?Baru? karena ID dibuat saat penyimpanan.

Kamera, PLC, kecepatan mesin, alarm sensor, dan Emergency Stop dari gambar contoh belum terintegrasi. Tidak ada tombol web yang berpura-pura mengendalikan mesin; panduan Support mengarahkan penghentian darurat ke kontrol fisik dan SOP pabrik. Tidak ada PIN verifikator terpisah; identitas dan hak akses memakai sesi login yang terautentikasi.
