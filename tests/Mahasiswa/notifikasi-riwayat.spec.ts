// =====================================================================
// Notifikasi | tipe: Fungsional (role MAHASISWA)
// Melihat riwayat notifikasi terbaru
// Langkah   : 1. Buka menu Notifikasi.
//             2. Periksa daftar notifikasi.
// Ekspektasi: Sistem menampilkan riwayat notifikasi terbaru yang terkait
//             dengan akun mahasiswa.
// Jalankan  : npx playwright test tests/mahasiswa/notifikasi-riwayat.spec.ts --project=mahasiswa --reporter=list
// Hanya MEMBACA data (tidak mengubah status baca notifikasi).
// =====================================================================
import { test, expect, type Page } from '@playwright/test';

// ===================== DATA (ubah di sini bila label berbeda) =====================
const URL_DASHBOARD = '/dashboard';
const PESAN_KOSONG = /belum ada|tidak ada/i;
const PESAN_GALAT = /terjadi kesalahan|server error|something went wrong|404|tidak ditemukan halaman|not found/i;
const TEKS_RUSAK = /\b(undefined|NaN|null|\[object Object\])\b/;

const BULAN_ID: Record<string, number> = {
  jan: 0, januari: 0,
  feb: 1, februari: 1,
  mar: 2, maret: 2,
  apr: 3, april: 3,
  mei: 4,
  jun: 5, juni: 5,
  jul: 6, juli: 6,
  agu: 7, ags: 7, agustus: 7, aug: 7,
  sep: 8, september: 8,
  okt: 9, oktober: 9, oct: 9,
  nov: 10, november: 10,
  des: 11, desember: 11, dec: 11,
};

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

type Notifikasi = {
  pesan: string;
  waktu: string;
  timestampMs: number | null;
};

function parseWaktuIndonesia(teks: string): number | null {
  const m = teks.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})(?:,\s*(\d{1,2})[.:](\d{2}))?/);
  if (!m) return null;
  const bulan = BULAN_ID[m[2].toLowerCase()];
  if (bulan === undefined) return null;
  const hari = Number(m[1]);
  const tahun = Number(m[3]);
  const jam = m[4] ? Number(m[4]) : 0;
  const menit = m[5] ? Number(m[5]) : 0;
  return new Date(tahun, bulan, hari, jam, menit).getTime();
}

async function bacaDaftarNotifikasi(page: Page): Promise<Notifikasi[]> {
  const mentah = await page.evaluate(() => {
    const rxWaktu = /^\d{1,2}\s+[A-Za-z]+\s+\d{4}(?:,\s*\d{1,2}[.:]\d{2})?$/;
    const area = document.querySelector('main') || document.body;
    const barisArea = (area.innerText || '')
      .split('\n')
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    const hasil: { pesan: string; waktu: string }[] = [];
    for (let i = 0; i < barisArea.length; i++) {
      if (!rxWaktu.test(barisArea[i])) continue;
      const waktu = barisArea[i];
      const pesan = i > 0 ? barisArea[i - 1] : '';
      if (pesan && !/^notifikasi$/i.test(pesan) && !/^riwayat notifikasi/i.test(pesan)) {
        hasil.push({ pesan, waktu });
      }
    }
    return hasil;
  });

  return mentah.map((item) => ({
    pesan: item.pesan,
    waktu: item.waktu,
    timestampMs: parseWaktuIndonesia(item.waktu),
  }));
}

// ===================== TES =====================
test.describe('Notifikasi', () => {
  test.describe.configure({ timeout: 180_000 });

  test('TC-MHS-NOT-01 Melihat riwayat notifikasi terbaru', async ({ page }) => {
    console.log('\n🔔 [TC-MHS-NOT-01] Melihat riwayat notifikasi terbaru');

    // 1) Buka menu Notifikasi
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
    await expect(page.getByText(PESAN_GALAT), '❌ Halaman Notifikasi menampilkan pesan galat').toHaveCount(0);
    await expect
      .soft(page.getByRole('heading', { name: /notifikasi/i }).first(), '❌ Judul "Notifikasi" tidak tampil')
      .toBeVisible();
    await expect
      .soft(
        page.getByText(/riwayat notifikasi terbaru/i).first(),
        '❌ Subjudul "Riwayat notifikasi terbaru Anda." tidak tampil',
      )
      .toBeVisible();

    // 2) Periksa daftar notifikasi
    langkah('2. Periksa daftar notifikasi terbaru');
    const daftar = await bacaDaftarNotifikasi(page);
    console.log(`   📄 Jumlah notifikasi tampil: ${daftar.length}`);

    if (daftar.length === 0) {
      const teks = (await barisHalaman(page)).join('\n');
      expect(
        teks,
        '❌ Tidak ada notifikasi, tetapi halaman juga tidak menampilkan pesan kosong',
      ).toMatch(PESAN_KOSONG);
      test.skip(true, 'Belum ada riwayat notifikasi pada akun mahasiswa ini.');
    }

    daftar.slice(0, 8).forEach((n, i) => {
      console.log(`   ${i + 1}. ${n.pesan} (${n.waktu})`);
    });
    if (daftar.length > 8) {
      console.log(`   … dan ${daftar.length - 8} notifikasi lainnya`);
    }

    // Validasi isi & keterbacaan setiap item notifikasi
    for (const [idx, n] of daftar.entries()) {
      expect
        .soft(n.pesan.length, `❌ Notifikasi #${idx + 1} tidak memiliki isi pesan`)
        .toBeGreaterThan(5);
      expect
        .soft(n.pesan, `❌ Notifikasi #${idx + 1} mengandung teks rusak: "${n.pesan}"`)
        .not.toMatch(TEKS_RUSAK);
      expect
        .soft(n.waktu, `❌ Notifikasi #${idx + 1} tidak memiliki waktu/tanggal yang valid`)
        .not.toBe('');
    }

    // Validasi urutan kronologis terbaru ke terlama (descending)
    let terurutTerbaru = true;
    for (let i = 0; i < daftar.length - 1; i++) {
      const a = daftar[i].timestampMs;
      const b = daftar[i + 1].timestampMs;
      if (a !== null && b !== null && a < b) {
        terurutTerbaru = false;
        expect
          .soft(
            a,
            `❌ Urutan notifikasi tidak dari yang terbaru: "${daftar[i].waktu}" muncul sebelum "${daftar[i + 1].waktu}"`,
          )
          .toBeGreaterThanOrEqual(b);
      }
    }
    console.log(
      `   ${terurutTerbaru ? '✅' : '❌'} Urutan notifikasi sudah dari yang terbaru ke terlama`,
    );

    console.log('✅🎉 [TC-MHS-NOT-01] selesai diperiksa');
  });
});