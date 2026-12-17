import { test, expect, Page } from '@playwright/test';

const tgl = (plus: number) => {
  const d = new Date();
  d.setDate(d.getDate() + plus);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

// Data dasar valid dari data pengajuan.txt
const dataDasar = {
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
  pelaksanaan: 'Offline' as const,
  lokasi: 'Dalam Bali',
  jmlPrimakara: 5,
  jmlPeserta: 40,
  dosen: true,
  dosenCari: 'ISTRI',
  dosenNama: 'A.A. ISTRI ITA PARAMITHA, S.PD., M.KOM.',
  biaya: '70000',
  dispensasi: true,
};

async function isiLangkahSampaiReview(page: Page) {
  const lanjut = () => page.getByRole('button', { name: 'Lanjut' }).click();

  // 1. Tim
  await page.getByRole('button', { name: '1. Tim' }).click();
  await lanjut();

  // 2. Detail
  await expect(page.getByLabel('Nama Lomba')).toBeVisible();
  await page.getByLabel('Nama Lomba').fill(dataDasar.nama);
  await page.getByRole('button', { name: dataDasar.jenis, exact: true }).click();
  await page.getByLabel('Penyelenggara').fill(dataDasar.penyelenggara);
  await page.getByLabel(/Link/i).fill(dataDasar.link);
  await page.locator('input[type=file]').first().setInputFiles(dataDasar.poster);
  await page.getByRole('button', { name: dataDasar.bersamaTeman ? 'Ya' : 'Tidak', exact: true }).click();
  await lanjut();

  // 3. Jadwal
  await expect(page.getByLabel('Tanggal Daftar')).toBeVisible();
  await page.getByLabel('Tanggal Daftar').fill(tgl(dataDasar.hariDaftar));
  await page.getByLabel('Tanggal Pelaksanaan').fill(tgl(dataDasar.hariPelaksanaan));
  await page.getByLabel('Tanggal Pengumuman').fill(tgl(dataDasar.hariPengumuman));
  await page.getByRole('button', { name: dataDasar.kategori, exact: true }).click();
  await page.getByRole('button', { name: dataDasar.tingkat, exact: true }).click();
  await page.getByRole('button', { name: dataDasar.prestise, exact: true }).click();
  await page.getByRole('button', { name: dataDasar.peserta, exact: true }).click();
  await lanjut();

  // 4. Pelaksanaan
  await expect(page.getByLabel('Jumlah Mahasiswa Primakara Ikut')).toBeVisible();
  await page.getByRole('button', { name: dataDasar.pelaksanaan, exact: true }).click();
  if (dataDasar.lokasi) {
    await page.getByRole('button', { name: dataDasar.lokasi, exact: true }).click();
  }
  await page.getByLabel('Jumlah Mahasiswa Primakara Ikut').fill(String(dataDasar.jmlPrimakara));
  await page.getByLabel('Jumlah Seluruh Peserta Lomba').fill(String(dataDasar.jmlPeserta));
  await page.getByRole('button', { name: dataDasar.dosen ? 'Ya' : 'Tidak', exact: true }).click();
  if (dataDasar.dosen) {
    const cari = page.getByRole('textbox', { name: /Cari Dosen Pendamping/i });
    const ganti = page.getByText('Ganti', { exact: true }).first();
    await cari.or(ganti).first().waitFor();

    const sudahBenar = await page.getByText(dataDasar.dosenNama, { exact: false }).first().isVisible().catch(() => false);
    if (!sudahBenar) {
      if (await ganti.isVisible().catch(() => false)) {
        await ganti.click();
      }
      await expect(cari).toBeVisible();
      await cari.fill(dataDasar.dosenCari);
      await page.getByText(dataDasar.dosenNama, { exact: false }).first().click();
    }
    await expect(page.getByText(dataDasar.dosenNama, { exact: false }).first()).toBeVisible();
  }
  await lanjut();

  // 5. Biaya
  await expect(page.getByLabel(/Biaya Pendaftaran/i)).toBeVisible();
  await page.getByLabel(/Biaya Pendaftaran/i).fill(dataDasar.biaya);
  await page.locator('input[type=file]').last().setInputFiles(dataDasar.poster);
  if (dataDasar.dispensasi) {
    await page.getByRole('button', { name: 'Ya', exact: true }).click();
    await page.getByRole('textbox', { name: 'Tanggal Surat Dispensasi' }).fill(tgl(dataDasar.hariPelaksanaan));
  }
  await lanjut();

  // Tunggu sampai halaman Review (tombol Kirim Pengajuan) muncul
  await expect(page.getByRole('button', { name: 'Kirim Pengajuan' })).toBeVisible({ timeout: 15_000 });
}

test('Simpan draft, keluar ke dashboard, buka draft, lalu submit', async ({ page }) => {
  test.setTimeout(180_000);

  // 1. Buka form pengajuan baru & isi seluruh langkah sampai Review (tersimpan sebagai draft)
  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'Pengajuan', exact: true }).click();
  await page
    .getByRole('link', { name: /ajukan|buat|tambah|baru/i })
    .or(page.getByRole('button', { name: /ajukan|buat|tambah|baru/i }))
    .first()
    .click();

  await expect(page).toHaveURL(/\/lomba\/\d+\/wizard\//);
  const idLomba = page.url().match(/\/lomba\/(\d+)\//)?.[1];
  expect(idLomba).toBeTruthy();

  await isiLangkahSampaiReview(page);

  // 2. Keluar ke /dashboard (draft sudah tersimpan dengan data lengkap)
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/dashboard/);

  // 3. Masuk ke Lomba -> buka draft yang dibuat
  await page.getByRole('link', { name: 'Pengajuan', exact: true }).click();
  await page.goto(`/lomba/${idLomba}/wizard/6`);
  await expect(page.getByRole('button', { name: 'Kirim Pengajuan' })).toBeVisible();

  // 4. Submit pengajuan
  await page.getByRole('button', { name: 'Kirim Pengajuan' }).click();
  await expect(page.getByText('Diajukan').first()).toBeVisible({ timeout: 15_000 });
});
