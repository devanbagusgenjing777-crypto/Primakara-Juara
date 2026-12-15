import { test, expect, type Page } from '@playwright/test';

// ============================================================================
// FINALISASI - DITMAWA (Negatif): TC-DIT-031
// Memastikan tombol "Tandai Selesai" TIDAK tersedia pada status selain
// "Menunggu Finalisasi" (Diajukan, Disetujui, Selesai, Ditolak).
// File tujuan : tests/ditmawa/tandai-selesai-status-lain.spec.ts
// Jalankan    : npx playwright test tests/ditmawa/tandai-selesai-status-lain.spec.ts --project=ditmawa --headed
// ============================================================================

async function cariDetailBerdasarkanStatus(
  page: Page,
  daftarMenuSidebar: string[],
  targetStatus: string,
  maksHalaman = 15
): Promise<string | null> {
  for (const namaMenu of daftarMenuSidebar) {
    await page.goto('/dashboard');
    await page.waitForLoadState('networkidle');

    await page.getByRole('link', { name: namaMenu, exact: true }).first().click();
    await page.waitForLoadState('networkidle');

    const baseUrl = page.url().split('?')[0];

    for (let hal = 1; hal <= maksHalaman; hal++) {
      if (hal > 1) {
        await page.goto(`${baseUrl}?page=${hal}`);
        await page.waitForLoadState('networkidle');
      }

      const jumlahItem = await page.evaluate(
        () => document.querySelectorAll('main a[href*="/lomba/"]').length
      );
      if (jumlahItem === 0) break;

      const href = await page.evaluate((status) => {
        const badge = [...document.querySelectorAll('body *')].find(
          (e) =>
            e.children.length === 0 &&
            (e.textContent || '').trim() === status &&
            !e.closest('select, option, nav, aside, [role="tab"], [role="listbox"], [role="option"], [role="menu"]')
        ) as HTMLElement | undefined;

        if (!badge) return null;

        const linkLangsung = badge.closest('a') as HTMLAnchorElement | null;
        if (linkLangsung?.getAttribute('href')?.includes('/lomba/')) {
          return linkLangsung.getAttribute('href');
        }

        let cur: HTMLElement | null = badge;
        while (cur) {
          const link = cur.querySelector('a[href*="/lomba/"]') as HTMLAnchorElement | null;
          if (link) return link.getAttribute('href');
          cur = cur.parentElement;
        }
        return null;
      }, targetStatus);

      if (href) {
        return new URL(href, page.url()).pathname;
      }
    }
  }

  return null;
}

async function verifikasiTombolTandaiSelesaiHilang(page: Page, urlDetail: string, status: string) {
  await page.goto(urlDetail);
  await page.waitForLoadState('networkidle');

  // Pastikan halaman detail lomba benar-benar termuat
  await expect(page, `URL harus berada di halaman detail lomba (${urlDetail})`).toHaveURL(
    /\/lomba\/\d+/i,
    { timeout: 15_000 }
  );
  await expect(
    page.locator('main, h1, h2').first(),
    `Konten halaman detail lomba harus tampil (${urlDetail})`
  ).toBeVisible({ timeout: 15_000 });

  const tombolTandaiSelesai = page.getByRole('button', { name: /Tandai Selesai/i });
  await expect(
    tombolTandaiSelesai,
    `Tombol "Tandai Selesai" tidak boleh muncul pada status "${status}" (${urlDetail})`
  ).toHaveCount(0);
}

test.describe('TC-DIT-031 — Tandai Selesai tidak tersedia pada status selain Menunggu Finalisasi', () => {
  test('TC-DIT-031a: Tidak tersedia pada status Diajukan', async ({ page }) => {
    const urlDetail = await cariDetailBerdasarkanStatus(page, ['Pengajuan'], 'Diajukan');
    test.skip(!urlDetail, 'Tidak ditemukan lomba berstatus "Diajukan" di menu Pengajuan');
    await verifikasiTombolTandaiSelesaiHilang(page, urlDetail!, 'Diajukan');
  });

  test('TC-DIT-031b: Tidak tersedia pada status Disetujui', async ({ page }) => {
    const urlDetail = await cariDetailBerdasarkanStatus(page, ['Pelaporan', 'Pengajuan'], 'Disetujui');
    test.skip(!urlDetail, 'Tidak ditemukan lomba berstatus "Disetujui" di menu Pelaporan/Pengajuan');
    await verifikasiTombolTandaiSelesaiHilang(page, urlDetail!, 'Disetujui');
  });

  test('TC-DIT-031c: Tidak tersedia pada status Selesai', async ({ page }) => {
    const urlDetail = await cariDetailBerdasarkanStatus(page, ['Arsip'], 'Selesai');
    test.skip(!urlDetail, 'Tidak ditemukan lomba berstatus "Selesai" di menu Arsip');
    await verifikasiTombolTandaiSelesaiHilang(page, urlDetail!, 'Selesai');
  });

  test('TC-DIT-031d: Tidak tersedia pada status Ditolak', async ({ page }) => {
    const urlDetail = await cariDetailBerdasarkanStatus(page, ['Arsip', 'Pengajuan'], 'Ditolak');
    test.skip(!urlDetail, 'Tidak ditemukan lomba berstatus "Ditolak" di menu Arsip/Pengajuan');
    await verifikasiTombolTandaiSelesaiHilang(page, urlDetail!, 'Ditolak');
  });
});