// =====================================================================
// DOSEN PEMBINA — Jelajah, Lomba Bimbingan, Notifikasi, Panduan (12 test case, satu file)
// Jalankan: npx playwright test tests/dosen/dosen-lainnya.spec.ts --project=dosen --reporter=list
// Hanya MEMBACA data (tidak mengubah apa pun).
//
// PENTING: halaman Jelajah, Notifikasi, dan Panduan milik Dosen belum pernah saya lihat. Menu dibuka lewat
// klik sidebar (nama menu di bagian DATA) dan isinya dibaca dari teks halaman. Bila ada tes yang gagal
// "tidak ditemukan", lihat log "ISI HALAMAN" di terminal lalu sesuaikan bagian DATA.
// Alamat menu bisa dipaksa lewat .env: URL_DOSEN_JELAJAH, URL_DOSEN_NOTIFIKASI, URL_DOSEN_PANDUAN.
// =====================================================================
import { test, expect, type Page, type TestInfo } from '@playwright/test';

// ===================== DATA =====================
const URL_DASHBOARD = '/dashboard';
const URL_LOMBA_BIMBINGAN = '/pembimbing/lomba';
const TINGKAT = ['Internasional', 'Nasional', 'Lokal'];
const KATEGORI = ['Akademik', 'Non-Akademik'];
const SEMUA = { kategori: 'Semua Kategori', tingkat: 'Semua Tingkat' } as const;

const MENU = {
  jelajah: { nama: /^Jelajah$/i, env: 'URL_DOSEN_JELAJAH' },
  notifikasi: { nama: /^Notifikasi$/i, env: 'URL_DOSEN_NOTIFIKASI' },
  panduan: { nama: /^Panduan$/i, env: 'URL_DOSEN_PANDUAN' },
} as const;

const KARTU_TOTAL_BIMBINGAN = /^Total Lomba Dibimbing$/i;
const STATUS_RE = /^(disetujui|tidak lolos final|menunggu laporan hasil|menunggu finalisasi|selesai|ditolak|diajukan|draft|menunggu .+|revisi.*)$/i;
const PESAN_NOTIF_KOSONG = /belum ada notifikasi|tidak ada notifikasi|belum ada pemberitahuan|tidak ada pemberitahuan|notifikasi kosong/i;
const PESAN_GALAT = /terjadi kesalahan|server error|something went wrong|404|tidak ditemukan halaman|not found/i;

// Lomba milik mahasiswa DI LUAR bimbingan akun Dosen ini (opsional, untuk tes TC-DP-LOMBA-05). Isi lewat .env:
//   LOMBA_LUAR_BIMBINGAN=nama lomba atau nama mahasiswa|yang lain   (pisahkan dengan "|")
//   LOMBA_ID_LUAR_BIMBINGAN=123   (ID lomba; detailnya tidak boleh bisa dibuka lewat /pembimbing/lomba/123)
const LOMBA_ID_LUAR_BIMBINGAN = (process.env.LOMBA_ID_LUAR_BIMBINGAN ?? '').trim(); // ID lomba (angka) yang bukan bimbingan dosen ini
const LOMBA_LUAR_BIMBINGAN = (process.env.LOMBA_LUAR_BIMBINGAN ?? '').split('|').map((s) => s.trim()).filter(Boolean);

// ===================== PEMBACA =====================
const kunci = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const adalahAngka = (s: string) => /^\d[\d.,]*$/.test(s);

async function barisHalaman(page: Page): Promise<string[]> {
  const teks = await page.evaluate(() => (document.body as HTMLElement).innerText || '');
  return teks.split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

async function tungguIsiStabil(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  let sebelumnya = '';
  for (let i = 0; i < 10; i++) {
    const t = (await barisHalaman(page)).join('\n');
    if (t === sebelumnya && t.length > 0) return;
    sebelumnya = t;
    await page.waitForTimeout(600);
  }
}

const cetakIsi = (nama: string, baris: string[]) =>
  console.log(`\n📄 ISI HALAMAN ${nama}:\n${baris.slice(0, 80).map((b) => '      ' + b).join('\n')}${baris.length > 80 ? `\n      ... (${baris.length - 80} baris lagi)` : ''}\n`);

// Kartu lomba (halaman Dosen): jangkar = baris "YYYY-MM-DD • Kampus"; status = badge di atasnya
type Kartu = { status: string; judul: string; mhs: string; info: string };
function kartuDariBaris(baris: string[]): Kartu[] {
  const out: Kartu[] = [];
  baris.forEach((b, i) => {
    if (!/^\d{4}-\d{2}-\d{2}\b/.test(b)) return;
    for (let k = i - 1; k >= Math.max(0, i - 5); k--) {
      if (STATUS_RE.test(baris[k])) { out.push({ status: baris[k], judul: baris[k + 1] ?? '', mhs: baris[k + 2] ?? '', info: b }); return; }
    }
    out.push({ status: '', judul: baris[i - 2] ?? '', mhs: baris[i - 1] ?? '', info: b });
  });
  return out;
}

// Kunci kartu pada halaman: pakai pola kartu berjangkar tanggal; bila tidak ada, pakai tautan ke halaman detail (/<angka>) di area utama
async function kunciKartu(page: Page): Promise<string[]> {
  const dariTanggal = kartuDariBaris(await barisHalaman(page)).map((k) => `${k.status}|${k.judul}|${k.mhs}|${k.info}`);
  if (dariTanggal.length > 0) return dariTanggal;
  return page.evaluate(() => {
    const hasil = new Set<string>();
    for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
      if (a.closest('nav, aside, header')) continue;
      const path = (a.getAttribute('href') || '').split('?')[0];
      if (/\/\d+\/?$/.test(path)) hasil.add(path);
    }
    return [...hasil];
  });
}

async function kunciStabil(page: Page): Promise<string[]> {
  await page.waitForLoadState('networkidle').catch(() => {});
  let sebelum = '';
  let k: string[] = [];
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(400);
    k = await kunciKartu(page);
    const kini = JSON.stringify(k);
    if (kini === sebelum) break;
    sebelum = kini;
  }
  return k;
}

// Membaca semua halaman (?page=) dari URL saat ini dan menggabungkan isinya.
// Data uji banyak yang kembar (nama lomba, mahasiswa, dan tanggal sama), jadi TIDAK dihapus duplikatnya berdasarkan teks;
// berhenti saat halaman kosong atau isinya persis sama dengan halaman sebelumnya (parameter ?page= diabaikan aplikasi).
// terfilter=true: sebuah filter sedang aktif. Pindah halaman hanya aman bila filter tersimpan di URL;
// kalau tidak, yang dihitung hanya tampilan saat ini.
async function semuaHalaman<T>(page: Page, baca: () => Promise<T[]>, terfilter = false): Promise<T[]> {
  const awal = page.url();
  const adaQuery = [...new URL(awal).searchParams.keys()].some((k) => k !== 'page');
  if (terfilter && !adaQuery) {
    const kini = await baca();
    console.log(`   ℹ️ Filter tidak tersimpan di URL; dihitung dari tampilan saat ini (${kini.length} kartu)`);
    return kini;
  }
  const hasil: T[] = [];
  const perHalaman: number[] = [];
  let sebelumnya = '';
  for (let p = 1; p <= 40; p++) {
    const u = new URL(awal);
    u.searchParams.set('page', String(p));
    await page.goto(u.toString());
    await page.waitForLoadState('networkidle').catch(() => {});
    let isi = await baca();
    // tunggu isi berhenti berubah
    for (let i = 0; i < 6; i++) {
      await page.waitForTimeout(400);
      const lagi = await baca();
      if (JSON.stringify(lagi) === JSON.stringify(isi)) break;
      isi = lagi;
    }
    const sidik = JSON.stringify(isi);
    if (isi.length === 0) break;
    if (p > 1 && sidik === sebelumnya) { console.log(`   ℹ️ Halaman ${p} sama dengan halaman ${p - 1} (?page= diabaikan), pembacaan dihentikan`); break; }
    sebelumnya = sidik;
    hasil.push(...isi);
    perHalaman.push(isi.length);
  }
  console.log(`   📄 Per halaman: [${perHalaman.join(', ')}] = ${hasil.length} kartu`);
  await page.goto(awal);
  await kunciStabil(page);
  return hasil;
}

const semuaKunci = (page: Page, terfilter = false) => semuaHalaman(page, () => kunciKartu(page), terfilter);
const semuaKartu = (page: Page) => semuaHalaman(page, async () => kartuDariBaris(await barisHalaman(page)));

// ===================== NAVIGASI =====================
// Buka menu lewat klik sidebar dari Dashboard (atau alamat dari .env)
async function bukaMenu(page: Page, menu: keyof typeof MENU): Promise<string[]> {
  const { nama, env } = MENU[menu];
  const alamat = process.env[env];
  if (alamat) {
    await page.goto(alamat);
  } else {
    await page.goto(URL_DASHBOARD);
    await tungguIsiStabil(page);
    const link = page.getByRole('link', { name: nama }).first();
    if (!(await link.isVisible().catch(() => false))) {
      const tautan = await page.evaluate(() => Array.from(document.querySelectorAll('nav a, aside a')).map((a) => (a as HTMLElement).innerText.replace(/\s+/g, ' ').trim()).filter(Boolean));
      throw new Error(`❌ Menu "${String(nama)}" tidak ditemukan di sidebar Dosen. Menu yang ada: ${tautan.join(' | ')}. Isi ${env} di .env bila alamatnya diketahui.`);
    }
    await link.click();
  }
  await tungguIsiStabil(page);
  console.log(`   📂 Terbuka: ${page.url()}`);
  return barisHalaman(page);
}

async function pilih(page: Page, jenis: keyof typeof SEMUA, label: string) {
  const sel = page.locator('select').filter({ has: page.locator('option', { hasText: SEMUA[jenis] }) }).first();
  await expect(sel, `❌ Filter "${SEMUA[jenis]}" tidak ditemukan`).toBeVisible();
  const opsi = (await sel.locator('option').allTextContents()).map((s) => s.trim());
  const cocok = opsi.find((o) => kunci(o) === kunci(label));
  expect(cocok, `❌ Pilihan "${label}" tidak ada di filter ${jenis}. Pilihan yang ada: ${opsi.join(' | ')}`).toBeTruthy();
  await sel.selectOption({ label: cocok! });
  await page.waitForTimeout(500);
  await tungguIsiStabil(page);
}

// ===================== PEMERIKSAAN TAMPILAN (dipakai beberapa tes) =====================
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

// ===================== TES =====================
test.describe('Dosen Pembina › Jelajah', () => {
  test.setTimeout(240_000);

  // satu fungsi untuk "semua tingkat" dan "semua kategori": jumlah tiap pilihan dijumlahkan = jumlah semua
  async function ujiSemuaPilihan(page: Page, jenis: keyof typeof SEMUA, pilihan: string[], istilah: string) {
    const baris = await bukaMenu(page, 'jelajah');
    cetakIsi('JELAJAH', baris);
    const total = await semuaKunci(page);
    console.log(`   📚 Semua ${istilah}: ${total.length} lomba`);
    expect(total.length, `❌ Jelajah tidak menampilkan lomba apa pun pada "${SEMUA[jenis]}"`).toBeGreaterThan(0);

    let jumlah = 0;
    for (const p of pilihan) {
      await pilih(page, jenis, p);
      const hasil = await semuaKunci(page, true);
      console.log(`   ➡️ ${istilah} ${p}: ${hasil.length} lomba`);
      expect.soft(hasil.length, `❌ ${istilah} ${p} (${hasil.length}) lebih banyak dari semua lomba (${total.length})`).toBeLessThanOrEqual(total.length);
      jumlah += hasil.length;
    }
    expect(jumlah, `❌ Jumlah semua ${istilah} (${pilihan.join(' + ')}) = ${jumlah}, sedangkan total lomba ${total.length}`).toBe(total.length);

    await pilih(page, jenis, SEMUA[jenis]);
    const balik = await semuaKunci(page);
    expect(balik.length, `❌ Setelah kembali ke "${SEMUA[jenis]}", jumlah lomba tidak sama dengan semula`).toBe(total.length);
  }

  test('TC-DP-JEL-01 Melihat lomba dari semua tingkat', async ({ page }) => {
    await ujiSemuaPilihan(page, 'tingkat', TINGKAT, 'Tingkat');
  });

  test('TC-DP-JEL-02 Melihat lomba dari semua kategori', async ({ page }) => {
    await ujiSemuaPilihan(page, 'kategori', KATEGORI, 'Kategori');
  });

  test('TC-DP-JEL-03 Memeriksa tampilan halaman Jelajah', async ({ page }, info) => {
    const baris = await bukaMenu(page, 'jelajah');
    cetakIsi('JELAJAH', baris);
    for (const jenis of Object.keys(SEMUA) as (keyof typeof SEMUA)[]) {
      const ada = await page.locator('select').filter({ has: page.locator('option', { hasText: SEMUA[jenis] }) }).count();
      console.log(`   ${ada ? '✅' : '❌'} Filter "${SEMUA[jenis]}"`);
      expect.soft(ada, `❌ Filter "${SEMUA[jenis]}" tidak tampil di Jelajah`).toBeGreaterThan(0);
    }
    const kartu = await kunciStabil(page);
    console.log(`   ${kartu.length ? '✅' : '❌'} Daftar lomba tampil (${kartu.length} kartu di halaman ini)`);
    expect.soft(kartu.length, '❌ Tidak ada kartu lomba di Jelajah').toBeGreaterThan(0);
    await periksaTampilan(page, 'Jelajah', info);
  });
});

test.describe('Dosen Pembina › Lomba Bimbingan', () => {
  test.setTimeout(240_000);

  async function bukaBimbingan(page: Page) {
    await page.goto(URL_LOMBA_BIMBINGAN);
    await expect(page.getByRole('heading', { name: /Lomba Bimbingan/i })).toBeVisible({ timeout: 30_000 });
    await tungguIsiStabil(page);
  }

  async function totalDashboard(page: Page): Promise<number | null> {
    await page.goto(URL_DASHBOARD);
    await tungguIsiStabil(page);
    const b = await barisHalaman(page);
    const i = b.findIndex((x) => KARTU_TOTAL_BIMBINGAN.test(x));
    if (i < 0) return null;
    for (let k = i + 1; k <= i + 2 && k < b.length; k++) if (adalahAngka(b[k])) return Number(b[k].replace(/[.,]/g, ''));
    return null;
  }

  test('TC-DP-LOMBA-04 Melihat daftar lomba yang menjadi bimbingan dosen', async ({ page }) => {
    await bukaBimbingan(page);
    const kartu = kartuDariBaris(await barisHalaman(page));
    console.log(`   📚 Kartu di halaman pertama: ${kartu.length}`);
    expect(kartu.length, '❌ Tidak ada kartu lomba yang terbaca di Lomba Bimbingan').toBeGreaterThan(0);

    const semua = await semuaKunci(page);
    console.log(`   📚 Total lomba bimbingan (semua halaman): ${semua.length}`);

    const dash = await totalDashboard(page);
    if (dash !== null) {
      console.log(`   🔢 Dashboard "Total Lomba Dibimbing": ${dash} | daftar: ${semua.length}`);
      expect(semua.length, `❌ Dashboard menampilkan Total Lomba Dibimbing ${dash}, daftar Lomba Bimbingan berisi ${semua.length}`).toBe(dash);
    } else {
      console.log('   ℹ️ Kartu "Total Lomba Dibimbing" tidak ditemukan di Dashboard; hanya cek daftar tidak kosong');
    }
  });

  // Menurut Panduan, lomba muncul di Lomba Bimbingan hanya setelah Disetujui; Draft dan Diajukan tidak ditampilkan.
  // Lomba milik mahasiswa yang BUKAN bimbingan dosen ini dibuktikan lewat data dari .env (nama atau ID lomba).
  test('TC-DP-LOMBA-05 Lomba mahasiswa di luar bimbingan tidak ditampilkan', async ({ page }, info) => {
    await bukaBimbingan(page);
    const kartu = await semuaKartu(page);

    // (1) aturan sistem: Draft dan Diajukan tidak boleh tampil di Lomba Bimbingan
    const belumDisetujui = kartu.filter((k) => /^(draft|diajukan)$/i.test(k.status));
    console.log(`   ${belumDisetujui.length ? '❌' : '✅'} Lomba berstatus Draft/Diajukan di daftar: ${belumDisetujui.length}`);
    expect.soft(belumDisetujui.map((k) => `${k.status}: ${k.judul}`), '❌ Lomba Draft/Diajukan tampil di Lomba Bimbingan (seharusnya hanya yang sudah Disetujui ke atas)').toEqual([]);

    // (2) lomba di luar bimbingan (opsional, dari .env)
    for (const nama of LOMBA_LUAR_BIMBINGAN) {
      const ada = kartu.some((k) => kunci(`${k.judul}${k.mhs}`).includes(kunci(nama)));
      console.log(`   ${ada ? '❌' : '✅'} "${nama}" ${ada ? 'MUNCUL' : 'tidak muncul'} di Lomba Bimbingan`);
      expect.soft(ada, `❌ Lomba di luar bimbingan "${nama}" tampil di Lomba Bimbingan`).toBe(false);
    }
    if (LOMBA_ID_LUAR_BIMBINGAN) {
      const resp = await page.goto(`${URL_LOMBA_BIMBINGAN}/${LOMBA_ID_LUAR_BIMBINGAN}`);
      await tungguIsiStabil(page);
      const status = resp?.status() ?? 0;
      const teks = (await barisHalaman(page)).join(' ');
      const ditolakAkses = status >= 400 || !/\/pembimbing\/lomba\/\d+/.test(page.url()) || PESAN_GALAT.test(teks) || /tidak memiliki akses|forbidden|403|tidak diizinkan/i.test(teks);
      console.log(`   ${ditolakAkses ? '✅' : '❌'} Detail lomba #${LOMBA_ID_LUAR_BIMBINGAN} (HTTP ${status}, ${page.url()}) ${ditolakAkses ? 'ditolak/tidak tersedia' : 'TERBUKA'}`);
      expect.soft(ditolakAkses, `❌ Detail lomba #${LOMBA_ID_LUAR_BIMBINGAN} yang bukan bimbingan dosen ini dapat dibuka`).toBe(true);
    }
    if (LOMBA_LUAR_BIMBINGAN.length === 0 && !LOMBA_ID_LUAR_BIMBINGAN) {
      info.annotations.push({ type: 'pemeriksaan-terbatas', description: 'Hanya aturan status (tanpa Draft/Diajukan). Isi LOMBA_LUAR_BIMBINGAN atau LOMBA_ID_LUAR_BIMBINGAN di .env untuk bukti lomba di luar bimbingan.' });
      console.log('   ⚠️ LOMBA_LUAR_BIMBINGAN / LOMBA_ID_LUAR_BIMBINGAN belum diisi di .env: hanya aturan status yang diperiksa (bukan bukti penuh lomba di luar bimbingan)');
    }
  });

  test('TC-DP-LOMBA-06 Melihat informasi dan status lomba bimbingan', async ({ page }) => {
    await bukaBimbingan(page);
    const semua = await semuaKartu(page);
    console.log(`   📚 ${semua.length} lomba dibaca`);
    const ringkas: Record<string, number> = {};
    semua.forEach((k) => { ringkas[k.status || '(kosong)'] = (ringkas[k.status || '(kosong)'] ?? 0) + 1; });
    console.log(`   📊 Sebaran status: ${Object.entries(ringkas).map(([s, n]) => `${s}=${n}`).join(', ')}`);
    semua.slice(0, 5).forEach((k, i) => console.log(`      ${i + 1}. [${k.status}] ${k.judul} | ${k.mhs} | ${k.info}`));
    expect(semua.length, '❌ Tidak ada lomba bimbingan terbaca').toBeGreaterThan(0);

    semua.forEach((k, i) => {
      expect.soft(k.judul.length, `❌ Lomba #${i + 1}: judul kosong`).toBeGreaterThan(0);
      expect.soft(k.mhs.length, `❌ Lomba #${i + 1} "${k.judul}": nama mahasiswa kosong`).toBeGreaterThan(0);
      expect.soft(k.info, `❌ Lomba #${i + 1} "${k.judul}": format tanggal dan kampus tidak sesuai`).toMatch(/^\d{4}-\d{2}-\d{2}\s*•\s*\S+/);
      expect.soft(k.status, `❌ Lomba #${i + 1} "${k.judul}": status kosong atau tidak dikenal ("${k.status}")`).toMatch(STATUS_RE);
    });
  });

  test('TC-DP-LOMBA-07 Memeriksa tampilan halaman Lomba Bimbingan', async ({ page }, info) => {
    await bukaBimbingan(page);
    for (const jenis of Object.keys(SEMUA) as (keyof typeof SEMUA)[]) {
      const ada = await page.locator('select').filter({ has: page.locator('option', { hasText: SEMUA[jenis] }) }).count();
      expect.soft(ada, `❌ Filter "${SEMUA[jenis]}" tidak tampil`).toBeGreaterThan(0);
    }
    const ada = await page.locator('select').filter({ has: page.locator('option', { hasText: 'Semua Status' }) }).count();
    expect.soft(ada, '❌ Filter "Semua Status" tidak tampil').toBeGreaterThan(0);
    await periksaTampilan(page, 'Lomba Bimbingan', info);
  });
});

// ---------------------------------------------------------------------
// Notifikasi
// ---------------------------------------------------------------------
// waktu notifikasi -> "umur" dalam menit (makin kecil makin baru); null bila tidak terbaca
function umurMenit(teks: string): number | null {
  const rel = teks.match(/(\d+)\s*(detik|menit|jam|hari|minggu|bulan)\s*(yang )?lalu/i);
  if (rel) {
    const n = Number(rel[1]);
    const satuan = rel[2].toLowerCase();
    return n * ({ detik: 1 / 60, menit: 1, jam: 60, hari: 1440, minggu: 10080, bulan: 43200 } as Record<string, number>)[satuan];
  }
  if (/^(baru saja|barusan)$/i.test(teks.trim())) return 0;
  const bulanId = ['jan', 'feb', 'mar', 'apr', 'mei', 'jun', 'jul', 'agu', 'sep', 'okt', 'nov', 'des'];
  const id = teks.match(/(\d{1,2})\s+(jan|feb|mar|apr|mei|jun|jul|agu|agt|sep|okt|nov|des)[a-z]*\.?\s+(\d{4})(?:,?\s+(\d{1,2})[.:](\d{2}))?/i);
  if (id) {
    const bln = id[2].toLowerCase() === 'agt' ? 7 : bulanId.indexOf(id[2].toLowerCase());
    return (Date.now() - new Date(Number(id[3]), bln, Number(id[1]), Number(id[4] ?? 0), Number(id[5] ?? 0)).getTime()) / 60000;
  }
  const abs = teks.match(/(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
  if (abs) return (Date.now() - new Date(Number(abs[1]), Number(abs[2]) - 1, Number(abs[3]), Number(abs[4] ?? 0), Number(abs[5] ?? 0)).getTime()) / 60000;
  const dmy = teks.match(/(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})(?:\s+(\d{2}):(\d{2}))?/);
  if (dmy) return (Date.now() - new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]), Number(dmy[4] ?? 0), Number(dmy[5] ?? 0)).getTime()) / 60000;
  return null;
}

test.describe('Dosen Pembina › Notifikasi', () => {
  test.setTimeout(120_000);

  test('TC-DP-NOT-08 Melihat riwayat notifikasi terbaru', async ({ page }) => {
    const baris = await bukaMenu(page, 'notifikasi');
    cetakIsi('NOTIFIKASI', baris);
    const kosong = baris.some((b) => PESAN_NOTIF_KOSONG.test(b));
    test.skip(kosong, 'Akun Dosen ini belum punya notifikasi (kondisi kosong dites di TC-DP-NOT-09)');

    // isi notifikasi = baris di area utama setelah judul "Notifikasi"
    const i = baris.findIndex((b) => /^Notifikasi$/i.test(b));
    const isi = baris.slice(i + 1).filter((b) => b.length > 3);
    expect(isi.length, '❌ Halaman Notifikasi tidak berisi notifikasi apa pun').toBeGreaterThan(0);

    const umur = baris.map(umurMenit).filter((u): u is number => u !== null);
    console.log(`   🕒 ${umur.length} waktu notifikasi terbaca`);
    if (umur.length >= 2) {
      for (let k = 1; k < umur.length; k++) {
        expect.soft(umur[k], `❌ Urutan notifikasi salah: notifikasi ke-${k + 1} lebih baru daripada ke-${k} (terbaru harus di atas)`).toBeGreaterThanOrEqual(umur[k - 1] - 1);
      }
    } else {
      console.log('   ℹ️ Waktu notifikasi tidak terbaca (format tidak dikenal), urutan terbaru di atas tidak diperiksa');
    }
  });

  test('TC-DP-NOT-09 Memeriksa tampilan ketika belum ada notifikasi', async ({ page }) => {
    const baris = await bukaMenu(page, 'notifikasi');
    const kosong = baris.some((b) => PESAN_NOTIF_KOSONG.test(b));
    test.skip(!kosong, 'Akun Dosen ini sudah punya notifikasi; kondisi kosong hanya bisa dites dengan akun tanpa notifikasi');
    console.log(`   📭 Pesan kosong: ${baris.filter((b) => PESAN_NOTIF_KOSONG.test(b)).join(' | ')}`);
    await expect(page.getByText(PESAN_NOTIF_KOSONG).first()).toBeVisible();
    await expect(page.getByText(PESAN_GALAT)).toHaveCount(0);
  });

  test('TC-DP-NOT-10 Memeriksa tampilan halaman Notifikasi', async ({ page }, info) => {
    const baris = await bukaMenu(page, 'notifikasi');
    const judul = await page.getByRole('heading', { name: /Notifikasi/i }).first().isVisible().catch(() => false);
    console.log(`   ${judul ? '✅' : '❌'} Judul halaman "Notifikasi"`);
    expect.soft(judul || baris.some((b) => /^Notifikasi$/i.test(b)), '❌ Judul halaman Notifikasi tidak tampil').toBe(true);
    await periksaTampilan(page, 'Notifikasi', info);
  });
});

// ---------------------------------------------------------------------
// Panduan (bisa terbuka di tab baru atau halaman luar)
// ---------------------------------------------------------------------
async function bukaPanduan(page: Page): Promise<Page> {
  const env = process.env[MENU.panduan.env];
  if (env) { await page.goto(env); await tungguIsiStabil(page); return page; }
  await page.goto(URL_DASHBOARD);
  await tungguIsiStabil(page);
  const link = page.getByRole('link', { name: MENU.panduan.nama }).first();
  await expect(link, '❌ Menu "Panduan" tidak ditemukan di sidebar Dosen (isi URL_DOSEN_PANDUAN di .env bila alamatnya diketahui)').toBeVisible();
  const popupMenunggu = page.context().waitForEvent('page', { timeout: 8_000 }).catch(() => null);
  await link.click();
  const popup = await popupMenunggu;
  const target = popup ?? page;
  await target.waitForLoadState('domcontentloaded').catch(() => {});
  await tungguIsiStabil(target);
  console.log(`   📂 Panduan terbuka${popup ? ' di tab baru' : ''}: ${target.url()}`);
  return target;
}

test.describe('Dosen Pembina › Panduan', () => {
  test.setTimeout(120_000);

  test('TC-DP-PAN-11 Membuka dan membaca panduan penggunaan sistem', async ({ page }) => {
    const p = await bukaPanduan(page);
    const baris = await barisHalaman(p);
    cetakIsi('PANDUAN', baris);
    await expect(p.getByText(PESAN_GALAT), '❌ Halaman Panduan menampilkan pesan galat').toHaveCount(0);
    const jumlahKata = baris.join(' ').split(/\s+/).length;
    console.log(`   📖 ${baris.length} baris, sekitar ${jumlahKata} kata`);
    expect(jumlahKata, '❌ Halaman Panduan hampir kosong, panduan tidak terbaca').toBeGreaterThan(50);
    const judul = await p.locator('h1, h2').count();
    expect.soft(judul, '❌ Panduan tidak punya judul/subjudul (h1/h2)').toBeGreaterThan(0);
  });

  test('TC-DP-PAN-12 Memeriksa tampilan dan keterbacaan panduan', async ({ page }, info) => {
    const p = await bukaPanduan(page);

    const hasil = await p.evaluate(() => {
      const luminans = (rgb: number[]) => {
        const [r, g, b] = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const parse = (s: string) => { const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/); return m ? { c: [Number(m[1]), Number(m[2]), Number(m[3])], a: m[4] === undefined ? 1 : Number(m[4]) } : null; };
      const latar = (e: Element | null): number[] => {
        while (e) { const p = parse(getComputedStyle(e).backgroundColor); if (p && p.a > 0.5) return p.c; e = e.parentElement; }
        return [255, 255, 255];
      };
      const teksSendiri = (e: HTMLElement) => Array.from(e.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent || '').join('').trim();
      const teks = Array.from(document.querySelectorAll<HTMLElement>('p, li, td, th, span, h1, h2, h3, h4, a, div'))
        .filter((e) => teksSendiri(e).length > 15 && e.getBoundingClientRect().width > 0)
        .slice(0, 150);
      const kecil: string[] = [];
      const kontrasRendah: string[] = [];
      for (const e of teks) {
        const cs = getComputedStyle(e);
        const ukuran = parseFloat(cs.fontSize);
        if (ukuran < 14) kecil.push(`${ukuran}px "${(e.innerText || '').slice(0, 30)}"`);
        const fg = parse(cs.color);
        if (fg) {
          const l1 = luminans(fg.c), l2 = luminans(latar(e));
          const rasio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
          if (rasio < 4.5) kontrasRendah.push(`${rasio.toFixed(1)}:1 "${(e.innerText || '').slice(0, 30)}"`);
        }
      }
      const gambarRusak = Array.from(document.images).filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.src.slice(0, 80));
      return { diperiksa: teks.length, kecil: kecil.slice(0, 8), kontrasRendah: kontrasRendah.slice(0, 8), gambarRusak, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, h1: document.querySelectorAll('h1').length };
    });

    console.log(`   🔎 ${hasil.diperiksa} elemen teks diperiksa`);
    console.log(`   ${hasil.kecil.length ? '❌' : '✅'} Ukuran huruf minimal 14px${hasil.kecil.length ? `: ${hasil.kecil.join('; ')}` : ''}`);
    console.log(`   ${hasil.kontrasRendah.length ? '❌' : '✅'} Kontras teks minimal 4.5:1${hasil.kontrasRendah.length ? `: ${hasil.kontrasRendah.join('; ')}` : ''}`);
    console.log(`   ${hasil.gambarRusak.length ? '❌' : '✅'} Semua gambar termuat${hasil.gambarRusak.length ? `: ${hasil.gambarRusak.join('; ')}` : ''}`);
    console.log(`   ${hasil.sw <= hasil.cw + 2 ? '✅' : '❌'} Tidak ada scroll ke samping`);
    console.log(`   ${hasil.h1 > 0 ? '✅' : '❌'} Ada judul utama (h1)`);

    expect.soft(hasil.diperiksa, '❌ Tidak ada teks panduan yang bisa diperiksa').toBeGreaterThan(0);
    expect.soft(hasil.kecil, '❌ Ada teks panduan berukuran di bawah 14px').toEqual([]);
    expect.soft(hasil.kontrasRendah, '❌ Ada teks panduan dengan kontras rendah (di bawah 4.5:1)').toEqual([]);
    expect.soft(hasil.gambarRusak, '❌ Ada gambar panduan yang gagal dimuat').toEqual([]);
    expect.soft(hasil.sw, '❌ Halaman Panduan bisa digeser ke samping').toBeLessThanOrEqual(hasil.cw + 2);
    expect.soft(hasil.h1, '❌ Panduan tidak punya judul utama (h1)').toBeGreaterThan(0);
    await info.attach('tampilan-panduan', { body: await p.screenshot({ fullPage: true }), contentType: 'image/png' });
  });
});