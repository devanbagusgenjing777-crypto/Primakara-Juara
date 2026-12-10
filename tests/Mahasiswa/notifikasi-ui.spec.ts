// =====================================================================
// Notifikasi | tipe: UI (role MAHASISWA)
// Memeriksa tampilan halaman Notifikasi
// Langkah   : 1. Buka Notifikasi.
//             2. Periksa teks, urutan, dan keterbacaan notifikasi.
// Ekspektasi: Daftar notifikasi tersusun dengan baik dan informasi
//             dapat dibaca.
// Jalankan  : npx playwright test tests/mahasiswa/notifikasi-ui.spec.ts --project=mahasiswa --reporter=list
// Hanya MEMBACA data dan memeriksa tampilan/tata letak UI.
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

type ItemNotifikasiUI = {
  pesan: string;
  waktu: string;
  timestampMs: number | null;
  rect: { x: number; y: number; width: number; height: number };
  fontSizePx: number;
  terpotongHorizontal: boolean;
  terlihat: boolean;
};

function parseWaktuIndonesia(teks: string): number | null {
  const m = teks.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})(?:,\s*(\d{1,2})[.:](\d{2}))?/);
  if (!m) return null;
  const bulan = BULAN_ID[m[2].toLowerCase()];
  if (bulan === undefined) return null;
  return new Date(
    Number(m[3]),
    bulan,
    Number(m[1]),
    m[4] ? Number(m[4]) : 0,
    m[5] ? Number(m[5]) : 0,
  ).getTime();
}

async function bacaNotifikasiUI(page: Page): Promise<ItemNotifikasiUI[]> {
  const mentah = await page.evaluate(() => {
    const rxWaktu = /^\d{1,2}\s+[A-Za-z]+\s+\d{4}(?:,\s*\d{1,2}[.:]\d{2})?$/;
    const area = document.querySelector('main') || document.body;
    const vw = document.documentElement.clientWidth;
    const hasil: {
      pesan: string;
      waktu: string;
      rect: { x: number; y: number; width: number; height: number };
      fontSizePx: number;
      terpotongHorizontal: boolean;
      terlihat: boolean;
    }[] = [];
    const sudah = new Set<HTMLElement>();

    // Cari elemen daun/teks yang memuat format timestamp notifikasi, lalu naik ke kartu pembungkusnya
    const kandidat = Array.from(area.querySelectorAll<HTMLElement>('p, span, div, time, small'));
    for (const node of kandidat) {
      if (node.children.length > 0) continue;
      const waktu = (node.innerText || '').replace(/\s+/g, ' ').trim();
      if (!rxWaktu.test(waktu)) continue;

      let kartu: HTMLElement = node;
      while (kartu.parentElement && kartu.parentElement !== area) {
        const induk = kartu.parentElement;
        const jumlahWaktu = Array.from(induk.querySelectorAll<HTMLElement>('p, span, div, time, small')).filter(
          (el) => el.children.length === 0 && rxWaktu.test((el.innerText || '').replace(/\s+/g, ' ').trim()),
        ).length;
        if (jumlahWaktu !== 1) break;
        kartu = induk;
      }

      if (sudah.has(kartu)) continue;
      sudah.add(kartu);

      const baris = (kartu.innerText || '')
        .split('\n')
        .map((s) => s.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      const pesan = baris.find((b) => !rxWaktu.test(b)) ?? '';
      if (!pesan) continue;

      const r = kartu.getBoundingClientRect();
      const st = window.getComputedStyle(kartu);
      const fontSizePx = parseFloat(st.fontSize || '14');
      const terlihat =
        st.display !== 'none' &&
        st.visibility !== 'hidden' &&
        parseFloat(st.opacity || '1') > 0.1 &&
        r.width > 0 &&
        r.height > 0;

      hasil.push({
        pesan,
        waktu,
        rect: {
          x: Math.round(r.x),
          y: Math.round(r.y),
          width: Math.round(r.width),
          height: Math.round(r.height),
        },
        fontSizePx,
        terpotongHorizontal: r.left < -2 || r.right > vw + 2,
        terlihat,
      });
    }

    return hasil;
  });

  return mentah.map((m) => ({
    ...m,
    timestampMs: parseWaktuIndonesia(m.waktu),
  }));
}

// ===================== TES =====================
test.describe('Notifikasi (UI)', () => {
  test.describe.configure({ timeout: 180_000 });

  test('TC-MHS-NOT-UI-01 Memeriksa tampilan halaman Notifikasi', async ({ page }) => {
    console.log('\n🎨 [TC-MHS-NOT-UI-01] Memeriksa tampilan halaman Notifikasi');

    // 1) Buka Notifikasi
    langkah('1. Buka Notifikasi (dari Dashboard -> Notifikasi)');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(URL_DASHBOARD);
    await tungguIsiStabil(page);

    const linkNotifikasi = page.getByRole('link', { name: 'Notifikasi', exact: true }).first();
    await expect(linkNotifikasi, '❌ Menu "Notifikasi" tidak ditemukan di sidebar').toBeVisible();
    await linkNotifikasi.click();
    await tungguIsiStabil(page);

    await expect(page, '❌ Halaman Notifikasi tidak terbuka di /notifications').toHaveURL(
      /\/notifications/,
    );
    await expect(page.getByText(PESAN_GALAT), '❌ Halaman Notifikasi menampilkan pesan galat').toHaveCount(0);

    // 2) Periksa teks, urutan, dan keterbacaan notifikasi
    langkah('2. Periksa header, teks, urutan, dan keterbacaan notifikasi');

    await expect(
      page.getByRole('heading', { name: /notifikasi/i }).first(),
      '❌ Judul "Notifikasi" tidak tampil',
    ).toBeVisible();
    await expect
      .soft(
        page.getByText(/riwayat notifikasi terbaru/i).first(),
        '❌ Subjudul "Riwayat notifikasi terbaru Anda." tidak tampil jelas',
      )
      .toBeVisible();

    const cekLayout = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      bodyText: (document.body as HTMLElement).innerText || '',
    }));
    expect
      .soft(
        cekLayout.scrollWidth,
        `❌ Terjadi horizontal overflow (${cekLayout.scrollWidth}px > ${cekLayout.clientWidth}px)`,
      )
      .toBeLessThanOrEqual(cekLayout.clientWidth + 2);
    expect
      .soft(cekLayout.bodyText, '❌ Ditemukan teks rusak (undefined/NaN/null) di halaman Notifikasi')
      .not.toMatch(TEKS_RUSAK);

    const daftar = await bacaNotifikasiUI(page);
    console.log(`   📄 Jumlah kartu notifikasi tampil: ${daftar.length}`);

    if (daftar.length === 0) {
      expect(
        cekLayout.bodyText,
        '❌ Tidak ada notifikasi, tetapi halaman tidak menampilkan pesan kosong yang jelas',
      ).toMatch(PESAN_KOSONG);
      console.log('   ℹ️  Halaman kosong dengan pesan informasi yang jelas');
      return;
    }

    // Periksa teks & keterbacaan tiap kartu notifikasi
    for (const [idx, item] of daftar.entries()) {
      expect.soft(item.terlihat, `❌ Kartu notifikasi #${idx + 1} tidak terlihat`).toBe(true);
      expect
        .soft(item.terpotongHorizontal, `❌ Kartu notifikasi #${idx + 1} terpotong ke luar layar`)
        .toBe(false);
      expect
        .soft(item.fontSizePx, `❌ Ukuran font notifikasi #${idx + 1} terlalu kecil (${item.fontSizePx}px)`)
        .toBeGreaterThanOrEqual(11);
      expect
        .soft(item.pesan.length, `❌ Teks notifikasi #${idx + 1} kosong`)
        .toBeGreaterThan(5);
      expect
        .soft(item.pesan, `❌ Teks notifikasi #${idx + 1} mengandung teks rusak`)
        .not.toMatch(TEKS_RUSAK);
      expect
        .soft(item.waktu, `❌ Waktu notifikasi #${idx + 1} tidak tampil`)
        .not.toBe('');
    }

    // Periksa kerapian susunan vertikal (tidak bertumpuk, rata kiri, berurutan dari atas ke bawah)
    const xAwal = daftar[0].rect.x;
    for (let i = 0; i < daftar.length; i++) {
      expect
        .soft(
          Math.abs(daftar[i].rect.x - xAwal),
          `❌ Posisi horizontal kartu #${i + 1} tidak sejajar (${daftar[i].rect.x}px vs ${xAwal}px)`,
        )
        .toBeLessThanOrEqual(8);

      if (i < daftar.length - 1) {
        const bawahIni = daftar[i].rect.y + daftar[i].rect.height;
        const atasBerikut = daftar[i + 1].rect.y;
        expect
          .soft(
            bawahIni,
            `❌ Kartu notifikasi #${i + 1} dan #${i + 2} saling bertumpuk/tidak berurutan ke bawah`,
          )
          .toBeLessThanOrEqual(atasBerikut + 4);

        const a = daftar[i].timestampMs;
        const b = daftar[i + 1].timestampMs;
        if (a !== null && b !== null) {
          expect
            .soft(
              a,
              `❌ Urutan notifikasi tidak dari yang terbaru: "${daftar[i].waktu}" sebelum "${daftar[i + 1].waktu}"`,
            )
            .toBeGreaterThanOrEqual(b);
        }
      }
    }

    daftar.slice(0, 6).forEach((item, i) => {
      console.log(
        `   ${i + 1}. ${item.pesan} | ${item.waktu} (${item.rect.width}x${item.rect.height})`,
      );
    });

    // Cek responsivitas di viewport mobile
    await page.setViewportSize({ width: 390, height: 844 });
    await tungguIsiStabil(page);
    const mobileOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect
      .soft(
        mobileOverflow.scrollWidth,
        `❌ Overflow horizontal di mobile (${mobileOverflow.scrollWidth}px > ${mobileOverflow.clientWidth}px)`,
      )
      .toBeLessThanOrEqual(mobileOverflow.clientWidth + 2);

    console.log('✅🎉 [TC-MHS-NOT-UI-01] daftar notifikasi tersusun rapi dan mudah dibaca');
  });
});