// =====================================================================
// DATA UJI — Finalisasi & unduh lomba (role Ditmawa)
// Dipakai oleh: tests/ditmawa/finalisasi.spec.ts
// =====================================================================

export const URL_PELAPORAN = '/kemahasiswaan/lomba/pelaporan';
export const URL_ARSIP = '/kemahasiswaan/lomba/arsip';

export const STATUS_AWAL = 'Menunggu Finalisasi';
export const STATUS_LAPORAN_HASIL = 'Menunggu Laporan Hasil';
export const STATUS_AKHIR = 'Selesai';

// Bagian yang harus tampil di halaman detail sebelum difinalisasi
export const BAGIAN_DETAIL = ['Update Pasca Lomba', 'Laporan Hasil Final'];

// Label isian laporan hasil yang harus terisi (mahasiswa sudah mengirim laporan)
export const LABEL_LAPORAN = ['Hasil Final', 'Rekening', 'Foto Final', 'Link Publikasi', 'Piagam'];

// Pola nama tombol/tautan unduh pada halaman detail
export const POLA_TOMBOL_UNDUH = /unduh|download/i;

export const TOMBOL_FINALISASI = 'Tandai Selesai';
export const TEKS_KUNCI = 'Menandai selesai akan mengunci data ini dari perubahan mahasiswa';
