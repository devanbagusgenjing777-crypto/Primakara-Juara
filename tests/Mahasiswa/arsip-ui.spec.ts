// =====================================================================
// Lomba — Arsip | tipe: UI (role MAHASISWA)
// Memeriksa tampilan halaman Arsip
// Langkah   : 1. Buka Arsip.
//             2. Periksa daftar lomba dan status penyelesaiannya.
// Ekspektasi: Data arsip tampil dengan jelas dan status lomba dapat dikenali.
// Jalankan  : npx playwright test tests/mahasiswa/arsip-ui.spec.ts --project=mahasiswa --reporter=list
// Hanya MEMBACA data dan memeriksa tampilan/tata letak UI.
// =====================================================================
import { test, expect, type Page } from '@playwright/test';

// ===================== DATA (ubah di sini bila label berbeda) =====================
const URL_DASHBOARD = '/dashboard';
const STATUS_ARSIP = ['Selesai', 'Ditolak', 'Tidak Lolos Final'];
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
      STATUS_ARSIP.some((s) => kunci(b) === kunci(s)),
    );
    const status = barisStatus
      ? STATUS_ARSIP.find((s) => kunci(barisStatus).startsWith(kunci(s))) ?? ''
      : '';
    const sisa = m.baris.filter((b) => b !== barisStatus);
    const infoTambahan = sisa.slice(1).join(' | ');
    return {
      href: m.href,
      nama: sisa[0] ?? '',
      status,
      infoTambahan,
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
test.describe('Lomba — Arsip (UI)', () => {
  test.describe.configure({ timeout: 180_000 });

  test('TC-MHS-ARS-UI-01 Memeriksa tampilan halaman Arsip', async ({ page }) => {
    console.log('\n🎨 [TC-MHS-ARS-UI-01] Memeriksa tampilan halaman Arsip');

    // 1) Buka Arsip
    langkah('1. Buka Arsip (dari Dashboard -> menu Lomba -> Arsip)');
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(URL_DASHBOARD);
    await tungguIsiStabil(page);

    const linkArsip = page.getByRole('link', { name: 'Arsip', exact: true });
    if (!(await linkArsip.first().isVisible().catch(() => false))) {
      await page
        .getByRole('link', { name: /^Lomba$/ })
        .or(page.getByRole('button', { name: /^Lomba$/ }))
        .first()
        .click()
        .catch(() => {});
      await page.waitForTimeout(400);
    }

    await expect(linkArsip.first(), '❌ Submenu "Arsip" tidak ditemukan').toBeVisible();
    await linkArsip.first().click();
    await tungguIsiStabil(page);

    await expect(page, '❌ Halaman Arsip tidak terbuka di /lomba/arsip').toHaveURL(/\/lomba\/arsip/);
    await expect(page.getByText(PESAN_GALAT), '❌ Halaman Arsip menampilkan pesan galat').toHaveCount(0);

    // 2) Periksa daftar lomba dan status penyelesaiannya
    langkah('2. Periksa header, toolbar, daftar lomba, dan status penyelesaiannya');

    await expect(page.getByRole('heading', { name: /arsip/i }).first(), '❌ Judul "Arsip" tidak tampil').toBeVisible();
    await expect
      .soft(
        page.getByText(/selesai dan terkunci dari perubahan/i).first(),
        '❌ Subjudul informasi Arsip tidak tampil jelas',
      )
      .toBeVisible();

    // Kontrol pencarian & filter sesuai tampilan UI Arsip (<select> / combobox)
    await expect
      .soft(
        page.getByPlaceholder(/cari nama lomba atau penyelenggara/i).first(),
        '❌ Kolom pencarian lomba tidak tampil',
      )
      .toBeVisible();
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

    // Pastikan tidak ada overflow horizontal maupun teks rusak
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
      .soft(cekLayout.bodyText, '❌ Ditemukan teks rusak (undefined/NaN/null) di halaman Arsip')
      .not.toMatch(TEKS_RUSAK);

    // Periksa kartu daftar lomba & status penyelesaiannya
    const kartu = await bacaKartuUI(page);
    console.log(`   📄 Kartu arsip tampil di halaman 1: ${kartu.length}`);

    if (kartu.length === 0) {
      expect(
        cekLayout.bodyText,
        '❌ Daftar arsip kosong, tetapi tidak ada pesan informasi kosong yang jelas',
      ).toMatch(PESAN_KOSONG);
      console.log('   ℹ️  Daftar arsip kosong dengan pesan informasi yang jelas');
      return;
    }

    const bentrok = adaTumpangTindih(kartu);
    expect.soft(bentrok, `❌ Ada kartu arsip yang saling bertumpuk: ${bentrok.join(', ')}`).toEqual([]);

    for (const [idx, k] of kartu.entries()) {
      expect.soft(k.terlihat, `❌ Kartu #${idx + 1} (${k.href}) tidak terlihat dengan jelas`).toBe(true);
      expect
        .soft(k.terpotongHorizontal, `❌ Kartu #${idx + 1} (${k.href}) terpotong di luar layar`)
        .toBe(false);
      expect
        .soft(k.fontSizePx, `❌ Ukuran font kartu "${k.nama}" terlalu kecil (${k.fontSizePx}px)`)
        .toBeGreaterThanOrEqual(11);
      expect.soft(k.nama.length, `❌ Kartu #${idx + 1} (${k.href}) tidak menampilkan nama lomba`).toBeGreaterThan(0);
      expect
        .soft(k.status, `❌ Kartu "${k.nama}" (${k.href}) tidak menampilkan badge status penyelesaian`)
        .not.toBe('');
      expect
        .soft(
          k.infoTambahan.length,
          `❌ Kartu "${k.nama}" (${k.href}) tidak menampilkan tanggal/penyelenggara`,
        )
        .toBeGreaterThan(0);
    }

    kartu.slice(0, 6).forEach((k, i) => {
      console.log(
        `   ${i + 1}. [${k.status || '-'}] ${k.nama} | ${k.infoTambahan || '-'} (${k.rect.width}x${k.rect.height})`,
      );
    });

    // Cek responsivitas tampilan di viewport mobile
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

    console.log('✅🎉 [TC-MHS-ARS-UI-01] data arsip tampil jelas dan status lomba dapat dikenali');
  });
});