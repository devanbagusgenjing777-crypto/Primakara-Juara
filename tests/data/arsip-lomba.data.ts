// Data uji menu Lomba > Arsip (Ditmawa), TC-DIT-019.
// Teks pilihan dicocokkan tanpa membedakan huruf besar/kecil dan tanda hubung,
// jadi "Non-Akademik" dan "Non-akademik" dianggap sama.

export const KATEGORI = ['Akademik', 'Non-Akademik'];
export const TINGKAT = ['Internasional', 'Nasional', 'Lokal'];

// pilihan = teks di dropdown "Semua Status"; badge = tulisan yang HARUS tampil di kartu untuk pilihan itu.
// final = true  -> status akhir, boleh ada di Arsip (hasil filter harus berbadge sesuai)
// final = false -> belum final, TIDAK boleh ada di Arsip (hasil filter harus kosong,
//                  atau opsinya memang tidak ada di dropdown Arsip, lalu test dilewati)
export const STATUS = [
  { pilihan: 'Disetujui', badge: ['Disetujui'], final: false },
  { pilihan: 'Tidak Lolos Final', badge: ['Tidak Lolos Final'], final: true },
  { pilihan: 'Ditolak', badge: ['Ditolak'], final: true },
  { pilihan: 'Menunggu Laporan Hasil', badge: ['Menunggu Laporan Hasil'], final: false },
  { pilihan: 'Menunggu Finalisasi', badge: ['Menunggu Finalisasi'], final: false },
  { pilihan: 'Selesai', badge: ['Selesai'], final: true },
];

// Badge status akhir yang boleh tampil di kartu Arsip
export const BADGE_FINAL = ['Selesai', 'Ditolak', 'Tidak Lolos Final'];

// Semua tulisan badge status yang dikenal di kartu
export const SEMUA_BADGE = [
  'Diajukan', 'Disetujui', 'Ditolak', 'Tidak Lolos Final',
  'Menunggu Laporan Hasil', 'Menunggu Finalisasi', 'Selesai',
];

// Kata kunci pencarian. Test mencari lomba yang memuat kata ini di daftar lengkap,
// lalu memastikan hasil pencarian memuat semuanya. Kalau tidak ada yang cocok, test dilewati.
export const PENCARIAN = [
  { id: 'nama-lengkap', judul: 'Nama lomba lengkap', kata: 'LOMBA INTUISI PRIMAKARA 2026' },
  { id: 'huruf-kecil', judul: 'Huruf kecil semua', kata: 'lomba intuisi primakara 2026' },
  { id: 'nama-sebagian', judul: 'Sebagian nama lomba', kata: 'intuisi' },
  { id: 'penyelenggara', judul: 'Nama penyelenggara', kata: 'Primakara University' },
];

// Kata yang pasti tidak ada, untuk memeriksa kondisi hasil kosong
export const KATA_TIDAK_ADA = 'zzxx-lomba-tidak-ada-987';