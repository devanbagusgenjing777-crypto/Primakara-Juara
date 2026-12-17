// Data uji persetujuan pengajuan lomba (Ditmawa), TC-DIT-015.
// Tiap baris menjadi satu test. Pilih lomba yang disetujui lewat "sumber".

export type SumberLomba =
  // Lomba hasil tahap pengajuan (dicatat otomatis di lomba.state oleh pengajuan.lomba.spec.ts).
  // Syarat: statusnya di catatan harus "Diajukan". Jalankan pengajuan.lomba.spec.ts dulu kalau sudah terpakai.
  | { jenis: 'catatan' }
  // Lomba tertentu berdasarkan nomor di alamatnya, mis. /kemahasiswaan/lomba/267 -> id '267'
  | { jenis: 'id'; id: string }
  // Cari lewat kolom pencarian, lalu ambil kartu ke-n (mulai dari 0) yang masih punya tombol "Setujui".
  // Hati-hati: ini menyetujui pengajuan siapa pun yang cocok dengan kata kunci.
  | { jenis: 'cari'; kata: string; urutan: number };

export type KasusPersetujuan = {
  id: string;        // kode test case (harus beda tiap baris)
  judul: string;
  sumber: SumberLomba;
  awalanST: string;  // awalan Nomor Surat Tugas, ditambah penanda waktu agar unik
  catat: boolean;    // true: lomba yang disetujui dicatat di lomba.state supaya pasca lomba dan finalisasi memakainya
};

export const kasusPersetujuan: KasusPersetujuan[] = [
  {
    id: 'TC-DIT-015',
    judul: 'Setujui lomba dari tahap pengajuan',
    sumber: { jenis: 'cari', kata: '', urutan: 0 },
    awalanST: 'ST-TEST',
    catat: true,
  },

  // Contoh lain (hapus tanda komentar untuk memakai, id harus berbeda):
  // { id: 'TC-DIT-015-B', judul: 'Setujui lomba tertentu', sumber: { jenis: 'id', id: '267' }, awalanST: 'ST-TEST', catat: false },
  // { id: 'TC-DIT-015-C', judul: 'Setujui pengajuan Tanpa Bukti', sumber: { jenis: 'cari', kata: 'Tanpa Bukti', urutan: 0 }, awalanST: 'ST-TEST', catat: false },
];
