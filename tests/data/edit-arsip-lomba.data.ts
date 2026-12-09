// Data uji edit lomba di Arsip oleh Ditmawa (lanjutan TC-DIT-019).

export const dataEditArsip = {
  // Kosong = otomatis memakai lomba pertama berstatus Selesai di menu Arsip.
  // Isi nomor lomba (mis. '217') kalau ingin memakai lomba tertentu.
  idLomba: '',

  // Nilai filter status di alamat Arsip (?status=selesai)
  statusArsip: 'selesai',

  // Kolom yang diubah. pola = cara mengenali kolom itu (label, placeholder, atau nama kolom).
  // tambahan = teks yang ditambahkan di belakang nilai asli; nilai asli dikembalikan setelah test.
  kolom: { nama: 'Penyelenggara', pola: /penyelenggara/i, tambahan: ' (Diedit QA)' },

  // Kolom yang harus sudah terisi saat form Edit dibuka
  kolomWajibTerisi: [
    { nama: 'Nama Lomba', pola: /nama lomba/i },
    { nama: 'Penyelenggara', pola: /penyelenggara/i },
  ],
};