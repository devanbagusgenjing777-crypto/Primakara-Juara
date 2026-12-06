import { test, expect, type Page } from '@playwright/test';

// Hanya menghapus katalog buatan test: penyelenggaranya "QA Penyelenggara".
// Katalog lain di environment tidak disentuh.

const URL_KATALOG = '/kemahasiswaan/katalog';
const PENYELENGGARA_QA = 'QA Penyelenggara';

// Baris tabel milik QA (kolom Penyelenggara berisi "QA Penyelenggara")
const barisQA = (page: Page) =>
  page.locator('tbody tr').filter({ hasText: PENYELENGGARA_QA });

test('TC-DIT-024 Hapus katalog buatan QA @hapus-qa', async ({ page }) => {
  test.setTimeout(15 * 60_000);

  // Mulai dari awal: buka halaman katalog langsung lewat URL
  await page.goto(URL_KATALOG);
  await expect(page).toHaveURL(/\/kemahasiswaan\/katalog/);
  await expect(page.getByRole('heading', { name: /katalog lomba/i })).toBeVisible();
  await page.waitForLoadState('networkidle');

  const batasAman = 300; // pengaman supaya tidak looping tanpa akhir
  let terhapus = 0;

  while (terhapus < batasAman) {
    // Cari lewat kolom pencarian supaya data QA di halaman berikutnya ikut terjangkau
    await page.goto(`${URL_KATALOG}?search=${encodeURIComponent(PENYELENGGARA_QA)}`);
    await expect(page.getByRole('heading', { name: /katalog lomba/i })).toBeVisible();
    await page.waitForLoadState('networkidle');

    if ((await barisQA(page).count()) === 0) break;

    const baris = barisQA(page).first();

    // Nama lomba = isi kolom pertama
    const nama = (await baris.locator('td').first().innerText())
      .replace(/\s+/g, ' ')
      .trim();
    const sebelum = await page.locator('tbody tr').filter({ hasText: nama }).count();

    await baris
      .getByRole('button', { name: /hapus/i })
      .or(baris.getByRole('link', { name: /hapus/i }))
      .first()
      .click();

    // Konfirmasi: tombol di dalam dialog yang BUKAN Batal/Tidak
    const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog')).first();
    await expect(dialog).toBeVisible();
    await dialog
      .getByRole('button')
      .filter({ hasNotText: /batal|tidak|cancel|tutup|close/i })
      .last()
      .click();
    await expect(dialog).toBeHidden({ timeout: 15000 });

    // Pembuktian: baris dengan nama ini berkurang satu
    await expect(page.locator('tbody tr').filter({ hasText: nama })).toHaveCount(
      sebelum - 1,
      { timeout: 15000 },
    );

    terhapus++;
    console.log(`🗑️ Terhapus ${terhapus}: ${nama}`);
  }

  // Tidak boleh tersisa katalog QA
  await expect(barisQA(page)).toHaveCount(0);
  console.log(`✅ Selesai, total ${terhapus} katalog QA dihapus`);
});