import { test, expect, type Page } from '@playwright/test';
import { barisTabel, bukaMenu, cari, namaDiBaris } from '../ui';
import { dataKatalog } from '../data/katalog';

// CRUD katalog saling bergantung, jadi dijalankan berurutan (serial).
test.describe.configure({ mode: 'serial' });

// Katalog yang dibuat di TC-DIT-021 dipakai terus sampai dihapus di TC-DIT-023
const { valid, ubah } = dataKatalog;

// Dropdown di form ini adalah <select> native: <option> tidak bisa di-click,
// harus dipilih lewat selectOption().
const pilihSelect = (page: Page, label: RegExp, teks: string) =>
  page.getByRole('combobox', { name: label }).first().selectOption({ label: teks });

test.describe('Ditmawa › Katalog', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await bukaMenu(page, 'katalog');
    await expect(page.getByRole('heading', { name: /katalog lomba/i })).toBeVisible();
  });

  test('TC-DIT-020 Cari data katalog', async ({ page }) => {
    test.skip((await barisTabel(page).count()) === 0, 'Katalog masih kosong');
    const nama = await namaDiBaris(barisTabel(page).first());
    await cari(page, nama);
    await expect(barisTabel(page).filter({ hasText: nama }).first()).toBeVisible();
  });

  test('TC-DIT-021 Tambah katalog dengan data valid', async ({ page }) => {
    await page
      .getByRole('button', { name: /buat katalog baru/i })
      .or(page.getByRole('link', { name: /buat katalog baru/i }))
      .first()
      .click();

    await page.getByLabel(/nama lomba/i).fill(valid.nama);
    await page.getByRole('button', { name: valid.jenis, exact: true }).click(); // Jenis Lomba
    await page.getByLabel(/penyelenggara/i).fill(valid.penyelenggara);
    await page.getByPlaceholder(/ceritakan tentang lomba/i).fill(valid.deskripsi);
    await page.getByPlaceholder(/instagram \/ website \/ drive lomba/i).fill(valid.linkDetail);
    await page.getByLabel('Pilih File').setInputFiles(valid.poster); // Poster Lomba
    await pilihSelect(page, /kategori/i, valid.kategori);
    await pilihSelect(page, /tingkat/i, valid.tingkat);
    const tgl = page.locator('input[type="date"]');
    await tgl.nth(0).fill(valid.pendaftaranDibuka);
    await tgl.nth(1).fill(valid.pendaftaranDitutup);
    await tgl.nth(2).fill(valid.tanggalPelaksanaan);
    await page.getByRole('button', { name: /simpan katalog/i }).click();

    // Tidak ada toast sukses: pastikan form tertutup, lalu verifikasi lewat pencarian
    await expect(page.getByRole('button', { name: /simpan katalog/i })).toBeHidden();
    await expect(page.getByRole('heading', { name: /katalog lomba/i })).toBeVisible();

    await cari(page, valid.nama);
    await expect(barisTabel(page).filter({ hasText: valid.nama }).first()).toBeVisible();
  });

  test('TC-DIT-022 Ubah data katalog', async ({ page }) => {
    await cari(page, valid.nama);

    await expect(page).toHaveURL(/search=/);
    const baris = barisTabel(page).filter({ hasText: valid.nama });
    await expect(baris).toHaveCount(1);
    await page.waitForLoadState('networkidle');

    // Klik Edit. Kalau klik pertama tertimpa proses lain, ulangi sampai halaman edit terbuka
    const linkEdit = baris.getByRole('link', { name: 'Edit' });
    await expect(async () => {
      await linkEdit.click();
      await expect(page).toHaveURL(/\/katalog\/\d+\/edit/, { timeout: 3000 });
    }).toPass({ timeout: 20000 });

    await expect(page.getByLabel(/nama lomba/i)).toHaveValue(valid.nama);

    await page.getByRole('button', { name: ubah.jenis, exact: true }).click();
    await page.getByLabel('Pilih File').setInputFiles(ubah.poster);
    await page.getByRole('button', { name: /simpan perubahan/i }).click();

    await expect(page.getByRole('button', { name: /simpan perubahan/i })).toBeHidden();
    await expect(page.getByRole('heading', { name: /katalog lomba/i })).toBeVisible();

    await cari(page, valid.nama);
    await expect(barisTabel(page).filter({ hasText: valid.nama }).first()).toBeVisible();
  });

  test('TC-DIT-023 Hapus katalog', async ({ page }) => {
    await cari(page, valid.nama);

    await expect(page).toHaveURL(/search=/);
    const baris = barisTabel(page).filter({ hasText: valid.nama });
    await expect(baris).toHaveCount(1);
    await page.waitForLoadState('networkidle');

    await baris.getByRole('button', { name: /hapus/i })
      .or(baris.getByRole('link', { name: /hapus/i }))
      .first()
      .click();

    // Konfirmasi: pilih tombol di dalam dialog yang BUKAN Batal/Tidak
    const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog')).first();
    await expect(dialog).toBeVisible();
    await dialog
      .getByRole('button')
      .filter({ hasNotText: /batal|tidak|cancel|tutup|close/i })
      .last()
      .click();

    await expect(dialog).toBeHidden({ timeout: 15000 });
    await cari(page, valid.nama);
    await expect(barisTabel(page).filter({ hasText: valid.nama })).toHaveCount(0);
  });
});