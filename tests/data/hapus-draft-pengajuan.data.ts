// Data uji hapus Draft pengajuan (Mahasiswa): TC-MHS-050, TC-MHS-051, TC-MHS-052.

// Alamat halaman Pengajuan mahasiswa (menu Lomba > Pengajuan)
export const URL_PENGAJUAN = '/lomba';

// Semua tulisan badge status yang mungkin tampil di kartu pengajuan
export const STATUS_PENGAJUAN = [
  'Draft', 'Diajukan', 'Disetujui', 'Ditolak', 'Tidak Lolos Final',
  'Menunggu Laporan Hasil', 'Menunggu Finalisasi', 'Selesai',
];

// Draft yang dibuat test diberi nama dengan awalan ini, supaya mudah dikenali kalau ada yang tertinggal
export const AWALAN_NAMA_DRAFT = 'QA-HAPUS-DRAFT';