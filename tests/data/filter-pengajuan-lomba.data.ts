// Data uji TC-DIT-012: Mencari dan memfilter pengajuan lomba mahasiswa (Ditmawa)
// Menu: Lomba > Pengajuan (/kemahasiswaan/lomba)

// Pilihan di dropdown "Semua Kategori"
export const KATEGORI = ['Akademik', 'Non-Akademik'];

// Pilihan di dropdown "Semua Tingkat"
export const TINGKAT = ['Internasional', 'Nasional', 'Lokal'];

// Pilihan di dropdown "Semua Status" pada menu PENGAJUAN.
// Dropdown ini hanya berisi: Semua Status, Diajukan, Disetujui.
// (Status Tidak Lolos Final / Menunggu Laporan Hasil / Menunggu Finalisasi / Selesai tidak ada di menu ini;
//  status itu ada di menu Lomba milik Dosen Pembina, dan kemungkinan di menu Pelaporan/Arsip Ditmawa.)
//   pilihan = teks opsi di dropdown
//   badge   = teks badge status yang tampil di kartu hasil filter
export const STATUS = [
  { pilihan: 'Diajukan', badge: ['Diajukan'] },
  { pilihan: 'Disetujui', badge: ['Disetujui'] },
];

// Semua teks badge status yang mungkin tampil di kartu (dipakai untuk mengenali baris status di kartu)
export const SEMUA_BADGE = [
  'Draft',
  'Diajukan',
  'Disetujui',
  'Ditolak',
  'Menunggu Laporan Hasil',
  'Menunggu Finalisasi',
  'Tidak Lolos Final',
  'Selesai',
];

// Kasus pencarian: judul = nama kasus di laporan, kata = teks yang diketik di kolom cari
export const PENCARIAN = [
  { judul: 'Nama lomba lengkap', kata: 'LOMBA INTUISI PRIMAKARA 2026 - Tanpa Bukti' },
  { judul: 'Sebagian nama lomba', kata: 'Tanpa Bukti' },
  { judul: 'Huruf kecil semua', kata: 'tanggal lampau' },
  { judul: 'Nama penyelenggara', kata: 'Primakara University' },
];

// Kata yang pasti tidak ada (untuk uji daftar kosong)
export const KATA_TIDAK_ADA = 'zzxx-lomba-tidak-ada-987';

// Kata untuk uji pencarian digabung dengan filter status
export const KATA_KOMBINASI = 'LOMBA INTUISI';