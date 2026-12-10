// =====================================================================
// Lomba — Pelaporan | tipe: Fungsional (role MAHASISWA)
// Melihat lomba yang sedang dalam proses pelaporan
// Langkah : 1. Buka menu Lomba  2. Pilih Pelaporan  3. Periksa daftar lomba
// Ekspektasi: sistem menampilkan lomba yang sedang melalui proses pelaporan pasca-lomba
//             (status "Menunggu Laporan Hasil" atau "Menunggu Finalisasi").
// Jalankan: npx playwright test tests/mahasiswa/pelaporan-daftar.spec.ts --project=mahasiswa --reporter=list
// Hanya MEMBACA data (hanya membuka daftar dan satu detail lomba).
// =====================================================================
import { test, expect, type Page } from '@playwright/test';

// ===================== DATA (ubah di sini bila label berbeda) =====================
const URL_DASHBOARD = '/dashboard';
const URL_PELAPORAN = '/lomba/pelaporan';
const STATUS_PELAPORAN = ['Menunggu Laporan Hasil', 'Menunggu Finalisasi']; // lomba yang sedang dalam proses pelaporan
const STATUS_LAIN = ['Draft', 'Diajukan', 'Disetujui', 'Ditolak', 'Tidak Lolos Final', 'Selesai']; // seharusnya TIDAK ada di Pelaporan
const POLA_LOMBA = '^/lomba/\\d+(/|$)';
const PESAN_KOSONG = /belum ada|tidak ada/i;
const PESAN_GALAT = /terjadi kesalahan|server error|something went wrong|404|tidak ditemukan halaman|not found/i;

const langkah = (m: string) => console.log(`   ➡️  ${m}`);

// ===================== PEMBACA =====================
const kunci = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

async function barisHalaman(page: Page): Promise<string[]> {
  const teks = await page.evaluate(() => (document.body as HTMLElement).innerText || '');
  return teks.split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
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

type Kartu = { href: string; nama: string; status: string; tanggal: string; teks: string[] };

// kartu lomba di halaman yang sedang terbuka (kartu kembar tidak dibuang)
async function bacaHalamanIni(page: Page): Promise<Kartu[]> {
  const mentah = await page.evaluate((src) => {
    const rx = new RegExp(src);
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
      hasil.push({ href, baris: (el.innerText || '').split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean) });
    }
    return hasil;
  }, POLA_LOMBA);
  const dikenal = [...STATUS_PELAPORAN, ...STATUS_LAIN];
  return mentah.map((m) => {
    const barisStatus = m.baris.find((b) => dikenal.some((s) => kunci(b) === kunci(s) || new RegExp(`^${s}\\s+langkah\\s*\\d+\\s*/\\s*\\d+$`, 'i').test(b)));
    const status = barisStatus ? (dikenal.find((s) => kunci(barisStatus).startsWith(kunci(s))) ?? '') : '';
    const sisa = m.baris.filter((b) => b !== barisStatus);
    const tanggal = sisa.find((b) => /\d{4}-\d{2}-\d{2}|\d{1,2}\s+\w{3,}\s+\d{4}/.test(b)) ?? '';
    return { href: m.href, nama: sisa[0] ?? '', status, tanggal, teks: m.baris };
  });
}

// semua kartu lintas halaman (?page=) sampai habis
async function bacaDaftar(page: Page, url: string): Promise<{ kartu: Kartu[]; perHalaman: number[] }> {
  const peta = new Map<string, Kartu>();
  const perHalaman: number[] = [];
  for (let p = 1; p <= 40; p++) {
    await page.goto(`${url}${url.includes('?') ? '&' : '?'}page=${p}`);
    await tungguIsiStabil(page);
    const ini = await bacaHalamanIni(page);
    const baru = ini.filter((k) => !peta.has(k.href));
    if (baru.length === 0) break;
    perHalaman.push(ini.length);
    baru.forEach((k) => peta.set(k.href, k));
  }
  return { kartu: [...peta.values()], perHalaman };
}

// ===================== TES =====================
test.describe('Lomba — Pelaporan', () => {
  test.describe.configure({ timeout: 240_000 });

  test('TC-MHS-PLP-01 Melihat lomba yang sedang dalam proses pelaporan', async ({ page }) => {
    console.log('\n📑 [TC-MHS-PLP-01] Melihat lomba yang sedang dalam proses pelaporan');

    // 1) Buka menu Lomba
    langkah('1. Buka menu Lomba (dari Dashboard)');
    await page.goto(URL_DASHBOARD);
    await tungguIsiStabil(page);
    const linkPelaporan = page.getByRole('link', { name: 'Pelaporan', exact: true });
    if (!(await linkPelaporan.first().isVisible().catch(() => false))) {
      await page.getByRole('link', { name: /^Lomba$/ }).or(page.getByRole('button', { name: /^Lomba$/ })).first().click().catch(() => {});
      await page.waitForTimeout(500);
    }

    // 2) Pilih Pelaporan
    langkah('2. Pilih Pelaporan');
    await expect(linkPelaporan.first(), '❌ Submenu "Pelaporan" tidak ditemukan di sidebar menu Lomba').toBeVisible();
    await linkPelaporan.first().click();
    await tungguIsiStabil(page);
    console.log(`   📌 Halaman terbuka: ${page.url()}`);
    await expect(page, '❌ Menu Pelaporan tidak membuka halaman /lomba/pelaporan').toHaveURL(/\/lomba\/pelaporan/);
    await expect(page.getByText(PESAN_GALAT), '❌ Halaman Pelaporan menampilkan pesan galat').toHaveCount(0);
    await expect.soft(page.getByRole('heading', { name: /pelaporan/i }).first(), '❌ Judul "Pelaporan" tidak tampil').toBeVisible();

    // 3) Periksa daftar lomba
    langkah('3. Periksa daftar lomba (semua halaman)');
    const { kartu, perHalaman } = await bacaDaftar(page, URL_PELAPORAN);
    const rekap = new Map<string, number>();
    kartu.forEach((k) => rekap.set(k.status || '(tanpa status)', (rekap.get(k.status || '(tanpa status)') ?? 0) + 1));
    console.log(`   📄 ${kartu.length} lomba | per halaman: [${perHalaman.join(', ')}]`);
    for (const [s, n] of rekap) console.log(`   • ${s}: ${n}`);
    kartu.slice(0, 8).forEach((k, i) => console.log(`   ${i + 1}. ${k.nama} | ${k.status || '-'} | ${k.tanggal || '-'} | ${k.href}`));
    if (kartu.length > 8) console.log(`   … dan ${kartu.length - 8} lomba lain`);

    if (kartu.length === 0) {
      const teks = (await barisHalaman(page)).join('\n');
      expect(teks, '❌ Tidak ada lomba, tetapi halaman juga tidak menampilkan pesan "belum ada"').toMatch(PESAN_KOSONG);
      test.skip(true, 'Belum ada lomba dalam proses pelaporan (halaman menampilkan pesan kosong). Jalankan e2e sampai tahap "Update Pasca Lomba" dulu.');
    }

    // Ekspektasi: hanya lomba yang sedang dalam proses pelaporan pasca-lomba
    for (const k of kartu) {
      expect.soft(k.nama.length, `❌ Kartu ${k.href} tidak punya nama lomba`).toBeGreaterThan(0);
      expect.soft(k.status, `❌ Kartu "${k.nama}" (${k.href}) tidak punya badge status yang dikenal`).not.toBe('');
      if (k.status) {
        expect.soft(STATUS_PELAPORAN, `❌ Lomba "${k.nama}" (${k.href}) berstatus "${k.status}": bukan proses pelaporan, seharusnya tidak ada di menu Pelaporan`).toContain(k.status);
      }
    }
    const salah = kartu.filter((k) => k.status && !STATUS_PELAPORAN.includes(k.status));
    console.log(`   ${salah.length === 0 ? '✅' : '❌'} Semua lomba berstatus ${STATUS_PELAPORAN.join(' / ')}${salah.length ? ` — salah: ${salah.length}` : ''}`);

    // Lomba berstatus pelaporan tidak boleh sekaligus muncul di menu Pengajuan (menu itu hanya Diajukan/Disetujui)
    await page.goto('/lomba');
    await tungguIsiStabil(page);
    const dipengajuan = new Set((await bacaHalamanIni(page)).map((k) => k.href));
    const tumpang = kartu.filter((k) => dipengajuan.has(k.href)).map((k) => k.href);
    console.log(`   ${tumpang.length === 0 ? '✅' : '❌'} Tidak ada lomba yang sama di Pengajuan (halaman 1)${tumpang.length ? `: ${tumpang.join(', ')}` : ''}`);
    expect.soft(tumpang, '❌ Ada lomba yang tampil sekaligus di Pengajuan dan Pelaporan').toEqual([]);

    // Detail lomba pertama bisa dibuka dan memuat nama yang sama
    const contoh = kartu[0];
    await page.goto(contoh.href);
    await tungguIsiStabil(page);
    const detail = kunci((await barisHalaman(page)).join(' '));
    expect.soft(detail, `❌ Detail ${contoh.href} tidak memuat nama "${contoh.nama}"`).toContain(kunci(contoh.nama));
    expect.soft(detail, `❌ Detail ${contoh.href} tidak menampilkan bagian pelaporan (Update Pasca Lomba / Laporan Hasil)`).toMatch(/updatepascalomba|laporanhasil|pascalomba/);
    console.log(`   ✅ Detail "${contoh.nama}" terbuka (${page.url()})`);
    console.log('✅🎉 [TC-MHS-PLP-01] selesai diperiksa');
  });
});