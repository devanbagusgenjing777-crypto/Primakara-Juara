import { test, expect, type Page } from '@playwright/test';
import { KATEGORI, TINGKAT, LOMBA_CONTOH } from '../data/jelajah';

// TC-DIT-011: Memeriksa filter tingkat dan kategori lomba pada menu Jelajah (Ditmawa)
// Login memakai sesi Ditmawa dari auth.setup.ts

type Kartu = { href: string; nama: string; kategori: string; tingkat: string; teks: string };

const POLA_KATEGORI = /^(akademik|non-?\s?akademik)$/i;
const POLA_TINGKAT = /^(internasional|nasional|lokal)$/i;
const POLA_STATUS = /^(dibuka|ditutup|segera|berakhir|akan dibuka)/i;

// huruf kecil tanpa spasi/tanda baca: "Non-Akademik" = "non-akademik" = "Non Akademik"
const kunci = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');

// ---------------------------------------------------------------
// Helper
// ---------------------------------------------------------------

// Kartu lomba = link ke /katalog/{id}. Dibaca: nama, kategori, tingkat (dari badge di kartu).
async function bacaKartu(page: Page): Promise<Kartu[]> {
  const mentah = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]'))
      .map((a) => ({
        href: (a.getAttribute('href') || '').split('?')[0],
        baris: (a.innerText || '').split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean),
      }))
      .filter((x) => /\/katalog\/\d+\/?$/.test(x.href)),
  );
  const peta = new Map<string, Kartu>();
  for (const m of mentah) {
    if (peta.has(m.href)) continue;
    peta.set(m.href, {
      href: m.href,
      nama: m.baris.find((b) => !POLA_KATEGORI.test(b) && !POLA_TINGKAT.test(b) && !POLA_STATUS.test(b) && !/^pendaftaran/i.test(b)) ?? '',
      kategori: m.baris.find((b) => POLA_KATEGORI.test(b)) ?? '',
      tingkat: m.baris.find((b) => POLA_TINGKAT.test(b)) ?? '',
      teks: m.baris.join(' | '),
    });
  }
  return [...peta.values()];
}

// Tunggu daftar selesai dimuat ulang: jumlah kartu sama dua kali berturut-turut
async function tungguStabil(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  let sebelumnya = -1;
  for (let i = 0; i < 10; i++) {
    const n = (await bacaKartu(page)).length;
    if (n === sebelumnya) return;
    sebelumnya = n;
    await page.waitForTimeout(700);
  }
}

// Semua kartu hasil filter saat ini, lintas halaman (?page=). Berhenti kalau halaman tidak memberi kartu baru.
async function ambilSemua(page: Page): Promise<Kartu[]> {
  const awal = page.url();
  const tampil = (await bacaKartu(page)).length;
  const peta = new Map<string, Kartu>();
  const perHalaman: number[] = [];

  for (let p = 1; p <= 30; p++) {
    const u = new URL(awal);
    u.searchParams.set('page', String(p));
    await page.goto(u.toString());
    await tungguStabil(page);
    const kartu = await bacaKartu(page);

    // Pengaman: halaman 1 harus sama dengan tampilan sebelumnya, kalau beda filter tidak ikut tersimpan di URL
    if (p === 1 && kartu.length !== tampil) {
      throw new Error(`Filter tidak ada di URL (${awal}): halaman 1 berisi ${kartu.length}, tampilan tadi ${tampil}`);
    }
    const baru = kartu.filter((k) => !peta.has(k.href));
    if (baru.length === 0) break;
    baru.forEach((k) => peta.set(k.href, k));
    perHalaman.push(kartu.length);
  }

  console.log(`   📄 ${peta.size} lomba | per halaman: [${perHalaman.join(', ')}] | ${awal}`);
  await page.goto(awal);
  await tungguStabil(page);
  return [...peta.values()];
}

async function bukaJelajah(page: Page) {
  await page.goto('/jelajah');
  await expect(page).toHaveURL(/\/jelajah/);
  await expect(page.getByRole('heading', { name: /jelajah lomba/i })).toBeVisible();
  await tungguStabil(page);
}

// Dropdown dikenali lewat opsi default-nya ("Semua Kategori" / "Semua Tingkat")
const dropdown = (page: Page, semua: string) =>
  page.locator('select').filter({ has: page.locator('option', { hasText: semua }) }).first();

// Pilih opsi dengan pencocokan longgar (huruf besar/kecil dan tanda hubung diabaikan)
async function pilihFilter(page: Page, semua: string, pilihan: string) {
  const dd = dropdown(page, semua);
  await expect(dd, `❌ Dropdown "${semua}" tidak ditemukan`).toBeVisible();
  const opsi = (await dd.locator('option').allInnerTexts()).map((o) => o.trim());
  const cocok = opsi.find((o) => kunci(o) === kunci(pilihan));
  expect(cocok, `❌ Opsi "${pilihan}" tidak ada di dropdown "${semua}". Opsi yang ada: ${opsi.join(', ')}`).toBeDefined();
  await dd.selectOption({ label: cocok! });
  await expect(dd.locator('option:checked')).toHaveText(cocok!);
  await tungguStabil(page);
}

const filterKategori = (page: Page, nilai: string) => pilihFilter(page, 'Semua Kategori', nilai);
const filterTingkat = (page: Page, nilai: string) => pilihFilter(page, 'Semua Tingkat', nilai);

async function pastikanTidakError(page: Page) {
  await expect(page.getByText(/terjadi kesalahan|server error|something went wrong/i)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /jelajah lomba/i })).toBeVisible();
}

// Semua kartu harus sesuai filter; kartu yang tidak sesuai dilaporkan lengkap dengan namanya
function kartuTidakSesuai(kartu: Kartu[], kategori?: string, tingkat?: string): string[] {
  return kartu
    .filter((k) => (kategori && kunci(k.kategori) !== kunci(kategori)) || (tingkat && kunci(k.tingkat) !== kunci(tingkat)))
    .map((k) => `${k.nama} [kategori: ${k.kategori || '-'}, tingkat: ${k.tingkat || '-'}]`);
}

// ---------------------------------------------------------------
// Test
// ---------------------------------------------------------------

test.describe('Ditmawa › Jelajah › Filter Kategori dan Tingkat', () => {
  test.setTimeout(5 * 60_000);

  test.beforeEach(async ({ page }) => {
    await bukaJelajah(page);
  });

  // ---------------- Pilihan filter ----------------
  test('TC-DIT-011 Dropdown filter berisi semua pilihan kategori dan tingkat', async ({ page }) => {
    const opsiKategori = (await dropdown(page, 'Semua Kategori').locator('option').allInnerTexts()).map((o) => kunci(o));
    const opsiTingkat = (await dropdown(page, 'Semua Tingkat').locator('option').allInnerTexts()).map((o) => kunci(o));
    console.log(`📂 Opsi kategori: ${opsiKategori.join(', ')} | 🌏 Opsi tingkat: ${opsiTingkat.join(', ')}`);

    for (const k of KATEGORI) expect.soft(opsiKategori, `❌ Opsi kategori "${k}" tidak ada`).toContain(kunci(k));
    for (const t of TINGKAT) expect.soft(opsiTingkat, `❌ Opsi tingkat "${t}" tidak ada`).toContain(kunci(t));
    expect.soft(opsiKategori, '❌ Opsi "Semua Kategori" tidak ada').toContain('semuakategori');
    expect.soft(opsiTingkat, '❌ Opsi "Semua Tingkat" tidak ada').toContain('semuatingkat');
  });

  // ---------------- Kategori ----------------
  for (const k of KATEGORI) {
    test(`TC-DIT-011 Filter Kategori: ${k}`, async ({ page }) => {
      const total = (await ambilSemua(page)).length;
      await filterKategori(page, k);
      await pastikanTidakError(page);

      const hasil = await ambilSemua(page);
      console.log(`📂 Kategori ${k}: ${hasil.length} dari ${total} lomba`);
      expect(hasil.length, 'Hasil filter tidak boleh melebihi total').toBeLessThanOrEqual(total);
      expect(kartuTidakSesuai(hasil, k), `❌ Ada lomba yang bukan kategori ${k}`).toEqual([]);
      if (hasil.length === 0) test.info().annotations.push({ type: 'data', description: `Tidak ada lomba kategori ${k}` });
    });
  }

  test('TC-DIT-011 Jumlah Akademik + Non-Akademik = total lomba', async ({ page }) => {
    const total = (await ambilSemua(page)).length;
    let jumlah = 0;
    for (const k of KATEGORI) {
      await filterKategori(page, k);
      const n = (await ambilSemua(page)).length;
      console.log(`📂 ${k}: ${n}`);
      jumlah += n;
    }
    console.log(`📂 Jumlah ${jumlah} (total ${total})`);
    expect(jumlah, `Akademik + Non-Akademik (${jumlah}) harus sama dengan total (${total})`).toBe(total);
  });

  // ---------------- Tingkat ----------------
  for (const t of TINGKAT) {
    test(`TC-DIT-011 Filter Tingkat: ${t}`, async ({ page }) => {
      const total = (await ambilSemua(page)).length;
      await filterTingkat(page, t);
      await pastikanTidakError(page);

      const hasil = await ambilSemua(page);
      console.log(`🌏 Tingkat ${t}: ${hasil.length} dari ${total} lomba`);
      expect(hasil.length).toBeLessThanOrEqual(total);
      expect(kartuTidakSesuai(hasil, undefined, t), `❌ Ada lomba yang bukan tingkat ${t}`).toEqual([]);
      if (hasil.length === 0) test.info().annotations.push({ type: 'data', description: `Tidak ada lomba tingkat ${t}` });
    });
  }

  test('TC-DIT-011 Jumlah Internasional + Nasional + Lokal = total lomba', async ({ page }) => {
    const total = (await ambilSemua(page)).length;
    let jumlah = 0;
    for (const t of TINGKAT) {
      await filterTingkat(page, t);
      const n = (await ambilSemua(page)).length;
      console.log(`🌏 ${t}: ${n}`);
      jumlah += n;
    }
    console.log(`🌏 Jumlah ${jumlah} (total ${total})`);
    expect(jumlah, `Internasional + Nasional + Lokal (${jumlah}) harus sama dengan total (${total})`).toBe(total);
  });

  // ---------------- Kombinasi kategori + tingkat ----------------
  for (const k of KATEGORI) {
    for (const t of TINGKAT) {
      test(`TC-DIT-011 Kombinasi ${k} + ${t}`, async ({ page }) => {
        await filterKategori(page, k);
        await filterTingkat(page, t);
        await pastikanTidakError(page);

        const hasil = await ambilSemua(page);
        console.log(`🔗 ${k} + ${t}: ${hasil.length} lomba`);
        expect(kartuTidakSesuai(hasil, k, t), `❌ Ada lomba yang tidak sesuai ${k} + ${t}`).toEqual([]);
        if (hasil.length === 0) test.info().annotations.push({ type: 'data', description: `Tidak ada lomba ${k} + ${t}` });
      });
    }
  }

  // ---------------- Lomba contoh muncul di filter yang sesuai saja ----------------
  test('TC-DIT-011 Lomba contoh muncul di filter yang sesuai dan tidak di filter lain', async ({ page }) => {
    const semua = await ambilSemua(page);
    const contoh = semua.find((k) => kunci(k.teks).includes(kunci(LOMBA_CONTOH))) ?? semua[0];
    test.skip(!contoh, 'Tidak ada lomba di Jelajah');
    expect(contoh.kategori && contoh.tingkat, `❌ Kategori/tingkat kartu "${contoh.nama}" tidak terbaca: ${contoh.teks}`).toBeTruthy();
    console.log(`🎯 Lomba contoh: ${contoh.nama} [${contoh.kategori}, ${contoh.tingkat}] (${contoh.href})`);

    const kategoriLain = KATEGORI.find((k) => kunci(k) !== kunci(contoh.kategori))!;
    const tingkatLain = TINGKAT.find((t) => kunci(t) !== kunci(contoh.tingkat))!;

    const hrefDi = async (kategori: string | null, tingkat: string | null) => {
      await bukaJelajah(page);
      if (kategori) await filterKategori(page, kategori);
      if (tingkat) await filterTingkat(page, tingkat);
      return (await ambilSemua(page)).map((k) => k.href);
    };

    // sesuai: harus muncul
    expect(await hrefDi(contoh.kategori, contoh.tingkat), `❌ "${contoh.nama}" tidak muncul di filter ${contoh.kategori} + ${contoh.tingkat}`).toContain(contoh.href);
    // kategori lain: tidak boleh muncul
    expect(await hrefDi(kategoriLain, null), `❌ "${contoh.nama}" muncul di filter kategori ${kategoriLain}`).not.toContain(contoh.href);
    // tingkat lain: tidak boleh muncul
    expect(await hrefDi(null, tingkatLain), `❌ "${contoh.nama}" muncul di filter tingkat ${tingkatLain}`).not.toContain(contoh.href);
  });

  // ---------------- Reset ----------------
  test('TC-DIT-011 Mengembalikan filter ke "Semua" menampilkan semua lomba lagi', async ({ page }) => {
    const total = (await ambilSemua(page)).length;

    await filterKategori(page, KATEGORI[0]);
    await filterTingkat(page, TINGKAT[0]);
    const terfilter = (await ambilSemua(page)).length;
    console.log(`🔗 Setelah filter ${KATEGORI[0]} + ${TINGKAT[0]}: ${terfilter} dari ${total}`);

    await pilihFilter(page, 'Semua Kategori', 'Semua Kategori');
    await pilihFilter(page, 'Semua Tingkat', 'Semua Tingkat');
    const setelahReset = (await ambilSemua(page)).length;
    console.log(`↩️ Setelah reset: ${setelahReset} (total awal ${total})`);
    expect(setelahReset, 'Jumlah lomba setelah reset harus sama dengan total awal').toBe(total);
  });
});