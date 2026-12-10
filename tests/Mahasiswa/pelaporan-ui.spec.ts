// =====================================================================
// Lomba — Pelaporan | tipe: UI (role MAHASISWA)
// Memeriksa tampilan halaman Pelaporan
// Langkah   : 1. Buka Pelaporan.
//             2. Periksa daftar lomba, status, dan informasi pelaporan.
// Ekspektasi: Informasi pelaporan tampil dengan jelas dan mudah dibaca.
// Jalankan  : npx playwright test tests/mahasiswa/pelaporan-ui.spec.ts --project=mahasiswa --reporter=list
// Hanya MEMBACA data dan memeriksa tampilan/tata letak UI.
// =====================================================================
import { test, expect, type Page } from '@playwright/test';

// ===================== DATA (ubah di sini bila label berbeda) =====================
const URL_DASHBOARD = '/dashboard';
const URL_PELAPORAN = '/lomba/pelaporan';
const STATUS_DIKENAL = [
  'Menunggu Laporan Hasil',
  'Menunggu Finalisasi',
  'Selesai',
  'Tidak Lolos Final',
];
const POLA_LOMBA = '^/lomba/\\d+(/|$)';
const PESAN_KOSONG = /belum ada|tidak ada/i;
const PESAN_GALAT = /terjadi kesalahan|server error|something went wrong|404|tidak ditemukan halaman|not found/i;
const TEKS_RUSAK = /\b(undefined|NaN|null|\[object Object\])\b/;

const langkah = (m: string) => console.log(`   ➡️  ${m}`);

// ===================== PEMBACA & PEMERIKSA UI =====================
const kunci = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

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

type KartuUI = {
  href: string;
  nama: string;
  status: string;
  infoTambahan: string;
  baris: string[];
  rect: { x: number; y: number; width: number; height: number };
  fontSizePx: number;
  terpotongHorizontal: boolean;
  terlihat: boolean;
};

async function bacaKartuUI(page: Page): Promise<KartuUI[]> {
  const mentah = await page.evaluate((src) => {
    const rx = new RegExp(src);
    const idDari = (h: string) => (h.match(/^\/lomba\/(\d+)/) || [])[1] || '';
    const vw = document.documentElement.clientWidth;
    const hasil: {
      href: string;
      baris: string[];
      rect: { x: number; y: number; width: number; height: number };
      fontSizePx: number;
      terpotongHorizontal: boolean;
      terlihat: boolean;
    }[] = [];
    const sudah = new Set<string>();

    for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
      const href = a.pathname;
      if (!rx.test(href) || sudah.has(href)) continue;
      sudah.add(href);

      let el: HTMLElement = a;
      while (el.parentElement && el.parentElement !== document.body) {
        const induk = el.parentElement;
        if (induk.querySelector('input, select, h1')) break;
        const ids = new Set(
          Array.from(induk.querySelectorAll<HTMLAnchorElement>('a[href]'))
            .map((x) => x.pathname)
            .filter((h) => rx.test(h))
            .map(idDari),
        );
        if (ids.size !== 1) break;
        el = induk;
      }

      const r = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      const fontSizePx = parseFloat(style.fontSize || '14');
      const terlihat =
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        parseFloat(style.opacity || '1') > 0.1 &&
        r.width > 0 &&
        r.height > 0;

      hasil.push({
        href,
        baris: (el.innerText || '')
          .split('\n')
          .map((s) => s.replace(/\s+/g, ' ').trim())
          .filter(Boolean),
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
  }, POLA_LOMBA);

  return mentah.map((m) => {
    const barisStatus = m.baris.find((b) =>
      STATUS_DIKENAL.some(
        (s) =>
          kunci(b) === kunci(s) ||
          new RegExp(`^${s}\\s+langkah\\s*\\d+\\s*/\\s*\\d+$`, 'i').test(b),
      ),
    );
    const status = barisStatus
      ? STATUS_DIKENAL.find((s) => kunci(barisStatus).startsWith(kunci(s))) ?? ''
      : '';
    const sisa = m.baris.filter((b) => b !== barisStatus);
    const infoTambahan = sisa.slice(1).join(' | ');
    return {
      href: m.href,
      nama: sisa[0] ?? '',
      status,
      infoTambahan,
      baris: m.baris,
      rect: m.rect,
      fontSizePx: m.fontSizePx,
      terpotongHorizontal: m.terpotongHorizontal,
      terlihat: m.terlihat,
    };
  });
}

function adaTumpangTindih(kartu: KartuUI[]): string[] {
  const bentrok: string[] = [];
  for (let i = 0; i < kartu.length; i++) {
    for (let j = i + 1; j < kartu.length; j++) {
      const a = kartu[i].rect;
      const b = kartu[j].rect;
      const overlapX = a.x < b.x + b.width - 4 && a.x + a.width - 4 > b.x;
      const overlapY = a.y < b.y + b.height - 4 && a.y + a.height - 4 > b.y;
      if (overlapX && overlapY) {
        bentrok.push(`${kartu[i].href} <-> ${kartu[j].href}`);
      }
    }
  }
  return bentrok;
}

// ===================== TES =====================
test.describe('Lomba — Pelaporan (UI)', () => {
  test.describe.configure({ timeout: 180_000 });

  test('TC-MHS-PLP-UI-01 Memeriksa tampilan halaman Pelaporan', async ({ page }) => {
    console.log('\n🎨 [TC-MHS-PLP-UI-01] Memeriksa tampilan halaman Pelaporan');

    // 1) Buka Pelaporan
    langkah('1. Buka Pelaporan (dari Dashboard -> menu Lomba -> Pelaporan)');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(URL_DASHBOARD);
    await tungguIsiStabil(page);

    const linkPelaporan = page.getByRole('link', { name: 'Pelaporan', exact: true });
    if (!(await linkPelaporan.first().isVisible().catch(() => false))) {
      await page
        .getByRole('link', { name: /^Lomba$/ })
        .or(page.getByRole('button', { name: /^Lomba$/ }))
        .first()
        .click()
        .catch(() => {});
      await page.waitForTimeout(400);
    }

    await expect(linkPelaporan.first(), '❌ Submenu "Pelaporan" tidak ditemukan').toBeVisible();
    await linkPelaporan.first().click();
    await tungguIsiStabil(page);

    await expect(page, '❌ Halaman Pelaporan tidak terbuka di /lomba/pelaporan').toHaveURL(
      /\/lomba\/pelaporan/,
    );
    await expect(page.getByText(PESAN_GALAT), '❌ Halaman menampilkan pesan galat').toHaveCount(0);

    // 2) Periksa header, toolbar filter, daftar lomba, status, dan informasi pelaporan
    langkah('2. Periksa header, toolbar, daftar lomba, status, dan informasi pelaporan');

    // Header & deskripsi pelaporan
    const heading = page.getByRole('heading', { name: /pelaporan/i }).first();
    await expect(heading, '❌ Judul halaman "Pelaporan" tidak tampil').toBeVisible();
    await expect
      .soft(
        page.getByText(/sedang atau telah melalui proses pelaporan/i).first(),
        '❌ Subjudul informasi pelaporan tidak tampil jelas',
      )
      .toBeVisible();

    // Kontrol pencarian & filter sesuai tampilan UI Pelaporan (<select> / combobox)
    const inputCari = page.getByPlaceholder(/cari nama lomba atau penyelenggara/i).first();
    await expect.soft(inputCari, '❌ Kolom pencarian lomba tidak tampil').toBeVisible();
    await expect
      .soft(
        page.getByRole('combobox').filter({ hasText: /semua kategori/i }).first(),
        '❌ Filter "Semua Kategori" tidak tampil',
      )
      .toBeVisible();
    await expect
      .soft(
        page.getByRole('combobox').filter({ hasText: /semua tingkat/i }).first(),
        '❌ Filter "Semua Tingkat" tidak tampil',
      )
      .toBeVisible();
    await expect
      .soft(
        page.getByRole('combobox').filter({ hasText: /semua status/i }).first(),
        '❌ Filter "Semua Status" tidak tampil',
      )
      .toBeVisible();

    // Pastikan tidak ada overflow horizontal maupun teks rusak di halaman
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
      .soft(cekLayout.bodyText, '❌ Ditemukan teks rusak (undefined/NaN/null) di halaman Pelaporan')
      .not.toMatch(TEKS_RUSAK);

    // Periksa kartu daftar lomba, status, dan informasi pelaporan
    const kartu = await bacaKartuUI(page);
    console.log(`   📄 Kartu tampil di halaman 1: ${kartu.length}`);

    if (kartu.length === 0) {
      expect(
        cekLayout.bodyText,
        '❌ Daftar lomba kosong, tetapi tidak ada pesan informasi kosong yang jelas',
      ).toMatch(PESAN_KOSONG);
      console.log('   ℹ️  Daftar kosong dengan pesan informasi yang jelas');
      return;
    }

    // Tidak ada kartu yang saling bertumpuk
    const bentrok = adaTumpangTindih(kartu);
    expect.soft(bentrok, `❌ Ada kartu lomba yang saling bertumpuk: ${bentrok.join(', ')}`).toEqual([]);

    for (const [idx, k] of kartu.entries()) {
      expect.soft(k.terlihat, `❌ Kartu #${idx + 1} (${k.href}) tidak terlihat dengan jelas`).toBe(true);
      expect
        .soft(k.terpotongHorizontal, `❌ Kartu #${idx + 1} (${k.href}) terpotong di luar layar`)
        .toBe(false);
      expect
        .soft(k.fontSizePx, `❌ Ukuran font kartu "${k.nama}" terlalu kecil (${k.fontSizePx}px)`)
        .toBeGreaterThanOrEqual(11);
      expect.soft(k.nama.length, `❌ Kartu #${idx + 1} (${k.href}) tidak menampilkan nama lomba`).toBeGreaterThan(0);
      expect.soft(k.status, `❌ Kartu "${k.nama}" (${k.href}) tidak menampilkan badge status`).not.toBe('');
      expect
        .soft(
          k.infoTambahan.length,
          `❌ Kartu "${k.nama}" (${k.href}) tidak menampilkan informasi tanggal/penyelenggara`,
        )
        .toBeGreaterThan(0);
    }

    kartu.slice(0, 6).forEach((k, i) => {
      console.log(
        `   ${i + 1}. [${k.status || '-'}] ${k.nama} | ${k.infoTambahan || '-'} (${k.rect.width}x${k.rect.height})`,
      );
    });

    // Cek responsivitas tampilan di viewport mobile (tidak pecah / overflow)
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

    console.log('✅🎉 [TC-MHS-PLP-UI-01] tampilan halaman Pelaporan jelas dan mudah dibaca');
  });
});