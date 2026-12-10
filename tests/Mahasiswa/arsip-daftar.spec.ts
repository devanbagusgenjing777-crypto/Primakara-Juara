// =====================================================================
// Lomba — Arsip | tipe: Fungsional (role MAHASISWA)
// Melihat lomba yang telah selesai diarsipkan
// Langkah   : 1. Buka menu Lomba.
//             2. Pilih Arsip.
//             3. Periksa daftar lomba.
// Ekspektasi: Sistem menampilkan lomba yang telah selesai dan masuk arsip.
// Jalankan  : npx playwright test tests/mahasiswa/arsip-daftar.spec.ts --project=mahasiswa --reporter=list
// Hanya MEMBACA data (membuka daftar, filter status, dan satu detail lomba).
// =====================================================================
import { test, expect, type Page } from '@playwright/test';

// ===================== DATA (ubah di sini bila label berbeda) =====================
const URL_DASHBOARD = '/dashboard';
const URL_ARSIP = '/lomba/arsip';
const URL_PENGAJUAN = '/lomba';

const STATUS_ARSIP = ['Selesai', 'Ditolak', 'Tidak Lolos Final']; // status lomba yang sudah selesai/berakhir & masuk arsip
const STATUS_NON_ARSIP = [
  'Draft',
  'Diajukan',
  'Disetujui',
  'Menunggu Laporan Hasil',
  'Menunggu Finalisasi',
]; // seharusnya TIDAK ada di menu Arsip

const POLA_LOMBA = '^/lomba/\\d+(/|$)';
const PESAN_KOSONG = /belum ada|tidak ada/i;
const PESAN_GALAT = /terjadi kesalahan|server error|something went wrong|404|tidak ditemukan halaman|not found/i;

const langkah = (m: string) => console.log(`   ➡️  ${m}`);

// ===================== PEMBACA =====================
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

type Kartu = { href: string; nama: string; status: string; tanggal: string; teks: string[] };

// Membaca semua kartu lomba di halaman yang sedang terbuka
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

      hasil.push({
        href,
        baris: (el.innerText || '')
          .split('\n')
          .map((s) => s.replace(/\s+/g, ' ').trim())
          .filter(Boolean),
      });
    }
    return hasil;
  }, POLA_LOMBA);

  const dikenal = [...STATUS_ARSIP, ...STATUS_NON_ARSIP];
  return mentah.map((m) => {
    const barisStatus = m.baris.find((b) =>
      dikenal.some(
        (s) =>
          kunci(b) === kunci(s) ||
          new RegExp(`^${s}\\s+langkah\\s*\\d+\\s*/\\s*\\d+$`, 'i').test(b),
      ),
    );
    const status = barisStatus
      ? dikenal.find((s) => kunci(barisStatus).startsWith(kunci(s))) ?? ''
      : '';
    const sisa = m.baris.filter((b) => b !== barisStatus);
    const tanggal = sisa.find((b) => /\d{4}-\d{2}-\d{2}|\d{1,2}\s+\w{3,}\s+\d{4}/.test(b)) ?? '';
    return { href: m.href, nama: sisa[0] ?? '', status, tanggal, teks: m.baris };
  });
}

// Membaca semua kartu lintas halaman (?page=) sampai habis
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

// Memilih opsi pada dropdown <select> ("Semua Status") bila tersedia
async function cobaFilterStatus(page: Page, statusTarget: string): Promise<boolean> {
  const select = page.getByRole('combobox').filter({ hasText: /semua status/i }).first();
  if (!(await select.isVisible().catch(() => false))) return false;

  await select.selectOption({ label: statusTarget }).catch(() => {});
  await tungguIsiStabil(page);
  return true;
}

// ===================== TES =====================
test.describe('Lomba — Arsip', () => {
  test.describe.configure({ timeout: 240_000 });

  test('TC-MHS-ARS-01 Melihat lomba yang telah selesai diarsipkan', async ({ page }) => {
    console.log('\n📦 [TC-MHS-ARS-01] Melihat lomba yang telah selesai diarsipkan');

    // 1) Buka menu Lomba
    langkah('1. Buka menu Lomba (dari Dashboard)');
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
      await page.waitForTimeout(500);
    }

    // 2) Pilih Arsip
    langkah('2. Pilih Arsip');
    await expect(
      linkArsip.first(),
      '❌ Submenu "Arsip" tidak ditemukan di sidebar menu Lomba',
    ).toBeVisible();
    await linkArsip.first().click();
    await tungguIsiStabil(page);

    console.log(`   📌 Halaman terbuka: ${page.url()}`);
    await expect(page, '❌ Menu Arsip tidak membuka halaman /lomba/arsip').toHaveURL(/\/lomba\/arsip/);
    await expect(page.getByText(PESAN_GALAT), '❌ Halaman Arsip menampilkan pesan galat').toHaveCount(0);
    await expect
      .soft(page.getByRole('heading', { name: /arsip/i }).first(), '❌ Judul "Arsip" tidak tampil')
      .toBeVisible();
    await expect
      .soft(
        page.getByText(/selesai dan terkunci dari perubahan/i).first(),
        '❌ Subjudul informasi Arsip tidak tampil',
      )
      .toBeVisible();

    // 3) Periksa daftar lomba
    langkah('3. Periksa daftar lomba (semua halaman)');
    const { kartu, perHalaman } = await bacaDaftar(page, URL_ARSIP);

    const rekap = new Map<string, number>();
    kartu.forEach((k) =>
      rekap.set(k.status || '(tanpa status)', (rekap.get(k.status || '(tanpa status)') ?? 0) + 1),
    );
    console.log(`   📄 ${kartu.length} lomba di Arsip | per halaman: [${perHalaman.join(', ')}]`);
    for (const [s, n] of rekap) console.log(`   • ${s}: ${n}`);
    kartu
      .slice(0, 8)
      .forEach((k, i) =>
        console.log(`   ${i + 1}. ${k.nama} | ${k.status || '-'} | ${k.tanggal || '-'} | ${k.href}`),
      );
    if (kartu.length > 8) console.log(`   … dan ${kartu.length - 8} lomba lain`);

    if (kartu.length === 0) {
      const teks = (await barisHalaman(page)).join('\n');
      expect(teks, '❌ Tidak ada lomba di Arsip, tetapi halaman juga tidak menampilkan pesan kosong').toMatch(
        PESAN_KOSONG,
      );
      test.skip(true, 'Belum ada lomba yang masuk ke Arsip.');
    }

    // Ekspektasi: semua lomba di Arsip berstatus selesai/final (tidak ada Draft/Diajukan/Disetujui/Menunggu)
    for (const k of kartu) {
      expect.soft(k.nama.length, `❌ Kartu ${k.href} tidak punya nama lomba`).toBeGreaterThan(0);
      expect.soft(k.status, `❌ Kartu "${k.nama}" (${k.href}) tidak punya badge status yang dikenal`).not.toBe('');
      if (k.status) {
        expect
          .soft(
            STATUS_ARSIP,
            `❌ Lomba "${k.nama}" (${k.href}) berstatus "${k.status}": bukan status arsip, seharusnya tidak ada di menu Arsip`,
          )
          .toContain(k.status);
      }
    }

    const salah = kartu.filter((k) => k.status && !STATUS_ARSIP.includes(k.status));
    console.log(
      `   ${salah.length === 0 ? '✅' : '❌'} Semua lomba berstatus ${STATUS_ARSIP.join(' / ')}${salah.length ? ` — salah: ${salah.length}` : ''}`,
    );

    // Uji filter dropdown "Semua Status" bila ada lomba berstatus "Selesai"
    const contoh = kartu.find((k) => k.status === 'Selesai') ?? kartu[0];
    await page.goto(URL_ARSIP);
    await tungguIsiStabil(page);
    if (contoh.status && (await cobaFilterStatus(page, contoh.status))) {
      const hasilFilter = await bacaHalamanIni(page);
      console.log(`   🔎 Filter status "${contoh.status}": ${hasilFilter.length} lomba tampil di halaman 1`);
      for (const k of hasilFilter) {
        expect
          .soft(
            k.status,
            `❌ Setelah difilter "${contoh.status}", lomba "${k.nama}" (${k.href}) berstatus "${k.status}"`,
          )
          .toBe(contoh.status);
      }
    }

    // Lomba yang sudah masuk Arsip tidak boleh muncul di menu Pengajuan (/lomba)
    await page.goto(URL_PENGAJUAN);
    await tungguIsiStabil(page);
    const diPengajuan = new Set((await bacaHalamanIni(page)).map((k) => k.href));
    const tumpang = kartu.filter((k) => diPengajuan.has(k.href)).map((k) => k.href);
    console.log(
      `   ${tumpang.length === 0 ? '✅' : '❌'} Tidak ada lomba Arsip yang tampil di Pengajuan${tumpang.length ? `: ${tumpang.join(', ')}` : ''}`,
    );
    expect.soft(tumpang, '❌ Ada lomba yang tampil sekaligus di Pengajuan dan Arsip').toEqual([]);

    // Detail lomba arsip bisa dibuka dan memuat nama serta status yang sama
    await page.goto(contoh.href);
    await tungguIsiStabil(page);
    await expect(page.getByText(PESAN_GALAT), `❌ Detail ${contoh.href} menampilkan pesan galat`).toHaveCount(0);

    const detail = kunci((await barisHalaman(page)).join(' '));
    expect
      .soft(detail, `❌ Detail ${contoh.href} tidak memuat nama "${contoh.nama}"`)
      .toContain(kunci(contoh.nama));
    if (contoh.status) {
      expect
        .soft(detail, `❌ Detail ${contoh.href} tidak memuat status "${contoh.status}"`)
        .toContain(kunci(contoh.status));
    }

    console.log(`   ✅ Detail "${contoh.nama}" (${contoh.status || '-'}) terbuka (${page.url()})`);
    console.log('✅🎉 [TC-MHS-ARS-01] selesai diperiksa');
  });
});