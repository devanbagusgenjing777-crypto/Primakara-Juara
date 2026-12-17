import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

// ============================================================================
// SURAT TUGAS - DOSEN PEMBINA (masuk lewat auth Ditmawa → Login As)
// File tujuan : tests/ditmawa/unduh-surat-tugas-dosen.spec.ts
// Jalankan    : npx playwright test tests/ditmawa/unduh-surat-tugas-dosen.spec.ts --project=ditmawa --headed
// Opsional    : isi DOSEN_NAMA="Nama Dosen" atau LOMBA_ID=89 di .env bila ingin target spesifik
// ============================================================================

const mulai = (id: string, t: string) => console.log(`\n🚦 [${id}] ${t}`);
const langkah = (m: string) => console.log(`   ➡️  ${m}`);
const sukses = (id: string, m: string) => console.log(`✅🎉 [${id}] BERHASIL — ${m}`);

test.describe('Dosen Pembina (via Auth Ditmawa) › Surat Tugas', () => {
  test('Download Surat Tugas Dosen Pembina melalui Login As Ditmawa', async ({ page }) => {
    mulai('SURAT-TUGAS-DP', 'Unduh Surat Tugas Dosen Pembina lewat auth Ditmawa');

    // 1. Masuk sebagai Ditmawa dan buka menu "Login As" di sidebar
    langkah('📚 Membuka Dashboard Ditmawa lalu menu "Login As"');
    await page.goto('/dashboard');
    await expect(page.getByText('Dashboard Kemahasiswaan', { exact: true }).first()).toBeVisible({
      timeout: 15_000,
    });

    const menuLoginAs = page
      .getByRole('link', { name: /login as/i })
      .or(page.getByRole('button', { name: /login as/i }))
      .first();
    await expect(menuLoginAs, '❌ Menu "Login As" tidak ditemukan di sidebar Ditmawa').toBeVisible({
      timeout: 10_000,
    });
    await menuLoginAs.click();
    await page.waitForLoadState('networkidle').catch(() => {});

    // 2. Pilih/masuk sebagai akun Dosen Pembina
    const targetDosen = process.env.DOSEN_NAMA || '';
    if (targetDosen) {
      const inputCari = page.locator('input[type="search"], input[placeholder*="cari" i], input[type="text"]').first();
      if (await inputCari.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await inputCari.fill(targetDosen);
        await page.waitForTimeout(700);
      }
    } else {
      const ddRole = page
        .locator('select')
        .filter({ has: page.locator('option', { hasText: /dosen/i }) })
        .first();
      if (await ddRole.isVisible({ timeout: 3_000 }).catch(() => false)) {
        const opsiDosen = (await ddRole.locator('option').allInnerTexts()).map((o) => o.trim()).find((o) => /dosen/i.test(o));
        if (opsiDosen) {
          await ddRole.selectOption({ label: opsiDosen });
          await page.waitForTimeout(700);
        }
      }
    }

    const tombolMasukDosen = targetDosen
      ? page
          .locator('tr, div, li')
          .filter({ hasText: new RegExp(targetDosen, 'i') })
          .getByRole('button', { name: /login as|masuk|pilih|impersonate/i })
          .first()
      : page
          .locator('tr, div, li')
          .filter({ hasText: /dosen/i })
          .getByRole('button', { name: /login as|masuk|pilih|impersonate/i })
          .first();

    await expect(tombolMasukDosen, '❌ Tombol untuk masuk sebagai Dosen Pembina di halaman Login As tidak ditemukan').toBeVisible({ timeout: 10_000 });
    await tombolMasukDosen.click();
    await page.waitForLoadState('networkidle').catch(() => {});
    await expect(page, '❌ Gagal beralih ke Dashboard Dosen Pembina').toHaveURL(/\/dashboard/i, {
      timeout: 15_000,
    });
    langkah('👤 Berhasil masuk sebagai Dosen Pembina');

    // 3. Buka halaman Lomba milik Dosen Pembina (atau pakai LOMBA_ID)
    if (process.env.LOMBA_ID) {
      const urlDetail = `/lomba/${process.env.LOMBA_ID}`;
      langkah(`🎯 Membuka detail lomba dari LOMBA_ID: ${urlDetail}`);
      await page.goto(urlDetail);
      await page.waitForLoadState('networkidle').catch(() => {});
    } else {
      const menuLomba = page
        .locator('aside, nav')
        .getByRole('link', { name: /^\s*Lomba\s*$/i })
        .or(page.locator('aside, nav').getByRole('button', { name: /^\s*Lomba\s*$/i }))
        .first();
      await expect(menuLomba, '❌ Menu "Lomba" di sidebar Dosen tidak ditemukan').toBeVisible({
        timeout: 10_000,
      });
      await menuLomba.click();
      await page.waitForURL((u) => !/\/dashboard\/?$/i.test(u.pathname), { timeout: 15_000 }).catch(() => {});
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(800);
      langkah(`📂 Halaman Lomba terbuka: ${page.url()}`);

      // Filter status Disetujui bila tersedia
      const ddStatus = page
        .locator('select')
        .filter({ has: page.locator('option', { hasText: /semua status/i }) })
        .first();
      if (await ddStatus.isVisible({ timeout: 3_000 }).catch(() => false)) {
        const opsiDisetujui = (await ddStatus.locator('option').allInnerTexts()).map((o) => o.trim()).find((o) => /^disetujui$/i.test(o));
        if (opsiDisetujui) {
          await ddStatus.selectOption({ label: opsiDisetujui });
          await page.waitForLoadState('networkidle').catch(() => {});
          await page.waitForTimeout(800);
          langkah(`🔽 Filter status "${opsiDisetujui}" dipilih`);
        }
      }

      // Cari tautan /lomba/{id} (termasuk /dosen/lomba/{id} atau sejenisnya), atau klik kartu pertama
      const hrefLomba = await page.evaluate(() => {
        const links = [...document.querySelectorAll<HTMLAnchorElement>('a[href]')]
          .filter((a) => !a.closest('aside, nav, header'))
          .map((a) => a.getAttribute('href') || '')
          .filter((h) => /\/lomba\/\d+/.test(h.split('?')[0]));
        return links.find((h) => /\/lomba\/\d+\/?$/.test(h.split('?')[0])) ?? links[0] ?? null;
      });

      if (hrefLomba) {
        const urlDetail = new URL(hrefLomba, page.url()).pathname;
        langkah(`🎯 Membuka detail lomba: ${urlDetail}`);
        await page.goto(urlDetail);
      } else {
        // Jika daftar lomba berupa card/row yang diklik tanpa <a href>
        const kartuPertama = page
          .locator('main a, main [role="button"], main tr, main .cursor-pointer')
          .filter({ hasText: /202\d|Disetujui|Selesai|Menunggu/i })
          .first();
        await expect(kartuPertama, `❌ Tidak ditemukan daftar/tautan lomba di halaman ${page.url()}`).toBeVisible({ timeout: 10_000 });
        langkah('🖱️ Mengklik kartu lomba pertama');
        await kartuPertama.click();
      }
      await page.waitForLoadState('networkidle').catch(() => {});
    }

    // 4. Klik tombol unduh Surat Tugas
    const tombolSuratTugas = page
      .getByRole('button', { name: /surat tugas/i })
      .or(page.getByRole('link', { name: /surat tugas/i }))
      .first();

    await expect(tombolSuratTugas, `❌ Tombol/tautan "Surat Tugas" tidak ditemukan di ${page.url()}`).toBeVisible({ timeout: 15_000 });

    langkah('📥 Mengklik tombol unduh Surat Tugas');
    const hasil = await Promise.race([
      page.waitForEvent('download', { timeout: 15_000 }).then((d) => ({ jenis: 'download' as const, data: d })),
      page.waitForEvent('popup', { timeout: 15_000 }).then((p) => ({ jenis: 'popup' as const, data: p })),
      tombolSuratTugas.click().then(() => new Promise<never>(() => {})),
    ]);

    if (hasil.jenis === 'download') {
      const namaFile = hasil.data.suggestedFilename();
      expect(namaFile, '❌ Nama file Surat Tugas kosong').toBeTruthy();
      const gagal = await hasil.data.failure();
      expect(gagal, `❌ Unduhan gagal: ${gagal}`).toBeNull();
      const pathSimpan = path.join('test-results', 'unduhan', namaFile);
      fs.mkdirSync(path.dirname(pathSimpan), { recursive: true });
      await hasil.data.saveAs(pathSimpan);

      const ukuran = fs.statSync(pathSimpan).size;
      expect(ukuran, '❌ Ukuran file Surat Tugas 0 byte').toBeGreaterThan(0);
      sukses('SURAT-TUGAS-DP', `File "${namaFile}" (${ukuran} bytes) berhasil diunduh`);
    } else {
      await hasil.data.waitForLoadState('load').catch(() => {});
      const popupUrl = hasil.data.url();
      expect(popupUrl, '❌ Tab baru Surat Tugas tidak terbuka dengan URL valid').toBeTruthy();
      sukses('SURAT-TUGAS-DP', `Surat Tugas terbuka di tab baru (${popupUrl})`);
    }
  });
});
