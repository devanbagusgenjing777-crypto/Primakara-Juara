import { test, expect } from '@playwright/test';

// ============================================================================
// AUTENTIKASI - DITMAWA: Logout dari sistem (TC-DIT-029)
// File tujuan : tests/ditmawa/logout.spec.ts
// Jalankan    : npx playwright test tests/ditmawa/logout.spec.ts --project=ditmawa --headed
// ============================================================================

const mulai = (id: string, judul: string) => console.log(`\n▶ [${id}] ${judul}`);
const lulus = (id: string, pesan: string) => console.log(`✅ [${id}] LULUS - ${pesan}`);

test.describe('Autentikasi Ditmawa - Logout', () => {
  test('TC-DIT-029: Logout dari sistem dan verifikasi sesi berakhir', async ({ page }) => {
    mulai('TC-DIT-029', 'Logout dari sistem sebagai Ditmawa');

    // 1. Pastikan sudah login sebagai Ditmawa dan berada di Dashboard
    await page.goto('/dashboard');
    await expect(
      page.getByText('Dashboard Kemahasiswaan', { exact: true }).first(),
      'Halaman Dashboard Kemahasiswaan harus tampil sebelum logout'
    ).toBeVisible({ timeout: 15_000 });

    // 2. Klik section profil di kanan atas untuk membuka menu dropdown
    const tombolProfil = page
      .getByRole('button', { name: /Test Admin Juara|testadminjuara|TJ/i })
      .or(page.getByText('Test Admin Juara', { exact: true }))
      .first();

    await expect(tombolProfil, 'Section profil Ditmawa harus terlihat').toBeVisible({
      timeout: 10_000,
    });
    await tombolProfil.click();

    // Klik tombol/menu "Keluar" pada dropdown profil
    const tombolKeluar = page
      .getByRole('menuitem', { name: /^Keluar$/i })
      .or(page.getByRole('button', { name: /^Keluar$/i }))
      .or(page.getByText('Keluar', { exact: true }))
      .first();

    await expect(tombolKeluar, 'Tombol Keluar pada menu profil harus tampil').toBeVisible({
      timeout: 5_000,
    });
    await tombolKeluar.click();

    // 3. Verifikasi halaman kembali ke login dan sesi benar-benar berakhir
    await expect(page, 'Setelah klik Keluar, URL harus keluar dari /dashboard').not.toHaveURL(
      /\/dashboard/i,
      { timeout: 15_000 }
    );

    // Pastikan elemen halaman login terlihat (tombol Masuk / input login)
    const elemenLogin = page
      .getByRole('button', { name: /Masuk|Login/i })
      .or(page.getByRole('heading', { name: /Masuk|Login/i }))
      .or(page.locator('input[type="password"], input[type="email"]'))
      .first();
    await expect(elemenLogin, 'Halaman login harus tampil setelah logout').toBeVisible({
      timeout: 15_000,
    });

    // Uji ulang akses langsung ke /dashboard untuk memastikan sesi sudah berakhir
    await page.goto('/dashboard');
    await expect(page, 'Akses langsung ke /dashboard setelah logout harus ditolak/redirect').not.toHaveURL(
      /\/dashboard/i,
      { timeout: 15_000 }
    );

    lulus('TC-DIT-029', 'Pengguna berhasil logout, diarahkan ke halaman login, dan sesi berakhir');
  });
});