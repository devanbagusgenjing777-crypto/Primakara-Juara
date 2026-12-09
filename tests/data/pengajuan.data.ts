// Skenario negatif khusus (dipakai spec untuk mengubah perilaku langkah tertentu)
//  - 'anggota-tak-ada' : anggota tim dicari tetapi tidak ditemukan
//  - 'tanggal-lampau'  : tanggal lomba sudah lewat
//  - 'tanggal-kosong'  : tanggal lomba tidak diisi
//  - 'peserta-melebihi': jumlah mahasiswa Primakara > jumlah seluruh peserta
//  - 'biaya-kosong'    : biaya pendaftaran dikosongkan
//  - 'biaya-tidak-valid': biaya pendaftaran bernilai tidak valid (negatif)
//  - 'bukti-format-salah': bukti pembayaran diunggah dengan format yang tidak didukung (.txt)
//  - 'tanpa-bukti'     : melanjutkan tanpa mengunggah bukti pembayaran
export type SkenarioNegatif =
  | 'anggota-tak-ada'
  | 'tanggal-lampau'
  | 'tanggal-kosong'
  | 'peserta-melebihi'
  | 'biaya-kosong'
  | 'biaya-tidak-valid'
  | 'bukti-format-salah'
  | 'tanpa-bukti';

// Data yang diubah SETELAH wizard terisi (untuk menguji bahwa perubahan tercermin di halaman Review)
export type Perubahan = Partial<Pick<Pengajuan, 'nama' | 'penyelenggara' | 'tingkat' | 'jmlPeserta' | 'biaya'>>;

export type Pengajuan = {
  id: string;
  judul: string;
  nama: string;
  jenis: string;
  penyelenggara: string;
  link: string;
  poster: string;
  bersamaTeman: boolean;
  hariDaftar: number;
  hariPelaksanaan: number;
  hariPengumuman: number;
  kategori: string;
  tingkat: string;
  prestise: string;
  peserta: string;
  pelaksanaan: 'Offline' | 'Online';
  lokasi: string;
  jmlPrimakara: number;
  jmlPeserta: number;
  dosen: boolean;
  dosenCari: string;
  dosenNama: string;
  biaya: string;
  dispensasi: boolean;
  // sukses = kirim & berhasil; gagal = harus ditolak; review = berhenti di halaman Review (tanpa kirim) lalu periksa isinya
  hasil: 'sukses' | 'gagal' | 'review';
  anggota?: { nim: string; nama: string; keterangan?: string }[];
  skenario?: SkenarioNegatif;
  perubahan?: Perubahan;
  uji?: 'tersimpan' | 'tampilan'; // kasus khusus form Tim
};

const dasar: Pengajuan = {
  id: 'TC-MHS-PGJ-001',
  judul: 'Pengajuan valid (data dasar)',
  nama: 'LOMBA INTUISI PRIMAKARA 2026',
  jenis: 'UI/UX Design',
  penyelenggara: 'Primakara University',
  link: 'makanenak.com',
  poster: 'tests/files/logo-primakara.jpg',
  bersamaTeman: false,
  hariDaftar: 0,
  hariPelaksanaan: 3,
  hariPengumuman: 7,
  kategori: 'Non-Akademik',
  tingkat: 'Lokal',
  prestise: 'Bergengsi',
  peserta: 'Antar Mahasiswa',
  pelaksanaan: 'Offline',
  lokasi: 'Dalam Bali',
  jmlPrimakara: 5,
  jmlPeserta: 40,
  dosen: true,
  dosenCari: 'ISTRI',
  dosenNama: 'A.A. ISTRI ITA PARAMITHA, S.PD., M.KOM.',
  biaya: '70000',
  dispensasi: true,
  hasil: 'sukses',
};

const tigaAnggota = [
  { nim: '2301010016', nama: 'Dimas Haidzanur Safa' },
  { nim: '2301010009', nama: 'Dewa Gede Gangga Iswara Murthi' },
  { nim: '2301010010', nama: 'I Dewa Ketut Putra Wiyasa' },
];

export const kasus: Pengajuan[] = [
  dasar,
  { ...dasar, id: 'TC-MHS-PGJ-002', judul: 'Lomba nasional tanpa dosen', tingkat: 'Nasional', dosen: false },
  { ...dasar, id: 'TC-MHS-PGJ-003', judul: 'Lomba online', pelaksanaan: 'Online', lokasi: 'Luar Bali' },
  { ...dasar, id: 'TC-MHS-PGJ-004', judul: 'Tanpa surat dispensasi', dispensasi: false },
  { ...dasar, id: 'TC-MHS-PGJ-005', judul: 'Nama lomba kosong ditolak', nama: '', hasil: 'gagal' },

  // Pengajuan dengan anggota tim (menyalin data dasar, hanya menambah anggota)
  {
    ...dasar,
    id: 'TC-MHS-ANGGOTA-001',
    judul: 'Pengajuan dengan 1 anggota tim (Dimas Haidzanur Safa)',
    nama: `${dasar.nama} - Tim`,
    anggota: [{ nim: '2301010016', nama: 'Dimas Haidzanur Safa' }],
  },

  // ---------------- KASUS NEGATIF PENGAJUAN ----------------
  // 1. Tim, tetapi anggota tidak ditemukan -> tidak boleh terkirim
  {
    ...dasar,
    id: 'TC-MHS-NEG-001',
    judul: 'Tim: anggota tidak ditemukan, pengajuan tidak bisa dikirim',
    nama: `${dasar.nama} - Anggota Tidak Ada`,
    bersamaTeman: true,
    anggota: [{ nim: '9999999999', nama: 'Mahasiswa Tidak Ada' }],
    skenario: 'anggota-tak-ada',
    hasil: 'gagal',
  },
  // 2. Tanggal lomba sudah lampau -> ditolak
  {
    ...dasar,
    id: 'TC-MHS-NEG-002',
    judul: 'Tanggal lomba sudah lampau ditolak',
    nama: `${dasar.nama} - Tanggal Lampau`,
    hariDaftar: -20,
    hariPelaksanaan: -10,
    hariPengumuman: -5,
    dispensasi: false, // dimatikan agar yang diuji hanya tanggal lomba
    skenario: 'tanggal-lampau',
    hasil: 'gagal',
  },
  // 3. Tanggal lomba tidak diisi -> ditolak
  {
    ...dasar,
    id: 'TC-MHS-NEG-003',
    judul: 'Tanggal lomba tidak diisi ditolak',
    nama: `${dasar.nama} - Tanpa Tanggal`,
    dispensasi: false,
    skenario: 'tanggal-kosong',
    hasil: 'gagal',
  },

  // 4. Jumlah mahasiswa Primakara melebihi jumlah seluruh peserta
  {
    ...dasar,
    id: 'TC-MHS-NEG-004',
    judul: 'Jumlah mahasiswa Primakara melebihi jumlah seluruh peserta ditolak',
    nama: `${dasar.nama} - Peserta Melebihi`,
    jmlPrimakara: 50,
    jmlPeserta: 10,
    skenario: 'peserta-melebihi',
    hasil: 'gagal',
  },
  // 5. Biaya pendaftaran kosong
  {
    ...dasar,
    id: 'TC-MHS-NEG-005',
    judul: 'Biaya pendaftaran kosong ditolak',
    nama: `${dasar.nama} - Biaya Kosong`,
    biaya: '',
    skenario: 'biaya-kosong',
    hasil: 'gagal',
  },
  // 6. Biaya pendaftaran tidak valid (negatif)
  {
    ...dasar,
    id: 'TC-MHS-NEG-006',
    judul: 'Biaya pendaftaran tidak valid (negatif) ditolak',
    nama: `${dasar.nama} - Biaya Tidak Valid`,
    biaya: '-150000',
    skenario: 'biaya-tidak-valid',
    hasil: 'gagal',
  },
  // 7. Bukti pembayaran dengan format file tidak didukung
  {
    ...dasar,
    id: 'TC-MHS-NEG-007',
    judul: 'Bukti pembayaran dengan format file tidak didukung ditolak',
    nama: `${dasar.nama} - Bukti Format Salah`,
    skenario: 'bukti-format-salah',
    hasil: 'gagal',
  },
  // 8. Lanjut tanpa bukti pembayaran
  {
    ...dasar,
    id: 'TC-MHS-NEG-008',
    judul: 'Melanjutkan tanpa bukti pembayaran ditolak',
    nama: `${dasar.nama} - Tanpa Bukti`,
    skenario: 'tanpa-bukti',
    hasil: 'gagal',
  },

  // ---------------- KASUS REVIEW (berhenti di halaman Review, tidak dikirim) ----------------
  // Review menampilkan seluruh data dari tahap sebelumnya
  {
    ...dasar,
    id: 'TC-MHS-REV-001',
    judul: 'Review menampilkan seluruh data dari tahap sebelumnya',
    nama: `${dasar.nama} - Review Lengkap`,
    anggota: [{ nim: '2301010016', nama: 'Dimas Haidzanur Safa' }],
    hasil: 'review',
  },
  // Perubahan data sebelum pengajuan tercermin pada Review
  {
    ...dasar,
    id: 'TC-MHS-REV-002',
    judul: 'Perubahan data sebelum pengajuan tercermin pada Review',
    nama: 'LOMBA REVIEW AWAL PRIMAKARA 2026',
    penyelenggara: 'Penyelenggara Awal',
    biaya: '150000',
    hasil: 'review',
    perubahan: {
      nama: 'LOMBA REVIEW DIUBAH PRIMAKARA 2026',
      penyelenggara: 'Penyelenggara Diubah',
      tingkat: 'Nasional',
      jmlPeserta: 80,
      biaya: '275000',
    },
  },
    // ---------------- FORM TIM: 3 ANGGOTA (berhenti di Review, tidak dikirim) ----------------
  {
    ...dasar,
    id: 'TC-MHS-TIM-001',
    judul: 'Data 3 anggota tim tetap tersimpan saat berpindah tahap',
    nama: `${dasar.nama} - 3 Anggota`,
    anggota: tigaAnggota,
    uji: 'tersimpan',
    hasil: 'review',
  },
  {
    ...dasar,
    id: 'TC-MHS-TIM-002',
    judul: 'Tampilan form data tim dengan 3 anggota',
    nama: `${dasar.nama} - Tampilan Tim`,
    anggota: tigaAnggota,
    uji: 'tampilan',
    hasil: 'review',
  },
];