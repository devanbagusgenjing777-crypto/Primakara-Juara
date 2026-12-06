// =====================================================================
// DATA UJI — Daftar Pengajuan & Jelajah (role Ditmawa)
// TC-DIT-011, 012, 013, 017
// Dipakai oleh: ditmawa/pengajuan.daftar.spec.ts, ditmawa/jelajah.spec.ts
// ⚠️ Ubah isinya sesuai data yang ADA di aplikasi.
// =====================================================================

export const URL_PENGAJUAN = '/kemahasiswaan/lomba';

export const CARI = {
  namaLomba: 'SITEFEST',                        // potongan nama lomba yang ada
  namaMahasiswa: 'Devan',                       // potongan nama mahasiswa yang ada
  tidakAda: 'zzz-tidak-ada-lomba-123456',       // kata yang pasti tidak ada (hasil kosong)
};

export const FILTER = {
  status: 'Diajukan',                           // status yang pasti ada di daftar Pengajuan
  placeholderStatus: 'Semua Status',
  placeholderKategori: 'Semua Kategori',
  placeholderTingkat: 'Semua Tingkat',
};

// TC-DIT-017: teks tombol ekspor (kalau ada di halaman)
export const TOMBOL_EKSPOR = /ekspor|export|unduh|download/i;