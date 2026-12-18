/**
 * ============================================================
 *  KONFIGURASI APLIKASI — RUANG KONSELING
 *  Catatan sesi, rekam klien, pencarian riwayat, dan jadwal janji temu
 *  untuk psikolog, terapis, dan konselor.
 *
 *  ATURAN PENTING (Apps Script memuat file satu per satu):
 *  - Isi file ini HANYA literal (objek/array/string/angka).
 *  - Jangan memanggil fungsi dari file lain di tingkat atas file.
 * ============================================================
 */

var APP = {
  kode: 'ruangkonseling',        // huruf kecil + angka saja. Penanda database & backup di Drive.
  nama: 'Ruang Konseling',
  tagline: 'Catatan Sesi & Rekam Klien untuk Praktisi Kesehatan Jiwa',
  versi: '1.0.0',
  ikon: 'med',
  tema: { primer: '#3f857d', latar: '#d3e5e1', mode: 'terang' },
  hero: {
    judul: 'Catatan sesi yang rapi, klien yang terjaga',
    lead: 'Simpan rekam klien, tulis catatan sesi terstruktur (S-O-A-P), cari riwayat dalam hitungan detik, dan atur jadwal janji temu tanpa bentrok. Semuanya tersimpan di Google Spreadsheet milik Anda sendiri.'
  },
  fitur: [
    ['Rekam klien', 'Data diri, keluhan utama, riwayat, diagnosis kerja, dan status informed consent.'],
    ['Catatan sesi S-O-A-P', 'Subjektif, Objektif, Asesmen, Rencana, plus mood, tingkat risiko, dan tugas rumah.'],
    ['Jadwal & pencarian', 'Janji temu bebas bentrok dan pencarian riwayat di seluruh klien dan catatan.'],
    ['Privasi catatan', 'Catatan klinis hanya bisa dibuka terapis pencatatnya dan admin.']
  ],
  contoh: 'Isi dengan data contoh fiktif (6 klien, 9 catatan sesi, 5 janji temu)'
};

/**
 * MODUL = tabel master dengan halaman + formulir otomatis.
 * Halaman "klien" ditimpa halaman kustom di JsHalaman (profil + riwayat),
 * tetapi formulir tambah/ubahnya tetap memakai definisi field di bawah.
 */
var MODUL = {
  klien: {
    label: 'Klien', tunggal: 'Klien',
    idKolom: 'id_klien', idPrefix: 'KL', idPad: 4,
    judul: 'nama', sub: 'jenis_layanan',
    tampilan: 'tabel',
    hapus: 'admin',
    field: [
      { k: 'nama', l: 'Nama lengkap', t: 'teks', wajib: 1, maks: 120 },
      { k: 'nama_panggilan', l: 'Nama panggilan', t: 'teks', maks: 40 },
      { k: 'jenis_kelamin', l: 'Jenis kelamin', t: 'pilihan', opsi: [['', 'Tidak disebutkan'], ['perempuan', 'Perempuan'], ['laki-laki', 'Laki-laki'], ['lainnya', 'Lainnya']] },
      { k: 'tgl_lahir', l: 'Tanggal lahir', t: 'tanggal' },
      { k: 'telepon', l: 'No. telepon / WhatsApp', t: 'telepon' },
      { k: 'email', l: 'Email', t: 'email' },
      { k: 'pekerjaan', l: 'Pekerjaan / pendidikan', t: 'teks', maks: 80 },
      { k: 'status_nikah', l: 'Status pernikahan', t: 'pilihan', opsi: [['', 'Tidak disebutkan'], ['lajang', 'Lajang'], ['menikah', 'Menikah'], ['bercerai', 'Bercerai'], ['janda_duda', 'Janda / duda']] },
      { k: 'alamat', l: 'Alamat', t: 'paragraf', penuh: 1, maks: 300 },
      { k: 'kontak_darurat', l: 'Kontak darurat (nama & hubungan)', t: 'teks', maks: 100 },
      { k: 'telp_darurat', l: 'Telepon kontak darurat', t: 'telepon' },
      { k: 'jenis_layanan', l: 'Jenis layanan', t: 'pilihan', opsi: [['individu', 'Individu'], ['pasangan', 'Pasangan'], ['keluarga', 'Keluarga'], ['anak_remaja', 'Anak & remaja'], ['kelompok', 'Kelompok']], awal: 'individu' },
      { k: 'terapis', l: 'Terapis utama', t: 'teks', baca: 1, maks: 30 },
      { k: 'rujukan', l: 'Sumber rujukan', t: 'teks', maks: 100, ket: 'Mis. dokter, sekolah, kantor, atau datang sendiri.' },
      { k: 'keluhan_utama', l: 'Keluhan utama', t: 'paragraf', penuh: 1, maks: 2000 },
      { k: 'riwayat', l: 'Riwayat psikologis / medis', t: 'paragraf', penuh: 1, maks: 2000, ket: 'Riwayat terapi sebelumnya, rawat inap, penyakit kronis, riwayat keluarga.' },
      { k: 'obat_saat_ini', l: 'Obat yang sedang dikonsumsi', t: 'paragraf', penuh: 1, maks: 600 },
      { k: 'diagnosis_kerja', l: 'Diagnosis kerja / formulasi kasus', t: 'paragraf', penuh: 1, maks: 2000 },
      { k: 'persetujuan', l: 'Informed consent sudah ditandatangani', t: 'ya_tidak', awal: 'tidak' },
      { k: 'tgl_persetujuan', l: 'Tanggal persetujuan', t: 'tanggal', ket: 'Diisi otomatis hari ini bila consent dicentang dan tanggal dikosongkan.' },
      { k: 'status', l: 'Status', t: 'pilihan', opsi: [['aktif', 'Aktif'], ['jeda', 'Jeda'], ['selesai', 'Selesai (terminasi)']], awal: 'aktif' },
      { k: 'catatan', l: 'Catatan administrasi', t: 'paragraf', penuh: 1, maks: 600 }
    ],
    kolomDaftar: ['nama', 'jenis_layanan', 'terapis', 'status'],
    cari: ['nama', 'nama_panggilan', 'telepon', 'email'],
    filter: ['status', 'jenis_layanan'],
    dipakai: [
      { tabel: 'sesi', kolom: 'id_klien', pesan: 'Klien ini sudah punya catatan sesi. Ubah statusnya menjadi Selesai agar rekam tetap utuh.' },
      { tabel: 'janji', kolom: 'id_klien', pesan: 'Klien ini sudah punya riwayat janji temu. Ubah statusnya menjadi Selesai agar rekam tetap utuh.' }
    ]
  }
};

/**
 * Tabel tanpa halaman CRUD otomatis. '*' = kolom teks (ID, tanggal, jam, username).
 *  sesi  : satu baris per catatan sesi (format S-O-A-P)
 *  janji : jadwal janji temu; status terjadwal | selesai | batal | tidak_hadir
 */
var SKEMA_EXTRA = {
  sesi: ['id_sesi*', 'id_klien*', 'id_janji*', 'tanggal*', 'jam_mulai*', 'durasi_menit', 'sesi_ke', 'jenis', 'modalitas', 'terapis*', 'mood_awal', 'mood_akhir', 'tingkat_risiko', 'tema', 'subjektif', 'objektif', 'asesmen', 'rencana', 'tugas_rumah', 'status', 'dibuat_pada*', 'diubah_pada*'],
  janji: ['id_janji*', 'id_klien*', 'tanggal*', 'jam_mulai*', 'jam_selesai*', 'jenis', 'modalitas', 'terapis*', 'status', 'catatan', 'id_sesi*', 'alasan_batal', 'dibuat_oleh*', 'dibuat_pada*', 'diubah_pada*']
};

/** Pengaturan khusus aplikasi (wizard langkah "Aturan" + Pengaturan > Umum). */
var PENGATURAN_APP = [
  { k: 'jam_buka', l: 'Jam praktik mulai', t: 'teks', awal: '08:00', maks: 5, ket: 'Format HH:MM (24 jam). Janji di luar jam praktik ditolak.' },
  { k: 'jam_tutup', l: 'Jam praktik selesai', t: 'teks', awal: '20:00', maks: 5, ket: 'Format HH:MM (24 jam).' },
  { k: 'durasi_bawaan', l: 'Durasi sesi bawaan (menit)', t: 'angka', awal: '50', min: 15, max: 240 },
  { k: 'jeda_menit', l: 'Jeda minimal antar janji terapis (menit)', t: 'angka', awal: '10', min: 0, max: 120 },
  { k: 'wajib_persetujuan', l: 'Wajib informed consent sebelum mencatat sesi', t: 'pilihan', awal: 'ya', opsi: [['ya', 'Ya, tolak bila belum ada'], ['tidak', 'Tidak wajib']] },
  { k: 'batasi_catatan', l: 'Batasi akses catatan klinis', t: 'pilihan', awal: 'ya', opsi: [['ya', 'Hanya terapis pencatat dan admin'], ['tidak', 'Semua pengguna aplikasi']], ket: 'Berlaku untuk isi catatan sesi dan data klinis klien (keluhan, riwayat, obat, diagnosis).' },
  { k: 'hari_tak_aktif', l: 'Tandai klien aktif tanpa sesi setelah (hari)', t: 'angka', awal: '30', min: 7, max: 365 }
];

/** Menu atas. [kunci, label, ikon, 'admin' (opsional)] */
var MENU = [
  ['beranda', 'Beranda', 'home'],
  ['janji', 'Jadwal', 'calendar'],
  ['sesi', 'Catatan Sesi', 'book'],
  ['klien', 'Klien', 'users'],
  ['cari', 'Pencarian', 'db'],
  ['laporan', 'Laporan', 'chart'],
  ['pengguna', 'Pengguna', 'users', 'admin'],
  ['pengaturan', 'Pengaturan', 'gear', 'admin']
];
