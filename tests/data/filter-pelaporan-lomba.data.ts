// Data uji TC-DIT-018: Mencari dan memfilter data pelaporan lomba (Ditmawa)
// Menu: Lomba > Pelaporan

// Pilihan di dropdown "Semua Kategori"
export const KATEGORI = ['Akademik', 'Non-Akademik'];

// Pilihan di dropdown "Semua Tingkat"
export const TINGKAT = ['Internasional', 'Nasional', 'Lokal'];

// Pilihan di dropdown "Semua Status" yang ingin diuji.
//   pilihan = teks opsi di dropdown
//   badge   = teks badge status yang tampil di kartu hasil filter
//   wajib   = true  -> kalau opsinya TIDAK ada di dropdown, test GAGAL
//             false -> kalau opsinya tidak ada, test DILEWATI dan dicatat (tidak gagal)
// Menu Pelaporan menampilkan lomba pasca-lomba, jadi hanya "Menunggu Laporan Hasil" dan
// "Menunggu Finalisasi" yang sudah pasti ada (terlihat di halaman). Ubah ke true kalau yang lain juga wajib ada.
export const STATUS = [
  { pilihan: 'Disetujui', badge: ['Disetujui'], wajib: false },
  { pilihan: 'Tidak Lolos Final', badge: ['Tidak Lolos Final'], wajib: false },
  { pilihan: 'Menunggu Laporan Hasil', badge: ['Menunggu Laporan Hasil'], wajib: true },
  { pilihan: 'Menunggu Finalisasi', badge: ['Menunggu Finalisasi'], wajib: true },
  { pilihan: 'Selesai', badge: ['Selesai'], wajib: false },
];

// Semua teks badge status yang mungkin tampil di kartu (untuk mengenali baris status di kartu)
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
  { judul: 'Nama lomba lengkap', kata: 'LOMBA INTUISI PRIMAKARA 2026' },
  { judul: 'Sebagian nama lomba', kata: 'INTUISI' },
  { judul: 'Huruf kecil semua', kata: 'lomba intuisi primakara' },
  { judul: 'Nama lomba lain', kata: 'VIBE CODE NASIONAL' },
  { judul: 'Nama penyelenggara', kata: 'Primakara University' },
];

// Kata yang pasti tidak ada (untuk uji daftar kosong)
export const KATA_TIDAK_ADA = 'zzxx-lomba-tidak-ada-987';

// Pencarian digabung dengan filter status
export const KATA_KOMBINASI = 'LOMBA INTUISI';
export const STATUS_KOMBINASI = 'Menunggu Finalisasi';