import { test, expect, type Page } from '@playwright/test';
import { daftarBiaya } from '../data/biaya';

// Serial: tiap test mengubah data, jangan jalan paralel
test.describe.configure({ mode: 'serial' });

// Angka di kartu ringkasan "Biaya Pendaftaran" (label "Pending" / "Dibayar").
// Kartu ada di atas daftar, jadi label pertama di halaman adalah kartunya.
async function angkaKartu(page: Page, label: 'Pending' | 'Dibayar'): Promise<number> {
  const kartu = page.getByText(label, { exact: true }).first().locator('xpath=..');
  const teks = await kartu.innerText();
  const m = teks.match(/\d[\d.]*/);
  if (!m) throw new Error(`Angka kartu "${label}" tidak ditemukan. Teks kartu: ${teks}`);
  return Number(m[0].replace(/\./g, ''));
}

async function bukaHalamanBiaya(page: Page) {
  await page.goto('/kemahasiswaan/biaya');
  await expect(page).toHaveURL(/\/kemahasiswaan\/biaya/);
  await expect(page.getByRole('heading', { name: 'Biaya', exact: true })).toBeVisible();
  await page.waitForLoadState('networkidle');
}

for (const t of daftarBiaya) {
  test(`${t.id} Ubah biaya "${t.nama}" menjadi ${t.status}`, async ({ page }) => {
    test.setTimeout(120_000);

    const asalStatus = t.status === 'Dibayar' ? 'Pending' : 'Dibayar';

    await bukaHalamanBiaya(page);

    // Angka kartu sebelum diubah (total keseluruhan)
    const tujuanSebelum = await angkaKartu(page, t.status);
    const asalSebelum = await angkaKartu(page, asalStatus);
    console.log(`📊 Sebelum: ${t.status}=${tujuanSebelum}, ${asalStatus}=${asalSebelum}`);

    // Cari lomba (opsional)
    if (t.nama) {
      const kolomCari = page.getByPlaceholder(/cari nama lomba/i);
      await kolomCari.fill(t.nama);
      await kolomCari.press('Enter'); // hapus baris ini kalau pencarian otomatis saat mengetik
      await page.waitForLoadState('networkidle');
    }

    // Filter status pendaftaran ke status ASAL, supaya baris yang diedit pasti belum berstatus tujuan
    const filterStatus = page
      .locator('select')
      .filter({ has: page.locator('option', { hasText: /semua status pendaftaran/i }) })
      .first();
    await filterStatus.selectOption({ label: asalStatus });
    await page.waitForLoadState('networkidle');
        await filterStatus.selectOption({ label: asalStatus });
    await expect(filterStatus.locator('option:checked')).toHaveText(new RegExp(asalStatus, 'i'));
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500); // beri jeda singkat agar daftar selesai dirender ulang

       // Edit pertama di daftar hasil filter
    const tombolEdit = page
      .getByRole('link', { name: 'Edit', exact: true })
      .or(page.getByRole('button', { name: 'Edit', exact: true }));
    const dialog = page.getByRole('dialog').first();
    const statusSelect = dialog.locator('select').first();

    // Diulang sampai dialog yang terbuka berstatus asal.
    // Kalau daftar masih lama (belum ter-filter), dialog ditutup lalu dicoba lagi.
    await expect(async () => {
      await expect(tombolEdit.first()).toBeVisible({ timeout: 3000 });
      await tombolEdit.first().click();
      await expect(dialog).toBeVisible({ timeout: 3000 });
      await expect(dialog.getByText(/realisasi biaya pendaftaran/i)).toBeVisible();

      const aktif = await statusSelect.locator('option:checked').innerText();
      console.log(`🔎 Status di dialog: ${aktif}`);
      if (!new RegExp(asalStatus, 'i').test(aktif)) {
        await dialog.getByRole('button', { name: 'Batal', exact: true }).click();
        await expect(dialog).toBeHidden();
        throw new Error(`Dialog berstatus ${aktif}, bukan ${asalStatus}. Mencoba lagi.`);
      }
    }).toPass({ timeout: 40000, intervals: [1000, 2000, 3000] });

    // Ubah status + upload bukti foto + simpan
    await statusSelect.selectOption({ label: t.status });
    await dialog.locator('input[type="file"]').setInputFiles(t.bukti);
    await dialog.getByRole('button', { name: 'Simpan', exact: true }).click();
    await expect(dialog).toBeHidden({ timeout: 15000 });

    // Tanpa toast: muat ulang, kartu status tujuan naik satu dan status asal turun satu
    await expect(async () => {
      await bukaHalamanBiaya(page);
      expect(await angkaKartu(page, t.status)).toBe(tujuanSebelum + 1);
      expect(await angkaKartu(page, asalStatus)).toBe(asalSebelum - 1);
    }).toPass({ timeout: 30000 });

    console.log(`✅ ${t.id} berhasil: ${t.status} ${tujuanSebelum} → ${tujuanSebelum + 1}`);
  });
}