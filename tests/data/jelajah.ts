// Pilihan filter di menu Jelajah (Ditmawa). Teks dicocokkan tanpa membedakan huruf besar/kecil
// dan tanda hubung, jadi "Non-Akademik" dan "Non-akademik" dianggap sama.
export const KATEGORI = ['Akademik', 'Non-Akademik'];
export const TINGKAT = ['Internasional', 'Nasional', 'Lokal'];

// Potongan nama lomba contoh (tanpa kode unik di belakangnya, karena kodenya berganti tiap data dibuat).
// Dipakai test "lomba contoh muncul di filter yang sesuai". Kalau tidak ketemu, test memakai kartu pertama.
export const LOMBA_CONTOH = 'Kompetisi Pengembangan Aplikasi Mobile Mahasiswa 2026';