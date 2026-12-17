import { test, expect } from '@playwright/test';
import fs from 'fs';
import { bacaLomba } from '../data/lomba.state';

// ============================================================================
// E2E STEP 3 — DOSEN PEMBINA: Pantau Lomba Disetujui, Read-Only & Surat Tugas
// Berjalan setelah e2e-2-persetujuan (status: Disetujui) dan sebelum pasca-lomba.
// File tujuan : tests/dosen/e2e-dosen.spec.ts
// ============================================================================

const mulai = (id: string, t: string) => console.log(`\n🚦 [${id}] ${t}`);
const langkah = (m: string) => console.log(`   ➡️  ${m}`);
const sukses = (id: string, m: string) => console.log(`✅🎉 [${id}] BERHASIL — ${m}`);

test.describe('E2E Dosen Pembina › Pantau Bimbingan & Surat Tugas', () => {
  test('TC-E2E-DP-001: Lomba Disetujui tampil di Dosen (read-only) & Surat Tugas dapat diunduh', async ({ page }) => {
    mulai('TC-E2E-DP-001', 'Verifikasi lomba dari alur E2E di akun Dosen Pembina');

    // 1. Ambil ID lomba hasil e2e-2-persetujuan dari lomba.state
    const catatan = bacaLomba();
    expect(catatan?.url, '❌ Tidak ada catatan lomba dari e2e-2-persetujuan').toBeTruthy();
    const idLomba = catatan!.url.match(/\/lomba\/(\d+)/)?.[1];
    expect(idLomba, `❌ ID lomba tidak ditemukan pada catatan: ${catatan!.url}`).toBeTruthy();
    langkah(`🔗 Target lomba E2E: #${idLomba} (status catatan: ${catatan!.status})`);
    expect(catatan!.status, `❌ Lomba #${idLomba} berstatus "${catatan!.status}". Jalankan persetujuan Ditmawa (e2e-2) dulu sampai statusnya Disetujui`).toBe('Disetujui');
    // 2. Buka Dashboard Dosen lalu masuk ke menu Lomba
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle').catch(() => {});
    await expect(page, '❌ Harus berada di Dashboard Dosen').toHaveURL(/\/dashboard/i, { timeout: 15_000 });

    const menuLomba = page
      .locator('aside, nav')
      .getByRole('link', { name: /^\s*Lomba\s*$/i })
      .or(page.locator('aside, nav').getByRole('button', { name: /^\s*Lomba\s*$/i }))
      .first();
    await expect(menuLomba, '❌ Menu "Lomba" di sidebar Dosen tidak ditemukan').toBeVisible({ timeout: 10_000 });
    await menuLomba.click();
    await page.waitForURL((u) => !/\/dashboard\/?$/i.test(u.pathname), { timeout: 15_000 }).catch(() => {});
    await page.waitForLoadState('networkidle').catch(() => {});

    // 3. Cari link detail untuk lomba #idLomba di daftar Lomba Bimbingan (atau filter Disetujui)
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
      }
    }

    const baseUrl = page.url().split('?')[0];
    let hrefTarget: string | null = null;
    for (let hal = 1; hal <= 5 && !hrefTarget; hal++) {
      if (hal > 1) {
        const u = new URL(page.url());
        u.searchParams.set('page', String(hal));
        await page.goto(u.toString());
        await page.waitForLoadState('networkidle').catch(() => {});
      }
      hrefTarget = await page.evaluate((id) => {
        const link = [...document.querySelectorAll<HTMLAnchorElement>('a[href]')]
          .filter((a) => !a.closest('aside, nav, header'))
          .map((a) => a.getAttribute('href') || '')
          .find((h) => new RegExp(`/lomba/${id}(?:\\?|/|$)`, 'i').test(h));
        return link ?? null;
      }, idLomba!);
    }

    // Fallback langsung jika pola URL detail Dosen sama dengan baseUrl + /{id}
    const urlDetail = hrefTarget ? new URL(hrefTarget, page.url()).pathname : `${baseUrl}/${idLomba}`;
    langkah(`🎯 Membuka detail lomba di Dosen: ${urlDetail}`);
    await page.goto(urlDetail);
    await page.waitForLoadState('networkidle').catch(() => {});

    // 4. Pastikan status Disetujui tampil & halaman bersifat read-only (tanpa tombol Edit/Setujui/Tolak)
    await expect(page.getByText('Disetujui', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
    const tombolUbah = page.getByRole('button', { name: /^(edit|ubah|hapus|setujui|tolak|tandai selesai)$/i });
    await expect(tombolUbah, '❌ Dosen tidak boleh memiliki tombol edit/approval').toHaveCount(0);
    langkah('🔒 Terverifikasi read-only untuk Dosen Pembina');

    // 5. Unduh Surat Tugas dari halaman detail Dosen
    const tombolSuratTugas = page
      .getByRole('button', { name: /surat tugas/i })
      .or(page.getByRole('link', { name: /surat tugas/i }))
      .first();
    await expect(tombolSuratTugas, '❌ Tombol "Surat Tugas" tidak ditemukan di detail Dosen').toBeVisible({
      timeout: 15_000,
    });

    langkah('📥 Mengunduh Surat Tugas sebagai Dosen Pembina');
    const hasil = await Promise.race([
      page.waitForEvent('download', { timeout: 15_000 }).then((d) => ({ jenis: 'download' as const, data: d })),
      page.waitForEvent('popup', { timeout: 15_000 }).then((p) => ({ jenis: 'popup' as const, data: p })),
      tombolSuratTugas.click().then(() => new Promise<never>(() => {})),
    ]);

    if (hasil.jenis === 'download') {
      const pathFile = await hasil.data.path();
      expect(pathFile && fs.statSync(pathFile).size > 0, '❌ File Surat Tugas kosong').toBe(true);
      sukses('TC-E2E-DP-001', `Lomba #${idLomba} tampil read-only & Surat Tugas "${hasil.data.suggestedFilename()}" berhasil diunduh`);
    } else {
      await hasil.data.waitForLoadState('load').catch(() => {});
      expect(hasil.data.url(), '❌ Tab Surat Tugas tidak valid').toBeTruthy();
      sukses('TC-E2E-DP-001', `Lomba #${idLomba} tampil read-only & Surat Tugas terbuka di tab baru`);
    }
  });
});
