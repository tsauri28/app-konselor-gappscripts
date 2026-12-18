/**
 * ============================================================
 *  LOGIKA DOMAIN — RUANG KONSELING
 *  - klien (MODUL generik) + HOOK: kunci akses data klinis, hitung ringkasan
 *  - sesi   : catatan sesi format S-O-A-P, mood 1–10, tingkat risiko
 *  - janji  : jadwal janji temu tanpa bentrok (terapis & klien), jam praktik
 *  - cari   : pencarian riwayat lintas klien dan catatan sesi
 *  - laporan: rekap periode (hanya angka, tanpa isi catatan klinis)
 *  Semua handler menerima (p, s): p = parameter dari UI, s = sesi {u, n, r}.
 * ============================================================
 */

var HANDLER_DOMAIN = {
  dashboard:    { fn: aksiDashboard_ },
  terapis_list: { fn: aksiTerapisList_ },
  klien_profil: { fn: aksiKlienProfil_ },
  klien_terapis:{ fn: aksiKlienTerapis_, tulis: 1, admin: 1 },
  sesi_list:    { fn: aksiSesiList_ },
  sesi_get:     { fn: aksiSesiGet_ },
  sesi_simpan:  { fn: aksiSesiSimpan_, tulis: 1 },
  janji_list:   { fn: aksiJanjiList_ },
  janji_simpan: { fn: aksiJanjiSimpan_, tulis: 1 },
  janji_status: { fn: aksiJanjiStatus_, tulis: 1 },
  cari:         { fn: aksiCari_ },
  laporan:      { fn: aksiLaporan_ }
};

var JENIS_SESI = { intake: 'Asesmen awal', sesi: 'Sesi rutin', evaluasi: 'Evaluasi', tindak_lanjut: 'Tindak lanjut', darurat: 'Sesi darurat' };
var MODALITAS = { tatap_muka: 'Tatap muka', daring: 'Daring', telepon: 'Telepon' };
var RISIKO = { tidak_ada: 'Tidak ada', rendah: 'Rendah', sedang: 'Sedang', tinggi: 'Tinggi' };
var URUT_RISIKO = { tidak_ada: 0, rendah: 1, sedang: 2, tinggi: 3 };
var STATUS_JANJI = { terjadwal: 'Terjadwal', selesai: 'Selesai', batal: 'Dibatalkan', tidak_hadir: 'Tidak hadir' };
var KOLOM_KLINIS = ['keluhan_utama', 'riwayat', 'obat_saat_ini', 'diagnosis_kerja'];

/* ============================================================
 *  Util domain
 * ============================================================ */
function adm_(s) { return s.r === 'admin'; }
/** Catatan sesi: boleh dibuka admin, penulisnya, atau semua bila pembatasan dimatikan. */
function bolehSesi_(terapis, s, cfg) { return adm_(s) || cfg.batasi_catatan !== 'ya' || String(terapis) === String(s.u); }
/** Data klinis klien: boleh dibuka admin, terapis utama, atau semua bila pembatasan dimatikan. */
function bolehKlien_(k, s, cfg) { return adm_(s) || cfg.batasi_catatan !== 'ya' || !k.terapis || String(k.terapis) === String(s.u); }
function teks_(v, maks) { return String(v === undefined || v === null ? '' : v).trim().slice(0, maks); }

function tglValid_(t, label) {
  t = String(t || '');
  var d = /^\d{4}-\d{2}-\d{2}$/.test(t) ? new Date(t + 'T00:00:00Z') : null;
  if (!d || isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== t) throw new Error((label || 'Tanggal') + ' tidak valid.');
  return t;
}
function menitJam_(v, label) {
  var m = String(v === undefined || v === null ? '' : v).match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!m) throw new Error((label || 'Jam') + ' harus berformat HH:MM (contoh 09:30).');
  return Number(m[1]) * 60 + Number(m[2]);
}
function menitAman_(v) { try { return menitJam_(v); } catch (e) { return 0; } }
function jamDari_(m) { var h = Math.floor(m / 60), mm = m % 60; return ('0' + h).slice(-2) + ':' + ('0' + mm).slice(-2); }
function jamPraktik_(cfg) {
  var a = 480, b = 1200;
  try { a = menitJam_(cfg.jam_buka); b = menitJam_(cfg.jam_tutup); } catch (e) { a = 480; b = 1200; }
  if (b <= a) { a = 480; b = 1200; }
  return { buka: a, tutup: b };
}
function usia_(tgl) {
  tgl = String(tgl || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl)) return '';
  var t = hariIni_(), y = Number(t.slice(0, 4)) - Number(tgl.slice(0, 4));
  if (t.slice(5) < tgl.slice(5)) y--;
  return y >= 0 ? y : '';
}
function mapNama_() { var o = {}; all_('pengguna').forEach(function (u) { o[u.username] = u.nama || u.username; }); return o; }
function rata_(arr) {
  var a = arr.filter(function (x) { return x !== '' && x !== undefined && x !== null && isFinite(Number(x)); });
  return a.length ? Math.round(sum_(a, function (x) { return x; }) / a.length * 10) / 10 : '';
}
function urutDesc_(a, b) { var x = a.tanggal + ' ' + a.jam_mulai, y = b.tanggal + ' ' + b.jam_mulai; return x < y ? 1 : x > y ? -1 : 0; }
function urutAsc_(a, b) { return -urutDesc_(a, b); }
function tokens_(q) { return String(q || '').toLowerCase().split(/\s+/).filter(function (t) { return t.length > 0; }); }
function semuaToken_(teks, tokens) { var low = String(teks || '').toLowerCase(); return tokens.every(function (t) { return low.indexOf(t) >= 0; }); }
function mengandung_(teks, tokens) { var low = String(teks || '').toLowerCase(); return tokens.some(function (t) { return low.indexOf(t) >= 0; }); }
function potong_(teks, tokens, lebar) {
  teks = String(teks || '').replace(/\s+/g, ' ').trim();
  var low = teks.toLowerCase(), pos = -1;
  tokens.forEach(function (t) { var j = low.indexOf(t); if (j >= 0 && (pos < 0 || j < pos)) pos = j; });
  if (pos < 0) pos = 0;
  var a = Math.max(0, pos - Math.floor(lebar / 3)), b = Math.min(teks.length, a + lebar);
  return (a > 0 ? '…' : '') + teks.slice(a, b) + (b < teks.length ? '…' : '');
}

function redaksiKlien_(k, s, cfg) {
  var lihat = bolehKlien_(k, s, cfg);
  if (!lihat) KOLOM_KLINIS.forEach(function (c) { k[c] = ''; });
  k.terkunci = !lihat;
  return k;
}

/** Tampilan satu catatan sesi, dengan penyaringan akses. penuh = sertakan isi S-O-A-P. */
function tampilSesi_(x, s, cfg, K, U, penuh) {
  var lihat = bolehSesi_(x.terapis, s, cfg), k = K[x.id_klien] || {};
  var o = {
    id_sesi: x.id_sesi, id_klien: x.id_klien, nama_klien: k.nama || '(klien dihapus)', id_janji: x.id_janji,
    tanggal: x.tanggal, jam_mulai: x.jam_mulai, durasi_menit: num_(x.durasi_menit), sesi_ke: num_(x.sesi_ke),
    jenis: x.jenis, jenis_label: JENIS_SESI[x.jenis] || x.jenis,
    modalitas: x.modalitas, modalitas_label: MODALITAS[x.modalitas] || x.modalitas,
    terapis: x.terapis, nama_terapis: U[x.terapis] || x.terapis,
    tingkat_risiko: x.tingkat_risiko, risiko_label: RISIKO[x.tingkat_risiko] || x.tingkat_risiko,
    terkunci: !lihat, bisa_ubah: adm_(s) || String(x.terapis) === String(s.u),
    mood_awal: lihat && x.mood_awal !== '' ? num_(x.mood_awal) : '',
    mood_akhir: lihat && x.mood_akhir !== '' ? num_(x.mood_akhir) : '',
    tema: lihat ? x.tema : '',
    ada_catatan: !!(x.subjektif || x.objektif || x.asesmen || x.rencana)
  };
  if (penuh) ['subjektif', 'objektif', 'asesmen', 'rencana', 'tugas_rumah'].forEach(function (c) { o[c] = lihat ? x[c] : ''; });
  return o;
}

function tampilJanji_(j, K, U) {
  var k = K[j.id_klien] || {};
  return {
    id_janji: j.id_janji, id_klien: j.id_klien, nama_klien: k.nama || '(klien dihapus)', tanggal: j.tanggal,
    jam_mulai: j.jam_mulai, jam_selesai: j.jam_selesai, durasi_menit: Math.max(0, menitAman_(j.jam_selesai) - menitAman_(j.jam_mulai)),
    jenis: j.jenis, jenis_label: JENIS_SESI[j.jenis] || j.jenis, modalitas: j.modalitas, modalitas_label: MODALITAS[j.modalitas] || j.modalitas,
    terapis: j.terapis, nama_terapis: U[j.terapis] || j.terapis, status: j.status, status_label: STATUS_JANJI[j.status] || j.status,
    catatan: j.catatan, id_sesi: j.id_sesi, alasan_batal: j.alasan_batal, terlewat: j.status === 'terjadwal' && j.tanggal < hariIni_()
  };
}

/* ============================================================
 *  HOOK untuk MODUL klien
 * ============================================================ */
var HOOK = {
  klien: {
    sebelumSimpan: function (data, lama, s) {
      var cfg = cfg_();
      if (lama && !bolehKlien_(lama, s, cfg)) throw new Error('Data klien ini hanya dapat diubah oleh terapis utamanya atau admin.');
      if (!lama) data.terapis = s.u;   // terapis utama = pembuat; admin dapat mengalihkan lewat klien_terapis
      if (data.tgl_lahir && data.tgl_lahir > hariIni_()) throw new Error('Tanggal lahir tidak boleh di masa depan.');
      if (data.tgl_persetujuan && data.tgl_persetujuan > hariIni_()) throw new Error('Tanggal persetujuan tidak boleh di masa depan.');
      if (data.persetujuan === 'ya' && !data.tgl_persetujuan) data.tgl_persetujuan = (lama && lama.tgl_persetujuan) || hariIni_();
    },
    daftar: function (rows, s) {
      var cfg = cfg_(), today = hariIni_(), jml = {}, terakhir = {}, berikut = {};
      all_('sesi').forEach(function (x) {
        jml[x.id_klien] = (jml[x.id_klien] || 0) + 1;
        if (!terakhir[x.id_klien] || x.tanggal > terakhir[x.id_klien]) terakhir[x.id_klien] = x.tanggal;
      });
      all_('janji').forEach(function (j) {
        if (j.status !== 'terjadwal' || j.tanggal < today) return;
        var kunci = j.tanggal + ' ' + j.jam_mulai;
        if (!berikut[j.id_klien] || kunci < berikut[j.id_klien]) berikut[j.id_klien] = kunci;
      });
      var U = mapNama_();
      rows.forEach(function (k) {
        k.jumlah_sesi = jml[k.id_klien] || 0;
        k.sesi_terakhir = terakhir[k.id_klien] || '';
        k.janji_berikut = berikut[k.id_klien] || '';
        k.usia = usia_(k.tgl_lahir);
        k.nama_terapis = U[k.terapis] || k.terapis || '';
        redaksiKlien_(k, s, cfg);
      });
      return rows;
    }
  }
};

/* ============================================================
 *  Referensi untuk formulir
 * ============================================================ */
function aksiTerapisList_(p, s) {
  return all_('pengguna').filter(function (u) { return String(u.aktif) === 'ya'; })
    .map(function (u) { return { username: u.username, nama: u.nama || u.username, role: u.role }; });
}

/* ============================================================
 *  Catatan sesi (S-O-A-P)
 * ============================================================ */
function normMood_(v, label) {
  if (v === '' || v === undefined || v === null) return '';
  var n = Number(v);
  if (!isFinite(n) || n < 1 || n > 10 || Math.round(n) !== n) throw new Error(label + ' harus bilangan bulat 1–10.');
  return n;
}
function normTema_(v) {
  return String(v || '').split(/[,;]+/).map(function (t) { return t.trim().slice(0, 30); }).filter(function (t) { return t; }).slice(0, 8).join(', ');
}

function aksiSesiSimpan_(p, s) { return simpanSesi_(p, s); }

function simpanSesi_(p, s) {
  var cfg = cfg_(), lama = null, id = String(p.id_sesi || '');
  if (id) {
    lama = all_('sesi').filter(function (x) { return x.id_sesi === id; })[0];
    if (!lama) throw new Error('Catatan sesi tidak ditemukan.');
    if (!adm_(s) && String(lama.terapis) !== String(s.u)) throw new Error('Catatan ini hanya dapat diubah oleh terapis yang menulisnya atau admin.');
  }
  var idKlien = lama ? lama.id_klien : String(p.id_klien || '');
  var klien = all_('klien').filter(function (k) { return k.id_klien === idKlien; })[0];
  if (!klien) throw new Error('Pilih klien terlebih dahulu.');
  if (!lama && cfg.wajib_persetujuan === 'ya' && klien.persetujuan !== 'ya') {
    throw new Error('Klien "' + klien.nama + '" belum memiliki informed consent. Centang "Informed consent" di data klien lebih dulu, atau matikan aturan ini di Pengaturan.');
  }

  var tanggal = tglValid_(p.tanggal || hariIni_(), 'Tanggal sesi');
  if (tanggal > hariIni_()) throw new Error('Tanggal sesi tidak boleh di masa depan.');
  var jam = jamDari_(menitJam_(p.jam_mulai, 'Jam mulai'));
  var durasi = Math.round(Number(p.durasi_menit === undefined || p.durasi_menit === '' ? cfg.durasi_bawaan : p.durasi_menit));
  if (!isFinite(durasi) || durasi < 5 || durasi > 480) throw new Error('Durasi sesi harus antara 5 dan 480 menit.');
  var jenis = String(p.jenis || 'sesi'); if (!JENIS_SESI[jenis]) throw new Error('Jenis sesi tidak valid.');
  var modal = String(p.modalitas || 'tatap_muka'); if (!MODALITAS[modal]) throw new Error('Modalitas sesi tidak valid.');
  var risiko = String(p.tingkat_risiko || 'tidak_ada'); if (!RISIKO[risiko]) throw new Error('Tingkat risiko tidak valid.');
  var moodA = normMood_(p.mood_awal, 'Mood awal'), moodB = normMood_(p.mood_akhir, 'Mood akhir');

  var isi = {
    subjektif: teks_(p.subjektif, 3000), objektif: teks_(p.objektif, 3000), asesmen: teks_(p.asesmen, 3000),
    rencana: teks_(p.rencana, 3000), tugas_rumah: teks_(p.tugas_rumah, 1000), tema: normTema_(p.tema)
  };
  if (!isi.subjektif && !isi.objektif && !isi.asesmen && !isi.rencana) throw new Error('Isi minimal satu bagian catatan (Subjektif, Objektif, Asesmen, atau Rencana).');

  var janji = null;
  if (!lama && p.id_janji) {
    janji = all_('janji').filter(function (j) { return j.id_janji === String(p.id_janji); })[0];
    if (!janji) throw new Error('Janji temu tidak ditemukan.');
    if (janji.id_klien !== idKlien) throw new Error('Janji temu tersebut milik klien lain.');
    if (janji.status !== 'terjadwal') throw new Error('Janji temu ini sudah diproses (' + (STATUS_JANJI[janji.status] || janji.status) + ').');
    if (!adm_(s) && String(janji.terapis) !== String(s.u)) throw new Error('Janji temu ini milik terapis lain.');
  }

  var patch = {
    tanggal: tanggal, jam_mulai: jam, durasi_menit: durasi, jenis: jenis, modalitas: modal, tingkat_risiko: risiko,
    mood_awal: moodA, mood_akhir: moodB, tema: isi.tema, subjektif: isi.subjektif, objektif: isi.objektif,
    asesmen: isi.asesmen, rencana: isi.rencana, tugas_rumah: isi.tugas_rumah
  };
  if (lama) {
    patch.diubah_pada = sekarang_();
    update_('sesi', 'id_sesi', id, patch);
    log_(s.u, 'sesi_ubah', id + ' ' + klien.nama);
    return { id_sesi: id, sesi_ke: num_(lama.sesi_ke) };
  }
  var sesiKe = all_('sesi').filter(function (x) { return x.id_klien === idKlien; }).length + 1;
  id = nextId_('sesi', 'id_sesi', 'SS', 6).make(1);
  patch.id_sesi = id; patch.id_klien = idKlien; patch.id_janji = janji ? janji.id_janji : '';
  patch.sesi_ke = sesiKe; patch.terapis = janji ? janji.terapis : s.u; patch.status = 'tercatat';
  patch.dibuat_pada = sekarang_(); patch.diubah_pada = '';
  insert_('sesi', patch);
  if (janji) update_('janji', 'id_janji', janji.id_janji, { status: 'selesai', id_sesi: id, diubah_pada: sekarang_() });
  log_(s.u, 'sesi_tambah', id + ' ' + klien.nama + ' ke-' + sesiKe);
  return { id_sesi: id, sesi_ke: sesiKe };
}

function aksiSesiList_(p, s) {
  var cfg = cfg_(), K = idx_(all_('klien'), 'id_klien'), U = mapNama_();
  var dari = String(p.dari || ''), sampai = String(p.sampai || ''), idk = String(p.id_klien || ''), rk = String(p.risiko || '');
  return all_('sesi').filter(function (x) {
    return (!dari || x.tanggal >= dari) && (!sampai || x.tanggal <= sampai) && (!idk || x.id_klien === idk) && (!rk || x.tingkat_risiko === rk);
  }).sort(urutDesc_).slice(0, 500).map(function (x) { return tampilSesi_(x, s, cfg, K, U, false); });
}

function aksiSesiGet_(p, s) {
  if (!p.id_sesi) return null;
  var x = all_('sesi').filter(function (r) { return r.id_sesi === String(p.id_sesi || ''); })[0];
  if (!x) throw new Error('Catatan sesi tidak ditemukan.');
  return tampilSesi_(x, s, cfg_(), idx_(all_('klien'), 'id_klien'), mapNama_(), true);
}

/* ============================================================
 *  Profil klien + riwayat
 * ============================================================ */
/** Alihkan terapis utama klien (admin). */
function aksiKlienTerapis_(p, s) {
  var k = all_('klien').filter(function (x) { return x.id_klien === String(p.id_klien || ''); })[0];
  if (!k) throw new Error('Klien tidak ditemukan.');
  var t = String(p.terapis || '').trim().toLowerCase();
  var u = all_('pengguna').filter(function (x) { return x.username === t && String(x.aktif) === 'ya'; })[0];
  if (!u) throw new Error('Terapis tidak ditemukan atau nonaktif.');
  update_('klien', 'id_klien', k.id_klien, { terapis: t, diubah_pada: sekarang_() });
  log_(s.u, 'klien_terapis', k.id_klien + ' → ' + t);
  return { terapis: t };
}

function aksiKlienProfil_(p, s) {
  if (!p.id_klien) return null;
  var cfg = cfg_(), K = idx_(all_('klien'), 'id_klien'), U = mapNama_(), today = hariIni_();
  var k = K[String(p.id_klien || '')];
  if (!k) throw new Error('Klien tidak ditemukan.');
  k = redaksiKlien_(k, s, cfg);
  k.usia = usia_(k.tgl_lahir); k.nama_terapis = U[k.terapis] || k.terapis || '';
  var ses = all_('sesi').filter(function (x) { return x.id_klien === k.id_klien; }).sort(urutAsc_)
    .map(function (x) { return tampilSesi_(x, s, cfg, K, U, true); });
  var jj = all_('janji').filter(function (j) { return j.id_klien === k.id_klien; }).sort(urutDesc_)
    .map(function (j) { return tampilJanji_(j, K, U); });
  var berikut = jj.filter(function (j) { return j.status === 'terjadwal' && j.tanggal >= today; }).sort(urutAsc_)[0] || null;
  var risikoMax = '';
  ses.forEach(function (x) { if (!risikoMax || URUT_RISIKO[x.tingkat_risiko] > URUT_RISIKO[risikoMax]) risikoMax = x.tingkat_risiko; });
  return {
    klien: k,
    sesi: ses.slice().reverse(),
    janji: jj,
    mood: ses.filter(function (x) { return x.mood_awal !== '' || x.mood_akhir !== ''; }).map(function (x) { return { tanggal: x.tanggal, sesi_ke: x.sesi_ke, awal: x.mood_awal, akhir: x.mood_akhir }; }),
    ringkasan: {
      jumlah_sesi: ses.length, sesi_pertama: ses.length ? ses[0].tanggal : '', sesi_terakhir: ses.length ? ses[ses.length - 1].tanggal : '',
      risiko_tertinggi: risikoMax, risiko_label: risikoMax ? RISIKO[risikoMax] : '', janji_berikut: berikut,
      selesai: jj.filter(function (j) { return j.status === 'selesai'; }).length,
      batal: jj.filter(function (j) { return j.status === 'batal'; }).length,
      tidak_hadir: jj.filter(function (j) { return j.status === 'tidak_hadir'; }).length
    }
  };
}

/* ============================================================
 *  Janji temu
 * ============================================================ */
function aksiJanjiSimpan_(p, s) {
  var cfg = cfg_(), lama = null, id = String(p.id_janji || '');
  if (id) {
    lama = all_('janji').filter(function (j) { return j.id_janji === id; })[0];
    if (!lama) throw new Error('Janji temu tidak ditemukan.');
    if (lama.status !== 'terjadwal') throw new Error('Hanya janji berstatus Terjadwal yang bisa diubah.');
  }
  var idKlien = lama ? lama.id_klien : String(p.id_klien || '');
  var klien = all_('klien').filter(function (k) { return k.id_klien === idKlien; })[0];
  if (!klien) throw new Error('Pilih klien terlebih dahulu.');
  if (klien.status === 'selesai') throw new Error('Klien "' + klien.nama + '" berstatus Selesai. Ubah statusnya menjadi Aktif bila ingin menjadwalkan lagi.');

  var tanggal = tglValid_(p.tanggal, 'Tanggal janji');
  if (tanggal < hariIni_()) throw new Error('Tanggal janji sudah lewat.');
  var a = menitJam_(p.jam_mulai, 'Jam mulai'), b;
  if (p.jam_selesai) b = menitJam_(p.jam_selesai, 'Jam selesai');
  else {
    var d = Math.round(Number(p.durasi_menit === undefined || p.durasi_menit === '' ? cfg.durasi_bawaan : p.durasi_menit));
    if (!isFinite(d) || d < 5 || d > 480) throw new Error('Durasi harus antara 5 dan 480 menit.');
    b = a + d;
  }
  if (b <= a) throw new Error('Jam selesai harus setelah jam mulai.');
  if (b > 1440) throw new Error('Janji tidak boleh melewati tengah malam.');
  var ops = jamPraktik_(cfg);
  if (a < ops.buka || b > ops.tutup) throw new Error('Di luar jam praktik (' + jamDari_(ops.buka) + '–' + jamDari_(ops.tutup) + ').');

  var terapis = String(p.terapis || (lama && lama.terapis) || s.u).trim().toLowerCase();
  if (!lama || terapis !== String(lama.terapis)) {
    var u = all_('pengguna').filter(function (x) { return x.username === terapis && String(x.aktif) === 'ya'; })[0];
    if (!u) throw new Error('Terapis tidak ditemukan atau nonaktif.');
  }
  var jenis = String(p.jenis || 'sesi'); if (!JENIS_SESI[jenis]) throw new Error('Jenis sesi tidak valid.');
  var modal = String(p.modalitas || 'tatap_muka'); if (!MODALITAS[modal]) throw new Error('Modalitas tidak valid.');
  cekBentrokJanji_(tanggal, a, b, terapis, idKlien, id, num_(cfg.jeda_menit));

  var data = {
    tanggal: tanggal, jam_mulai: jamDari_(a), jam_selesai: jamDari_(b), jenis: jenis, modalitas: modal, terapis: terapis,
    catatan: teks_(p.catatan, 300), diubah_pada: sekarang_()
  };
  if (lama) {
    update_('janji', 'id_janji', id, data);
    log_(s.u, 'janji_ubah', id + ' ' + klien.nama + ' ' + tanggal + ' ' + data.jam_mulai);
    return { id_janji: id };
  }
  id = nextId_('janji', 'id_janji', 'JN', 6).make(1);
  data.id_janji = id; data.id_klien = idKlien; data.status = 'terjadwal'; data.id_sesi = ''; data.alasan_batal = '';
  data.dibuat_oleh = s.u; data.dibuat_pada = sekarang_(); data.diubah_pada = '';
  insert_('janji', data);
  log_(s.u, 'janji_tambah', id + ' ' + klien.nama + ' ' + tanggal + ' ' + data.jam_mulai);
  return { id_janji: id };
}

/** Tolak bila terapis atau klien sudah punya janji terjadwal yang beririsan (terapis: termasuk jeda minimal). */
function cekBentrokJanji_(tanggal, a, b, terapis, idKlien, kecualiId, jeda) {
  var K = idx_(all_('klien'), 'id_klien');
  all_('janji').filter(function (j) { return j.tanggal === tanggal && j.status === 'terjadwal' && j.id_janji !== kecualiId; }).forEach(function (j) {
    var c = menitAman_(j.jam_mulai), d = menitAman_(j.jam_selesai), rentang = j.jam_mulai + '–' + j.jam_selesai;
    var namaK = (K[j.id_klien] || {}).nama || j.id_klien;
    if (j.id_klien === idKlien && a < d && c < b) throw new Error('Klien ini sudah punya janji lain pada ' + rentang + ' (' + j.id_janji + ').');
    if (String(j.terapis) === String(terapis) && a < d + jeda && c < b + jeda) {
      throw new Error('Bentrok dengan janji ' + j.id_janji + ' (' + rentang + ', ' + namaK + ')' + (jeda ? '. Jeda minimal antar janji: ' + jeda + ' menit.' : '.'));
    }
  });
}

function aksiJanjiStatus_(p, s) {
  var j = all_('janji').filter(function (x) { return x.id_janji === String(p.id_janji || ''); })[0];
  if (!j) throw new Error('Janji temu tidak ditemukan.');
  var ke = String(p.ke || '');
  if (['batal', 'tidak_hadir'].indexOf(ke) < 0) throw new Error('Status tujuan tidak valid. Janji menjadi Selesai lewat pencatatan sesi.');
  if (j.status !== 'terjadwal') throw new Error('Janji ini sudah berstatus ' + (STATUS_JANJI[j.status] || j.status) + '.');
  if (ke === 'tidak_hadir' && j.tanggal > hariIni_()) throw new Error('Janji belum berlangsung, belum bisa ditandai tidak hadir.');
  update_('janji', 'id_janji', j.id_janji, { status: ke, alasan_batal: teks_(p.alasan, 200), diubah_pada: sekarang_() });
  log_(s.u, 'janji_' + ke, j.id_janji);
  return { status: ke };
}

function aksiJanjiList_(p, s) {
  var K = idx_(all_('klien'), 'id_klien'), U = mapNama_(), today = hariIni_();
  var dari = String(p.dari || today), sampai = String(p.sampai || tambahHari_(today, 30));
  var ter = String(p.terapis || ''), st = String(p.status || ''), idk = String(p.id_klien || '');
  return all_('janji').filter(function (j) {
    return j.tanggal >= dari && j.tanggal <= sampai && (!ter || j.terapis === ter) && (!st || j.status === st) && (!idk || j.id_klien === idk);
  }).sort(urutAsc_).slice(0, 1000).map(function (j) { return tampilJanji_(j, K, U); });
}

/* ============================================================
 *  Dashboard
 * ============================================================ */
function aksiDashboard_(p, s) {
  var cfg = cfg_(), today = hariIni_(), bulan = today.slice(0, 7), K = idx_(all_('klien'), 'id_klien'), U = mapNama_();
  var janjiSaya = all_('janji').filter(function (j) { return bolehSesi_(j.terapis, s, cfg); });
  var sesiSaya = all_('sesi').filter(function (x) { return bolehSesi_(x.terapis, s, cfg); });
  var klienBoleh = all_('klien').filter(function (k) { return bolehKlien_(k, s, cfg); });
  var aktif = klienBoleh.filter(function (k) { return k.status === 'aktif'; });

  // tren 14 hari
  var hari = [], peta = {};
  for (var i = 13; i >= 0; i--) { var d = tambahHari_(today, -i); peta[d] = { tgl: d, sesi: 0, absen: 0 }; hari.push(peta[d]); }
  sesiSaya.forEach(function (x) { if (peta[x.tanggal]) peta[x.tanggal].sesi++; });
  janjiSaya.forEach(function (j) { if (peta[j.tanggal] && (j.status === 'batal' || j.status === 'tidak_hadir')) peta[j.tanggal].absen++; });

  // kehadiran 30 hari
  var dari30 = tambahHari_(today, -30), selesai = 0, batal = 0, absen = 0;
  janjiSaya.forEach(function (j) {
    if (j.tanggal < dari30 || j.tanggal > today) return;
    if (j.status === 'selesai') selesai++; else if (j.status === 'batal') batal++; else if (j.status === 'tidak_hadir') absen++;
  });
  var diproses = selesai + batal + absen;

  // perlu perhatian
  var sesiPer = {};
  all_('sesi').forEach(function (x) { (sesiPer[x.id_klien] = sesiPer[x.id_klien] || []).push(x); });
  var punyaJanji = {};
  all_('janji').forEach(function (j) { if (j.status === 'terjadwal' && j.tanggal >= today) punyaJanji[j.id_klien] = 1; });
  var risiko = [], lama = [], tanpaConsent = [];
  aktif.forEach(function (k) {
    var ss = (sesiPer[k.id_klien] || []).sort(urutDesc_), last = ss[0];
    if (last && URUT_RISIKO[last.tingkat_risiko] >= 2 && selisih_(last.tanggal, today) <= 60) {
      risiko.push({ id_klien: k.id_klien, nama: k.nama, tingkat: last.tingkat_risiko, label: RISIKO[last.tingkat_risiko], tanggal: last.tanggal, nama_terapis: U[last.terapis] || last.terapis });
    }
    var acuan = last ? last.tanggal : String(k.dibuat_pada || '').slice(0, 10);
    if (acuan && !punyaJanji[k.id_klien] && selisih_(acuan, today) > cfg.hari_tak_aktif) {
      lama.push({ id_klien: k.id_klien, nama: k.nama, hari: selisih_(acuan, today), terakhir: last ? last.tanggal : '' });
    }
    if (k.persetujuan !== 'ya') tanpaConsent.push({ id_klien: k.id_klien, nama: k.nama });
  });
  risiko.sort(function (a, b) { return URUT_RISIKO[b.tingkat] - URUT_RISIKO[a.tingkat] || (a.tanggal < b.tanggal ? 1 : -1); });
  lama.sort(function (a, b) { return b.hari - a.hari; });

  return {
    stats: {
      klien_aktif: aktif.length,
      sesi_bulan: sesiSaya.filter(function (x) { return x.tanggal.slice(0, 7) === bulan; }).length,
      janji_hari_ini: janjiSaya.filter(function (j) { return j.tanggal === today && j.status !== 'batal'; }).length,
      janji_7hari: janjiSaya.filter(function (j) { return j.status === 'terjadwal' && j.tanggal >= today && j.tanggal <= tambahHari_(today, 6); }).length,
      klien_baru_bulan: klienBoleh.filter(function (k) { return String(k.dibuat_pada).slice(0, 7) === bulan; }).length,
      kehadiran30: diproses ? Math.round(selesai / diproses * 100) : null
    },
    tren: hari,
    hari_ini: janjiSaya.filter(function (j) { return j.tanggal === today; }).sort(urutAsc_).map(function (j) { return tampilJanji_(j, K, U); }),
    risiko: risiko.slice(0, 8), lama: lama.slice(0, 8), tanpa_consent: tanpaConsent.slice(0, 8),
    belum_diproses: janjiSaya.filter(function (j) { return j.status === 'terjadwal' && j.tanggal < today; }).sort(urutDesc_).slice(0, 8).map(function (j) { return tampilJanji_(j, K, U); }),
    terbaru: sesiSaya.sort(urutDesc_).slice(0, 6).map(function (x) { return tampilSesi_(x, s, cfg, K, U, false); }),
    hari_tak_aktif: cfg.hari_tak_aktif
  };
}

/* ============================================================
 *  Pencarian riwayat
 * ============================================================ */
function aksiCari_(p, s) {
  var cfg = cfg_(), q = String(p.q || '').trim(), tk = tokens_(q);
  var dari = String(p.dari || ''), sampai = String(p.sampai || ''), rk = String(p.risiko || ''), jenis = String(p.jenis || '');
  var cakupan = String(p.cakupan || 'semua');
  if (!tk.length && !dari && !sampai && !rk && !jenis) return { q: q, tokens: [], klien: [], sesi: [], total_klien: 0, total_sesi: 0 };
  if (tk.length && q.length < 2) throw new Error('Kata kunci minimal 2 huruf.');
  if (dari && sampai && dari > sampai) throw new Error('Tanggal awal harus sebelum tanggal akhir.');
  var K = idx_(all_('klien'), 'id_klien'), U = mapNama_();
  var filterSesi = !!(dari || sampai || rk || jenis);
  var hasil = { q: q, tokens: tk, klien: [], sesi: [], total_klien: 0, total_sesi: 0 };

  if (cakupan !== 'sesi' && !filterSesi && tk.length) {
    var dasar = [['nama', 'Nama'], ['nama_panggilan', 'Panggilan'], ['telepon', 'Telepon'], ['email', 'Email'], ['pekerjaan', 'Pekerjaan'], ['id_klien', 'ID'], ['catatan', 'Catatan admin']];
    var klinis = [['keluhan_utama', 'Keluhan utama'], ['riwayat', 'Riwayat'], ['obat_saat_ini', 'Obat'], ['diagnosis_kerja', 'Diagnosis']];
    var daftar = [];
    all_('klien').forEach(function (k) {
      var kolom = dasar.concat(bolehKlien_(k, s, cfg) ? klinis : []);
      var gabung = kolom.map(function (c) { return k[c[0]]; }).join(' | ');
      if (!semuaToken_(gabung, tk)) return;
      var di = [], sn = '';
      kolom.forEach(function (c) { if (mengandung_(k[c[0]], tk)) { di.push(c[1]); if (!sn && ['keluhan_utama', 'riwayat', 'obat_saat_ini', 'diagnosis_kerja', 'catatan'].indexOf(c[0]) >= 0) sn = potong_(k[c[0]], tk, 140); } });
      daftar.push({ id_klien: k.id_klien, nama: k.nama, status: k.status, jenis_layanan: k.jenis_layanan, usia: usia_(k.tgl_lahir), nama_terapis: U[k.terapis] || k.terapis || '', cocok_di: di, snippet: sn });
    });
    hasil.total_klien = daftar.length;
    hasil.klien = daftar.slice(0, 50);
  }

  if (cakupan !== 'klien') {
    var isi = [['subjektif', 'Subjektif'], ['objektif', 'Objektif'], ['asesmen', 'Asesmen'], ['rencana', 'Rencana'], ['tugas_rumah', 'Tugas rumah'], ['tema', 'Tema']];
    var hit = [];
    all_('sesi').forEach(function (x) {
      if ((dari && x.tanggal < dari) || (sampai && x.tanggal > sampai) || (rk && x.tingkat_risiko !== rk) || (jenis && x.jenis !== jenis)) return;
      var lihat = bolehSesi_(x.terapis, s, cfg), k = K[x.id_klien] || {};
      var kolom = lihat ? isi : [];
      var gabung = [k.nama || '', JENIS_SESI[x.jenis] || ''].concat(kolom.map(function (c) { return x[c[0]]; })).join(' | ');
      if (tk.length && !semuaToken_(gabung, tk)) return;
      var di = [], sn = '';
      if (tk.length) {
        if (mengandung_(k.nama, tk)) di.push('Nama klien');
        kolom.forEach(function (c) { if (mengandung_(x[c[0]], tk)) { di.push(c[1]); if (!sn) sn = potong_(x[c[0]], tk, 160); } });
      } else if (lihat) {
        sn = potong_(x.asesmen || x.subjektif || x.rencana || x.objektif, [], 160);
      }
      hit.push({
        id_sesi: x.id_sesi, id_klien: x.id_klien, nama_klien: k.nama || '(klien dihapus)', tanggal: x.tanggal, jam_mulai: x.jam_mulai, sesi_ke: num_(x.sesi_ke),
        jenis_label: JENIS_SESI[x.jenis] || x.jenis, nama_terapis: U[x.terapis] || x.terapis, tingkat_risiko: x.tingkat_risiko, risiko_label: RISIKO[x.tingkat_risiko] || '',
        terkunci: !lihat, cocok_di: di, snippet: sn
      });
    });
    hit.sort(urutDesc_);
    hasil.total_sesi = hit.length;
    hasil.sesi = hit.slice(0, 60);
  }
  return hasil;
}

/* ============================================================
 *  Laporan periode (angka saja, tanpa isi catatan klinis)
 * ============================================================ */
function aksiLaporan_(p, s) {
  var cfg = cfg_(), dari = tglValid_(p.dari || hariIni_().slice(0, 8) + '01', 'Tanggal awal'), sampai = tglValid_(p.sampai || hariIni_(), 'Tanggal akhir');
  if (dari > sampai) throw new Error('Tanggal awal harus sebelum tanggal akhir.');
  var K = idx_(all_('klien'), 'id_klien'), U = mapNama_();
  var S2 = all_('sesi').filter(function (x) { return x.tanggal >= dari && x.tanggal <= sampai && bolehSesi_(x.terapis, s, cfg); });
  var J = all_('janji').filter(function (j) { return j.tanggal >= dari && j.tanggal <= sampai && bolehSesi_(j.terapis, s, cfg); });

  var harian = {}, jenis = {}, ter = {}, per = {};
  function hr(t) { return harian[t] = harian[t] || { tanggal: t, sesi: 0, janji: 0 }; }
  S2.forEach(function (x) {
    hr(x.tanggal).sesi++;
    var jn = jenis[x.jenis] = jenis[x.jenis] || { jenis: x.jenis, label: JENIS_SESI[x.jenis] || x.jenis, sesi: 0 }; jn.sesi++;
    var t = ter[x.terapis] = ter[x.terapis] || { terapis: x.terapis, nama: U[x.terapis] || x.terapis, sesi: 0, menit: 0, klien: {} };
    t.sesi++; t.menit += num_(x.durasi_menit); t.klien[x.id_klien] = 1;
    var r = per[x.id_klien] = per[x.id_klien] || { id_klien: x.id_klien, nama: (K[x.id_klien] || {}).nama || '(klien dihapus)', sesi: 0, menit: 0, awal: [], akhir: [], risiko: '' };
    r.sesi++; r.menit += num_(x.durasi_menit);
    if (x.mood_awal !== '') r.awal.push(x.mood_awal);
    if (x.mood_akhir !== '') r.akhir.push(x.mood_akhir);
    if (!r.risiko || URUT_RISIKO[x.tingkat_risiko] > URUT_RISIKO[r.risiko]) r.risiko = x.tingkat_risiko;
  });
  J.forEach(function (j) { hr(j.tanggal).janji++; });
  var selesai = J.filter(function (j) { return j.status === 'selesai'; }).length;
  var batal = J.filter(function (j) { return j.status === 'batal'; }).length;
  var absen = J.filter(function (j) { return j.status === 'tidak_hadir'; }).length;
  var diproses = selesai + batal + absen;
  var menit = sum_(S2, function (x) { return x.durasi_menit; });

  return {
    dari: dari, sampai: sampai,
    total: {
      sesi: S2.length, klien: Object.keys(per).length, jam: Math.round(menit / 60 * 10) / 10,
      janji: J.length, selesai: selesai, batal: batal, tidak_hadir: absen, kehadiran: diproses ? Math.round(selesai / diproses * 100) : null
    },
    per_jenis: Object.keys(jenis).map(function (k) { return jenis[k]; }).sort(function (a, b) { return b.sesi - a.sesi; }),
    per_terapis: Object.keys(ter).map(function (k) { var t = ter[k]; return { terapis: t.terapis, nama: t.nama, sesi: t.sesi, jam: Math.round(t.menit / 60 * 10) / 10, klien: Object.keys(t.klien).length }; }).sort(function (a, b) { return b.sesi - a.sesi; }),
    harian: Object.keys(harian).sort().map(function (k) { return harian[k]; }),
    rows: Object.keys(per).map(function (k) {
      var r = per[k];
      return { id_klien: r.id_klien, nama: r.nama, sesi: r.sesi, jam: Math.round(r.menit / 60 * 10) / 10, mood_awal: rata_(r.awal), mood_akhir: rata_(r.akhir), risiko_tertinggi: r.risiko, risiko_label: RISIKO[r.risiko] || '' };
    }).sort(function (a, b) { return b.sesi - a.sesi || (a.nama < b.nama ? -1 : 1); })
  };
}

/* ============================================================
 *  Data contoh FIKTIF (dipanggil wizard bila dicentang)
 * ============================================================ */
function isiContoh() {
  var t = sekarang_(), today = hariIni_();
  var pg = all_('pengguna').filter(function (u) { return String(u.aktif) === 'ya'; })[0];
  var uname = pg ? pg.username : 'admin', S0 = { u: uname, n: '', r: 'admin' };
  var D = function (n) { return tambahHari_(today, n); };

  var data = [
    ['Rina Pratiwi', 'Rina', 'perempuan', '1992-04-12', '081200000001', 'rina.contoh@example.com', 'Staf keuangan', 'menikah', 'individu', 'Rujukan dokter umum',
      'Cemas berlebihan saat bekerja, sulit tidur, dan sering merasa tegang sejak 6 bulan terakhir.', 'Belum pernah konseling sebelumnya. Riwayat maag. Ibu pernah mengalami gangguan kecemasan.', '', 'Gangguan kecemasan menyeluruh (dalam penilaian).', 'ya', -45, 'aktif'],
    ['Dimas Anggara', 'Dimas', 'laki-laki', '1988-09-03', '081200000002', '', 'Manajer proyek', 'menikah', 'individu', 'Datang sendiri',
      'Kelelahan emosional, kehilangan motivasi kerja, mudah marah di rumah.', 'Tidak ada riwayat psikiatri. Jam kerja panjang 2 tahun terakhir.', '', 'Burnout kerja; ada gejala depresi ringan.', 'ya', -52, 'aktif'],
    ['Sari & Anto Wibowo', 'Sari-Anto', 'lainnya', '1990-01-20', '081200000003', '', 'Wiraswasta', 'menikah', 'pasangan', 'Rekomendasi teman',
      'Sering bertengkar soal pembagian peran rumah tangga dan keuangan; komunikasi memburuk.', 'Menikah 6 tahun, belum pernah terapi pasangan.', '', 'Pola komunikasi menuntut-menarik diri.', 'ya', -22, 'aktif'],
    ['Kevin Santoso', 'Kevin', 'laki-laki', '2010-06-15', '081200000004', '', 'Pelajar SMA', '', 'anak_remaja', 'Rujukan sekolah (guru BK)',
      'Prestasi menurun, menarik diri dari teman, sering murung dan sulit tidur.', 'Pindah sekolah tahun lalu. Orang tua bercerai 2 tahun lalu.', '', 'Gejala depresi pada remaja; perlu pemantauan risiko berkala.', 'ya', -12, 'aktif'],
    ['Maya Lestari', 'Maya', 'perempuan', '1995-11-30', '081200000005', 'maya.contoh@example.com', 'Desainer grafis', 'lajang', 'individu', 'Datang sendiri',
      'Ingin belajar mengelola stres dan perfeksionisme.', '', '', '', 'tidak', 0, 'aktif'],
    ['Budi Hartono', 'Budi', 'laki-laki', '1979-02-08', '081200000006', '', 'Guru', 'menikah', 'individu', 'Rujukan puskesmas',
      'Berduka setelah kehilangan orang tua.', 'Tidak ada.', '', 'Reaksi duka (sudah membaik). Terminasi disepakati.', 'ya', -130, 'selesai']
  ];
  var gk = nextId_('klien', 'id_klien', 'KL', 4);
  insertMany_('klien', data.map(function (d, i) {
    return {
      id_klien: gk.make(i + 1), nama: d[0], nama_panggilan: d[1], jenis_kelamin: d[2], tgl_lahir: d[3], telepon: d[4], email: d[5], pekerjaan: d[6], status_nikah: d[7],
      alamat: '', kontak_darurat: d[8] === 'anak_remaja' ? 'Ibu Kevin (orang tua)' : '', telp_darurat: d[8] === 'anak_remaja' ? '081200000099' : '',
      jenis_layanan: d[8], terapis: uname, rujukan: d[9], keluhan_utama: d[10], riwayat: d[11], obat_saat_ini: d[12], diagnosis_kerja: d[13],
      persetujuan: d[14], tgl_persetujuan: d[14] === 'ya' ? D(d[15]) : '', status: d[16], catatan: '', dibuat_pada: t, diubah_pada: ''
    };
  }));

  function sesi(k, hari, jam, jenis, mA, mB, risiko, tema, S_, O_, A_, P_, PR) {
    simpanSesi_({ id_klien: k, tanggal: D(hari), jam_mulai: jam, durasi_menit: jenis === 'intake' ? 60 : 50, jenis: jenis, modalitas: 'tatap_muka', mood_awal: mA, mood_akhir: mB, tingkat_risiko: risiko, tema: tema, subjektif: S_, objektif: O_, asesmen: A_, rencana: P_, tugas_rumah: PR }, S0);
  }
  sesi('KL0001', -42, '10:00', 'intake', 4, 5, 'tidak_ada', 'kecemasan, tidur', 'Klien melaporkan cemas hampir setiap hari, sulit tidur, dan khawatir berlebihan soal pekerjaan.', 'Tampak tegang, bicara cepat, kontak mata baik, afek cemas.', 'Gejala sesuai kecemasan menyeluruh; fungsi kerja masih terjaga.', 'Psikoedukasi kecemasan, latihan napas diafragma, rencana 6–8 sesi CBT.', 'Latihan napas 2x sehari dan catatan pemicu cemas.');
  sesi('KL0001', -28, '10:00', 'sesi', 4, 6, 'tidak_ada', 'kecemasan, CBT', 'Latihan napas membantu tidur; masih cemas menjelang rapat mingguan.', 'Lebih rileks di akhir sesi.', 'Respons baik terhadap teknik relaksasi.', 'Identifikasi pikiran otomatis, mulai restrukturisasi kognitif.', 'Isi catatan pikiran 3 kali seminggu.');
  sesi('KL0001', -7, '10:00', 'sesi', 6, 7, 'tidak_ada', 'kecemasan, restrukturisasi', 'Tidur membaik, kekhawatiran berkurang; masih ragu mengutarakan pendapat di rapat.', 'Afek lebih cerah, ekspresif.', 'Kemajuan stabil; target berikutnya asertivitas.', 'Latihan asertif lewat bermain peran.', 'Praktik satu pernyataan asertif di kantor.');
  sesi('KL0002', -50, '15:00', 'intake', 3, 4, 'rendah', 'burnout, kelelahan', 'Merasa kosong dan lelah, mudah marah pada keluarga, sering menunda pekerjaan.', 'Bicara pelan, afek datar, kontak mata terbatas.', 'Burnout kerja dengan gejala depresif ringan; tanpa ide menyakiti diri.', 'Atur batas kerja, aktivitas menyenangkan terjadwal, evaluasi ulang 2 minggu.', 'Jadwalkan satu aktivitas menyenangkan tiap minggu.');
  sesi('KL0002', -38, '15:00', 'sesi', 4, 5, 'tidak_ada', 'burnout, batas kerja', 'Mulai menolak lembur; merasa bersalah pada tim.', 'Lebih terbuka, afek menyempit.', 'Perlu penguatan nilai dan batasan sehat.', 'Klarifikasi nilai, latihan menyampaikan batas kerja.', 'Catat energi harian (skala 1–10).');
  sesi('KL0003', -20, '16:00', 'intake', 5, 5, 'tidak_ada', 'komunikasi, pasangan', 'Sari merasa memikul semua urusan rumah; Anto merasa terus dikritik.', 'Keduanya kooperatif; saling menyela di awal.', 'Pola menuntut-menarik diri; motivasi memperbaiki hubungan tinggi.', 'Kontrak terapi, aturan bicara bergantian, 6 sesi awal.', 'Luangkan 15 menit bicara tanpa gawai tiap malam.');
  sesi('KL0003', -6, '16:00', 'sesi', 5, 6, 'tidak_ada', 'komunikasi, peran rumah tangga', 'Latihan bicara bergantian berjalan sebagian; masih bertengkar soal keuangan.', 'Lebih tenang dibanding sesi lalu.', 'Mulai terbentuk kesepakatan pembagian tugas.', 'Susun daftar tugas bersama dan jadwal evaluasi.', 'Diskusikan anggaran bulanan bersama.');
  sesi('KL0004', -10, '14:00', 'intake', 3, 4, 'sedang', 'remaja, depresi, sekolah', 'Kevin mengaku sering merasa sendirian; kadang berpikir lebih baik tidak ada, tanpa rencana maupun niat.', 'Menunduk, bicara singkat, afek murung.', 'Gejala depresi; risiko sedang, faktor protektif: ibu suportif, tanpa rencana.', 'Rencana keselamatan sederhana, libatkan ibu, pantau mingguan.', 'Daftar tiga orang yang bisa dihubungi saat sedih.');
  sesi('KL0004', -3, '14:00', 'tindak_lanjut', 3, 4, 'sedang', 'remaja, rencana keselamatan', 'Masih murung; satu hari sulit tidur. Tidak ada pikiran menyakiti diri hari ini.', 'Sedikit lebih responsif.', 'Risiko masih sedang, stabil.', 'Tinjau rencana keselamatan, aktivitas harian, pertimbangkan rujuk psikiater anak.', 'Jalan sore 15 menit bersama ibu.');
  sesi('KL0006', -120, '11:00', 'evaluasi', 7, 8, 'tidak_ada', 'duka, terminasi', 'Duka mereda, mulai menjalani rutinitas dan kegiatan sosial lagi.', 'Afek sesuai, tenang.', 'Tujuan tercapai; terminasi disepakati.', 'Terminasi dan penutupan terapi; boleh kontrol bila perlu.', '');

  function janji(k, hari, jam, selesai, jenis, status, ket) {
    insert_('janji', { id_janji: nextId_('janji', 'id_janji', 'JN', 6).make(1), id_klien: k, tanggal: D(hari), jam_mulai: jam, jam_selesai: selesai, jenis: jenis, modalitas: 'tatap_muka', terapis: uname, status: status, catatan: ket || '', id_sesi: '', alasan_batal: '', dibuat_oleh: uname, dibuat_pada: t, diubah_pada: '' });
  }
  janji('KL0001', 0, '10:00', '10:50', 'sesi', 'terjadwal', 'Lanjut latihan asertif');
  janji('KL0003', 0, '16:00', '17:00', 'sesi', 'terjadwal', 'Sesi pasangan ke-3');
  janji('KL0004', 1, '14:00', '14:50', 'tindak_lanjut', 'terjadwal', 'Pantau risiko');
  janji('KL0005', 3, '13:00', '14:00', 'intake', 'terjadwal', 'Asesmen awal; consent dibahas di awal');
  janji('KL0001', 7, '10:00', '10:50', 'sesi', 'terjadwal', '');
  janji('KL0002', -1, '15:00', '15:50', 'sesi', 'terjadwal', 'Belum ditandai hadir atau tidak hadir');
}
