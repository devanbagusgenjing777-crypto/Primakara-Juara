// Data uji menu Jelajah (Mahasiswa): TC-MHS-046, TC-MHS-047, TC-MHS-048.
// Teks pilihan dicocokkan tanpa membedakan huruf besar/kecil dan tanda hubung,
// jadi "Non-Akademik" dan "Non-akademik" dianggap sama.

export const KATEGORI = ['Akademik', 'Non-Akademik'];
export const TINGKAT = ['Internasional', 'Nasional', 'Lokal'];

// Potongan nama lomba contoh (tanpa kode unik di belakangnya, karena kodenya berganti tiap data dibuat).
// Dipakai test "lomba contoh muncul di filter yang sesuai". Kalau tidak ketemu, test memakai kartu pertama.
export const LOMBA_CONTOH = 'Kompetisi Pengembangan Aplikasi Mobile Mahasiswa 2026';

// Kata kunci pencarian. Test mencari lomba yang memuat kata ini di daftar lengkap,
// lalu memastikan hasil pencarian memuat semuanya. Kalau tidak ada yang cocok, test dilewati.
export const PENCARIAN = [
  { id: 'nama-lengkap', judul: 'Nama lomba lengkap', kata: 'Kompetisi Pengembangan Aplikasi Mobile Mahasiswa 2026' },
  { id: 'sebagian-nama', judul: 'Sebagian nama lomba', kata: 'Business Case' },
  { id: 'huruf-kecil', judul: 'Huruf kecil semua', kata: 'startup teknologi' },
  { id: 'penyelenggara', judul: 'Nama penyelenggara', kata: 'QA Penyelenggara' },
];

// Kata yang pasti tidak ada, untuk memeriksa kondisi hasil kosong
export const KATA_TIDAK_ADA = 'zzxx-lomba-tidak-ada-987';