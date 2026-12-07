export type DosenLoginAs = {
  id: string;     // kode test case
  nama: string;   // nama persis seperti di daftar Login As
  email: string;  // dipakai untuk mencari (unik) dan memverifikasi hasil login
};

// Pilih dosen pembimbing yang mau dimasuki lewat Login As
export const dosenIta: DosenLoginAs = {
  id: 'TC-DIT-040',
  nama: 'A.A. ISTRI ITA PARAMITHA, S.PD., M.KOM.',
  email: 'ita@primakara.ac.id',
};