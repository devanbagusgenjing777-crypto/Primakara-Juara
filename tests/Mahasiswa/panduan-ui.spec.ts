// =====================================================================
// Panduan | tipe: UI (role MAHASISWA)
// Memeriksa keterbacaan dan tampilan panduan
// Langkah   : 1. Buka Panduan.
//             2. Periksa judul, isi, susunan materi, dan navigasi.
// Ekspektasi: Materi tersusun rapi, teks dapat dibaca, dan tidak ada
//             bagian penting yang terpotong.
// Jalankan  : npx playwright test tests/mahasiswa/panduan-ui.spec.ts --project=mahasiswa --reporter=list
// Hanya MEMBACA dan memeriksa tampilan/tata letak UI.
// =====================================================================
import { test, expect, type Page } from '@playwright/test';

// ===================== DATA (ubah di sini bila label berbeda) =====================
const URL_DASHBOARD = '/dashboard';
const TOPIK_PANDUAN = [
  'Mulai di Sini',
  'Jelajah & Katalog',
  'Mengajukan Lomba',
  'Tim & Co-owner',
  'Pelaporan Lomba',
  'Arsip',
  'Notifikasi',
];
const NAV_ATAS = ['Beranda', 'Mahasiswa', 'Kemahasiswaan', 'Pembimbing'];
const PESAN_GALAT = /terjadi kesalahan|server error|something went wrong|404|tidak ditemukan halaman|not found/i;
const TEKS_RUSAK = /\b(undefined|NaN|null|\[object Object\])\b/;

const langkah = (m: string) => console.log(`   ➡️  ${m}`);

// ===================== PEMBACA & PEMERIKSA UI =====================
async function barisHalaman(page: Page): Promise<string[]> {
  const teks = await page.evaluate(() => (document.body as HTMLElement).innerText || '');
  return teks
    .split('\n')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

async function tungguIsiStabil(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  let sebelum = '';
  for (let i = 0; i < 8; i++) {
    const kini = (await barisHalaman(page)).join('|');
    if (kini && kini === sebelum) return;
    sebelum = kini;
    await page.waitForTimeout(400);
  }
}

// ===================== TES =====================
test.describe('Panduan (UI)', () => {
  test.describe.configure({ timeout: 180_000 });

  test('TC-MHS-PND-UI-01 Memeriksa keterbacaan dan tampilan panduan', async ({ page, context }) => {
    console.log('\n🎨 [TC-MHS-PND-UI-01] Memeriksa keterbacaan dan tampilan panduan');

    // 1) Buka Panduan
    langkah('1. Buka Panduan (dari Dashboard -> menu Panduan)');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(URL_DASHBOARD);
    await tungguIsiStabil(page);

    const linkPanduan = page.getByRole('link', { name: /^Panduan$/i }).first();
    await expect(linkPanduan, '❌ Menu "Panduan" tidak ditemukan di sidebar').toBeVisible();

    const popupPromise = context.waitForEvent('page', { timeout: 5000 }).catch(() => null);
    await linkPanduan.click();
    const popup = await popupPromise;
    const panduanPage = popup ?? page;

    await panduanPage.waitForLoadState('domcontentloaded').catch(() => {});
    await panduanPage.setViewportSize({ width: 1280, height: 800 });
    await tungguIsiStabil(panduanPage);

    await expect(panduanPage, '❌ Halaman Panduan tidak terbuka di /panduan').toHaveURL(/\/panduan/);
    await expect(
      panduanPage.getByText(PESAN_GALAT),
      '❌ Halaman Panduan menampilkan pesan galat',
    ).toHaveCount(0);

    // 2) Periksa judul, isi, susunan materi, dan navigasi
    langkah('2. Periksa judul, isi, susunan materi, dan navigasi');

    // Navigasi atas & sidebar
    await expect
      .soft(panduanPage.getByText(/panduan juara/i).first(), '❌ Brand "Panduan Juara" tidak tampil')
      .toBeVisible();
    for (const nav of NAV_ATAS) {
      await expect
        .soft(
          panduanPage.getByRole('link', { name: nav, exact: true }).first(),
          `❌ Tautan navigasi atas "${nav}" tidak tampil`,
        )
        .toBeVisible();
    }
    for (const topik of TOPIK_PANDUAN) {
      await expect
        .soft(
          panduanPage.getByRole('link', { name: topik, exact: true }).first(),
          `❌ Menu navigasi sidebar "${topik}" tidak tampil`,
        )
        .toBeVisible();
    }
    await expect
      .soft(
        panduanPage
          .locator('[role="heading"]:has-text("Di halaman ini"), aside :text-is("Di halaman ini")')
          .first(),
        '❌ Daftar isi "Di halaman ini" tidak tampil',
      )
      .toBeVisible();

    // Audit keterbacaan & tata letak konten utama di desktop
    const auditDesktop = await panduanPage.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const scrollWidth = document.documentElement.scrollWidth;
      const area =
        document.querySelector<HTMLElement>('main, article') ||
        (document.body as HTMLElement);
      const bodyText = (area.innerText || '').trim();

      const h1 = area.querySelector<HTMLElement>('h1');
      const h1Rect = h1 ? h1.getBoundingClientRect() : null;
      const h1Font = h1 ? parseFloat(window.getComputedStyle(h1).fontSize || '0') : 0;

      const paragraf = Array.from(area.querySelectorAll<HTMLElement>('p, li')).filter(
        (el) => (el.innerText || '').trim().length > 0,
      );
      const fontTerkecil = paragraf.reduce((min, el) => {
        const fs = parseFloat(window.getComputedStyle(el).fontSize || '14');
        return fs < min ? fs : min;
      }, 99);

      const elemenTerpotong = Array.from(
        area.querySelectorAll<HTMLElement>('h1, h2, h3, p, li, table, pre'),
      )
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && (r.left < -2 || r.right > vw + 2);
        })
        .map((el) => (el.innerText || '').slice(0, 40).trim());

      const posisiHeading = Array.from(area.querySelectorAll<HTMLElement>('h1, h2, h3')).map((h) => ({
        teks: (h.innerText || '').trim(),
        y: Math.round(h.getBoundingClientRect().y),
      }));

      return {
        vw,
        scrollWidth,
        bodyText,
        h1Teks: h1 ? (h1.innerText || '').trim() : '',
        h1Terlihat: Boolean(h1Rect && h1Rect.width > 0 && h1Rect.height > 0),
        h1Font,
        jumlahParagraf: paragraf.length,
        fontTerkecil,
        elemenTerpotong,
        posisiHeading,
      };
    });

    console.log(`   📌 Judul: "${auditDesktop.h1Teks}" (${auditDesktop.h1Font}px)`);
    console.log(
      `   📄 Paragraf/list: ${auditDesktop.jumlahParagraf} | font terkecil: ${auditDesktop.fontTerkecil}px`,
    );

    expect(auditDesktop.h1Terlihat, '❌ Judul utama (h1) tidak tampil').toBe(true);
    expect
      .soft(auditDesktop.h1Font, `❌ Ukuran judul terlalu kecil (${auditDesktop.h1Font}px)`)
      .toBeGreaterThanOrEqual(20);
    expect
      .soft(auditDesktop.fontTerkecil, `❌ Ukuran teks isi terlalu kecil (${auditDesktop.fontTerkecil}px)`)
      .toBeGreaterThanOrEqual(12);
    expect(auditDesktop.jumlahParagraf, '❌ Tidak ada teks materi panduan yang tampil').toBeGreaterThan(0);
    expect(auditDesktop.bodyText, '❌ Teks panduan mengandung karakter rusak').not.toMatch(TEKS_RUSAK);
    expect
      .soft(
        auditDesktop.scrollWidth,
        `❌ Horizontal overflow di desktop (${auditDesktop.scrollWidth}px > ${auditDesktop.vw}px)`,
      )
      .toBeLessThanOrEqual(auditDesktop.vw + 2);
    expect
      .soft(
        auditDesktop.elemenTerpotong,
        `❌ Ada bagian materi yang terpotong horizontal: ${auditDesktop.elemenTerpotong.join(', ')}`,
      )
      .toEqual([]);

    // Susunan heading berurutan rapi dari atas ke bawah
    for (let i = 0; i < auditDesktop.posisiHeading.length - 1; i++) {
      const a = auditDesktop.posisiHeading[i];
      const b = auditDesktop.posisiHeading[i + 1];
      expect
        .soft(
          a.y,
          `❌ Susunan heading tidak berurutan: "${a.teks}" (y=${a.y}) setelah "${b.teks}" (y=${b.y})`,
        )
        .toBeLessThanOrEqual(b.y);
    }

    // Periksa salah satu subhalaman (Tim & Co-owner) dan responsivitas mobile
    const linkTim = panduanPage.getByRole('link', { name: 'Tim & Co-owner', exact: true }).first();
    if (await linkTim.isVisible().catch(() => false)) {
      await linkTim.click();
      await tungguIsiStabil(panduanPage);
      await expect
        .soft(
          panduanPage.getByRole('heading', { name: /tim & co-owner/i }).first(),
          '❌ Judul halaman "Tim & Co-owner" tidak tampil setelah navigasi',
        )
        .toBeVisible();
    }

    await panduanPage.setViewportSize({ width: 390, height: 844 });
    await tungguIsiStabil(panduanPage);
    const mobileAudit = await panduanPage.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect
      .soft(
        mobileAudit.scrollWidth,
        `❌ Horizontal overflow di mobile (${mobileAudit.scrollWidth}px > ${mobileAudit.clientWidth}px)`,
      )
      .toBeLessThanOrEqual(mobileAudit.clientWidth + 2);

    if (popup) await popup.close().catch(() => {});
    console.log('✅🎉 [TC-MHS-PND-UI-01] materi panduan tersusun rapi, terbaca, dan tidak terpotong');
  });
});