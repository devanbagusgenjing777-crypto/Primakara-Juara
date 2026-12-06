import path from 'path';

// Pasangan nama lomba realistis (bidang teknologi) dan jenis lomba yang cocok.
// Teks "jenis" harus persis sama dengan tombol Jenis Lomba di UI.
const daftarLomba = [
  { nama: 'Hackathon Inovasi Digital Nasional', jenis: 'Web Development' },
  { nama: 'Kompetisi Pengembangan Aplikasi Mobile Mahasiswa', jenis: 'Mobile Development' },
  { nama: 'UI/UX Design Challenge Indonesia', jenis: 'UI/UX Design' },
  { nama: 'Web Development Championship Nusantara', jenis: 'Web Development' },
  { nama: 'Kontes Robotika dan Otomasi Cerdas', jenis: 'Robotika' },
  { nama: 'Business Case Competition Startup Teknologi', jenis: 'Business Case' },
  { nama: 'Lomba Karya Tulis Ilmiah Kecerdasan Buatan', jenis: 'Karya Tulis Ilmiah' },
];

// Satu lomba dipilih acak per run. Akhiran kode dari waktu (base36, 6 karakter)
// membuat nama tetap unik antar run, jadi tidak bentrok dengan data lama.
const lomba = daftarLomba[Math.floor(Math.random() * daftarLomba.length)];
const kode = Date.now().toString(36).toUpperCase().slice(-6);
const namaKatalog = `${lomba.nama} 2026 - ${kode}`;

// Input <input type="date"> diisi dengan format yyyy-mm-dd, memakai tanggal lokal
const tanggal = (tambahHari: number) => {
  const d = new Date();
  d.setDate(d.getDate() + tambahHari);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

// Foto poster: tests/files/logo-primakara.jpg
const posterLomba = path.resolve(__dirname, '../files/logo-primakara.jpg');

export const dataKatalog = {
  valid: {
    nama: namaKatalog,                    // wajib
    jenis: lomba.jenis,
    penyelenggara: 'QA Penyelenggara',    // wajib
    deskripsi: 'Katalog lomba dibuat otomatis oleh automation test QA.',
    linkDetail: 'https://example.com/lomba-qa',
    poster: posterLomba,
    // Dropdown native <select>: isi dengan teks opsi persis seperti di UI
    kategori: 'Akademik',
    tingkat: 'Internasional',
    pendaftaranDibuka: tanggal(0),        // wajib
    pendaftaranDitutup: tanggal(30),      // wajib
    tanggalPelaksanaan: tanggal(60),
  },

  // Perubahan di TC-DIT-022 (nama tidak diubah). Jenis dibuat berbeda dari jenis awal.
  ubah: {
    jenis: lomba.jenis === 'UI/UX Design' ? 'Web Development' : 'UI/UX Design',
    poster: posterLomba,
  },
};

export type DataKatalog = typeof dataKatalog;