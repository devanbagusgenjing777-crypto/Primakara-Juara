// Data uji TC-DIT-014: Mengubah data pengajuan (Ditmawa)
// Menu: Lomba > Pengajuan (/kemahasiswaan/lomba) > klik kartu > detail > Edit

export const URL_PENGAJUAN = '/kemahasiswaan/lomba';

// Teks badge status yang mungkin tampil di kartu (untuk mengenali baris status)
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

// Penanda yang ditambahkan ke isian saat uji. Nilai asli dikembalikan setelah tes selesai.
export const PENANDA = '[uji-otomasi]';

// Tombol / tautan untuk membuka mode ubah
export const AKSI_EDIT = /^(edit|ubah|perbarui data|edit data|ubah data)/i;

// Tombol untuk menyimpan perubahan (sengaja TIDAK memuat "Setujui" / "Tolak")
export const AKSI_SIMPAN = /^(simpan|perbarui|update|save)/i;

// Tombol konfirmasi bila sistem menampilkan dialog "Apakah yakin menyimpan?"
export const AKSI_KONFIRMASI = /^(ya|ok|ya, simpan|konfirmasi|lanjutkan|yakin)/i;

// Isian yang AMAN diubah (tidak memengaruhi alur/status/validasi): dicari lebih dulu
export const BIDANG_AMAN = /deskripsi|catatan|keterangan|penyelenggara|lokasi|tempat|alamat|syarat|hadiah|manfaat|tujuan|alasan/i;

// Isian yang DIHINDARI (nama, tanggal, biaya, jumlah, tautan, dst.) agar validasi tidak ikut terpicu
export const BIDANG_HINDARI = /nama|judul|tanggal|tgl|biaya|harga|peserta|jumlah|link|url|tautan|email|telp|telepon|nomor|no\.|kategori|tingkat|status|dosen|tim|anggota|cari|search|password|kata sandi/i;

// Pesan galat/validasi yang menandakan simpan gagal
export const PESAN_GALAT = /wajib diisi|tidak valid|gagal|terjadi kesalahan|server error|something went wrong/i;