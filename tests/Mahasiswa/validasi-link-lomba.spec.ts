import { test, expect } from '@playwright/test';
import { kasus } from '../data/pengajuan.data';

// TC-MHS-011: Memvalidasi format link detail lomba yang tidak valid
// Menu: Lomba > Pengajuan (/lomba) -> Ajukan Lomba Baru -> Wizard 2 (Detail Lomba).
// Login memakai sesi mahasiswa dari auth.setup.ts.

const dasar = kasus[0];
const LINK_TIDAK_VALID = 'abc123'; // Data Uji sesuai TC-MHS-011

test.describe('Mahasiswa › Wizard 2 — Detail Lomba', () => {
  test('TC-MHS-011 Memvalidasi format link detail lomba yang tidak valid', async ({ page }) => {
    console.log(`\n🚀 [TC-MHS-011] Mulai: Validasi format link detail lomba tidak valid ("${LINK_TIDAK_VALID}")`);

    // 1. Buka Pengajuan dan mulai/buka Draft wizard
    await page.goto('/lomba');
    await expect(page.getByRole('heading', { name: 'Pengajuan', exact: true })).toBeVisible();

    await page
      .getByRole('link', { name: /ajukan lomba baru/i })
      .or(page.getByRole('button', { name: /ajukan lomba baru/i }))
      .first()
      .click();
    await expect(page).toHaveURL(/\/lomba\/\d+\/wizard\//);
    const id = page.url().match(/\/lomba\/(\d+)\//)?.[1] ?? '?';
    console.log(`   📝 Draft wizard #${id} dibuka`);

    // 2. Lewati Langkah 1 (Tim) ke Langkah 2 (Detail Lomba)
    await page.getByRole('button', { name: '1. Tim' }).click();
    await page.getByRole('button', { name: 'Lanjut' }).click();
    await expect(page.getByLabel('Nama Lomba')).toBeVisible();

    // 3. Isi seluruh field Langkah 2 dengan data valid, kecuali Link diisi format tidak valid
    const namaUji = `QA-VALIDASI-LINK-${Date.now().toString(36).toUpperCase().slice(-5)}`;
    await page.getByLabel('Nama Lomba').fill(namaUji);
    await page.getByRole('button', { name: dasar.jenis, exact: true }).click();
    await page.getByLabel('Penyelenggara').fill(dasar.penyelenggara);

    const inputLink = page.getByLabel(/Link/i).first();
    await inputLink.fill(LINK_TIDAK_VALID);

    await page.locator('input[type=file]').first().setInputFiles(dasar.poster);
    await page.getByRole('button', { name: dasar.bersamaTeman ? 'Ya' : 'Tidak', exact: true }).click();

    // 4. Coba lanjut ke Langkah 3 (Jadwal & Klasifikasi)
    await page.getByRole('button', { name: 'Lanjut' }).click();
    await page.waitForTimeout(800);

    // 5. Cek apakah sistem lolos ke Langkah 3 terlebih dahulu sebelum membaca field Langkah 2
    const masukLangkah3 = await page.getByLabel('Tanggal Daftar').isVisible().catch(() => false);
    const masihDiLangkah2 = await inputLink.isVisible().catch(() => false);
    const validationMsg = masihDiLangkah2
      ? await inputLink.evaluate((el) => (el as HTMLInputElement).validationMessage || '').catch(() => '')
      : '';
    const pesanError = await page
      .locator('[role="alert"], .text-red-500, .text-red-600, .text-destructive, .error')
      .allInnerTexts()
      .catch(() => []);

    console.log(`   🔗 Input Link        : "${LINK_TIDAK_VALID}"`);
    console.log(`   ➡️  Lolos ke Langkah 3: ${masukLangkah3}`);
    console.log(`   💬 HTML5 validation  : ${validationMsg || '(kosong)'}`);
    console.log(`   💬 Pesan error UI    : ${pesanError.filter(Boolean).join(' | ') || '(tidak ada)'}`);

    expect(
      masukLangkah3,
      `❌ BUG/GAGAL [TC-MHS-011]: Sistem menerima link tidak valid "${LINK_TIDAK_VALID}" dan meloloskan ke Langkah 3 tanpa validasi URL.`,
    ).toBe(false);

    expect(
      Boolean(validationMsg) || pesanError.some((t) => /url|link|valid|http|format/i.test(t)),
      '❌ Sistem tetap di Langkah 2 tetapi tidak menampilkan pesan validasi URL yang jelas.',
    ).toBe(true);

    console.log('🛡️✅ [TC-MHS-011] LULUS — sistem menolak format link yang tidak valid');
  });
});