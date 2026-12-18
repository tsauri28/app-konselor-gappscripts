# Ruang Konseling — Catatan Sesi & Rekam Klien

Aplikasi web untuk **psikolog, terapis, dan konselor**: rekam klien, catatan sesi terstruktur (S-O-A-P),
pencarian riwayat, dan jadwal janji temu tanpa bentrok. Berjalan di **Google Apps Script**, dan datanya
disimpan di **Google Spreadsheet** milik Anda sendiri. Tidak perlu server atau hosting, dan tidak ada biaya.

> ⚠️ **Tentang kerahasiaan.** Catatan sesi adalah data yang sangat sensitif. Aplikasi ini membatasi akses per terapis,
> tetapi **bukan sistem bersertifikat** (mis. kepatuhan HIPAA / regulasi perlindungan data pribadi). Pastikan Anda memenuhi
> kode etik profesi dan hukum setempat, tulis informed consent yang jelas, dan jangan membagikan akses spreadsheet kecuali perlu.
> Lihat bagian *Keamanan & privasi* di bawah.

---

## 1. Gambaran aplikasi

| Menu | Fungsi |
|---|---|
| **Beranda** | Jadwal hari ini (tombol *Catat sesi* langsung dari janji), jumlah klien aktif, sesi bulan ini, tingkat kehadiran, grafik 14 hari, dan daftar **perlu perhatian**: klien dengan risiko sedang/tinggi, janji lewat yang belum diperbarui, klien aktif tanpa sesi terlalu lama, dan klien tanpa informed consent. |
| **Jadwal** | Janji temu dalam tampilan **Agenda** dan **Mingguan** (klik sel kosong untuk membuat janji). Menolak bentrok terapis, bentrok klien, jeda minimal antar janji, jam di luar praktik, dan tanggal lampau. Bisa diubah, dibatalkan, atau ditandai tidak hadir. |
| **Catatan Sesi** | Catatan **S-O-A-P** (Subjektif, Objektif, Asesmen, Rencana) plus tugas rumah, mood awal/akhir (1–10), tingkat risiko, tema, jenis, dan modalitas. Nomor sesi per klien otomatis. Saat menulis, rencana dan tugas rumah sesi sebelumnya ditampilkan sebagai pengingat. |
| **Klien** | Daftar klien dan **profil lengkap**: data diri, keluhan, riwayat, obat, diagnosis kerja, status consent, tren mood, **linimasa riwayat sesi**, dan daftar janji. Bisa dicetak. |
| **Pencarian** | Mencari di data klien dan seluruh catatan sesi (semua kata harus cocok, kata kunci disorot), dengan filter tanggal, tingkat risiko, dan jenis sesi. |
| **Laporan** | Rekap periode: jumlah sesi, klien dilayani, jam layanan, kehadiran, per jenis sesi, per terapis, dan per klien. **Hanya angka**, tanpa isi catatan. Bisa diunduh CSV atau dicetak. |
| **Pengguna** *(admin)* | Akun admin dan petugas (terapis). |
| **Pengaturan** *(admin)* | **Umum** (jam praktik, durasi, jeda, consent, pembatasan akses), **Tampilan**, **Data & Backup**, dan **Log aktivitas**. |

### Tabel di spreadsheet (dibuat otomatis)

| Sheet | Isi |
|---|---|
| `klien` | Data diri, data klinis, terapis utama, consent, dan status |
| `sesi` | Satu baris per catatan sesi (S-O-A-P, mood, risiko, tema, durasi) |
| `janji` | Jadwal janji temu: waktu, terapis, jenis, status, dan alasan batal |
| `pengguna` | Akun. Sandi disimpan sebagai hash + salt, tidak pernah dalam bentuk teks asli. |
| `pengaturan` | Nama, aturan praktik, tema warna, dan id logo |
| `media` | Logo dan gambar sampul (base64) |
| `log` | Catatan aktivitas pengguna |

> Kelola data **lewat aplikasi**, jangan dengan mengedit spreadsheet langsung. Jangan mengganti nama
> sheet atau judul kolom. **Spreadsheet berisi data klien**: simpan di akun Google yang aman (verifikasi 2 langkah aktif)
> dan jangan dibagikan ke orang lain.

---

## 2. Instalasi di Google Apps Script (±5 menit)

### Langkah 1: Buat proyek
1. Buka **https://script.google.com** lalu klik **Proyek baru**.
2. Klik judul "Proyek tanpa judul" dan beri nama, misalnya `Ruang Konseling`.

### Langkah 2: Salin file kode
Di panel **File** sebelah kiri, buat file-file berikut lalu tempel isinya (hapus dulu isi bawaannya):

| File di folder ini | Cara membuat di editor | Nama di editor |
|---|---|---|
| `Konfigurasi.gs` | Ganti nama `Code.gs` bawaan, atau klik **＋ › Skrip** | `Konfigurasi` |
| `Inti.gs` | **＋ › Skrip** | `Inti` |
| `Domain.gs` | **＋ › Skrip** | `Domain` |
| `Index.html` | **＋ › HTML** | `Index` |
| `Style.html` | **＋ › HTML** | `Style` |
| `JsInti.html` | **＋ › HTML** | `JsInti` |
| `JsHalaman.html` | **＋ › HTML** | `JsHalaman` |

> Saat membuat file, ketik namanya **tanpa ekstensi**. Editor menambahkan `.gs` / `.html` sendiri.
> Huruf besar-kecil harus sama persis.

### Langkah 3: Manifes (izin akses)
1. Klik ⚙️ **Setelan proyek**, lalu centang **"Tampilkan file manifes 'appsscript.json' di editor"**.
2. Kembali ke **Editor**, buka `appsscript.json`, lalu ganti seluruh isinya dengan file `appsscript.json` dari folder ini.
3. Klik 💾 **Simpan** (Ctrl+S).

Izin yang diminta aplikasi:
- **Spreadsheet**: membuat dan membaca database.
- **Drive**: backup (menyalin spreadsheet), mencari, dan mengganti database.
- **Pemicu skrip**: backup otomatis terjadwal.

### Langkah 4: Deploy sebagai aplikasi web
1. Klik **Terapkan › Deployment baru**.
2. Di ikon ⚙️ pilih jenis **Aplikasi web**.
3. Isi kolomnya:
   - **Jalankan sebagai:** *Saya (email Anda)*
   - **Yang memiliki akses:** *Siapa saja* (pengguna tetap harus login dengan akun aplikasi), atau *Siapa saja yang memiliki Akun Google*.
4. Klik **Terapkan**, lalu **Izinkan akses** dan pilih akun Google Anda.
   - Jika muncul *"Google belum memverifikasi aplikasi ini"*, klik **Lanjutan › Buka Ruang Konseling (tidak aman)**. Ini normal untuk skrip buatan sendiri.
5. Salin **URL aplikasi web** (berakhiran `/exec`).

### Langkah 5: Wizard pemasangan
Buka URL `/exec` tadi. Wizard akan memandu Anda:
1. **Identitas**: nama aplikasi/usaha, lalu pilih *buat spreadsheet baru* (disarankan) atau *pakai spreadsheet kosong*.
2. **Tampilan**: pilih warna tema dan unggah logo (opsional).
3. **Akun admin**: nama, username, dan kata sandi (minimal 8 karakter).
4. **Aturan**: jam praktik, durasi sesi bawaan, jeda antar janji, kewajiban informed consent, dan pembatasan akses catatan.
5. **Pasang**: centang *data contoh* (klien fiktif) bila ingin mencoba dulu. Data contoh bisa dibersihkan dengan membuat database baru di Pengaturan.

> ⚠️ **Selesaikan wizard segera setelah deploy** agar tidak didahului orang lain. Setelah selesai,
> wizard terkunci otomatis.

---

## 3. Penggunaan sehari-hari

1. **Tambah klien** (menu Klien › *Tambah Klien*). Isi data diri dan keluhan, lalu centang **Informed consent** setelah klien menandatangani persetujuan. Tanggal persetujuan terisi otomatis. Pembuat data menjadi **terapis utama** klien.
2. **Jadwalkan janji** (menu Jadwal › *Janji Baru*, atau klik sel kosong di tampilan mingguan). Pilih klien, terapis, tanggal, jam, dan durasi.
3. **Catat sesi**. Cara tercepat: di Beranda atau detail janji, klik **Catat sesi**. Janji otomatis berstatus *Selesai* dan terhubung ke catatan. Anda juga bisa mencatat sesi tanpa janji lewat menu Catatan Sesi. Tanggal sesi tidak boleh di masa depan.
4. **Perbarui janji yang lewat**: bila klien tidak datang, buka janji › *Tidak hadir*; bila dibatalkan, pilih *Batalkan* dan isi alasan. Janji lewat yang belum diperbarui muncul di Beranda.
5. **Cari riwayat**: menu Pencarian. Ketik beberapa kata (semuanya harus cocok), misalnya `insomnia kerja`. Persempit dengan tanggal, risiko, atau jenis sesi.
6. **Alihkan klien ke terapis lain** *(admin)*: Klien › buka profil › *Alihkan terapis*.
7. **Tutup kasus**: ubah status klien menjadi *Selesai*. Klien yang sudah punya sesi atau janji **tidak bisa dihapus** agar rekam tetap utuh. Admin menghapus hanya untuk data salah input.

### Aturan jadwal
- Janji harus di dalam jam praktik (Pengaturan › Umum).
- Satu terapis tidak bisa punya dua janji beririsan, dan wajib ada **jeda minimal** (bawaan 10 menit) di antara janji.
- Satu klien tidak bisa punya dua janji beririsan.
- Hanya janji berstatus *Terjadwal* yang bisa diubah.

### Keamanan & privasi
- **Pembatasan akses** (Pengaturan › Umum, bawaan *Ya*): isi catatan sesi hanya bisa dibuka terapis penulisnya dan admin. Data klinis klien (keluhan, riwayat, obat, diagnosis) hanya terbuka bagi terapis utama dan admin. Catatan yang terkunci juga **tidak ikut hasil pencarian** dan laporan.
- Sandi disimpan sebagai hash. Sesi login berlaku 6 jam; 5 kali salah sandi mengunci akun 5 menit.
- Semua aksi tercatat di **Log aktivitas** (admin).
- **Admin dapat membuka semua catatan.** Beri peran admin hanya kepada orang yang memang berwenang.
- **Pemilik spreadsheet dan akun Google yang punya akses ke spreadsheet dapat membaca semua data** langsung dari Google Sheets. Pembatasan di atas hanya berlaku di dalam aplikasi.
- Bila Anda memilih akses web app *Siapa saja yang memiliki Akun Google*, aplikasi tetap meminta login akun aplikasi. Untuk praktik kecil, pilih akses yang paling sempit yang masih cocok dengan tim Anda.
- Hapus data contoh sebelum dipakai untuk klien nyata (Pengaturan › Data & Backup › *Buat database baru*).

## 4. Tampilan: warna, mode gelap, logo

Buka **Pengaturan › Tampilan**:
- Pilih salah satu dari 8 tema siap pakai (Kopi, Laut, Hutan, Senja, Anggur, Grafit, Mawar, Emas), atau atur **warna utama** dan **warna latar** sendiri.
- **Mode tampilan**: Terang, Gelap, atau Ikuti perangkat.
- **Logo**: PNG/SVG transparan paling bagus. Logo tampil di menu atas dan halaman login.
- **Gambar sampul beranda**: menggantikan ilustrasi bawaan.

Pratinjau berubah langsung. Klik **Simpan Tampilan** agar berlaku untuk semua pengguna.

## 5. Backup & ganti spreadsheet

Buka **Pengaturan › Data & Backup**:

| Fitur | Penjelasan |
|---|---|
| **Backup sekarang** | Menyalin utuh spreadsheet database (semua tabel, akun, logo, dan gambar) ke folder **"<Nama> — Backup"** di Google Drive Anda. |
| **Backup otomatis** | Harian (±01.00) atau setiap Senin. Backup otomatis lama yang melewati batas *simpan N terakhir* dipindah ke Sampah. |
| **Ganti / pulihkan database** | Daftar database dan backup di Drive. Anda juga bisa mencari spreadsheet berdasarkan nama atau menempel tautannya. Klik **Gunakan** untuk memakai file itu sebagai database aktif. Struktur dicek lebih dulu, sheet atau kolom yang kurang bisa dilengkapi otomatis, dan akun Anda bisa ikut disalin. |
| **Buat database baru** | Spreadsheet kosong baru, misalnya untuk tutup buku tahunan. Akun dan tampilan ikut disalin, dan data lama tetap aman di file lama. |

Catatan:
- Spreadsheet lama **tidak pernah dihapus** saat Anda mengganti database.
- Setelah database diganti, **semua pengguna lain diminta masuk ulang**, dan akun yang berlaku adalah akun di spreadsheet baru.
- Untuk memulihkan dari backup, pilih file backup › *Gunakan*. Centang *Backup database aktif terlebih dahulu* supaya kondisi sekarang tetap tersimpan.

### Darurat: spreadsheet database terhapus
1. Buka editor Apps Script, lalu file `Inti`.
2. Cari baris `var DARURAT_URL = '';` dan isi dengan URL spreadsheet backup.
3. Pilih fungsi **`daruratGantiDatabase`** di toolbar, lalu klik **Jalankan**.
4. Kosongkan lagi `DARURAT_URL`, lalu simpan.

---

## 6. Memperbarui kode tanpa kehilangan data

1. Tempel kode baru di editor, lalu simpan.
2. Klik **Terapkan › Kelola deployment › ✏️ Edit › Versi: Versi baru › Terapkan**.
3. URL tetap sama dan data aman. Bila versi baru menambah tabel atau kolom, sheet dan kolom yang kurang
   **ditambahkan otomatis** saat aplikasi pertama kali dipakai setelah update. Data lama tidak diubah.
4. Sebelum update besar, buat **Backup sekarang** dulu.

## 7. Batasan & tips

- Cocok untuk usaha kecil atau menengah: ribuan sampai puluhan ribu baris, dan beberapa pengguna bersamaan.
- Satu gambar maksimal ±1 MB setelah dikompres. Foto otomatis diperkecil ke sisi terpanjang 900 px.
- Batas Google: 10 juta sel per spreadsheet, 50.000 karakter per sel (karena itu gambar dipotong), dan waktu eksekusi 6 menit per permintaan.
- Setiap permintaan tulis dikunci (`LockService`) agar dua petugas tidak saling menimpa.
- Sesi login berlaku 6 jam. Setelah 5 kali gagal login, akun dikunci selama 5 menit.

## 8. Pemecahan masalah

| Gejala | Solusi |
|---|---|
| Halaman putih / "Gagal memuat" | Pastikan semua file HTML ada dan namanya persis `Index`, `Style`, `JsInti`, `JsHalaman`. |
| "Sheet … tidak ditemukan" | Sheet di spreadsheet terhapus atau berganti nama. Pakai *Ganti database* dengan opsi *Lengkapi struktur* pada file yang sama, atau pulihkan dari backup. |
| Tidak bisa login setelah ganti database | Akun yang berlaku adalah akun di spreadsheet baru. Gunakan opsi *Salin akun saya* saat mengganti database. |
| Backup otomatis tidak jalan | Simpan ulang jadwal di Pengaturan › Data & Backup, lalu cek menu **Pemicu** (⏰) di editor. |
| "Izin ditolak" ketika backup | Deploy ulang dengan manifes terbaru, lalu buka URL dan izinkan akses Drive. |
| "Di luar jam praktik" saat membuat janji | Sesuaikan *Jam praktik* di Pengaturan › Umum, atau pilih jam di dalam rentang itu. |
| "Bentrok dengan janji …" | Terapis atau klien sudah punya janji yang beririsan, atau jeda minimal antar janji belum terpenuhi. Pilih jam lain atau kurangi jeda di Pengaturan. |
| Sesi ditolak: "belum memiliki informed consent" | Buka data klien, centang *Informed consent*, lalu simpan. Atau matikan aturan wajib consent di Pengaturan › Umum. |
| Catatan sesi menampilkan 🔒 terkunci | Catatan itu milik terapis lain. Admin dapat membukanya atau mengalihkan klien ke terapis yang sesuai. |
