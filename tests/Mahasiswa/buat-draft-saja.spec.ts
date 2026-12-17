import { test, expect, Page } from '@playwright/test';

const tgl = (plus: number) => {
  const d = new Date();
  d.setDate(d.getDate() + plus);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

// Data dasar valid dari data pengajuan.txt
const dataDraft = {
  nama: 'LOMBA INTUISI PRIMAKARA 2026 - DRAFT',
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

async function isiDataHinggaTersimpanDraft(page: Page) {
  const lanjut = () => page.getByRole('button', { name: 'Lanjut' }).click();

  // 1. Tim
  await page.getByRole('button', { name: '1. Tim' }).click();
  await lanjut();

  // 2. Detail
  await expect(page.getByLabel('Nama Lomba')).toBeVisible();
  await page.getByLabel('Nama Lomba').fill(dataDraft.nama);
  await page.getByRole('button', { name: dataDraft.jenis, exact: true }).click();
  await page.getByLabel('Penyelenggara').fill(dataDraft.penyelenggara);
  await page.getByLabel(/Link/i).fill(dataDraft.link);
  await page.locator('input[type=file]').first().setInputFiles(dataDraft.poster);
  await page.getByRole('button', { name: dataDraft.bersamaTeman ? 'Ya' : 'Tidak', exact: true }).click();
  await lanjut();

  // 3. Jadwal
  await expect(page.getByLabel('Tanggal Daftar')).toBeVisible();
  await page.getByLabel('Tanggal Daftar').fill(tgl(dataDraft.hariDaftar));
  await page.getByLabel('Tanggal Pelaksanaan').fill(tgl(dataDraft.hariPelaksanaan));
  await page.getByLabel('Tanggal Pengumuman').fill(tgl(dataDraft.hariPengumuman));
  await page.getByRole('button', { name: dataDraft.kategori, exact: true }).click();
  await page.getByRole('button', { name: dataDraft.tingkat, exact: true }).click();
  await page.getByRole('button', { name: dataDraft.prestise, exact: true }).click();
  await page.getByRole('button', { name: dataDraft.peserta, exact: true }).click();
  await lanjut();

  // 4. Pelaksanaan
  await expect(page.getByLabel('Jumlah Mahasiswa Primakara Ikut')).toBeVisible();
  await page.getByRole('button', { name: dataDraft.pelaksanaan, exact: true }).click();
  if (dataDraft.lokasi) {
    await page.getByRole('button', { name: dataDraft.lokasi, exact: true }).click();
  }
  await page.getByLabel('Jumlah Mahasiswa Primakara Ikut').fill(String(dataDraft.jmlPrimakara));
  await page.getByLabel('Jumlah Seluruh Peserta Lomba').fill(String(dataDraft.jmlPeserta));
  await page.getByRole('button', { name: dataDraft.dosen ? 'Ya' : 'Tidak', exact: true }).click();
  if (dataDraft.dosen) {
    const cari = page.getByRole('textbox', { name: /Cari Dosen Pendamping/i });
    const ganti = page.getByText('Ganti', { exact: true }).first();
    await cari.or(ganti).first().waitFor();

    const sudahBenar = await page.getByText(dataDraft.dosenNama, { exact: false }).first().isVisible().catch(() => false);
    if (!sudahBenar) {
      if (await ganti.isVisible().catch(() => false)) {
        await ganti.click();
      }
      await expect(cari).toBeVisible();
      await cari.fill(dataDraft.dosenCari);
      await page.getByText(dataDraft.dosenNama, { exact: false }).first().click();
    }
    await expect(page.getByText(dataDraft.dosenNama, { exact: false }).first()).toBeVisible();
  }
  await lanjut();

  // 5. Biaya
  await expect(page.getByLabel(/Biaya Pendaftaran/i)).toBeVisible();
  await page.getByLabel(/Biaya Pendaftaran/i).fill(dataDraft.biaya);
  await page.locator('input[type=file]').last().setInputFiles(dataDraft.poster);
  if (dataDraft.dispensasi) {
    await page.getByRole('button', { name: 'Ya', exact: true }).click();
    await page.getByRole('textbox', { name: 'Tanggal Surat Dispensasi' }).fill(tgl(dataDraft.hariPelaksanaan));
  }
  await lanjut();

  // Berhenti di Review tanpa klik "Kirim Pengajuan"
  await expect(page.getByRole('button', { name: 'Kirim Pengajuan' })).toBeVisible({ timeout: 15_000 });
}

test('Buat pengajuan sampai tersimpan sebagai draft lalu keluar ke dashboard', async ({ page }) => {
  test.setTimeout(180_000);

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

  await isiDataHinggaTersimpanDraft(page);

  // Keluar ke dashboard tanpa submit
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/dashboard/);
  console.log(`✅ Draft #${idLomba} ("${dataDraft.nama}") tersimpan dan keluar ke /dashboard tanpa di-submit.`);
});
