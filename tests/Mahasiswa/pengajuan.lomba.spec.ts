import { test, expect, Page, Locator, TestInfo } from '@playwright/test';
import { kasus, Pengajuan } from '../data/pengajuan.data';
import { simpanLomba } from '../data/lomba.state';

// tanggal: hari ini + offset, format yyyy-mm-dd (format input type="date")
const tgl = (plus: number) => {
  const d = new Date();
  d.setDate(d.getDate() + plus);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const lanjut = (page: Page) => page.getByRole('button', { name: 'Lanjut' }).click();

// Pesan galat yang mungkin muncul (kasus negatif baru memakai pola longgar, karena teks pesannya belum pasti)
const POLA_GALAT_LONGGAR =
  /Periksa kembali data Anda|wajib diisi|harus diisi|tidak boleh kosong|tidak boleh|tidak valid|lampau|sudah lewat|tidak ditemukan|tidak terdaftar|melebihi|lebih dari|tidak didukung|format file|ekstensi|bukti/i;

// ---------- pesan terminal ----------
let langkahSekarang = '';
const langkah = (d: Pengajuan, no: number, nama: string, emoji: string) => {
  langkahSekarang = `langkah ${no}/6 (${nama})`;
  console.log(`🏃💨 [${d.id}] Langkah ${no}/6 · ${nama} ${emoji}`);
};
const ringkasTipe = (d: Pengajuan) => `${d.jenis} • ${d.tingkat} • ${d.pelaksanaan}${d.lokasi ? ` (${d.lokasi})` : ''}` + ` • dosen: ${d.dosen ? 'Ya' : 'Tidak'} • dispensasi: ${d.dispensasi ? 'Ya' : 'Tidak'}`;

// ---------- klik Lanjut dengan deteksi "diblokir sistem" untuk kasus negatif ----------
// Kasus sukses : klik Lanjut, lanjut seperti biasa (perilaku lama).
// Kasus negatif: bila halaman berikutnya TIDAK muncul dalam 5 detik dan halaman saat ini masih tampil,
//                berarti sistem memblokir di langkah ini (itu hasil yang diharapkan).
// Mengembalikan true = maju ke langkah berikutnya, false = diblokir.
async function lanjutAtauBlok(page: Page, d: Pengajuan, berikut: Locator, saatIni: Locator, nama: string): Promise<boolean> {
  await lanjut(page);
  if (d.hasil !== 'gagal') return true;
  try {
    await berikut.waitFor({ state: 'visible', timeout: 5_000 });
    return true;
  } catch {
    await expect(saatIni, `❌ Tidak maju dari ${nama}, tetapi halaman ${nama} juga tidak tampil (kemungkinan masalah locator, bukan blokir sistem)`).toBeVisible();
    return false;
  }
}

// cetak pesan validasi yang terlihat di halaman (untuk bukti di log)
async function cetakPesanGalat(page: Page, id: string) {
  const teks = await page.evaluate(() => (document.body as HTMLElement).innerText || '');
  const cocok = teks
    .split('\n')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s && s.length < 160 && POLA_GALAT_LONGGAR.test(s));
  if (cocok.length) cocok.slice(0, 5).forEach((s) => console.log(`   💬 [${id}] Pesan di halaman: ${s}`));
  else console.log(`   💬 [${id}] Tidak ada teks pesan galat yang terdeteksi (pengajuan tetap tidak terkirim)`);
}

// tambah anggota tim di langkah 1 (cari lewat NIM, lalu pilih dari hasil pencarian)
async function isiAnggota(page: Page, d: Pengajuan) {
  for (const a of d.anggota ?? []) {
    await page.getByRole('button', { name: 'Tambah Anggota' }).click();

    // Kolom cari anggota yang baru ditambahkan = yang terakhir
    const cari = page.getByPlaceholder(/2101010007|Ni Putu Ardani/i).last();
    await expect(cari).toBeVisible();
    await cari.fill(a.nim);

    // NEGATIF: anggota memang tidak ada -> pastikan tidak ada hasil yang bisa dipilih
    if (d.skenario === 'anggota-tak-ada') {
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(2_000); // beri waktu pencarian selesai
      await expect(
        page.getByText(a.nama, { exact: false }),
        `❌ Mahasiswa ${a.nama} (${a.nim}) seharusnya TIDAK ditemukan, tetapi muncul di hasil pencarian`,
      ).toHaveCount(0);
      const pesanKosong = await page.getByText(/tidak ditemukan|tidak ada hasil|tidak terdaftar|belum terdaftar/i).first().isVisible().catch(() => false);
      console.log(`   🔎 Anggota ${a.nim}: tidak ditemukan di hasil pencarian${pesanKosong ? ' (ada pesan "tidak ditemukan")' : ''}`);
      continue;
    }

    // Pilih hasil pencarian berdasarkan nama
    const hasil = page.getByText(a.nama, { exact: false }).first();
    await expect(hasil, `❌ Mahasiswa ${a.nama} (${a.nim}) tidak muncul di hasil pencarian`).toBeVisible({ timeout: 15_000 });
    await hasil.click();

    if (a.keterangan) {
      await page.getByPlaceholder(/Beasiswa Akademik/i).last().fill(a.keterangan);
    }
    await expect(page.getByText(a.nama, { exact: false }).first()).toBeVisible();
    console.log(`   👥 Anggota ditambahkan: ${a.nama} (${a.nim})`);
  }
}

type HasilWizard = { maju: boolean; diBlok: string };

// langkah 1 (Tim) + isi langkah 2 (Detail), tanpa klik Lanjut terakhir
async function isiTimDanDetail(page: Page, d: Pengajuan, lewatiAnggota = false): Promise<HasilWizard> {
  langkah(d, 1, 'Tim', '👥');
  await page.getByRole('button', { name: '1. Tim' }).click();
  if (!lewatiAnggota) await isiAnggota(page, d);
  const maju1 = await lanjutAtauBlok(page, d, page.getByLabel('Nama Lomba'), page.getByRole('button', { name: 'Tambah Anggota' }), 'langkah 1 (Tim)');
  if (!maju1) return { maju: false, diBlok: 'langkah 1 (Tim)' };
  await expect(page.getByLabel('Nama Lomba')).toBeVisible();

  langkah(d, 2, 'Detail', '📝');
  await page.getByLabel('Nama Lomba').fill(d.nama);
  await page.getByRole('button', { name: d.jenis, exact: true }).click();
  await page.getByLabel('Penyelenggara').fill(d.penyelenggara);
  await page.getByLabel(/Link/i).fill(d.link);
  await page.locator('input[type=file]').first().setInputFiles(d.poster);
  await page.getByRole('button', { name: d.bersamaTeman ? 'Ya' : 'Tidak', exact: true }).click();
  return { maju: true, diBlok: '' };
}

async function isiWizard(page: Page, d: Pengajuan, lewatiAnggota = false): Promise<HasilWizard> {
  const tim = await isiTimDanDetail(page, d, lewatiAnggota);
  if (!tim.maju) return tim;
  if (!(await lanjutAtauBlok(page, d, page.getByLabel('Tanggal Daftar'), page.getByLabel('Nama Lomba'), 'langkah 2 (Detail)'))) {
    return { maju: false, diBlok: 'langkah 2 (Detail)' };
  }

  langkah(d, 3, 'Jadwal', '📅');
  // 'tanggal-kosong': kolom dikosongkan; 'tanggal-lampau': hari*d bernilai negatif (lihat data)
  const isiTanggal = async (label: string, plus: number) => {
    const kolom = page.getByLabel(label);
    if (d.skenario === 'tanggal-kosong') await kolom.fill('');
    else await kolom.fill(tgl(plus));
  };
  await isiTanggal('Tanggal Daftar', d.hariDaftar);
  await isiTanggal('Tanggal Pelaksanaan', d.hariPelaksanaan);
  await isiTanggal('Tanggal Pengumuman', d.hariPengumuman);
  if (d.skenario === 'tanggal-kosong') console.log(`   📅 [${d.id}] Ketiga tanggal lomba dikosongkan`);
  if (d.skenario === 'tanggal-lampau') console.log(`   📅 [${d.id}] Tanggal lampau: daftar ${tgl(d.hariDaftar)}, pelaksanaan ${tgl(d.hariPelaksanaan)}, pengumuman ${tgl(d.hariPengumuman)}`);
  await page.getByRole('button', { name: d.kategori, exact: true }).click();
  await page.getByRole('button', { name: d.tingkat, exact: true }).click();
  await page.getByRole('button', { name: d.prestise, exact: true }).click();
  await page.getByRole('button', { name: d.peserta, exact: true }).click();
  if (!(await lanjutAtauBlok(page, d, page.getByLabel('Jumlah Mahasiswa Primakara Ikut'), page.getByLabel('Tanggal Daftar'), 'langkah 3 (Jadwal)'))) {
    return { maju: false, diBlok: 'langkah 3 (Jadwal)' };
  }

  langkah(d, 4, 'Pelaksanaan', '🏟️');
  await page.getByRole('button', { name: d.pelaksanaan, exact: true }).click(); // Online / Offline
  if (d.lokasi) await page.getByRole('button', { name: d.lokasi, exact: true }).click();
  await page.getByLabel('Jumlah Mahasiswa Primakara Ikut').fill(String(d.jmlPrimakara));
  await page.getByLabel('Jumlah Seluruh Peserta Lomba').fill(String(d.jmlPeserta));
  if (d.skenario === 'peserta-melebihi') console.log(`   🏟️ [${d.id}] Mahasiswa Primakara ${d.jmlPrimakara} > seluruh peserta ${d.jmlPeserta}`);
  await page.getByRole('button', { name: d.dosen ? 'Ya' : 'Tidak', exact: true }).click();
    if (d.dosen) {
    const cari = page.getByRole('textbox', { name: /Cari Dosen Pendamping/i });
    const ganti = page.getByText('Ganti', { exact: true }).first();
    await cari.or(ganti).first().waitFor();

    // draft bisa dipakai ulang: dosen lama mungkin masih tersimpan
    const sudahBenar = await page.getByText(d.dosenNama, { exact: false }).first().isVisible().catch(() => false);
    if (!sudahBenar) {
      if (await ganti.isVisible()) {
        console.log(`   🔄 Dosen di draft bukan "${d.dosenNama}", diganti`);
        await ganti.click();
      }
      await expect(cari).toBeVisible();
      await cari.fill(d.dosenCari);
      await page.getByText(d.dosenNama, { exact: false }).first().click();
    }
    await expect(page.getByText(d.dosenNama, { exact: false }).first()).toBeVisible();
  }
  if (!(await lanjutAtauBlok(page, d, page.getByLabel(/Biaya Pendaftaran/i), page.getByLabel('Jumlah Mahasiswa Primakara Ikut'), 'langkah 4 (Pelaksanaan)'))) {
    return { maju: false, diBlok: 'langkah 4 (Pelaksanaan)' };
  }

  langkah(d, 5, 'Biaya', '💰');
  await page.getByLabel(/Biaya Pendaftaran/i).fill(d.biaya); // bisa '' (kosong) atau negatif sesuai skenario
  if (d.skenario === 'tanpa-bukti') {
    console.log(`   🧾 [${d.id}] Bukti pembayaran TIDAK diunggah`);
  } else if (d.skenario === 'bukti-format-salah') {
    // file .txt (format tidak didukung) dibuat di memori, tidak perlu file di disk
    await page.locator('input[type=file]').last().setInputFiles({ name: 'bukti-pembayaran.txt', mimeType: 'text/plain', buffer: Buffer.from('ini bukan bukti pembayaran') });
    console.log(`   🧾 [${d.id}] Bukti pembayaran diunggah dengan format tidak didukung: bukti-pembayaran.txt`);
    await page.waitForTimeout(1_500);
    const tampil = await page.getByText('bukti-pembayaran.txt').first().isVisible().catch(() => false);
    console.log(`   🧾 [${d.id}] Nama file ${tampil ? 'TETAP tampil di halaman (diterima UI, sistem harus menolak saat lanjut/kirim)' : 'tidak tampil (ditolak saat unggah)'}`);
  } else {
    await page.locator('input[type=file]').last().setInputFiles(d.poster);
  }
  if (d.dispensasi) {
    await page.getByRole('button', { name: 'Ya', exact: true }).click();
    await page.getByRole('textbox', { name: 'Tanggal Surat Dispensasi' }).fill(tgl(d.hariPelaksanaan));
  }
  if (!(await lanjutAtauBlok(page, d, page.getByRole('button', { name: 'Kirim Pengajuan' }), page.getByLabel(/Biaya Pendaftaran/i), 'langkah 5 (Biaya)'))) {
    return { maju: false, diBlok: 'langkah 5 (Biaya)' };
  }
  return { maju: true, diBlok: '' };
}


// ================= PEMERIKSAAN HALAMAN REVIEW =================
const BULAN_PANJANG = ['januari', 'februari', 'maret', 'april', 'mei', 'juni', 'juli', 'agustus', 'september', 'oktober', 'november', 'desember'];
const BULAN_PENDEK = ['jan', 'feb', 'mar', 'apr', 'mei', 'jun', 'jul', 'agu', 'sep', 'okt', 'nov', 'des'];

// berbagai kemungkinan format tampilan sebuah tanggal (hari ini + plus)
function variasiTanggal(plus: number): string[] {
  const t = new Date();
  t.setDate(t.getDate() + plus);
  const y = t.getFullYear(), m = t.getMonth(), dd = t.getDate();
  const p = (n: number) => String(n).padStart(2, '0');
  return [
    `${y}-${p(m + 1)}-${p(dd)}`, `${p(dd)}/${p(m + 1)}/${y}`, `${p(dd)}-${p(m + 1)}-${y}`,
    `${dd} ${BULAN_PANJANG[m]} ${y}`, `${p(dd)} ${BULAN_PANJANG[m]} ${y}`,
    `${dd} ${BULAN_PENDEK[m]} ${y}`, `${p(dd)} ${BULAN_PENDEK[m]} ${y}`,
  ];
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

type Efektif = Pengajuan;

// Halaman Review menampilkan: Tim (tabel), Detail & Jadwal, Pelaksanaan & Biaya.
// Data dicocokkan per label -> nilai (nilai = baris tepat sesudah label), supaya angka atau kata
// yang kebetulan sama di tempat lain (mis. tab "5. Biaya") tidak ikut terhitung.
const baca = (baris: string[], label: RegExp): string => {
  const i = baris.findIndex((b) => label.test(b));
  return i >= 0 ? (baris[i + 1] ?? '') : '';
};

// periksa isi halaman Review terhadap data yang SEHARUSNYA tampil (e) dan, bila ada, data lama yang tidak boleh tampil
async function periksaReview(page: Page, e: Efektif, lama?: Pengajuan) {
  const teksAsli = await page.evaluate(() => (document.body as HTMLElement).innerText || '');
  const baris = teksAsli.split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const teks = norm(teksAsli);
  const sama = (nilai: string, harapan: string) => norm(nilai) === norm(harapan);
  const angka = (s: string) => s.replace(/\D/g, '');
  const adaTanggal = (nilai: string, plus: number) => variasiTanggal(plus).some((v) => norm(nilai).includes(v));

  const nilai = {
    nama: baca(baris, /^Nama Lomba$/i),
    jenis: baca(baris, /^Jenis Lomba$/i),
    penyelenggara: baca(baris, /^Penyelenggara$/i),
    bersama: baca(baris, /^Bersama Te[mn]an\?$/i), // di aplikasi tertulis "Bersama Tenan?"
    pelaksanaanTgl: baca(baris, /^Tanggal Pelaksanaan$/i),
    kategori: baca(baris, /^Kategori$/i),
    tingkat: baca(baris, /^Tingkat$/i),
    peserta: baca(baris, /^Jenis Peserta$/i),
    pelaksanaan: baca(baris, /^Pelaksanaan$/i),
    lokasi: baca(baris, /^Lokasi$/i),
    dosen: baca(baris, /^Dosen Pendamping$/i),
    biaya: baca(baris, /^Biaya Pendaftaran$/i),
  };

  const cek: [string, boolean][] = [
    ['Nama lomba', sama(nilai.nama, e.nama)],
    ['Jenis lomba', sama(nilai.jenis, e.jenis)],
    ['Penyelenggara', sama(nilai.penyelenggara, e.penyelenggara)],
    ['Bersama teman', sama(nilai.bersama, e.bersamaTeman ? 'Ya' : 'Tidak')],
    ['Tanggal pelaksanaan', adaTanggal(nilai.pelaksanaanTgl, e.hariPelaksanaan)],
    ['Kategori', sama(nilai.kategori, e.kategori)],
    ['Tingkat', sama(nilai.tingkat, e.tingkat)],
    ['Jenis peserta', sama(nilai.peserta, e.peserta)],
    ['Pelaksanaan (Online/Offline)', sama(nilai.pelaksanaan, e.pelaksanaan)],
    ['Lokasi', sama(nilai.lokasi, e.lokasi)],
    ['Biaya pendaftaran', angka(nilai.biaya) === e.biaya],
    ['Ketua tim tampil', baris.some((b) => /\(Ketua\)/i.test(b))],
  ];
  if (e.dosen) cek.push(['Dosen pendamping', norm(nilai.dosen).includes(norm(e.dosenNama))]);
  for (const a of e.anggota ?? []) {
    cek.push([`Anggota tim: ${a.nama} (${a.nim})`, baris.some((b) => norm(b).includes(norm(a.nama)) && b.includes(a.nim))]);
  }

  console.log(`\n🔎 [${e.id}] ISI HALAMAN REVIEW`);
  for (const [nama, ok] of cek) console.log(`   ${ok ? '✅' : '❌'} ${nama}`);
  for (const [nama, ok] of cek) expect.soft(ok, `❌ Review tidak menampilkan: ${nama}`).toBe(true);

  // Data yang TIDAK ditampilkan Review oleh aplikasi: dicatat sebagai informasi, bukan kegagalan
  const tidakTampil: string[] = [];
  const cekAda: [string, RegExp][] = [
    ['Link detail lomba', /\blink\b/i],
    ['Tanggal daftar', /tanggal (daftar|pendaftaran)/i],
    ['Tanggal pengumuman', /pengumuman/i],
    ['Prestise', /prestise/i],
    ['Jumlah mahasiswa Primakara / jumlah seluruh peserta', /jumlah/i],
    ['Surat dispensasi', /dispensasi/i],
  ];
  for (const [nama, pola] of cekAda) if (!baris.some((b) => pola.test(b))) tidakTampil.push(nama);
  if (tidakTampil.length) {
    console.log(`   ℹ️ Tidak ditampilkan di halaman Review: ${tidakTampil.join(', ')}`);
    test.info().annotations.push({ type: 'tidak-tampil-di-review', description: tidakTampil.join(', ') });
  }

  if (lama) {
    const tidakBolehAda: [string, boolean][] = [];
    if (lama.nama !== e.nama) tidakBolehAda.push(['Nama lomba LAMA', teks.includes(norm(lama.nama))]);
    if (lama.penyelenggara !== e.penyelenggara) tidakBolehAda.push(['Penyelenggara LAMA', teks.includes(norm(lama.penyelenggara))]);
    if (lama.biaya !== e.biaya) tidakBolehAda.push(['Biaya LAMA', angka(nilai.biaya) === lama.biaya]);
    for (const [nama, muncul] of tidakBolehAda) {
      console.log(`   ${muncul ? '❌' : '✅'} ${nama} ${muncul ? 'MASIH tampil' : 'tidak tampil lagi'}`);
      expect.soft(muncul, `❌ Review masih menampilkan ${nama}`).toBe(false);
    }
  }
}

// pindah ke langkah tertentu lewat tombol langkah (mis. "2. Detail"); cadangan: tombol Kembali dari Review
async function keLangkah(page: Page, no: number, nama: string) {
  const langkahBtn = page.getByRole('button', { name: new RegExp(`^\\s*${no}\\.\\s*${nama}`, 'i') });
  if (await langkahBtn.count()) {
    await langkahBtn.first().click();
    return;
  }
  const kembali = page.getByRole('button', { name: /^(Kembali|Sebelumnya)$/i });
  for (let i = 0; i < 6 - no; i++) await kembali.first().click();
}

// dari langkah mana pun, tekan Lanjut sampai halaman Review (tombol Kirim Pengajuan) tampil.
// Setiap putaran menunggu salah satu dari Kirim Pengajuan / Lanjut tampil, jadi tidak lagi menekan Lanjut
// ketika halaman Review sebenarnya sedang dimuat (penyebab TC-MHS-REV-002 gagal sebelumnya).
async function kembaliKeReview(page: Page) {
  const kirim = page.getByRole('button', { name: 'Kirim Pengajuan' });
  const berikut = page.getByRole('button', { name: 'Lanjut' });
  for (let i = 0; i < 8; i++) {
    await kirim.or(berikut).first().waitFor({ state: 'visible', timeout: 15_000 });
    if (await kirim.isVisible()) return;
    await berikut.first().click();
    await page.waitForTimeout(800);
  }
  await expect(kirim, '❌ Tidak bisa kembali ke halaman Review').toBeVisible({ timeout: 15_000 });
}

// ubah data di tahap sebelumnya, lalu kembali ke Review
async function ubahData(page: Page, d: Pengajuan) {
  const u = d.perubahan!;
  if (u.nama !== undefined || u.penyelenggara !== undefined) {
    await keLangkah(page, 2, 'Detail');
    await expect(page.getByLabel('Nama Lomba')).toBeVisible();
    if (u.nama !== undefined) await page.getByLabel('Nama Lomba').fill(u.nama);
    if (u.penyelenggara !== undefined) await page.getByLabel('Penyelenggara').fill(u.penyelenggara);
    console.log(`   ✏️ [${d.id}] Detail diubah: nama="${u.nama ?? '-'}" penyelenggara="${u.penyelenggara ?? '-'}"`);
  }
  if (u.tingkat !== undefined) {
    await keLangkah(page, 3, 'Jadwal');
    await expect(page.getByLabel('Tanggal Daftar')).toBeVisible();
    await page.getByRole('button', { name: u.tingkat, exact: true }).click();
    console.log(`   ✏️ [${d.id}] Tingkat diubah menjadi ${u.tingkat}`);
  }
  if (u.jmlPeserta !== undefined) {
    await keLangkah(page, 4, 'Pelaksanaan');
    await expect(page.getByLabel('Jumlah Seluruh Peserta Lomba')).toBeVisible();
    await page.getByLabel('Jumlah Seluruh Peserta Lomba').fill(String(u.jmlPeserta));
    console.log(`   ✏️ [${d.id}] Jumlah peserta diubah menjadi ${u.jmlPeserta}`);
  }
  if (u.biaya !== undefined) {
    await keLangkah(page, 5, 'Biaya');
    await expect(page.getByLabel(/Biaya Pendaftaran/i)).toBeVisible();
    await page.getByLabel(/Biaya Pendaftaran/i).fill(u.biaya);
    console.log(`   ✏️ [${d.id}] Biaya diubah menjadi ${u.biaya}`);
  }
  await kembaliKeReview(page);
}

// ================= FORM TIM: 3 ANGGOTA =================
const LABEL_KARTU_ANGGOTA = /^ANGGOTA \d+$/i;

// isi halaman = teks yang tampil + isi kolom input (supaya nama di kolom isian ikut terbaca)
const teksHalaman = (page: Page) =>
  page.evaluate(() => {
    const nilai = Array.from(document.querySelectorAll<HTMLInputElement>('input, textarea')).map((i) => i.value).join(' ');
    return `${(document.body as HTMLElement).innerText || ''}\n${nilai}`;
  });

// ---------- membersihkan anggota yang tertinggal di draft ----------
const xKecil = (ekspresi: string) =>
  `translate(${ekspresi},'ABCDEFGHIJKLMNOPQRSTUVWXYZ','abcdefghijklmnopqrstuvwxyz')`;

// elemen yang memuat nama (teks biasa atau isi kolom input), tidak peduli huruf besar/kecil
const lokatorNama = (page: Page, nama: string) => {
  const n = nama.toLowerCase();
  return page
    .locator(`xpath=//*[not(self::option) and not(self::script) and not(self::style) and contains(${xKecil('normalize-space(text())')},'${n}')]`)
    .or(page.locator(`xpath=//input[contains(${xKecil('@value')},'${n}')]`));
};

// Aplikasi memakai ulang draft yang tertinggal. Anggota yang sudah tersimpan dihapus lewat tombol X di kartunya,
// lalu disimpan lewat Lanjut + Kembali, sehingga form Tim mulai kosong.
async function kosongkanAnggota(page: Page, d: Pengajuan) {
  let dihapus = 0;
  for (const a of d.anggota ?? []) {
    for (let i = 0; i < 3; i++) {
      const nama = lokatorNama(page, a.nama);
      if ((await nama.count()) === 0) break;

      // kartu terkecil yang memuat nama DAN sebuah tombol selain navigasi (tombol X)
      const kartu = nama.first().locator(
        "xpath=ancestor-or-self::*[.//button[not(contains(normalize-space(.),'Tambah Anggota')) and not(contains(normalize-space(.),'Lanjut')) and not(contains(normalize-space(.),'Kembali')) and not(contains(normalize-space(.),'. '))]][1]",
      );
      const tombolX = kartu.locator('button').filter({ hasNotText: /Tambah Anggota|Lanjut|Kembali|\d\.\s/ }).first();
      if (!(await tombolX.isVisible().catch(() => false))) break;
      await tombolX.click();

      const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog')).first();
      if (await dialog.isVisible({ timeout: 1_500 }).catch(() => false)) {
        await dialog.getByRole('button').filter({ hasNotText: /batal|tidak|cancel|tutup|close/i }).last().click();
      }
      await page.waitForTimeout(800);
      dihapus++;
      console.log(`   🗑️ Anggota lama dihapus dari form: ${a.nama}`);
    }
  }

  // simpan perubahan: Lanjut ke Tahap 2 lalu Kembali
  if (dihapus > 0) {
    await lanjut(page);
    await expect(page.getByLabel('Nama Lomba')).toBeVisible();
    await page.getByRole('button', { name: /^(Kembali|Sebelumnya)$/i }).click();
    await expect(page.getByRole('button', { name: 'Tambah Anggota' })).toBeVisible();
  }

  const sisa: string[] = [];
  for (const a of d.anggota ?? []) if ((await lokatorNama(page, a.nama).count()) > 0) sisa.push(a.nama);
  if (sisa.length) {
    const baris = (await page.evaluate(() => (document.body as HTMLElement).innerText || ''))
      .split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
    console.log(`📄 Isi form Tim saat ini:\n${baris.join(' | ')}`);
    throw new Error(`❌ Anggota lama tidak bisa dihapus otomatis: ${sisa.join(', ')}. Kirim teks "Isi form Tim" di atas dan test-failed-1.png.`);
  }
}

// Form Tim harus kosong dulu, baru anggota ditambahkan
async function siapkanAnggota(page: Page, d: Pengajuan) {
  await kosongkanAnggota(page, d);
  console.log('   🆕 Form Tim kosong, mulai menambahkan anggota');
  await isiAnggota(page, d);
}

// Dipakai di akhir test: kembalikan form Tim ke keadaan kosong supaya draft yang dipakai ulang test lain bersih
async function rapikanDraft(page: Page, d: Pengajuan) {
  try {
    await page.getByRole('button', { name: '1. Tim' }).click({ timeout: 5_000 });
    await expect(page.getByRole('button', { name: 'Tambah Anggota' })).toBeVisible();
    await kosongkanAnggota(page, d);
    console.log('   🧹 Anggota di draft dibersihkan');
  } catch (e) {
    console.log(`   ⚠️ Anggota di draft tidak bisa dibersihkan otomatis: ${(e as Error).message.split('\n')[0]}`);
  }
}

async function periksaAnggota(page: Page, d: Pengajuan, konteks: string) {
  const teks = norm(await teksHalaman(page));
  console.log(`\n👥 [${d.id}] ${konteks}`);
  const cek: [string, boolean][] = [['Ketua tim', teks.includes('ketua')]];
  for (const a of d.anggota ?? []) cek.push([a.nama, teks.includes(norm(a.nama))]);
  for (const [nama, ok] of cek) console.log(`   ${ok ? '✅' : '❌'} ${nama}`);
  for (const [nama, ok] of cek) expect.soft(ok, `❌ ${konteks}: "${nama}" tidak tampil`).toBe(true);
}

// ---------- TC-MHS-005: data anggota tetap tersimpan saat berpindah tahap ----------
async function ujiAnggotaTersimpan(page: Page, d: Pengajuan, info: TestInfo) {
  langkah(d, 1, 'Tim', '👥');
  await page.getByRole('button', { name: '1. Tim' }).click();
  await siapkanAnggota(page, d);
  await periksaAnggota(page, d, 'Setelah anggota ditambahkan');

  // Lanjut ke Tahap 2, lalu Kembali ke Tahap 1
  await lanjut(page);
  await expect(page.getByLabel('Nama Lomba')).toBeVisible();
  console.log('   ➡️ Pindah ke Tahap 2 (Detail)');
  await page.getByRole('button', { name: /^(Kembali|Sebelumnya)$/i }).click();
  await expect(page.getByRole('button', { name: 'Tambah Anggota' })).toBeVisible();
  await periksaAnggota(page, d, 'Setelah kembali dari Tahap 2 ke Tahap 1');

  // Muat ulang halaman: data harus tersimpan di server, bukan hanya di layar
  await page.reload();
  await expect(page.getByRole('button', { name: 'Tambah Anggota' })).toBeVisible();
  await periksaAnggota(page, d, 'Setelah halaman dimuat ulang (data tersimpan di server)');

  // Lanjutkan sampai Review: anggota harus ikut tampil di tabel Tim
  const hasil = await isiWizard(page, d, true);
  expect(hasil.maju, `❌ Wizard terblokir di ${hasil.diBlok}`).toBe(true);
  await expect(page.getByRole('button', { name: 'Kirim Pengajuan' })).toBeVisible();
  langkah(d, 6, 'Review & Kirim', '🔎');

  const baris = (await page.evaluate(() => (document.body as HTMLElement).innerText || ''))
    .split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const awal = baris.findIndex((b) => /^TIM$/i.test(b));
  const akhir = baris.findIndex((b, i) => i > awal && /^DETAIL & JADWAL$/i.test(b));
  const barisTim = awal >= 0 && akhir > awal ? baris.slice(awal + 1, akhir) : [];

  console.log(`\n🔎 [${d.id}] TABEL TIM DI HALAMAN REVIEW`);
  for (const a of d.anggota ?? []) {
    const ok = barisTim.some((b) => norm(b).includes(norm(a.nama)) && b.includes(a.nim));
    console.log(`   ${ok ? '✅' : '❌'} ${a.nama} (${a.nim})`);
    expect.soft(ok, `❌ Review tidak menampilkan anggota ${a.nama} (${a.nim})`).toBe(true);
  }
  const jumlahNim = barisTim.filter((b) => /\b\d{10}\b/.test(b)).length;
  console.log(`   ℹ️ Baris anggota di tabel Tim: ${jumlahNim} (ketua + ${d.anggota?.length ?? 0} anggota)`);
  expect.soft(jumlahNim, '❌ Jumlah baris tabel Tim tidak sama dengan ketua + anggota').toBe(1 + (d.anggota?.length ?? 0));

  // Bukti sebelum anggota dibersihkan
  await info.attach('review-tim', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  await rapikanDraft(page, d); // anggota dibersihkan supaya test lain mulai dari form kosong
  console.log(`✅🎉 [${d.id}] selesai diperiksa — pengajuan TIDAK dikirim`);
}

// ---------- TC-MHS-006: tampilan form data tim (bagian yang bisa diukur otomatis) ----------
async function periksaTataLetak(page: Page) {
  // 1. Kotak elemen interaktif: tumpang tindih sebagian = tampilan bertumpuk
  //    (elemen yang berada penuh di dalam elemen lain, mis. ikon dalam kolom, bukan tumpang tindih)
  const kotak = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('button, input, textarea, select, a[href]'))
      .filter((e) => {
        const r = e.getBoundingClientRect();
        const cs = getComputedStyle(e);
        return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
      })
      .map((e) => {
        const r = e.getBoundingClientRect();
        const nama = (e.innerText || (e as HTMLInputElement).placeholder || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 30);
        return { nama, x: r.left, y: r.top, w: r.width, h: r.height };
      }),
  );
  const berisi = (p: typeof kotak[0], q: typeof kotak[0]) =>
    p.x <= q.x + 1 && p.y <= q.y + 1 && p.x + p.w >= q.x + q.w - 1 && p.y + p.h >= q.y + q.h - 1;
  const tumpang: string[] = [];
  for (let i = 0; i < kotak.length; i++) {
    for (let j = i + 1; j < kotak.length; j++) {
      const a = kotak[i], b = kotak[j];
      const lebar = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const tinggi = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (lebar <= 2 || tinggi <= 2) continue;
      if (berisi(a, b) || berisi(b, a)) continue;
      tumpang.push(`"${a.nama}" menimpa "${b.nama}"`);
    }
  }

  // 2. Teks terpotong (overflow disembunyikan / ellipsis) dan elemen keluar dari layar
  const terpotong = await page.evaluate(() => {
    const hasil: string[] = [];
    for (const e of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const teks = (e.innerText || '').trim();
      if (!teks) continue;
      const kliping = e.scrollWidth > e.clientWidth + 1 &&
        (cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.textOverflow === 'ellipsis');
      const keluar = r.right > window.innerWidth + 1 || r.left < -1;
      if (kliping || keluar) hasil.push(`${e.tagName.toLowerCase()} "${teks.replace(/\s+/g, ' ').slice(0, 40)}"${keluar ? ' (keluar layar)' : ' (teks terpotong)'}`);
    }
    if (document.documentElement.scrollWidth > window.innerWidth + 1) hasil.push('Halaman bisa digeser ke samping');
    return hasil.slice(0, 15);
  });
  return { tumpang, terpotong };
}

async function ujiTampilanTim(page: Page, d: Pengajuan, info: TestInfo) {
  langkah(d, 1, 'Tim', '👥');
  await page.getByRole('button', { name: '1. Tim' }).click();
  await siapkanAnggota(page, d);
  await page.waitForLoadState('networkidle');

  // 1. Komponen tampil
  const komponen: [string, Locator][] = [
    ['Judul "Data Tim Mahasiswa"', page.getByText('Data Tim Mahasiswa')],
    ['Petunjuk ketua tim otomatis', page.getByText(/Ketua tim otomatis diambil dari akun Anda/i)],
    ['Label KETUA TIM', page.getByText(/^Ketua Tim$/i)],
    ['Keterangan "Terisi otomatis dari akun SSO"', page.getByText(/Terisi otomatis dari akun SSO/i)],
    ['Tombol Tambah Anggota', page.getByRole('button', { name: 'Tambah Anggota' })],
    ['Tombol Kembali', page.getByRole('button', { name: /^(Kembali|Sebelumnya)$/i })],
    ['Tombol Lanjut', page.getByRole('button', { name: 'Lanjut' })],
    ...['1. Tim', '2. Detail', '3. Jadwal', '4. Pelaksanaan', '5. Biaya', '6. Review'].map(
      (t): [string, Locator] => [`Navigasi tahap "${t}"`, page.getByRole('button', { name: t })],
    ),
    ...(d.anggota ?? []).map((a): [string, Locator] => [`Anggota ${a.nama}`, page.getByText(a.nama, { exact: false })]),
  ];
  console.log(`\n🖼️ [${d.id}] KOMPONEN FORM TIM`);
  for (const [nama, lokator] of komponen) {
    const tampil = await lokator.first().isVisible().catch(() => false);
    console.log(`   ${tampil ? '✅' : '❌'} ${nama}`);
    expect.soft(tampil, `❌ Komponen tidak tampil: ${nama}`).toBe(true);
  }
  console.log(`   ℹ️ Kartu anggota yang tampil: ${await page.getByText(LABEL_KARTU_ANGGOTA).count()} (diharapkan ${d.anggota?.length ?? 0})`);

  // 2. Tombol dapat digunakan
  await expect.soft(page.getByRole('button', { name: 'Tambah Anggota' }), '❌ Tombol Tambah Anggota tidak aktif').toBeEnabled();
  await expect.soft(page.getByRole('button', { name: 'Lanjut' }), '❌ Tombol Lanjut tidak aktif').toBeEnabled();

  // 3. Tidak bertumpuk, tidak terpotong
  const { tumpang, terpotong } = await periksaTataLetak(page);
  console.log(`   ${tumpang.length ? '❌' : '✅'} Tidak ada elemen yang bertumpuk${tumpang.length ? `: ${tumpang.join('; ')}` : ''}`);
  console.log(`   ${terpotong.length ? '❌' : '✅'} Tidak ada teks terpotong / keluar layar${terpotong.length ? `: ${terpotong.join('; ')}` : ''}`);
  expect.soft(tumpang, '❌ Ada elemen yang saling menimpa').toEqual([]);
  expect.soft(terpotong, '❌ Ada teks terpotong atau elemen keluar layar').toEqual([]);

  // 4. Bukti untuk penilaian manual (rapi dan jelas dinilai oleh penguji)
  await info.attach('tampilan-form-tim', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  await rapikanDraft(page, d); // anggota dibersihkan supaya test lain mulai dari form kosong
  console.log(`✅🎉 [${d.id}] selesai diperiksa — screenshot terlampir di laporan (npx playwright show-report)`);
}

for (const d of kasus) {
  test(`${d.id} ${d.judul}`, async ({ page }, info) => {
    test.setTimeout(180_000);
    langkahSekarang = '';

    console.log(`\n🚀 [${d.id}] Mulai: ${d.judul}`);
    console.log(`   🏷️  Tipe: ${ringkasTipe(d)}`);

    try {
      // buka form pengajuan BARU dari menu Lomba → Pengajuan
      await page.goto('/dashboard');
      await page.getByRole('link', { name: 'Pengajuan', exact: true }).click();
      await page
        .getByRole('link', { name: /ajukan|buat|tambah|baru/i })
        .or(page.getByRole('button', { name: /ajukan|buat|tambah|baru/i }))
        .first()
        .click();
      await expect(page).toHaveURL(/\/lomba\/\d+\/wizard\//); // wizard terbuka
      const idLomba = page.url().match(/\/lomba\/(\d+)\//)?.[1] ?? '?';
      console.log(`🆕 [${d.id}] Draft pengajuan #${idLomba} dibuka`);

      // Kasus khusus form Tim (3 anggota): anggota lama di draft dihapus dulu di dalam fungsinya
      if (d.uji === 'tersimpan') { await ujiAnggotaTersimpan(page, d, info); return; }
      if (d.uji === 'tampilan') { await ujiTampilanTim(page, d, info); return; }

      const hasilWizard = await isiWizard(page, d); // semua langkah, nama sesuai data (bisa kosong)

      // NEGATIF: sistem sudah memblokir di tengah wizard -> itu hasil yang diharapkan
      if (!hasilWizard.maju) {
        expect(d.hasil, `❌ [${d.id}] Kasus sukses malah diblokir di ${hasilWizard.diBlok}`).toBe('gagal');
        await expect(page).toHaveURL(/\/lomba\/\d+\/wizard\//); // tetap di wizard
        await expect(page.getByText('Diajukan')).toHaveCount(0);
        await cetakPesanGalat(page, d.id);
        console.log(`🛡️✅ [${d.id}] LULUS — sistem memblokir di ${hasilWizard.diBlok}, pengajuan tidak bisa dilanjutkan`);
        console.log(`   🏷️  Skenario: ${d.judul}`);
        return;
      }

      // REVIEW: berhenti di halaman Review (tanpa kirim), periksa isinya
      if (d.hasil === 'review') {
        langkah(d, 6, 'Review & Kirim', '🔎');
        await expect(page.getByRole('button', { name: 'Kirim Pengajuan' })).toBeVisible();
        if (d.perubahan) {
          await ubahData(page, d);
          const efektif: Pengajuan = { ...d, ...d.perubahan };
          await periksaReview(page, efektif, d);
        } else {
          await periksaReview(page, d);
        }
        console.log(`✅🎉 [${d.id}] selesai diperiksa — pengajuan TIDAK dikirim (draft #${idLomba} dibiarkan)`);
        return;
      }

      // Di halaman Review, anggota tim harus ikut tampil (kecuali skenario anggota tidak ada)
      if (d.skenario !== 'anggota-tak-ada') {
        for (const a of d.anggota ?? []) {
          await expect(
            page.getByText(a.nama, { exact: false }).first(),
            `❌ Review tidak menampilkan anggota ${a.nama}`,
          ).toBeVisible();
        }
      }

      langkah(d, 6, 'Review & Kirim', '🔎');
      const kirim = page.getByRole('button', { name: 'Kirim Pengajuan' });

      // NEGATIF: tombol Kirim dinonaktifkan -> sudah cukup sebagai bukti tidak bisa submit
      if (d.hasil === 'gagal' && d.skenario && (await kirim.isDisabled().catch(() => false))) {
        await expect(page.getByText('Diajukan')).toHaveCount(0);
        console.log(`🛡️✅ [${d.id}] LULUS — tombol "Kirim Pengajuan" dinonaktifkan, pengajuan tidak bisa dikirim`);
        console.log(`   🏷️  Skenario: ${d.judul}`);
        return;
      }

      await kirim.click();

      if (d.hasil === 'sukses') {
        await expect(page.getByText('Diajukan').first()).toBeVisible();
        console.log(`✅🎉 [${d.id}] BERHASIL membuat pengajuan #${idLomba} → status: Diajukan`);
        console.log(`   🏷️  Tipe: ${ringkasTipe(d)}`);

        // catat lomba ini supaya tahap berikutnya (persetujuan, pasca, laporan, finalisasi) memakai lomba yang sama
        expect(idLomba, '❌ ID lomba tidak ditemukan dari URL wizard').not.toBe('?');
        simpanLomba(`/lomba/${idLomba}`, 'Diajukan');

      } else if (d.skenario) {
        // kasus negatif BARU: pesan galat tepatnya belum pasti -> pola longgar, tetapi pengajuan HARUS tidak terkirim
        await page.getByText(POLA_GALAT_LONGGAR).first().waitFor({ state: 'visible', timeout: 8_000 }).catch(() => {});
        await expect(page.getByText('Diajukan'), `❌ [${d.id}] Pengajuan negatif malah terkirim (status Diajukan muncul)`).toHaveCount(0);
        await expect(page).toHaveURL(/\/lomba\/\d+\/wizard\//); // tidak pindah ke halaman lomba
        await cetakPesanGalat(page, d.id);
        console.log(`🛡️✅ [${d.id}] LULUS — sistem menolak pengajuan seperti yang diharapkan`);
        console.log(`   🏷️  Skenario: ${d.judul}`);

      } else {
        // kasus negatif LAMA (nama kosong): pesan harus persis
        await expect(page.getByText(/Periksa kembali data Anda/i)).toBeVisible();
        await expect(page.getByText('Diajukan')).toHaveCount(0);
        console.log(`🛡️✅ [${d.id}] LULUS — sistem menolak pengajuan seperti yang diharapkan`);
        console.log(`   🏷️  Skenario: ${d.judul}`);
      }
    } catch (e) {
      const pesan = (e as Error).message.split('\n')[0];
      console.log(`❌💥 [${d.id}] GAGAL pada ${langkahSekarang || 'tahap awal'}: ${pesan}`);
      throw e;
    }
  });
}