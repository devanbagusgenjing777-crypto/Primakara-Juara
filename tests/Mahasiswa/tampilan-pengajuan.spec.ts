// =====================================================================
// Lomba — Pengajuan | tipe: UI | Memeriksa tampilan halaman Pengajuan (role MAHASISWA)
// Ekspektasi: informasi dan tombol tampil dengan jelas serta tidak bertumpuk atau terpotong.
//
// 4 pemeriksaan dalam satu file:
//   TC-MHS-UI-PGL-01 Tampilan kartu (desktop): komponen utama tampil, tidak bertumpuk, tidak terpotong
//   TC-MHS-UI-PGL-02 Tampilan tabel (desktop): kolom tampil, tidak bertumpuk, tidak terpotong
//   TC-MHS-UI-PGL-03 Layar tablet (768px)
//   TC-MHS-UI-PGL-04 Layar ponsel (390px)
// Jalankan: npx playwright test tests/mahasiswa/tampilan-pengajuan.spec.ts --project=mahasiswa --reporter=list
// Hanya MEMBACA halaman (tidak menyimpan/menghapus apa pun). Screenshot penuh dilampirkan di laporan.
// =====================================================================
import { test, expect, type Page, type TestInfo } from '@playwright/test';

// ===================== DATA (ubah di sini bila label berbeda) =====================
const URL_PENGAJUAN = '/lomba';
// dropdown bisa berupa <select> bawaan atau tombol/komponen kustom
const filter = (p: Page, teks: RegExp) =>
  p.locator('select').filter({ has: p.locator('option', { hasText: teks }) }).or(p.getByRole('combobox', { name: teks })).or(p.getByRole('button', { name: teks })).or(p.getByText(teks));
const KOMPONEN: { nama: string; cari: (p: Page) => ReturnType<Page['locator']> }[] = [
  { nama: 'Judul "Pengajuan"', cari: (p) => p.getByRole('heading', { name: /^Pengajuan$/ }) },
  { nama: 'Keterangan "Pantau status pengajuan lomba Anda"', cari: (p) => p.getByText(/Pantau status pengajuan lomba Anda/i) },
  { nama: 'Tombol "Ajukan Lomba Baru"', cari: (p) => p.getByRole('link', { name: /Ajukan Lomba Baru/i }).or(p.getByRole('button', { name: /Ajukan Lomba Baru/i })) },
  { nama: 'Kolom cari nama lomba atau penyelenggara', cari: (p) => p.getByPlaceholder(/Cari nama lomba atau penyelenggara/i) },
  { nama: 'Filter "Semua Kategori"', cari: (p) => filter(p, /^Semua Kategori$/) },
  { nama: 'Filter "Semua Tingkat"', cari: (p) => filter(p, /^Semua Tingkat$/) },
  { nama: 'Filter "Semua Status"', cari: (p) => filter(p, /^Semua Status$/) },
];
const KOLOM_TABEL = ['Nama Lomba', 'Tanggal Pelaksanaan', 'Penyelenggara', 'Kategori', 'Tingkat', 'Status', 'Aksi'];
const FONT_MINIMAL = 11; // px
const PESAN_GALAT = /terjadi kesalahan|server error|something went wrong|404|tidak ditemukan halaman|not found/i;

// ===================== PEMBACA =====================
async function tunggu(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  let sebelum = '';
  for (let i = 0; i < 8; i++) {
    const kini = await page.evaluate(() => (document.body as HTMLElement).innerText || '');
    if (kini && kini === sebelum) return;
    sebelum = kini;
    await page.waitForTimeout(400);
  }
}

async function bukaPengajuan(page: Page) {
  await page.goto(URL_PENGAJUAN);
  await tunggu(page);
  await expect(page.getByText(PESAN_GALAT), '❌ Halaman Pengajuan menampilkan pesan galat').toHaveCount(0);
}

// Dua tombol ikon (tanpa teks) di baris pencarian = pengganti tampilan kartu/tabel. Diberi tanda agar mudah diklik.
async function tandaiTombolTampilan(page: Page): Promise<number> {
  return page.evaluate(() => {
    const cari = document.querySelector<HTMLElement>('input[placeholder*="Cari" i]');
    if (!cari) return 0;
    const baris = cari.getBoundingClientRect();
    const ikon = Array.from(document.querySelectorAll<HTMLElement>('button'))
      .filter((b) => {
        const r = b.getBoundingClientRect();
        return r.width > 0 && !(b.innerText || '').trim() && b.querySelector('svg') && r.top >= baris.top - 40 && r.bottom <= baris.bottom + 40 && r.left > baris.left;
      })
      .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    const pasangan = ikon.slice(-2);
    pasangan.forEach((b, i) => b.setAttribute('data-uji-tampilan', i === 0 ? 'kartu' : 'tabel'));
    return pasangan.length;
  });
}

// ===================== PEMERIKSAAN LAYOUT =====================
type Temuan = { terpotong: string[]; bertumpuk: string[]; keluarLayar: string[]; kecil: string[]; scrollSamping: boolean; sw: number; cw: number };

async function ukurLayout(page: Page, fontMin: number): Promise<Temuan> {
  return page.evaluate((fontMinimal) => {
    const label = (e: Element) => `${e.tagName.toLowerCase()} "${((e as HTMLElement).innerText || (e as HTMLInputElement).placeholder || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 40)}"`;
    const tampak = (e: HTMLElement) => {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    const semua = Array.from(document.querySelectorAll<HTMLElement>('body *')).filter(tampak);
    const teksLangsung = (e: HTMLElement) => Array.from(e.childNodes).some((n) => n.nodeType === 3 && (n.textContent || '').trim().length > 0);
    const daun = semua.filter((e) => teksLangsung(e)); // elemen yang memuat teks sendiri
    const kontrol = semua.filter((e) => e.matches('button, input, select, textarea, a[href]') && ((e.innerText || '').trim() || e.matches('input, select, textarea') || e.querySelector('svg')));

    const dalamGulir = (e: HTMLElement) => { // di dalam wadah yang memang boleh digeser (tabel lebar)
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
        const o = getComputedStyle(p).overflowX;
        if ((o === 'auto' || o === 'scroll') && p.scrollWidth > p.clientWidth + 1) return true;
      }
      return false;
    };

    // 1) terpotong: teks keluar dari wadah ber-overflow hidden, atau dipotong (ellipsis / clamp)
    const terpotong: string[] = [];
    for (const e of daun) {
      const r = e.getBoundingClientRect();
      const cs = getComputedStyle(e);
      const dipotongSendiri = (cs.overflow !== 'visible' || cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none' && cs.webkitLineClamp !== '') && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1);
      if (dipotongSendiri) { terpotong.push(`${label(e)} (teks dipotong)`); continue; }
      for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
        const pc = getComputedStyle(p);
        if (pc.overflowX === 'visible' && pc.overflowY === 'visible') continue;
        if (pc.overflowX === 'auto' || pc.overflowX === 'scroll') break; // bisa digeser, bukan terpotong
        const pr = p.getBoundingClientRect();
        if (r.right > pr.right + 1 || r.left < pr.left - 1 || r.bottom > pr.bottom + 1 || r.top < pr.top - 1) { terpotong.push(`${label(e)} keluar dari ${p.tagName.toLowerCase()}`); break; }
      }
    }

    // 2) bertumpuk: teks/kontrol saling menimpa (bukan induk-anak)
    const kotak = [...new Set([...daun, ...kontrol])].map((e) => ({ e, r: e.getBoundingClientRect() }));
    const bertumpuk: string[] = [];
    for (let i = 0; i < kotak.length && bertumpuk.length < 12; i++) {
      for (let j = i + 1; j < kotak.length; j++) {
        const a = kotak[i], b = kotak[j];
        if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
        const lebar = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const tinggi = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (lebar > 2 && tinggi > 2) { bertumpuk.push(`${label(a.e)} menimpa ${label(b.e)}`); if (bertumpuk.length >= 12) break; }
      }
    }

    // 3) keluar layar (kanan/kiri), kecuali di dalam wadah yang bisa digeser
    const keluarLayar = daun.concat(kontrol).filter((e) => !dalamGulir(e)).filter((e) => { const r = e.getBoundingClientRect(); return r.right > window.innerWidth + 1 || r.left < -1; }).slice(0, 12).map(label);

    // 4) teks terlalu kecil
    const kecil = daun.filter((e) => parseFloat(getComputedStyle(e).fontSize) < fontMinimal).slice(0, 12).map((e) => `${label(e)} (${getComputedStyle(e).fontSize})`);

    const sw = document.documentElement.scrollWidth, cw = document.documentElement.clientWidth;
    return { terpotong: [...new Set(terpotong)].slice(0, 12), bertumpuk, keluarLayar: [...new Set(keluarLayar)], kecil: [...new Set(kecil)], scrollSamping: sw > cw + 2, sw, cw };
  }, fontMin);
}

async function periksaLayout(page: Page, nama: string, info: TestInfo) {
  const t = await ukurLayout(page, FONT_MINIMAL);
  const baris = (ok: boolean, teks: string, rinci: string[]) => console.log(`   ${ok ? '✅' : '❌'} ${teks}${rinci.length ? `: ${rinci.join('; ')}` : ''}`);
  baris(!t.scrollSamping, `Halaman tidak bisa digeser ke samping (lebar isi ${t.sw}px, layar ${t.cw}px)`, []);
  baris(t.terpotong.length === 0, 'Tidak ada teks/tombol terpotong', t.terpotong);
  baris(t.bertumpuk.length === 0, 'Tidak ada teks/tombol yang bertumpuk', t.bertumpuk);
  baris(t.keluarLayar.length === 0, 'Tidak ada elemen keluar dari layar', t.keluarLayar);
  baris(t.kecil.length === 0, `Ukuran huruf terbaca (≥ ${FONT_MINIMAL}px)`, t.kecil);
  expect.soft(t.scrollSamping, `❌ ${nama}: halaman bisa digeser ke samping (isi ${t.sw}px > layar ${t.cw}px)`).toBe(false);
  expect.soft(t.terpotong, `❌ ${nama}: ada teks/tombol terpotong`).toEqual([]);
  expect.soft(t.bertumpuk, `❌ ${nama}: ada teks/tombol bertumpuk`).toEqual([]);
  expect.soft(t.keluarLayar, `❌ ${nama}: ada elemen keluar dari layar`).toEqual([]);
  expect.soft(t.kecil, `❌ ${nama}: ada teks terlalu kecil`).toEqual([]);
  await info.attach(`tampilan-${nama.replace(/\W+/g, '-').toLowerCase()}`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
}

async function periksaKomponen(page: Page, daftar = KOMPONEN) {
  for (const k of daftar) {
    const el = k.cari(page).first();
    const tampil = await el.isVisible().catch(() => false);
    console.log(`   ${tampil ? '✅' : '❌'} ${k.nama}`);
    await expect.soft(el, `❌ ${k.nama} tidak tampil`).toBeVisible();
    if (tampil) {
      const kotak = await el.boundingBox();
      expect.soft(kotak && kotak.width >= 8 && kotak.height >= 8, `❌ ${k.nama} terlalu kecil / tidak terlihat jelas`).toBeTruthy();
    }
  }
}

// ===================== TES =====================
test.describe('Lomba — Pengajuan › Tampilan (UI)', () => {
  test.describe.configure({ timeout: 120_000 });

  test('TC-MHS-UI-PGL-01 Tampilan kartu: informasi dan tombol jelas, tidak bertumpuk/terpotong', async ({ page }, info) => {
    await bukaPengajuan(page);
    console.log(`\n🖼️ TAMPILAN KARTU — ${page.url()} (${page.viewportSize()?.width}x${page.viewportSize()?.height})`);
    await periksaKomponen(page);
    const tombol = await tandaiTombolTampilan(page);
    console.log(`   ${tombol === 2 ? '✅' : '❌'} Dua tombol pengganti tampilan (kartu & tabel): ${tombol}`);
    expect.soft(tombol, '❌ Tombol pengganti tampilan kartu/tabel tidak ditemukan dua buah').toBe(2);

    const jumlah = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')).filter((a) => /^\/lomba\/\d+(\/|$)/.test(a.pathname)).length);
    console.log(`   Kartu lomba terlihat: ${jumlah}`);
    if (jumlah > 0) {
      const isi = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')).filter((a) => /^\/lomba\/\d+(\/|$)/.test(a.pathname)).slice(0, 12).map((a) => {
        let el: HTMLElement = a;
        while (el.parentElement && el.parentElement !== document.body && !el.parentElement.querySelector('input, select, h1') && new Set(Array.from(el.parentElement.querySelectorAll<HTMLAnchorElement>('a[href]')).map((x) => x.pathname).filter((h) => /^\/lomba\/\d+(\/|$)/.test(h))).size === 1) el = el.parentElement;
        return (el.innerText || '').split('\n').map((s) => s.trim()).filter(Boolean);
      }));
      isi.forEach((b, i) => {
        expect.soft(b.length, `❌ Kartu ${i + 1} hampir kosong (${b.join(' | ')})`).toBeGreaterThanOrEqual(3); // status, nama, tanggal • penyelenggara
      });
    }
    await periksaLayout(page, 'Pengajuan-kartu', info);
  });

  test('TC-MHS-UI-PGL-02 Tampilan tabel: kolom jelas, tidak bertumpuk/terpotong', async ({ page }, info) => {
    await bukaPengajuan(page);
    console.log(`\n🖼️ TAMPILAN TABEL — ${page.url()} (${page.viewportSize()?.width}x${page.viewportSize()?.height})`);
    const tombol = await tandaiTombolTampilan(page);
    test.skip(tombol < 2, 'Tombol pengganti tampilan tabel tidak ditemukan');
    await page.locator('[data-uji-tampilan="tabel"]').click();
    await tunggu(page);
    const header = (await page.locator('th, [role="columnheader"]').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
    console.log(`   Kolom tabel: ${header.join(' | ') || '(tidak terbaca)'}`);
    for (const k of KOLOM_TABEL) {
      const ada = header.some((h) => h.toLowerCase() === k.toLowerCase());
      console.log(`   ${ada ? '✅' : '❌'} Kolom "${k}"`);
      expect.soft(ada, `❌ Kolom "${k}" tidak tampil di tabel (kolom yang ada: ${header.join(', ')})`).toBe(true);
    }
    const baris = await page.locator('tbody tr, [role="row"]').count();
    console.log(`   Baris data: ${baris}`);
    await periksaKomponen(page, KOMPONEN.slice(0, 4));
    await periksaLayout(page, 'Pengajuan-tabel', info);
  });

  test.describe('layar tablet', () => {
    test.use({ viewport: { width: 768, height: 1024 } });
    test('TC-MHS-UI-PGL-03 Tampilan tablet (768px): tidak bertumpuk/terpotong', async ({ page }, info) => {
      await bukaPengajuan(page);
      console.log(`\n🖼️ TAMPILAN TABLET — ${page.url()} (768x1024)`);
      await periksaKomponen(page, KOMPONEN.slice(0, 3));
      await periksaLayout(page, 'Pengajuan-tablet', info);
    });
  });

  test.describe('layar ponsel', () => {
    test.use({ viewport: { width: 390, height: 844 } });
    test('TC-MHS-UI-PGL-04 Tampilan ponsel (390px): tidak bertumpuk/terpotong', async ({ page }, info) => {
      await bukaPengajuan(page);
      console.log(`\n🖼️ TAMPILAN PONSEL — ${page.url()} (390x844)`);
      await periksaKomponen(page, KOMPONEN.slice(0, 3));
      await periksaLayout(page, 'Pengajuan-ponsel', info);
    });
  });
});