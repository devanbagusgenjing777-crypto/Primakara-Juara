// =====================================================================
// Dashboard Dosen Pembina | tipe: Fungsional (DOSEN PEMBINA + DITMAWA)
// Memastikan jumlah juara yang diraih mahasiswa bimbingan ditampilkan dengan benar
// Langkah   : 1. Buka Dashboard Dosen Pembina.
//             2. Periksa informasi Juara Diraih & nama dosen pembina.
//             3. Login sebagai Ditmawa (auth ditmawa), buka Pengajuan Lomba,
//                periksa detail kartu lomba mahasiswa bimbingan dosen tsb,
//                lalu bandingkan jumlah juaranya dengan Dashboard.
// Ekspektasi: Informasi jumlah juara sesuai dengan data mahasiswa
//             bimbingan di sistem.
// Jalankan  : npx playwright test tests/dosen/dashboard-juara-dosen.spec.ts --project=dosen --reporter=list
// Hanya MEMBACA data (tidak mengubah data apa pun).
// =====================================================================
import fs from 'node:fs';
import { test, expect, type Page } from '@playwright/test';

// ===================== DATA (ubah di sini bila path/label berbeda) =====================
const URL_DASHBOARD = '/dashboard';
const KANDIDAT_AUTH_DITMAWA = [
  process.env.AUTH_DITMAWA,
  'playwright/.auth/ditmawa.json',
  'playwright/.auth/kemahasiswaan.json',
  '.auth/ditmawa.json',
].filter(Boolean) as string[];

const POLA_LOMBA = '/lomba/\\d+(/|$)';
const PESAN_GALAT = /terjadi kesalahan|server error|something went wrong|404|tidak ditemukan halaman|not found/i;
const POLA_JUARA =
  /\b(juara(\s+(?:\d+|i{1,3}|iv|v|umum|favorit|harapan))?|harapan(\s+(?:\d+|i{1,3}))?|peringkat\s+(?:\d+|i{1,3})|medali\s+(?:emas|perak|perunggu)|gold|silver|bronze|best\s+\w+|winner|1st|2nd|3rd)\b/i;

const langkah = (m: string) => console.log(`   ➡️  ${m}`);

// ===================== PEMBACA =====================
const normalisasiNama = (s: string) =>
  s
    .split(',')[0]
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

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

const adalahAngka = (s: string) => /^\d[\d.,]*$/.test(s);
const keAngka = (s: string) => Number(s.replace(/[.,]/g, ''));

function bacaKartuAngka(baris: string[], label: string): number | null {
  const i = baris.findIndex((b) => b.toLowerCase() === label.toLowerCase());
  if (i < 0) return null;
  for (let k = i + 1; k <= i + 2 && k < baris.length; k++) {
    if (adalahAngka(baris[k])) return keAngka(baris[k]);
  }
  return null;
}

function cariFileAuthDitmawa(): string | null {
  for (const p of KANDIDAT_AUTH_DITMAWA) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

type KartuLomba = { href: string; teks: string };

async function bacaKartuLombaDiHalaman(page: Page): Promise<KartuLomba[]> {
  return page.evaluate((src) => {
    const rx = new RegExp(src);
    const idDari = (h: string) => (h.match(/\/lomba\/(\d+)/) || [])[1] || '';
    const hasil: { href: string; teks: string }[] = [];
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

      hasil.push({ href, teks: (el.innerText || '').replace(/\s+/g, ' ').trim() });
    }
    return hasil;
  }, POLA_LOMBA);
}

async function ambilTautanSidebar(page: Page): Promise<{ teks: string; href: string }[]> {
  return page.evaluate(() => {
    const area = document.querySelector<HTMLElement>('aside, nav') || document.body;
    const hasil: { teks: string; href: string }[] = [];
    for (const a of Array.from(area.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
      const r = a.getBoundingClientRect();
      const st = window.getComputedStyle(a);
      if (st.display === 'none' || st.visibility === 'hidden' || r.width === 0 || r.height === 0) continue;
      const href = a.pathname;
      const teks = (a.innerText || '').replace(/\s+/g, ' ').trim();
      if (href && href !== '#' && teks) hasil.push({ teks, href });
    }
    return hasil;
  });
}

async function bacaSemuaHalamanUrl(page: Page, urlDasar: string, peta: Map<string, KartuLomba>) {
  for (let p = 1; p <= 60; p++) {
    await page.goto(`${urlDasar}?page=${p}`);
    await tungguIsiStabil(page);
    const ini = await bacaKartuLombaDiHalaman(page);
    const baru = ini.filter((k) => !peta.has(k.href));
    if (baru.length === 0) break;
    baru.forEach((k) => peta.set(k.href, k));
  }
}

async function bukaPengajuanLombaDitmawa(page: Page): Promise<{ urls: string[]; daftar: KartuLomba[] }> {
  await page.goto(URL_DASHBOARD);
  await tungguIsiStabil(page);

  const urlSekarang = page.url();
  if (/\/login/i.test(urlSekarang)) {
    throw new Error(
      `❌ Sesi auth Ditmawa kedaluwarsa atau belum login (redirect ke ${urlSekarang}). Jalankan setup-ditmawa terlebih dahulu.`,
    );
  }

  const tautanSidebar = await ambilTautanSidebar(page);
  console.log(
    `   🧭 Sidebar Ditmawa (${urlSekarang}): ${tautanSidebar.map((t) => `${t.teks} [${t.href}]`).join(', ') || '(kosong)'}`,
  );

  // 1. Cari langsung tautan Pengajuan Lomba / Lomba di sidebar
  const kandidatLink = tautanSidebar.filter(
    (t) =>
      /pengajuan|lomba/i.test(`${t.teks} ${t.href}`) &&
      !/impersonate|panduan|notifikasi|dashboard|jelajah/i.test(t.href),
  );

  const peta = new Map<string, KartuLomba>();
  if (kandidatLink.length > 0) {
    for (const k of kandidatLink) {
      await bacaSemuaHalamanUrl(page, k.href, peta);
    }
    return { urls: kandidatLink.map((k) => k.href), daftar: [...peta.values()] };
  }

  // 2. Jika belum muncul, coba klik tombol/menu induk yang mengandung kata Lomba / Kemahasiswaan
  const tombolInduk = page
    .locator('aside, nav')
    .locator('button, a')
    .filter({ hasText: /lomba|pengajuan|kemahasiswaan/i })
    .first();

  if (await tombolInduk.isVisible().catch(() => false)) {
    await tombolInduk.click();
    await page.waitForTimeout(500);
    await tungguIsiStabil(page);

    const urlBaru = page.url().split('?')[0];
    if (!urlBaru.endsWith('/dashboard')) {
      await bacaSemuaHalamanUrl(page, urlBaru, peta);
      return { urls: [urlBaru], daftar: [...peta.values()] };
    }

    const sesudah = await ambilTautanSidebar(page);
    const baruMuncul = sesudah.filter(
      (x) =>
        !tautanSidebar.some((s) => s.href === x.href) &&
        !/^\/(dashboard|jelajah|notifications|panduan|kemahasiswaan\/impersonate)/i.test(x.href),
    );
    for (const sub of baruMuncul) {
      await bacaSemuaHalamanUrl(page, sub.href, peta);
    }
    return { urls: baruMuncul.map((s) => s.href), daftar: [...peta.values()] };
  }

  throw new Error(
    `❌ Menu Pengajuan Lomba tidak ditemukan di sidebar Ditmawa (${urlSekarang}). Tautan terlihat: ${tautanSidebar.map((t) => t.teks).join(', ')}`,
  );
}

// ===================== TES =====================
test.describe('Dashboard Dosen Pembina', () => {
  test.describe.configure({ timeout: 360_000 });

  test('TC-DP-002 Memastikan jumlah juara yang diraih mahasiswa bimbingan ditampilkan dengan benar', async ({ page, browser }) => {
    console.log('\n🏆 [TC-DP-002] Memastikan jumlah juara mahasiswa bimbingan di Dashboard');

    // 1) Buka Dashboard Dosen Pembina
    langkah('1. Buka Dashboard Dosen Pembina');
    await page.goto(URL_DASHBOARD);
    await expect(page.getByText(/Mahasiswa Bimbingan Aktif/i).first()).toBeVisible({ timeout: 30_000 });
    await tungguIsiStabil(page);
    await expect(page.getByText(PESAN_GALAT), '❌ Halaman Dashboard menampilkan pesan galat').toHaveCount(0);

    // 2) Periksa informasi Juara Diraih & ambil nama dosen pembina yang sedang aktif
    langkah('2. Periksa informasi Juara Diraih pada Dashboard Dosen Pembina');
    const baris = await barisHalaman(page);
    const juaraDashboard = bacaKartuAngka(baris, 'Juara Diraih');

    const bannerImpersonate = baris.find((b) => /anda sedang login sebagai/i.test(b)) ?? '';
    const namaMatch = bannerImpersonate.match(/anda sedang login sebagai\s+(.+?)(?:\.\.|kembali ke akun|$)/i);
    const namaDosenRaw = namaMatch?.[1]?.trim() ?? '';
    const namaDosen = normalisasiNama(namaDosenRaw);

    console.log(`   👤 Dosen Pembina          : ${namaDosenRaw || '(tidak terdeteksi di banner)'}`);
    console.log(`   📊 Juara Diraih (Dashboard): ${juaraDashboard ?? '(tidak ditemukan)'}`);

    expect(juaraDashboard, '❌ Kartu "Juara Diraih" tidak ditemukan atau bukan angka').not.toBeNull();
    expect(juaraDashboard!, '❌ Nilai "Juara Diraih" tidak boleh negatif').toBeGreaterThanOrEqual(0);
    expect(namaDosen, '❌ Nama Dosen Pembina tidak terdeteksi untuk dicocokkan di Ditmawa').not.toBe('');

    // 3) Login sebagai Ditmawa (auth ditmawa) dan cek detail kartu lomba mahasiswa bimbingan dosen
    langkah('3. Login dengan auth Ditmawa, buka Pengajuan Lomba, dan hitung juara mahasiswa bimbingan');
    const pathAuthDitmawa = cariFileAuthDitmawa();
    expect(
      pathAuthDitmawa,
      `❌ File sesi auth Ditmawa tidak ditemukan. Cek salah satu path (${KANDIDAT_AUTH_DITMAWA.join(', ')}) atau set env AUTH_DITMAWA.`,
    ).not.toBeNull();

    const ditmawaCtx = await browser.newContext({ storageState: pathAuthDitmawa! });
    const ditmawaPage = await ditmawaCtx.newPage();

    try {
      const { urls, daftar: semuaLombaDitmawa } = await bukaPengajuanLombaDitmawa(ditmawaPage);
      console.log(`   📌 Halaman Pengajuan Lomba Ditmawa: ${urls.join(', ')}`);
      console.log(`   📄 Total kartu lomba di Ditmawa   : ${semuaLombaDitmawa.length}`);

      const kandidat = semuaLombaDitmawa.filter(
        (k) => !/\b(draft|ditolak|diajukan)\b/i.test(k.teks) || POLA_JUARA.test(k.teks),
      );
      console.log(`   🔍 Kartu lomba diperiksa detailnya: ${kandidat.length}`);

      let jumlahJuaraBimbingan = 0;
      const daftarCocok: string[] = [];

      for (const item of kandidat) {
        await ditmawaPage.goto(item.href);
        await tungguIsiStabil(ditmawaPage);

        const teksDetail = await ditmawaPage.evaluate(() => {
          const area = document.querySelector<HTMLElement>('main') || (document.body as HTMLElement);
          return (area.innerText || '').replace(/\s+/g, ' ').trim();
        });

        if (!normalisasiNama(teksDetail).includes(namaDosen)) continue;

        const cocokJuara = teksDetail.match(POLA_JUARA)?.[0];
        if (cocokJuara && !/\b(tidak meraih juara|tidak juara|tanpa juara)\b/i.test(teksDetail)) {
          jumlahJuaraBimbingan += 1;
          daftarCocok.push(`${item.href} (${cocokJuara})`);
        }
      }

      console.log(`   🏅 Jumlah juara mahasiswa bimbingan di Ditmawa: ${jumlahJuaraBimbingan}`);
      daftarCocok.slice(0, 10).forEach((d, i) => console.log(`      ${i + 1}. ${d}`));

      expect(
        juaraDashboard,
        `❌ "Juara Diraih" di Dashboard Dosen (${juaraDashboard}) tidak sesuai dengan data pencapaian di Ditmawa (${jumlahJuaraBimbingan})`,
      ).toBe(jumlahJuaraBimbingan);
    } finally {
      await ditmawaCtx.close();
    }

    console.log('✅🎉 [TC-DP-002] jumlah Juara Diraih sesuai dengan data mahasiswa bimbingan di sistem');
  });
});