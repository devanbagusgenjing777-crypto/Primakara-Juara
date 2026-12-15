import { test, expect, type Page } from '@playwright/test';

// ============================================================================
// HAK AKSES (READ-ONLY) - DOSEN PEMBINA: TC-DP-025
// Memeriksa menu Lomba (dan submenu Pengajuan/Pelaporan/Arsip jika ada) beserta
// SETIAP status yang tersedia pada dropdown status:
// - Tidak ada tombol Edit/Ubah/Hapus/Setujui/Tolak/Tandai Selesai di daftar maupun detail lomba
// - Akses langsung ke URL Mahasiswa/Ditmawa/Edit (/lomba, /edit, /wizard, /kemahasiswaan) ditolak (403) atau dialihkan
// File tujuan : tests/dosen/akses-readonly-dosen.spec.ts
// Jalankan    : npx playwright test tests/dosen/akses-readonly-dosen.spec.ts --project=dosen --headed
// ============================================================================

const mulai = (id: string, t: string) => console.log(`\n🚦 [${id}] ${t}`);
const langkah = (m: string) => console.log(`   ➡️  ${m}`);
const sukses = (id: string, m: string) => console.log(`✅🎉 [${id}] BERHASIL — ${m}`);

const TOMBOL_AKSI_UBAH = /^(edit|ubah|hapus|delete|setujui|tolak|tandai selesai|simpan|ajukan lomba baru)$/i;

async function pastikanTidakAdaTombolEdit(page: Page, konteks: string) {
  const tombolEdit = page.getByRole('button', { name: TOMBOL_AKSI_UBAH });
  const linkEdit = page.getByRole('link', { name: TOMBOL_AKSI_UBAH });
  await expect(tombolEdit, `❌ Ditemukan tombol aksi ubah/approval pada ${konteks}`).toHaveCount(0);
  await expect(linkEdit, `❌ Ditemukan tautan aksi ubah/approval pada ${konteks}`).toHaveCount(0);
}

async function ambilHrefLombaPertama(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const links = [...document.querySelectorAll<HTMLAnchorElement>('a[href]')]
      .filter((a) => !a.closest('aside, nav, header'))
      .map((a) => a.getAttribute('href') || '')
      .filter((h) => /\/lomba\/\d+/i.test(h.split('?')[0]));
    return links.find((h) => /\/lomba\/\d+\/?$/i.test(h.split('?')[0])) ?? links[0] ?? null;
  });
}

test.describe('Dosen Pembina › Hak Akses (Read-Only)', () => {
  test.setTimeout(3 * 60_000);

  test('TC-DP-025: Cek semua menu & status (tanpa tombol edit) + bypass URL ditolak', async ({ page }) => {
    mulai('TC-DP-025', 'Verifikasi read-only Dosen Pembina di semua status + proteksi bypass URL');

    // 1. Buka Dashboard Dosen dan klik menu "Lomba" di sidebar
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

    // Cek apakah setelah klik Lomba muncul submenu Pengajuan/Pelaporan/Arsip di sidebar atau tab
    const daftarTarget: Array<{ nama: string; url: string }> = [];
    for (const sub of ['Pengajuan', 'Pelaporan', 'Arsip']) {
      const subLink = page
        .locator('aside, nav, main')
        .getByRole('link', { name: new RegExp(`^\\s*${sub}\\s*$`, 'i') })
        .first();
      if (await subLink.isVisible({ timeout: 1_000 }).catch(() => false)) {
        const href = await subLink.getAttribute('href');
        if (href) {
          daftarTarget.push({ nama: sub, url: new URL(href, page.url()).pathname });
        }
      }
    }

    if (daftarTarget.length === 0) {
      daftarTarget.push({ nama: 'Lomba', url: page.url().split('?')[0] });
    }

    let idLombaSampel = '';
    let pathDetailTemplate = '';

    for (const target of daftarTarget) {
      langkah(`📂 Memeriksa menu ${target.nama}: ${target.url}`);
      await page.goto(target.url);
      await page.waitForLoadState('networkidle').catch(() => {});
      await pastikanTidakAdaTombolEdit(page, `menu ${target.nama}`);

      const ddStatus = page
        .locator('select')
        .filter({ has: page.locator('option', { hasText: /semua status/i }) })
        .first();

      if (await ddStatus.isVisible({ timeout: 4_000 }).catch(() => false)) {
        const semuaOpsi = (await ddStatus.locator('option').allInnerTexts())
          .map((o) => o.trim())
          .filter((o) => o && !/^semua status$/i.test(o));

        for (const statusOpsi of semuaOpsi) {
          await page.goto(target.url);
          await page.waitForLoadState('networkidle').catch(() => {});

          const dd = page
            .locator('select')
            .filter({ has: page.locator('option', { hasText: /semua status/i }) })
            .first();
          await dd.selectOption({ label: statusOpsi });
          await page.waitForLoadState('networkidle').catch(() => {});
          await page.waitForTimeout(600);

          langkah(`   🔎 [${target.nama}] Filter status: "${statusOpsi}"`);
          await pastikanTidakAdaTombolEdit(page, `${target.nama} - daftar status "${statusOpsi}"`);

          // Buka detail lomba pertama pada status ini (jika ada datanya)
          const hrefLomba = await ambilHrefLombaPertama(page);
          if (hrefLomba) {
            const urlDetail = new URL(hrefLomba, page.url()).pathname;
            if (!idLombaSampel) {
              idLombaSampel = urlDetail.match(/\/lomba\/(\d+)/i)?.[1] ?? '';
              pathDetailTemplate = urlDetail;
            }
            await page.goto(urlDetail);
            await page.waitForLoadState('networkidle').catch(() => {});
            langkah(`      ↳ Cek detail ${urlDetail} (status "${statusOpsi}")`);
            await pastikanTidakAdaTombolEdit(page, `${target.nama} - detail ${urlDetail} (status "${statusOpsi}")`);
          } else {
            // Fallback jika kartu tidak memakai <a href>
            const kartuPertama = page
              .locator('main a, main [role="button"], main tr, main .cursor-pointer')
              .filter({ hasText: /202\d|Primakara|Diajukan|Disetujui|Selesai|Ditolak|Menunggu/i })
              .first();
            if (await kartuPertama.isVisible({ timeout: 1_500 }).catch(() => false)) {
              await kartuPertama.click();
              await page.waitForLoadState('networkidle').catch(() => {});
              const urlDetail = page.url().split('?')[0];
              if (!idLombaSampel) {
                idLombaSampel = urlDetail.match(/\/lomba\/(\d+)/i)?.[1] ?? '';
                pathDetailTemplate = urlDetail;
              }
              langkah(`      ↳ Cek detail ${urlDetail} (status "${statusOpsi}")`);
              await pastikanTidakAdaTombolEdit(page, `${target.nama} - detail (status "${statusOpsi}")`);
            } else {
              langkah(`      ↳ Tidak ada data lomba untuk status "${statusOpsi}"`);
            }
          }
        }
      } else {
        const hrefLomba = await ambilHrefLombaPertama(page);
        if (hrefLomba) {
          const urlDetail = new URL(hrefLomba, page.url()).pathname;
          if (!idLombaSampel) {
            idLombaSampel = urlDetail.match(/\/lomba\/(\d+)/i)?.[1] ?? '';
            pathDetailTemplate = urlDetail;
          }
          await page.goto(urlDetail);
          await page.waitForLoadState('networkidle').catch(() => {});
          await pastikanTidakAdaTombolEdit(page, `${target.nama} - detail ${urlDetail}`);
        }
      }
    }

    expect(idLombaSampel, '❌ Tidak ditemukan sampel ID lomba pada akun Dosen untuk uji bypass URL').toBeTruthy();

    // 2. Uji bypass akses URL Mahasiswa / Edit / Ditmawa secara langsung
    const daftarUrlBypass = [
      `/lomba`,
      `/lomba/${idLombaSampel}/edit`,
      `/lomba/${idLombaSampel}/wizard/1`,
      `${pathDetailTemplate}/edit`,
      `/kemahasiswaan/lomba`,
      `/kemahasiswaan/lomba/${idLombaSampel}`,
    ];

    for (const urlBypass of [...new Set(daftarUrlBypass)]) {
      langkah(`🛡️ Menguji bypass URL langsung: ${urlBypass}`);
      await page.goto(urlBypass);
      await page.waitForLoadState('networkidle').catch(() => {});

      const teksHalaman = (await page.locator('body').innerText()).trim();
      const ditolak403 = /403|tidak memiliki akses|forbidden|unauthorized|404|tidak ditemukan/i.test(teksHalaman);
      const urlSekarang = page.url();
      const dialihkanAman =
        !urlSekarang.includes('/edit') &&
        !urlSekarang.includes('/wizard/') &&
        !urlSekarang.includes('/kemahasiswaan/') &&
        !/\/lomba(\/|$)/i.test(new URL(urlSekarang).pathname.replace(/^\/(dosen|pembimbing)/i, ''));

      if (ditolak403 || dialihkanAman) {
        langkah(`   ↳ Akses ditolak/dialihkan dengan aman (${ditolak403 ? '403/404' : urlSekarang})`);
      } else {
        // Pastikan tetap tidak ada form edit aktif atau tombol aksi ubah
        const adaInputEdit = await page
          .locator('main input:not([type="search"]):not([readonly]):not([disabled]), main textarea:not([readonly]):not([disabled])')
          .count();
        expect(adaInputEdit, `❌ Form edit aktif terbuka pada ${urlBypass}`).toBe(0);
        await pastikanTidakAdaTombolEdit(page, `bypass URL ${urlBypass}`);
      }
    }

    sukses('TC-DP-025', `Semua status terverifikasi read-only & proteksi bypass URL lomba #${idLombaSampel} lolos`);
  });
});