// =====================================================================
// Notifikasi | tipe: Fungsional (role MAHASISWA)
// Memeriksa kondisi ketika belum ada notifikasi
// Langkah   : 1. Buka Notifikasi menggunakan akun tanpa notifikasi.
//             2. Periksa tampilan halaman.
// Ekspektasi: Sistem menampilkan kondisi kosong yang informatif tanpa error.
// Jalankan  : npx playwright test tests/mahasiswa/notifikasi-kosong.spec.ts --project=mahasiswa --reporter=list
// Catatan   : Jika memakai akun terpisah yang belum punya notifikasi, set env:
//             STORAGE_STATE_TANPA_NOTIF=playwright/.auth/mahasiswa-kosong.json
// =====================================================================
import { test, expect, type Page } from '@playwright/test';

// ===================== DATA (ubah di sini bila label berbeda) =====================
const URL_DASHBOARD = '/dashboard';
const PESAN_KOSONG = /belum ada|tidak ada|kosong|belum memiliki notifikasi/i;
const PESAN_GALAT = /terjadi kesalahan|server error|something went wrong|404|tidak ditemukan halaman|not found/i;
const TEKS_RUSAK = /\b(undefined|NaN|null|\[object Object\])\b/;

if (process.env.STORAGE_STATE_TANPA_NOTIF) {
  test.use({ storageState: process.env.STORAGE_STATE_TANPA_NOTIF });
}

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

async function hitungItemNotifikasi(page: Page): Promise<number> {
  return page.evaluate(() => {
    const rxWaktu = /^\d{1,2}\s+[A-Za-z]+\s+\d{4}(?:,\s*\d{1,2}[.:]\d{2})?$/;
    const area = document.querySelector('main') || document.body;
    const barisArea = (area.innerText || '')
      .split('\n')
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    return barisArea.filter((b) => rxWaktu.test(b)).length;
  });
}

// ===================== TES =====================
test.describe('Notifikasi', () => {
  test.describe.configure({ timeout: 180_000 });

  test('TC-MHS-NOT-02 Memeriksa kondisi ketika belum ada notifikasi', async ({ page }) => {
    console.log('\n📭 [TC-MHS-NOT-02] Memeriksa kondisi ketika belum ada notifikasi');

    // 1) Buka Notifikasi menggunakan akun tanpa notifikasi
    langkah('1. Buka menu Notifikasi (dari Dashboard -> Notifikasi)');
    await page.goto(URL_DASHBOARD);
    await tungguIsiStabil(page);

    const linkNotifikasi = page.getByRole('link', { name: 'Notifikasi', exact: true }).first();
    await expect(linkNotifikasi, '❌ Menu "Notifikasi" tidak ditemukan di sidebar').toBeVisible();
    await linkNotifikasi.click();
    await tungguIsiStabil(page);

    console.log(`   📌 Halaman terbuka: ${page.url()}`);
    await expect(page, '❌ Menu Notifikasi tidak membuka halaman /notifications').toHaveURL(
      /\/notifications/,
    );

    // 2) Periksa tampilan halaman kondisi kosong
    langkah('2. Periksa tampilan halaman kondisi kosong tanpa error');
    await expect(page.getByText(PESAN_GALAT), '❌ Halaman Notifikasi menampilkan pesan galat').toHaveCount(0);
    await expect
      .soft(page.getByRole('heading', { name: /notifikasi/i }).first(), '❌ Judul "Notifikasi" tidak tampil')
      .toBeVisible();

    const jumlahItem = await hitungItemNotifikasi(page);
    console.log(`   📄 Jumlah item notifikasi terdeteksi: ${jumlahItem}`);

    if (jumlahItem > 0) {
      test.skip(
        true,
        `Akun yang sedang login sudah memiliki ${jumlahItem} notifikasi. Jalankan dengan akun tanpa notifikasi (atau set env STORAGE_STATE_TANPA_NOTIF) untuk menguji kondisi kosong.`,
      );
    }

    const teksUtama = await page.evaluate(() => {
      const area = document.querySelector('main') || document.body;
      return (area.innerText || '').replace(/\s+/g, ' ').trim();
    });

    expect(
      teksUtama,
      '❌ Halaman Notifikasi tidak mengandung teks informasi apa pun',
    ).not.toBe('');
    expect(
      teksUtama,
      '❌ Halaman Notifikasi kosong mengandung teks rusak (undefined/NaN/null)',
    ).not.toMatch(TEKS_RUSAK);
    expect(
      teksUtama,
      '❌ Kondisi kosong tidak menampilkan pesan yang informatif (misal "Belum ada notifikasi")',
    ).toMatch(PESAN_KOSONG);

    console.log('   ✅ Kondisi kosong tampil informatif tanpa error');
    console.log('✅🎉 [TC-MHS-NOT-02] selesai diperiksa');
  });
});