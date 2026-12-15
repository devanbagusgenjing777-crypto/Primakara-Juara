import { test, expect } from '@playwright/test';
import fs from 'fs';

// ============================================================================
// SURAT TUGAS - MAHASISWA: TC-MHS-073
// Mengunduh Surat Tugas setelah pengajuan disetujui
// File tujuan : tests/Mahasiswa/unduh-surat-tugas.spec.ts
// Jalankan    : npx playwright test tests/Mahasiswa/unduh-surat-tugas.spec.ts --project=mahasiswa --headed
// ============================================================================

const mulai = (id: string, t: string) => console.log(`\n🚦 [${id}] ${t}`);
const langkah = (m: string) => console.log(`   ➡️  ${m}`);
const sukses = (id: string, m: string) => console.log(`✅🎉 [${id}] BERHASIL — ${m}`);

test.describe('Mahasiswa › Surat Tugas', () => {
  test('TC-MHS-073: Mengunduh Surat Tugas setelah pengajuan disetujui', async ({ page }) => {
    mulai('TC-MHS-073', 'Mengunduh Surat Tugas pada lomba berstatus Disetujui');

    // 1. Buka menu Pengajuan Mahasiswa
    langkah('📚 Membuka menu Pengajuan');
    await page.goto('/lomba');
    await expect(page.getByRole('heading', { name: 'Pengajuan', exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await page.waitForLoadState('networkidle').catch(() => {});

    // 2. Filter status "Disetujui"
    langkah('🔽 Memilih filter status "Disetujui"');
    const ddStatus = page
      .locator('select')
      .filter({ has: page.locator('option', { hasText: /semua status/i }) })
      .first();
    await expect(ddStatus, '❌ Dropdown filter status tidak ditemukan').toBeVisible({ timeout: 10_000 });

    const opsiDisetujui = (await ddStatus.locator('option').allInnerTexts())
      .map((o) => o.trim())
      .find((o) => /^disetujui$/i.test(o));
    expect(opsiDisetujui, '❌ Opsi "Disetujui" tidak tersedia di dropdown filter').toBeDefined();

    await ddStatus.selectOption({ label: opsiDisetujui! });
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(1_000);

    // 3. Ambil link detail lomba pertama yang berpola /lomba/{id} (bukan /lomba/pelaporan)
    const hrefLomba = await page.evaluate(() => {
      const links = [...document.querySelectorAll<HTMLAnchorElement>('a[href]')]
        .filter((a) => !a.closest('aside, nav, header'))
        .map((a) => a.getAttribute('href') || '')
        .filter((h) => /\/lomba\/\d+/.test(h.split('?')[0]));
      return links.find((h) => /\/lomba\/\d+\/?$/.test(h.split('?')[0])) ?? links[0] ?? null;
    });

    test.skip(!hrefLomba, 'Tidak ada pengajuan berstatus "Disetujui" untuk diuji.');

    const urlDetail = new URL(hrefLomba!, page.url()).pathname;
    langkah(`🎯 Membuka detail lomba: ${urlDetail}`);
    await page.goto(urlDetail);
    await page.waitForLoadState('networkidle').catch(() => {});
    await expect(page).toHaveURL(/\/lomba\/\d+/i, { timeout: 15_000 });

    // 4. Cari tombol/link Surat Tugas dan klik untuk mengunduh
    const tombolSuratTugas = page
      .getByRole('button', { name: /surat tugas/i })
      .or(page.getByRole('link', { name: /surat tugas/i }))
      .first();

    await expect(
      tombolSuratTugas,
      '❌ Tombol atau tautan "Surat Tugas" tidak ditemukan pada detail lomba berstatus Disetujui'
    ).toBeVisible({ timeout: 15_000 });

    langkah('📥 Mengklik tombol unduh Surat Tugas');
    const hasil = await Promise.race([
      page.waitForEvent('download', { timeout: 15_000 }).then((d) => ({ jenis: 'download' as const, data: d })),
      page.waitForEvent('popup', { timeout: 15_000 }).then((p) => ({ jenis: 'popup' as const, data: p })),
      tombolSuratTugas.click().then(() => new Promise<never>(() => {})),
    ]);

    if (hasil.jenis === 'download') {
      const namaFile = hasil.data.suggestedFilename();
      const pathFile = await hasil.data.path();
      expect(namaFile, '❌ Nama file Surat Tugas kosong').toBeTruthy();
      expect(pathFile, '❌ File hasil unduhan tidak tersimpan').toBeTruthy();
      const ukuran = fs.statSync(pathFile!).size;
      expect(ukuran, '❌ Ukuran file Surat Tugas 0 byte').toBeGreaterThan(0);
      sukses('TC-MHS-073', `File "${namaFile}" (${ukuran} bytes) berhasil diunduh`);
    } else {
      await hasil.data.waitForLoadState('load').catch(() => {});
      const popupUrl = hasil.data.url();
      expect(popupUrl, '❌ Tab baru Surat Tugas tidak terbuka dengan URL yang valid').toBeTruthy();
      sukses('TC-MHS-073', `Surat Tugas terbuka di tab baru (${popupUrl})`);
    }
  });
});