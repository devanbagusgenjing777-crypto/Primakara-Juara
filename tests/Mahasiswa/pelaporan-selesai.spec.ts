// =====================================================================
// Lomba — Pelaporan | tipe: Fungsional (role MAHASISWA)
// Melihat lomba yang telah melalui proses pelaporan
// Langkah   : 1. Buka Pelaporan.
//             2. Periksa data lomba yang telah dilaporkan.
// Ekspektasi: Sistem menampilkan data lomba yang telah melalui proses
//             pelaporan sesuai status aktual.
// Jalankan  : npx playwright test tests/mahasiswa/pelaporan-selesai.spec.ts --project=mahasiswa --reporter=list
// Hanya MEMBACA data (membuka daftar, filter status, dan detail lomba).
// =====================================================================
import { test, expect, type Page } from '@playwright/test';

// ===================== DATA (ubah di sini bila label berbeda) =====================
const URL_DASHBOARD = '/dashboard';
const URL_PELAPORAN = '/lomba/pelaporan';
const URL_PENGAJUAN = '/lomba';

const STATUS_SEDANG_PELAPORAN = ['Menunggu Laporan Hasil', 'Menunggu Finalisasi'];
const STATUS_TELAH_DILAPORKAN = ['Selesai', 'Tidak Lolos Final']; // status pasca-pelaporan yang sudah selesai/final
const STATUS_PRA_PELAPORAN = ['Draft', 'Diajukan', 'Disetujui', 'Ditolak']; // seharusnya TIDAK ada di Pelaporan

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

  const dikenal = [...STATUS_TELAH_DILAPORKAN, ...STATUS_SEDANG_PELAPORAN, ...STATUS_PRA_PELAPORAN];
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

// Memilih opsi pada dropdown filter status ("Semua Status") bila tersedia
async function cobaFilterStatus(page: Page, statusTarget: string): Promise<boolean> {
  const trigger = page
    .getByRole('combobox')
    .filter({ hasText: /semua status/i })
    .or(page.getByRole('button', { name: /semua status/i }))
    .or(page.getByText(/^Semua Status$/i))
    .first();

  if (!(await trigger.isVisible().catch(() => false))) return false;

  const tag = await trigger.evaluate((el) => el.tagName.toLowerCase()).catch(() => '');
  if (tag === 'select') {
    await trigger.selectOption({ label: statusTarget }).catch(() => {});
    await tungguIsiStabil(page);
    return true;
  }

  await trigger.click();
  const opsi = page
    .getByRole('option', { name: new RegExp(`^${statusTarget}$`, 'i') })
    .or(page.getByText(new RegExp(`^${statusTarget}$`, 'i')).last());

  if (await opsi.isVisible().catch(() => false)) {
    await opsi.click();
    await tungguIsiStabil(page);
    return true;
  }

  await page.keyboard.press('Escape').catch(() => {});
  return false;
}

// ===================== TES =====================
test.describe('Lomba — Pelaporan', () => {
  test.describe.configure({ timeout: 240_000 });

  test('TC-MHS-PLP-02 Melihat lomba yang telah melalui proses pelaporan', async ({ page }) => {
    console.log('\n📑 [TC-MHS-PLP-02] Melihat lomba yang telah melalui proses pelaporan');

    // 1) Buka Pelaporan
    langkah('1. Buka Pelaporan (melalui menu Lomba -> Pelaporan)');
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
      await page.waitForTimeout(500);
    }

    await expect(
      linkPelaporan.first(),
      '❌ Submenu "Pelaporan" tidak ditemukan di sidebar menu Lomba',
    ).toBeVisible();
    await linkPelaporan.first().click();
    await tungguIsiStabil(page);

    console.log(`   📌 Halaman terbuka: ${page.url()}`);
    await expect(page, '❌ Menu Pelaporan tidak membuka halaman /lomba/pelaporan').toHaveURL(
      /\/lomba\/pelaporan/,
    );
    await expect(page.getByText(PESAN_GALAT), '❌ Halaman Pelaporan menampilkan pesan galat').toHaveCount(0);
    await expect
      .soft(page.getByRole('heading', { name: /pelaporan/i }).first(), '❌ Judul "Pelaporan" tidak tampil')
      .toBeVisible();

    // 2) Periksa data lomba yang telah dilaporkan
    langkah('2. Periksa data lomba yang telah dilaporkan (lintas halaman)');
    const { kartu, perHalaman } = await bacaDaftar(page, URL_PELAPORAN);

    const rekap = new Map<string, number>();
    kartu.forEach((k) =>
      rekap.set(k.status || '(tanpa status)', (rekap.get(k.status || '(tanpa status)') ?? 0) + 1),
    );
    console.log(`   📄 Total ${kartu.length} lomba di Pelaporan | per halaman: [${perHalaman.join(', ')}]`);
    for (const [s, n] of rekap) console.log(`   • ${s}: ${n}`);

    if (kartu.length === 0) {
      const teks = (await barisHalaman(page)).join('\n');
      expect(teks, '❌ Daftar kosong, tetapi halaman tidak menampilkan pesan kosong').toMatch(PESAN_KOSONG);
      test.skip(true, 'Belum ada data lomba di halaman Pelaporan.');
    }

    // Pastikan tidak ada status pra-pelaporan yang nyasar ke halaman Pelaporan
    const statusValidPelaporan = [...STATUS_SEDANG_PELAPORAN, ...STATUS_TELAH_DILAPORKAN];
    for (const k of kartu) {
      expect.soft(k.nama.length, `❌ Kartu ${k.href} tidak memiliki nama lomba`).toBeGreaterThan(0);
      expect.soft(k.status, `❌ Kartu "${k.nama}" (${k.href}) tidak memiliki badge status yang dikenal`).not.toBe('');
      if (k.status) {
        expect
          .soft(
            statusValidPelaporan,
            `❌ Lomba "${k.nama}" (${k.href}) berstatus "${k.status}", seharusnya tidak tampil di Pelaporan`,
          )
          .toContain(k.status);
      }
    }

    // Saring lomba yang telah melalui proses pelaporan (Selesai / Tidak Lolos Final)
    const telahDilaporkan = kartu.filter((k) => STATUS_TELAH_DILAPORKAN.includes(k.status));
    console.log(`   🏁 Lomba telah melalui proses pelaporan: ${telahDilaporkan.length}`);
    telahDilaporkan
      .slice(0, 8)
      .forEach((k, i) =>
        console.log(`   ${i + 1}. ${k.nama} | ${k.status} | ${k.tanggal || '-'} | ${k.href}`),
      );
    if (telahDilaporkan.length > 8) {
      console.log(`   … dan ${telahDilaporkan.length - 8} lomba lain`);
    }

    if (telahDilaporkan.length === 0) {
      test.skip(
        true,
        `Belum ada lomba yang telah melalui proses pelaporan (${STATUS_TELAH_DILAPORKAN.join(' / ')}). Selesaikan proses pelaporan/finalisasi pada salah satu lomba terlebih dahulu.`,
      );
    }

    // Uji filter dropdown "Semua Status" dengan status aktual lomba yang telah dilaporkan
    const contoh = telahDilaporkan[0];
    await page.goto(URL_PELAPORAN);
    await tungguIsiStabil(page);
    const filterDipakai = await cobaFilterStatus(page, contoh.status);
    if (filterDipakai) {
      const hasilFilter = await bacaHalamanIni(page);
      console.log(`   🔎 Filter status "${contoh.status}": ${hasilFilter.length} lomba tampil di halaman 1`);
      for (const k of hasilFilter) {
        expect
          .soft(
            k.status,
            `❌ Setelah difilter "${contoh.status}", lomba "${k.nama}" (${k.href}) masih berstatus "${k.status}"`,
          )
          .toBe(contoh.status);
      }
    }

    // Lomba yang telah dilaporkan tidak boleh muncul di menu Pengajuan (/lomba)
    await page.goto(URL_PENGAJUAN);
    await tungguIsiStabil(page);
    const diPengajuan = new Set((await bacaHalamanIni(page)).map((k) => k.href));
    const tumpang = telahDilaporkan.filter((k) => diPengajuan.has(k.href)).map((k) => k.href);
    console.log(
      `   ${tumpang.length === 0 ? '✅' : '❌'} Tidak ada lomba telah-dilaporkan di Pengajuan${tumpang.length ? `: ${tumpang.join(', ')}` : ''}`,
    );
    expect.soft(tumpang, '❌ Ada lomba yang sudah dilaporkan tetapi masih tampil di Pengajuan').toEqual([]);

    // Verifikasi detail lomba pertama yang telah dilaporkan sesuai status aktual
    await page.goto(contoh.href);
    await tungguIsiStabil(page);
    await expect(page.getByText(PESAN_GALAT), `❌ Detail ${contoh.href} menampilkan pesan galat`).toHaveCount(0);

    const detail = kunci((await barisHalaman(page)).join(' '));
    expect
      .soft(detail, `❌ Detail ${contoh.href} tidak memuat nama "${contoh.nama}"`)
      .toContain(kunci(contoh.nama));
    expect
      .soft(detail, `❌ Detail ${contoh.href} tidak memuat status aktual "${contoh.status}"`)
      .toContain(kunci(contoh.status));
    expect
      .soft(detail, `❌ Detail ${contoh.href} tidak memuat informasi pelaporan pasca-lomba`)
      .toMatch(/laporanhasil|pascalomba|finalisasi|selesai|tidaklolosfinal/);

    console.log(`   ✅ Detail "${contoh.nama}" (${contoh.status}) konsisten (${page.url()})`);
    console.log('✅🎉 [TC-MHS-PLP-02] selesai diperiksa');
  });
});