// =====================================================================
// PENGAJUAN (daftar lomba) — role MAHASISWA (5 test case, satu file)
//   TC-MHS-PGL-01 Melihat daftar lomba yang diajukan
//   TC-MHS-PGL-02 Menghapus pengajuan Draft
//   TC-MHS-PGL-03 Pengajuan terkirim tidak dapat dihapus lewat aksi Draft
//   TC-MHS-PGL-04 Membatalkan penghapusan Draft
//   TC-MHS-PGL-05 Tampilan halaman Pengajuan
// Jalankan: npx playwright test tests/mahasiswa/pengajuan-daftar.spec.ts --project=mahasiswa --reporter=list
//
// ⚠️ PGL-02 dan PGL-04 MEMBUAT draft lewat tombol "Ajukan Lomba Baru" lalu MENGHAPUS draft itu.
//    Aplikasi memakai ulang draft yang sudah ada, jadi draft kosong yang tertinggal ikut terhapus.
//    Draft yang berisi data penting sebaiknya diselesaikan/dikirim dulu sebelum menjalankan file ini.
//    Lomba berstatus Diajukan/Disetujui/dst. TIDAK PERNAH diklik hapus (hanya diperiksa tidak punya aksi hapus).
// ⚠️ Tombol "Hapus" dan dialog konfirmasinya belum pernah saya lihat. Tes mencari tombol berlabel
//    Hapus/Delete atau ikon tempat sampah di kartu; bila tidak ketemu, tes di-SKIP dengan keterangan
//    nama tombol yang ada (bukan gagal palsu). Sesuaikan bagian DATA bila label berbeda.
// =====================================================================
import { test, expect, type Dialog, type Locator, type Page, type TestInfo } from '@playwright/test';

// ===================== DATA (ubah di sini bila label berbeda) =====================
const URL_DASHBOARD = '/dashboard';
const URL_PENGAJUAN = '/lomba';
const POLA_LOMBA = '^/lomba/\\d+(/|$)'; // link kartu lomba (detail atau wizard draft)
const STATUS_TERKIRIM = ['Diajukan', 'Disetujui'];
const STATUS_DI_MENU_PENGAJUAN = ['Draft', 'Diajukan', 'Disetujui']; // status yang wajar ada di menu Pengajuan
const SEMUA_STATUS = ['Draft', 'Diajukan', 'Disetujui', 'Ditolak', 'Menunggu Laporan Hasil', 'Menunggu Finalisasi', 'Tidak Lolos Final', 'Selesai'];

const TOMBOL_AJUKAN = /ajukan lomba baru|ajukan lomba|buat pengajuan|tambah lomba|ajukan/i;
const NAMA_HAPUS = /hapus|delete|buang/i; // tombol hapus di kartu
const NAMA_HAPUS_HALAMAN = /hapus (draft|pengajuan|lomba)|buang draft|batalkan pengajuan/i; // tombol di halaman draft (lebih ketat: wizard punya "hapus anggota")
const IKON_HAPUS =
  '[aria-label*="hapus" i], [title*="hapus" i], [aria-label*="delete" i], [title*="delete" i], ' +
  'button:has(svg[class*="trash" i]), button:has(svg[data-lucide^="trash"]), button:has(svg[class*="lucide-trash" i])';
const KONFIRMASI = /^(ya|ya, hapus|hapus|hapus draft|konfirmasi|oke|ok|yes|delete|lanjut)\b/i;
const BATAL = /^(batal|tidak|cancel|tutup|kembali)\b/i;
const PESAN_KOSONG = /belum ada|tidak ada/i;
const PESAN_GALAT = /terjadi kesalahan|server error|something went wrong|404|tidak ditemukan halaman|not found/i;

// ===================== PEMBACA =====================
const kunci = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

async function barisHalaman(page: Page): Promise<string[]> {
  const teks = await page.evaluate(() => (document.body as HTMLElement).innerText || '');
  return teks.split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

// tunggu sampai isi halaman tidak berubah lagi (loading selesai)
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

type Kartu = { href: string; nama: string; status: string; teks: string[] };

// Membaca semua kartu lomba di halaman yang sedang terbuka.
// Setiap kartu diberi atribut data-uji-kartu="<href>" supaya bisa dicari lagi lewat kartuDi().
async function bacaHalamanIni(page: Page): Promise<Kartu[]> {
  const mentah = await page.evaluate((src) => {
    const rx = new RegExp(src);
    document.querySelectorAll('[data-uji-kartu]').forEach((e) => e.removeAttribute('data-uji-kartu'));
    const idDari = (h: string) => (h.match(/^\/lomba\/(\d+)/) || [])[1] || '';
    const hasil: { href: string; baris: string[] }[] = [];
    const sudah = new Set<string>();
    for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
      const href = a.pathname;
      if (!rx.test(href) || sudah.has(href)) continue;
      sudah.add(href);
      let el: HTMLElement = a;
      while (el.parentElement && el.parentElement !== document.body) {
        const induk = el.parentElement;
        if (induk.querySelector('input, select, h1')) break; // sampai area judul/filter halaman
        const ids = new Set(Array.from(induk.querySelectorAll<HTMLAnchorElement>('a[href]')).map((x) => x.pathname).filter((h) => rx.test(h)).map(idDari));
        if (ids.size !== 1) break;
        el = induk;
      }
      el.setAttribute('data-uji-kartu', href);
      hasil.push({ href, baris: (el.innerText || '').split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean) });
    }
    return hasil;
  }, POLA_LOMBA);
  return mentah.map((m) => {
    // badge bisa berbentuk "Draft Langkah 1/6": ambil kata statusnya saja
    let status = '';
    const barisStatus = m.baris.find((b) => SEMUA_STATUS.some((s) => kunci(b) === kunci(s) || new RegExp(`^${s}\\s+langkah\\s*\\d+\\s*/\\s*\\d+$`, 'i').test(b)));
    if (barisStatus) status = SEMUA_STATUS.find((s) => kunci(barisStatus).startsWith(kunci(s))) ?? '';
    const nama = m.baris.filter((b) => b !== barisStatus)[0] ?? '';
    return { href: m.href, nama, status, teks: m.baris };
  });
}

const kartuDi = (page: Page, href: string): Locator => page.locator(`[data-uji-kartu="${href}"]`).first();

// semua kartu lintas halaman (?page=), tanpa menghapus kartu kembar berdasarkan teks
async function bacaDaftar(page: Page, url: string): Promise<Kartu[]> {
  const peta = new Map<string, Kartu>();
  for (let p = 1; p <= 30; p++) {
    await page.goto(`${url}${url.includes('?') ? '&' : '?'}page=${p}`);
    await tungguIsiStabil(page);
    const ini = await bacaHalamanIni(page);
    const baru = ini.filter((k) => !peta.has(k.href));
    if (baru.length === 0) break;
    baru.forEach((k) => peta.set(k.href, k));
  }
  return [...peta.values()];
}

// ===================== PEMERIKSAAN TAMPILAN =====================
async function periksaTampilan(page: Page, nama: string, info: TestInfo) {
  await expect(page.getByText(PESAN_GALAT), `❌ Halaman ${nama} menampilkan pesan galat`).toHaveCount(0);
  const ukur = await page.evaluate(() => {
    const keluar: string[] = [];
    for (const e of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || !(e.innerText || '').trim()) continue;
      if (r.right > window.innerWidth + 1 || r.left < -1) keluar.push(`${e.tagName.toLowerCase()} "${(e.innerText || '').replace(/\s+/g, ' ').slice(0, 40)}"`);
    }
    const kotak = Array.from(document.querySelectorAll<HTMLElement>('button, a[href], input, select'))
      .map((e) => { const r = e.getBoundingClientRect(); return { n: (e.innerText || e.getAttribute('aria-label') || e.tagName).replace(/\s+/g, ' ').slice(0, 30), x: r.left, y: r.top, w: r.width, h: r.height }; })
      .filter((k) => k.w > 0 && k.h > 0);
    const berisi = (p: typeof kotak[0], q: typeof kotak[0]) => p.x <= q.x + 1 && p.y <= q.y + 1 && p.x + p.w >= q.x + q.w - 1 && p.y + p.h >= q.y + q.h - 1;
    const tumpang: string[] = [];
    for (let i = 0; i < kotak.length; i++) for (let j = i + 1; j < kotak.length; j++) {
      const a = kotak[i], c = kotak[j];
      const lebar = Math.min(a.x + a.w, c.x + c.w) - Math.max(a.x, c.x);
      const tinggi = Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y);
      if (lebar > 2 && tinggi > 2 && !berisi(a, c) && !berisi(c, a)) tumpang.push(`"${a.n}" menimpa "${c.n}"`);
    }
    return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, keluar: keluar.slice(0, 10), tumpang: tumpang.slice(0, 10) };
  });
  console.log(`   ${ukur.sw <= ukur.cw + 2 ? '✅' : '❌'} Tidak ada scroll ke samping`);
  console.log(`   ${ukur.keluar.length ? '❌' : '✅'} Tidak ada elemen keluar layar${ukur.keluar.length ? `: ${ukur.keluar.join('; ')}` : ''}`);
  console.log(`   ${ukur.tumpang.length ? '❌' : '✅'} Tidak ada tombol/isian yang saling menimpa${ukur.tumpang.length ? `: ${ukur.tumpang.join('; ')}` : ''}`);
  expect.soft(ukur.sw, `❌ Halaman ${nama} bisa digeser ke samping`).toBeLessThanOrEqual(ukur.cw + 2);
  expect.soft(ukur.keluar, `❌ Halaman ${nama}: ada elemen keluar dari layar`).toEqual([]);
  expect.soft(ukur.tumpang, `❌ Halaman ${nama}: ada tombol/isian saling menimpa`).toEqual([]);
  await info.attach(`tampilan-${kunci(nama)}`, { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
}

// ===================== DRAFT: buat, cari, hapus =====================
async function bukaPengajuan(page: Page) {
  await page.goto(URL_PENGAJUAN);
  await tungguIsiStabil(page);
}

// Klik "Ajukan Lomba Baru" -> wizard terbuka -> draft dibuat (atau draft lama dipakai ulang). Mengembalikan id lomba.
async function buatDraft(page: Page): Promise<string> {
  for (const alamat of [URL_PENGAJUAN, URL_DASHBOARD]) {
    await page.goto(alamat);
    await tungguIsiStabil(page);
    const tombol = page.getByRole('link', { name: TOMBOL_AJUKAN }).or(page.getByRole('button', { name: TOMBOL_AJUKAN })).first();
    if (!(await tombol.isVisible().catch(() => false))) continue;
    await tombol.click();
    await page.waitForURL(/\/lomba\/\d+/, { timeout: 20_000 }).catch(() => {});
    const id = page.url().match(/\/lomba\/(\d+)/)?.[1];
    if (id) {
      console.log(`   📝 Draft siap (id ${id}): ${page.url()}`);
      return id;
    }
  }
  throw new Error('❌ Tombol "Ajukan Lomba Baru" tidak ditemukan / wizard tidak terbuka. Sesuaikan TOMBOL_AJUKAN.');
}

// Cari kartu draft di Pengajuan (beberapa halaman) lalu Dashboard. Halaman yang memuat kartu dibiarkan terbuka.
async function temukanKartu(page: Page, id: string): Promise<{ href: string; lokasi: string } | null> {
  const rx = new RegExp(`^/lomba/${id}(/|$)`);
  const lokasi = [1, 2, 3, 4, 5].map((n) => `${URL_PENGAJUAN}?page=${n}`).concat([URL_DASHBOARD]);
  for (const alamat of lokasi) {
    await page.goto(alamat);
    await tungguIsiStabil(page);
    const ada = (await bacaHalamanIni(page)).find((k) => rx.test(k.href));
    if (ada) return { href: ada.href, lokasi: alamat };
    if (alamat.startsWith(URL_PENGAJUAN) && (await bacaHalamanIni(page)).length === 0) { // halaman habis -> loncat ke Dashboard
      await page.goto(URL_DASHBOARD);
      await tungguIsiStabil(page);
      const dash = (await bacaHalamanIni(page)).find((k) => rx.test(k.href));
      return dash ? { href: dash.href, lokasi: URL_DASHBOARD } : null;
    }
  }
  return null;
}

const tombolHapusDi = (area: Locator) => area.locator('button, a, [role="button"]').filter({ hasText: NAMA_HAPUS }).or(area.locator(IKON_HAPUS));

async function namaTombol(area: Locator): Promise<string[]> {
  return area.locator('button, a, [role="button"]').evaluateAll((els) =>
    els.map((e) => ((e as HTMLElement).innerText || e.getAttribute('aria-label') || e.getAttribute('title') || e.tagName).replace(/\s+/g, ' ').trim()).filter(Boolean));
}

type Penghapusan = { mode: 'dialog-browser' | 'modal' | 'tanpa-konfirmasi'; pesan: string };

// Klik tombol hapus lalu jawab konfirmasinya (setuju / batal). Mendukung dialog bawaan browser maupun modal di halaman.
async function klikHapus(page: Page, tombol: Locator, putusan: 'setuju' | 'batal'): Promise<Penghapusan> {
  let pesanNative: string | null = null;
  const onDialog = async (d: Dialog) => {
    pesanNative = d.message();
    if (putusan === 'setuju') await d.accept(); else await d.dismiss();
  };
  page.on('dialog', onDialog);
  try {
    await tombol.click();
    const modal = page.locator('[role="dialog"], [role="alertdialog"], dialog[open]').first();
    for (let i = 0; i < 12; i++) {
      if (pesanNative !== null) { await page.waitForTimeout(500); return { mode: 'dialog-browser', pesan: pesanNative }; }
      if (await modal.isVisible().catch(() => false)) {
        const pesan = ((await modal.innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
        const pilihan = putusan === 'setuju' ? KONFIRMASI : BATAL;
        const btn = modal.getByRole('button', { name: pilihan }).last();
        if (await btn.isVisible().catch(() => false)) await btn.click();
        else await page.keyboard.press(putusan === 'setuju' ? 'Enter' : 'Escape');
        await page.waitForTimeout(500);
        return { mode: 'modal', pesan };
      }
      await page.waitForTimeout(250);
    }
    // tidak ada dialog bawaan maupun modal ber-role: cari tombol konfirmasi/batal yang baru muncul di halaman
    const pilihan = putusan === 'setuju' ? KONFIRMASI : BATAL;
    const lain = page.getByRole('button', { name: pilihan }).last();
    if (await lain.isVisible().catch(() => false)) {
      const teksTombol = ((await lain.innerText().catch(() => '')) || '').trim();
      await lain.click();
      await page.waitForTimeout(500);
      return { mode: 'modal', pesan: `(tombol: ${teksTombol})` };
    }
    return { mode: 'tanpa-konfirmasi', pesan: '' };
  } finally {
    page.off('dialog', onDialog);
  }
}

// Cari tombol hapus Draft: pertama di kartu (halaman yang sedang terbuka), lalu di halaman draft itu sendiri.
async function cariTombolHapus(page: Page, href: string): Promise<{ tombol: Locator; di: 'kartu' | 'halaman' } | { tombol: null; daftar: string[] }> {
  const kartu = kartuDi(page, href);
  const dikartu = tombolHapusDi(kartu);
  if ((await dikartu.count()) > 0) return { tombol: dikartu.first(), di: 'kartu' };
  const nama = await namaTombol(kartu);
  await page.goto(href);
  await tungguIsiStabil(page);
  const dihalaman = page.locator('button, a, [role="button"]').filter({ hasText: NAMA_HAPUS_HALAMAN });
  if ((await dihalaman.count()) > 0) return { tombol: dihalaman.first(), di: 'halaman' };
  const namaHalaman = await namaTombol(page.locator('body'));
  return { tombol: null, daftar: [...nama.map((n) => `[kartu] ${n}`), ...namaHalaman.slice(0, 15).map((n) => `[halaman] ${n}`)] };
}

// Apakah draft id masih ada di Pengajuan / Dashboard?
async function draftMasihAda(page: Page, id: string): Promise<string | null> {
  const rx = new RegExp(`^/lomba/${id}(/|$)`);
  for (const alamat of [URL_PENGAJUAN, `${URL_PENGAJUAN}?page=2`, `${URL_PENGAJUAN}?page=3`, URL_DASHBOARD]) {
    await page.goto(alamat);
    await tungguIsiStabil(page);
    if ((await bacaHalamanIni(page)).some((k) => rx.test(k.href))) return alamat;
  }
  return null;
}

// ===================== TES =====================
test.describe('Mahasiswa › Pengajuan (daftar lomba)', () => {
  test.describe.configure({ timeout: 180_000 });

  test('TC-MHS-PGL-01 Melihat daftar lomba yang diajukan', async ({ page }) => {
    await bukaPengajuan(page);
    const teksHalaman = (await barisHalaman(page)).join('\n');
    console.log(`\n📋 PENGAJUAN: ${page.url()}`);
    expect.soft(teksHalaman, '❌ Judul "Pengajuan" tidak ada di halaman').toMatch(/pengajuan|lomba/i);
    await expect(page.getByText(PESAN_GALAT), '❌ Halaman Pengajuan menampilkan pesan galat').toHaveCount(0);
    await expect.soft(page.getByRole('link', { name: TOMBOL_AJUKAN }).or(page.getByRole('button', { name: TOMBOL_AJUKAN })).first(), '❌ Tombol "Ajukan Lomba Baru" tidak terlihat').toBeVisible();

    const daftar = await bacaDaftar(page, URL_PENGAJUAN);
    const rekap = new Map<string, number>();
    daftar.forEach((k) => rekap.set(k.status || '(tanpa status)', (rekap.get(k.status || '(tanpa status)') ?? 0) + 1));
    console.log(`   Jumlah lomba di menu Pengajuan: ${daftar.length}`);
    for (const [s, n] of rekap) console.log(`   • ${s}: ${n}`);
    daftar.slice(0, 8).forEach((k, i) => console.log(`   ${i + 1}. ${k.nama} | ${k.status || '-'} | ${k.href}`));
    if (daftar.length > 8) console.log(`   … dan ${daftar.length - 8} lomba lain`);

    if (daftar.length === 0) {
      expect(teksHalaman, '❌ Tidak ada lomba tetapi juga tidak ada pesan "belum ada"').toMatch(PESAN_KOSONG);
      console.log('   ℹ️ Daftar kosong dengan pesan informatif.');
      return;
    }
    for (const k of daftar) {
      expect.soft(k.nama.length, `❌ Kartu ${k.href} tidak punya nama lomba`).toBeGreaterThan(0);
      expect.soft(k.status, `❌ Kartu "${k.nama}" (${k.href}) tidak punya badge status yang dikenal`).not.toBe('');
      if (k.status) expect.soft(STATUS_DI_MENU_PENGAJUAN, `❌ Kartu "${k.nama}" berstatus ${k.status}: seharusnya ada di menu Pelaporan/Arsip, bukan Pengajuan`).toContain(k.status);
    }
    // kartu pertama bisa dibuka dan memuat nama yang sama
    const pertama = daftar.find((k) => k.status !== 'Draft') ?? daftar[0];
    await page.goto(pertama.href);
    await tungguIsiStabil(page);
    const detail = kunci((await barisHalaman(page)).join(' '));
    expect.soft(detail, `❌ Detail ${pertama.href} tidak memuat nama "${pertama.nama}"`).toContain(kunci(pertama.nama));
    console.log(`   ✅ Detail "${pertama.nama}" terbuka`);
  });

  test('TC-MHS-PGL-02 Menghapus pengajuan Draft', async ({ page }) => {
    const id = await buatDraft(page);
    const kartu = await temukanKartu(page, id);
    test.skip(!kartu, `Draft #${id} tidak tampil di menu Pengajuan maupun Lomba Terbaru Dashboard, jadi aksi hapus tidak bisa dicari. Kirim screenshot tempat draft muncul.`);
    const cari = await cariTombolHapus(page, kartu!.href);
    if (!cari.tombol) test.skip(true, `Tombol Hapus Draft tidak ditemukan. Tombol yang terlihat: ${cari.daftar.join(' | ') || '(tidak ada)'}. Sesuaikan NAMA_HAPUS / IKON_HAPUS.`);
    const hasil = await klikHapus(page, (cari as { tombol: Locator }).tombol, 'setuju');
    console.log(`   🗑️ Hapus dilakukan di ${(cari as { di: string }).di}, konfirmasi: ${hasil.mode}${hasil.pesan ? ` — "${hasil.pesan.slice(0, 120)}"` : ''}`);
    expect.soft(hasil.mode, '❌ Draft langsung terhapus tanpa konfirmasi (risiko salah klik)').not.toBe('tanpa-konfirmasi');
    await tungguIsiStabil(page);
    const sisa = await draftMasihAda(page, id);
    expect(sisa, `❌ Draft #${id} masih tampil di ${sisa} setelah dihapus`).toBeNull();
    console.log(`   ✅ Draft #${id} hilang dari Pengajuan dan Dashboard`);
  });

  test('TC-MHS-PGL-03 Pengajuan terkirim tidak dapat dihapus lewat aksi Draft', async ({ page }) => {
    await bukaPengajuan(page);
    const ini = await bacaHalamanIni(page);
    const terkirim = ini.filter((k) => STATUS_TERKIRIM.includes(k.status)).slice(0, 6);
    console.log(`\n🔒 Lomba terkirim di halaman 1: ${ini.filter((k) => STATUS_TERKIRIM.includes(k.status)).length} (diperiksa ${terkirim.length})`);
    test.skip(terkirim.length === 0, 'Tidak ada lomba berstatus Diajukan/Disetujui di halaman Pengajuan. Jalankan e2e pengajuan dulu.');

    for (const k of terkirim) {
      const jumlah = await tombolHapusDi(kartuDi(page, k.href)).count();
      console.log(`   ${jumlah === 0 ? '✅' : '❌'} ${k.status} — "${k.nama}": ${jumlah === 0 ? 'tidak ada aksi hapus' : `ADA ${jumlah} aksi hapus`}`);
      expect.soft(jumlah, `❌ Lomba "${k.nama}" berstatus ${k.status} (${k.href}) masih punya aksi hapus di kartunya`).toBe(0);
    }
    // halaman detail lomba terkirim juga tidak boleh punya aksi hapus draft
    const uji = terkirim[0];
    await page.goto(uji.href);
    await tungguIsiStabil(page);
    const dihalaman = await page.locator('button, a, [role="button"]').filter({ hasText: NAMA_HAPUS_HALAMAN }).count();
    console.log(`   ${dihalaman === 0 ? '✅' : '❌'} Detail ${uji.href}: ${dihalaman === 0 ? 'tidak ada aksi hapus draft' : `ada ${dihalaman} aksi hapus`}`);
    expect.soft(dihalaman, `❌ Detail lomba ${uji.status} (${uji.href}) punya aksi hapus draft`).toBe(0);
  });

  test('TC-MHS-PGL-04 Membatalkan penghapusan Draft', async ({ page }) => {
    const id = await buatDraft(page);
    const kartu = await temukanKartu(page, id);
    test.skip(!kartu, `Draft #${id} tidak tampil di menu Pengajuan maupun Dashboard.`);
    const cari = await cariTombolHapus(page, kartu!.href);
    if (!cari.tombol) test.skip(true, `Tombol Hapus Draft tidak ditemukan. Tombol yang terlihat: ${cari.daftar.join(' | ') || '(tidak ada)'}.`);
    const hasil = await klikHapus(page, (cari as { tombol: Locator }).tombol, 'batal');
    console.log(`   ↩️ Penghapusan dibatalkan, konfirmasi: ${hasil.mode}${hasil.pesan ? ` — "${hasil.pesan.slice(0, 120)}"` : ''}`);
    try {
      expect.soft(hasil.mode, '❌ Tidak ada dialog konfirmasi, jadi penghapusan tidak bisa dibatalkan').not.toBe('tanpa-konfirmasi');
      await tungguIsiStabil(page);
      const ada = await draftMasihAda(page, id);
      expect(ada, `❌ Draft #${id} hilang padahal penghapusan dibatalkan`).not.toBeNull();
      console.log(`   ✅ Draft #${id} tetap ada di ${ada} setelah batal`);
    } finally {
      // bersihkan draft uji supaya tidak menumpuk (gagal membersihkan tidak menggagalkan tes)
      try {
        const lagi = await temukanKartu(page, id);
        if (lagi) {
          const c = await cariTombolHapus(page, lagi.href);
          if (c.tombol) { await klikHapus(page, c.tombol, 'setuju'); console.log(`   🧹 Draft uji #${id} dibersihkan`); }
        }
      } catch (e) {
        console.log(`   ⚠️ Draft uji #${id} tidak sempat dibersihkan: ${(e as Error).message.split('\n')[0]}`);
      }
    }
  });

  test('TC-MHS-PGL-05 Tampilan halaman Pengajuan', async ({ page }, info) => {
    await bukaPengajuan(page);
    console.log(`\n🖼️ TAMPILAN: ${page.url()}`);
    const ini = await bacaHalamanIni(page);
    console.log(`   Kartu terlihat: ${ini.length}`);
    await expect.soft(page.getByRole('heading').first(), '❌ Halaman Pengajuan tidak punya judul (heading)').toBeVisible();
    await expect.soft(page.getByRole('link', { name: TOMBOL_AJUKAN }).or(page.getByRole('button', { name: TOMBOL_AJUKAN })).first(), '❌ Tombol "Ajukan Lomba Baru" tidak terlihat').toBeVisible();
    for (const k of ini.slice(0, 20)) {
      const kotak = await kartuDi(page, k.href).boundingBox();
      expect.soft(kotak && kotak.width > 0 && kotak.height > 0, `❌ Kartu "${k.nama}" tidak terlihat (ukuran 0)`).toBeTruthy();
      expect.soft(k.status, `❌ Kartu "${k.nama}" tidak menampilkan badge status`).not.toBe('');
    }
    await periksaTampilan(page, 'Pengajuan', info);
  });
});