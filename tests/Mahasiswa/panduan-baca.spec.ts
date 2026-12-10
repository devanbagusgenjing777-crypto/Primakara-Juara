// =====================================================================
// Panduan | tipe: Fungsional (role MAHASISWA)
// Membuka dan membaca panduan penggunaan sistem
// Langkah   : 1. Buka menu Panduan di side bar.
//             2. Periksa materi panduan.
//             3. Baca instruksi penggunaan sistem.
// Ekspektasi: Panduan dapat diakses dan materi penggunaan sistem
//             ditampilkan dengan benar.
// Jalankan  : npx playwright test tests/mahasiswa/panduan-baca.spec.ts --project=mahasiswa --reporter=list
// Hanya MEMBACA halaman dokumentasi panduan.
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
const PESAN_GALAT = /terjadi kesalahan|server error|something went wrong|404|tidak ditemukan halaman|not found/i;
const TEKS_RUSAK = /\b(undefined|NaN|null|\[object Object\])\b/;

const langkah = (m: string) => console.log(`   ➡️  ${m}`);

// ===================== PEMBACA =====================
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
test.describe('Panduan', () => {
  test.describe.configure({ timeout: 180_000 });

  test('TC-MHS-PND-01 Membuka dan membaca panduan penggunaan sistem', async ({ page, context }) => {
    console.log('\n📖 [TC-MHS-PND-01] Membuka dan membaca panduan penggunaan sistem');

    // 1) Buka menu Panduan di side bar (mendukung tab baru maupun tab yang sama)
    langkah('1. Buka menu Panduan di side bar');
    await page.goto(URL_DASHBOARD);
    await tungguIsiStabil(page);

    const linkPanduan = page.getByRole('link', { name: /^Panduan$/i }).first();
    await expect(linkPanduan, '❌ Menu "Panduan" tidak ditemukan di sidebar').toBeVisible();

    const popupPromise = context.waitForEvent('page', { timeout: 5000 }).catch(() => null);
    await linkPanduan.click();
    const popup = await popupPromise;
    const panduanPage = popup ?? page;

    await panduanPage.waitForLoadState('domcontentloaded').catch(() => {});
    await tungguIsiStabil(panduanPage);

    console.log(`   📌 Halaman Panduan terbuka: ${panduanPage.url()}`);
    await expect(panduanPage, '❌ Menu Panduan tidak mengarah ke URL /panduan').toHaveURL(/\/panduan/);
    await expect(
      panduanPage.getByText(PESAN_GALAT),
      '❌ Halaman Panduan menampilkan pesan galat',
    ).toHaveCount(0);

    // 2) Periksa materi panduan
    langkah('2. Periksa struktur materi panduan mahasiswa');
    await expect(
      panduanPage.getByRole('heading', { name: /panduan mahasiswa/i }).first(),
      '❌ Judul "Panduan Mahasiswa" tidak tampil',
    ).toBeVisible();
    await expect
      .soft(
        panduanPage.getByText(/panduan penggunaan aplikasi juara untuk mahasiswa/i).first(),
        '❌ Deskripsi pembuka Panduan Mahasiswa tidak tampil',
      )
      .toBeVisible();

    for (const topik of TOPIK_PANDUAN) {
      await expect
        .soft(
          panduanPage.getByRole('link', { name: topik, exact: true }).first(),
          `❌ Topik panduan "${topik}" tidak ditemukan di sidebar`,
        )
        .toBeVisible();
    }

    // Periksa bagian utama pada halaman awal ("Alur singkat", "Menu di sidebar", "Konsep penting")
    await expect
      .soft(panduanPage.getByRole('heading', { name: /alur singkat/i }).first(), '❌ Bagian "Alur singkat" tidak tampil')
      .toBeVisible();
    await expect
      .soft(
        panduanPage.getByRole('heading', { name: /menu di sidebar/i }).first(),
        '❌ Bagian "Menu di sidebar" tidak tampil',
      )
      .toBeVisible();

    // 3) Baca instruksi penggunaan sistem lintas semua topik panduan
    langkah('3. Baca instruksi penggunaan sistem pada materi panduan');
    const isiAwal = (await barisHalaman(panduanPage)).join(' ');
    expect(isiAwal, '❌ Materi panduan awal mengandung teks rusak').not.toMatch(TEKS_RUSAK);
    expect
      .soft(isiAwal, '❌ Instruksi alur singkat tidak memuat langkah penggunaan utama')
      .toMatch(/jelajah lomba|ajukan lomba|lapor hasil|arsip/i);

    for (const topik of TOPIK_PANDUAN.slice(1)) {
      const tautan = panduanPage.getByRole('link', { name: topik, exact: true }).first();
      if (!(await tautan.isVisible().catch(() => false))) continue;

      await tautan.click();
      await tungguIsiStabil(panduanPage);

      await expect(
        panduanPage.getByText(PESAN_GALAT),
        `❌ Halaman topik "${topik}" menampilkan pesan galat`,
      ).toHaveCount(0);

      const isiTopik = await panduanPage.evaluate(() => {
        const area = document.querySelector<HTMLElement>('main, article') || (document.body as HTMLElement);
        return (area.innerText || '').replace(/\s+/g, ' ').trim();
      });

      expect
        .soft(
          isiTopik.length,
          `❌ Materi instruksi pada topik "${topik}" terlalu singkat atau kosong`,
        )
        .toBeGreaterThan(80);
      expect
        .soft(isiTopik, `❌ Materi topik "${topik}" mengandung teks rusak`)
        .not.toMatch(TEKS_RUSAK);

      console.log(`   ✅ Topik "${topik}" terbaca (${panduanPage.url()})`);
    }

    if (popup) await popup.close().catch(() => {});
    console.log('✅🎉 [TC-MHS-PND-01] panduan dapat diakses dan materi tampil dengan benar');
  });
});