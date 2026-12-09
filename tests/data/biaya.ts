import path from 'path';

// Foto bukti realisasi: tests/files/logo-primakara.jpg
const buktiBayar = path.resolve(__dirname, '../files/logo-primakara.jpg');

export type TagihanBiaya = {
  id: string;                      // kode test case (harus beda tiap baris)
  nama: string;                    // nama lomba atau penyelenggara, diketik ke kolom pencarian ('' = semua lomba)
  status: 'Dibayar' | 'Pending';   // status tujuan
  bukti: string;                   // file foto bukti
};

// Isi lomba yang mau diubah di sini. Tiap baris menjadi satu test.
// Yang diedit adalah baris pertama hasil pencarian yang statusnya MASIH berbeda dari tujuan.
export const daftarBiaya: TagihanBiaya[] = [
  { id: 'TC-DIT-024-EDIT', nama: 'VIBE CODE NASIONAL 2026', status: 'Dibayar', bukti: buktiBayar },
];