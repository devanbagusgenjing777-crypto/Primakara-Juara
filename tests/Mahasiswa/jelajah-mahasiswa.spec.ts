import { test, expect, type Locator, type Page } from '@playwright/test';
import { KATEGORI, TINGKAT, LOMBA_CONTOH, PENCARIAN, KATA_TIDAK_ADA } from '../data/jelajah-mahasiswa.data';

// Menu Jelajah (Mahasiswa): /jelajah. Login memakai sesi mahasiswa dari auth.setup.ts.
// TC-MHS-046: lomba dari semua tingkat | TC-MHS-047: lomba dari semua kategori | TC-MHS-048: tampilan halaman Jelajah

type Kartu = { href: string; nama: string; kategori: string; tingkat: string; teks: string };

const POLA_KATEGORI = /^(akademik|non-?\s?akademik)$/i;
const POLA_TINGKAT = /^(internasional|nasional|lokal)$/i;
const POLA_STATUS = /^(dibuka|ditutup|segera|berakhir|akan dibuka)/i;

// huruf kecil tanpa spasi/tanda baca: "Non-Akademik" = "non-akademik" = "Non Akademik"
const kunci = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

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

// Semua kartu hasil filter/pencarian saat ini, lintas halaman (?page=). Berhenti kalau halaman tidak memberi kartu baru.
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
      throw new Error(`Filter/pencarian tidak ada di URL (${awal}): halaman 1 berisi ${kartu.length}, tampilan tadi ${tampil}`);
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

// Daftar lengkap tanpa filter, dibaca sekali lalu dipakai ulang (data tidak berubah selama run)
let cacheSemua: Kartu[] | null = null;
async function semuaLomba(page: Page): Promise<Kartu[]> {
  if (!cacheSemua) cacheSemua = await ambilSemua(page);
  return cacheSemua;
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
  await page.waitForTimeout(500); // beri jeda supaya daftar mulai dimuat ulang
  await tungguStabil(page);
}

const filterKategori = (page: Page, v: string) => pilihFilter(page, 'Semua Kategori', v);
const filterTingkat = (page: Page, v: string) => pilihFilter(page, 'Semua Tingkat', v);

async function cariLomba(page: Page, kata: string) {
  const kolom = page.getByPlaceholder(/cari nama lomba/i);
  await kolom.fill(kata);
  await kolom.press('Enter'); // tidak masalah kalau pencarian sudah otomatis saat mengetik
  await page.waitForTimeout(800);
  await tungguStabil(page);
}

async function pastikanTidakError(page: Page) {
  await expect(page.getByText(/terjadi kesalahan|server error|something went wrong/i)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /jelajah lomba/i })).toBeVisible();
}

const himpunan = (kartu: Kartu[]) => new Set(kartu.map((k) => k.href));
const irisan = (a: Set<string>, b: Set<string>) => [...a].filter((x) => b.has(x));
const memuat = (k: Kartu, kata: string) => kunci(k.teks).includes(kunci(kata));

// Semua kartu harus sesuai filter; kartu yang tidak sesuai dilaporkan lengkap dengan namanya
function kartuTidakSesuai(kartu: Kartu[], kategori?: string, tingkat?: string): string[] {
  return kartu
    .filter((k) => (kategori && kunci(k.kategori) !== kunci(kategori)) || (tingkat && kunci(k.tingkat) !== kunci(tingkat)))
    .map((k) => `${k.nama} [kategori: ${k.kategori || '-'}, tingkat: ${k.tingkat || '-'}]`);
}

// Tampilan: elemen interaktif yang saling menimpa, teks terpotong, dan elemen keluar layar
async function periksaTataLetak(page: Page) {
  const kotak = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('button, input, textarea, select, a[href]'))
      .filter((e) => {
        const r = e.getBoundingClientRect();
        const cs = getComputedStyle(e);
        return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
      })
      .map((e) => {
        const r = e.getBoundingClientRect();
        const nama = (e.innerText || (e as HTMLInputElement).placeholder || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 30);
        return { nama, x: r.left, y: r.top, w: r.width, h: r.height, kartu: e.tagName === 'A' && /\/katalog\/\d+/.test(e.getAttribute('href') || '') };
      }),
  );
  type K = (typeof kotak)[number];
  const berisi = (p: K, q: K) => p.x <= q.x + 1 && p.y <= q.y + 1 && p.x + p.w >= q.x + q.w - 1 && p.y + p.h >= q.y + q.h - 1;
  const tumpang: string[] = [];
  for (let i = 0; i < kotak.length; i++) {
    for (let j = i + 1; j < kotak.length; j++) {
      const a = kotak[i], b = kotak[j];
      const lebar = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const tinggi = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      if (lebar <= 2 || tinggi <= 2) continue;
      if (berisi(a, b) || berisi(b, a)) continue;
      tumpang.push(`"${a.nama}" menimpa "${b.nama}"`);
    }
  }

  const terpotong = await page.evaluate(() => {
    const hasil: string[] = [];
    for (const e of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
      const cs = getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const teks = (e.innerText || '').trim();
      if (!teks) continue;
      const kliping = e.scrollWidth > e.clientWidth + 1 && (cs.overflowX === 'hidden' || cs.overflowX === 'clip' || cs.textOverflow === 'ellipsis');
      const keluar = r.right > window.innerWidth + 1 || r.left < -1;
      if (kliping || keluar) hasil.push(`${e.tagName.toLowerCase()} "${teks.replace(/\s+/g, ' ').slice(0, 40)}"${keluar ? ' (keluar layar)' : ' (teks terpotong)'}`);
    }
    if (document.documentElement.scrollWidth > window.innerWidth + 1) hasil.push('Halaman bisa digeser ke samping');
    return hasil.slice(0, 15);
  });
  return { tumpang, terpotong };
}

// ---------------------------------------------------------------
// Test
// ---------------------------------------------------------------

test.describe('Mahasiswa › Jelajah', () => {
  test.setTimeout(5 * 60_000);

  test.beforeEach(async ({ page }) => {
    await bukaJelajah(page);
  });

  // ================= TC-MHS-046 dan TC-MHS-047: isi daftar =================
  test('TC-MHS-046 TC-MHS-047 Daftar Jelajah menampilkan lomba dengan kategori dan tingkat yang dikenal', async ({ page }) => {
    const semua = await semuaLomba(page);
    const sebaranTingkat: Record<string, number> = {};
    const sebaranKategori: Record<string, number> = {};
    for (const k of semua) {
      sebaranTingkat[k.tingkat || '(tidak terbaca)'] = (sebaranTingkat[k.tingkat || '(tidak terbaca)'] || 0) + 1;
      sebaranKategori[k.kategori || '(tidak terbaca)'] = (sebaranKategori[k.kategori || '(tidak terbaca)'] || 0) + 1;
    }
    console.log(`🗂️ Jelajah berisi ${semua.length} lomba\n🌏 Sebaran tingkat: ${JSON.stringify(sebaranTingkat)}\n📂 Sebaran kategori: ${JSON.stringify(sebaranKategori)}`);

    expect(semua.length, 'Jelajah kosong, tidak ada lomba yang bisa diperiksa').toBeGreaterThan(0);
    expect.soft(semua.filter((k) => !k.tingkat).map((k) => k.nama), '❌ Ada lomba tanpa badge tingkat yang terbaca').toEqual([]);
    expect.soft(semua.filter((k) => !k.kategori).map((k) => k.nama), '❌ Ada lomba tanpa badge kategori yang terbaca').toEqual([]);
  });

  test('TC-MHS-046 TC-MHS-047 Dropdown filter berisi semua pilihan kategori dan tingkat', async ({ page }) => {
    const opsi = async (semua: string) => (await dropdown(page, semua).locator('option').allInnerTexts()).map((o) => kunci(o));
    const [k, t] = [await opsi('Semua Kategori'), await opsi('Semua Tingkat')];
    console.log(`📂 Opsi kategori: ${k.join(', ')} | 🌏 Opsi tingkat: ${t.join(', ')}`);

    for (const x of KATEGORI) expect.soft(k, `❌ Opsi kategori "${x}" tidak ada`).toContain(kunci(x));
    for (const x of TINGKAT) expect.soft(t, `❌ Opsi tingkat "${x}" tidak ada`).toContain(kunci(x));
    expect.soft(k, '❌ Opsi "Semua Kategori" tidak ada').toContain('semuakategori');
    expect.soft(t, '❌ Opsi "Semua Tingkat" tidak ada').toContain('semuatingkat');
  });

  // ================= TC-MHS-046: tingkat =================
  for (const t of TINGKAT) {
    test(`TC-MHS-046 Filter Tingkat: ${t}`, async ({ page }) => {
      const total = (await semuaLomba(page)).length;
      await filterTingkat(page, t);
      await pastikanTidakError(page);

      const hasil = await ambilSemua(page);
      console.log(`🌏 Tingkat ${t}: ${hasil.length} dari ${total} lomba`);
      expect(hasil.length, 'Hasil filter tidak boleh melebihi total').toBeLessThanOrEqual(total);
      expect(kartuTidakSesuai(hasil, undefined, t), `❌ Ada lomba yang bukan tingkat ${t}`).toEqual([]);
      if (hasil.length === 0) test.info().annotations.push({ type: 'data', description: `Tidak ada lomba tingkat ${t}` });
    });
  }

  test('TC-MHS-046 Internasional + Nasional + Lokal = total lomba dan tidak tumpang tindih', async ({ page }) => {
    const total = himpunan(await semuaLomba(page));
    const peta = new Map<string, Set<string>>();
    for (const t of TINGKAT) {
      await bukaJelajah(page);
      await filterTingkat(page, t);
      peta.set(t, himpunan(await ambilSemua(page)));
    }
    const nama = [...peta.keys()];
    for (let i = 0; i < nama.length; i++) {
      for (let j = i + 1; j < nama.length; j++) {
        const sama = irisan(peta.get(nama[i])!, peta.get(nama[j])!);
        expect.soft(sama, `❌ Lomba yang sama muncul di "${nama[i]}" dan "${nama[j]}": ${sama.join(', ')}`).toEqual([]);
      }
    }
    const jumlah = [...peta.values()].reduce((n, s) => n + s.size, 0);
    console.log(`🔢 ${nama.map((n) => `${n} ${peta.get(n)!.size}`).join(' + ')} = ${jumlah} (total ${total.size})`);
    expect.soft(jumlah, `Internasional + Nasional + Lokal (${jumlah}) harus sama dengan total (${total.size})`).toBe(total.size);
  });

  // ================= TC-MHS-047: kategori =================
  for (const k of KATEGORI) {
    test(`TC-MHS-047 Filter Kategori: ${k}`, async ({ page }) => {
      const total = (await semuaLomba(page)).length;
      await filterKategori(page, k);
      await pastikanTidakError(page);

      const hasil = await ambilSemua(page);
      console.log(`📂 Kategori ${k}: ${hasil.length} dari ${total} lomba`);
      expect(hasil.length, 'Hasil filter tidak boleh melebihi total').toBeLessThanOrEqual(total);
      expect(kartuTidakSesuai(hasil, k), `❌ Ada lomba yang bukan kategori ${k}`).toEqual([]);
      if (hasil.length === 0) test.info().annotations.push({ type: 'data', description: `Tidak ada lomba kategori ${k}` });
    });
  }

  test('TC-MHS-047 Akademik + Non-Akademik = total lomba dan tidak tumpang tindih', async ({ page }) => {
    const total = himpunan(await semuaLomba(page));
    const peta = new Map<string, Set<string>>();
    for (const k of KATEGORI) {
      await bukaJelajah(page);
      await filterKategori(page, k);
      peta.set(k, himpunan(await ambilSemua(page)));
    }
    const nama = [...peta.keys()];
    for (let i = 0; i < nama.length; i++) {
      for (let j = i + 1; j < nama.length; j++) {
        const sama = irisan(peta.get(nama[i])!, peta.get(nama[j])!);
        expect.soft(sama, `❌ Lomba yang sama muncul di "${nama[i]}" dan "${nama[j]}": ${sama.join(', ')}`).toEqual([]);
      }
    }
    const jumlah = [...peta.values()].reduce((n, s) => n + s.size, 0);
    console.log(`🔢 ${nama.map((n) => `${n} ${peta.get(n)!.size}`).join(' + ')} = ${jumlah} (total ${total.size})`);
    expect.soft(jumlah, `Akademik + Non-Akademik (${jumlah}) harus sama dengan total (${total.size})`).toBe(total.size);
  });

  // ================= Kombinasi =================
  test('TC-MHS-046 TC-MHS-047 Kombinasi Kategori + Tingkat sama dengan irisan kedua filter', async ({ page }) => {
    const total = himpunan(await semuaLomba(page));
    const satuan = async (pilih: typeof filterKategori, nilai: string) => {
      await bukaJelajah(page);
      await pilih(page, nilai);
      return himpunan(await ambilSemua(page));
    };
    const setKategori = new Map<string, Set<string>>();
    const setTingkat = new Map<string, Set<string>>();
    for (const k of KATEGORI) setKategori.set(k, await satuan(filterKategori, k));
    for (const t of TINGKAT) setTingkat.set(t, await satuan(filterTingkat, t));

    for (const k of KATEGORI) {
      for (const t of TINGKAT) {
        await bukaJelajah(page);
        await filterKategori(page, k);
        await filterTingkat(page, t);
        await pastikanTidakError(page);
        const gabungan = await ambilSemua(page);
        const harapan = irisan(setKategori.get(k)!, setTingkat.get(t)!);
        console.log(`🔗 ${k} + ${t}: ${gabungan.length} (irisan kedua filter: ${harapan.length})`);

        expect.soft(kartuTidakSesuai(gabungan, k, t), `❌ ${k} + ${t}: ada lomba yang tidak sesuai`).toEqual([]);
        expect.soft([...himpunan(gabungan)].filter((h) => !total.has(h)), `❌ ${k} + ${t}: ada lomba di luar total`).toEqual([]);
        expect.soft([...himpunan(gabungan)].sort(), `❌ Hasil ${k} + ${t} tidak sama dengan irisan filter ${k} dan filter ${t}`).toEqual(harapan.sort());
      }
    }
  });

  test('TC-MHS-046 TC-MHS-047 Lomba contoh muncul di filter yang sesuai dan tidak di filter lain', async ({ page }) => {
    const semua = await semuaLomba(page);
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

    expect(await hrefDi(contoh.kategori, contoh.tingkat), `❌ "${contoh.nama}" tidak muncul di filter ${contoh.kategori} + ${contoh.tingkat}`).toContain(contoh.href);
    expect(await hrefDi(kategoriLain, null), `❌ "${contoh.nama}" muncul di filter kategori ${kategoriLain}`).not.toContain(contoh.href);
    expect(await hrefDi(null, tingkatLain), `❌ "${contoh.nama}" muncul di filter tingkat ${tingkatLain}`).not.toContain(contoh.href);
  });

  // ================= Pencarian =================
  for (const c of PENCARIAN) {
    test(`TC-MHS-046 Pencarian: ${c.judul} ("${c.kata}")`, async ({ page }) => {
      const semua = await semuaLomba(page);
      const harapan = semua.filter((k) => memuat(k, c.kata));
      test.skip(harapan.length === 0, `Tidak ada lomba yang memuat "${c.kata}" di Jelajah, ganti kata kunci di data`);

      await cariLomba(page, c.kata);
      await pastikanTidakError(page);
      const hasil = await ambilSemua(page);
      console.log(`🔎 "${c.kata}": ${hasil.length} hasil, diharapkan minimal ${harapan.length}`);

      const hrefHasil = himpunan(hasil);
      expect(harapan.filter((k) => !hrefHasil.has(k.href)).map((k) => k.nama), `❌ Lomba yang memuat "${c.kata}" tidak muncul di hasil pencarian`).toEqual([]);
      expect.soft(hasil.filter((k) => !memuat(k, c.kata)).map((k) => k.nama), `❌ Hasil pencarian "${c.kata}" memuat lomba yang tidak mengandung kata itu di kartu`).toEqual([]);
    });
  }

  test('TC-MHS-046 Pencarian tanpa hasil menampilkan daftar kosong tanpa error', async ({ page }) => {
    await cariLomba(page, KATA_TIDAK_ADA);
    await pastikanTidakError(page);

    const kartu = await bacaKartu(page);
    console.log(`🔎 "${KATA_TIDAK_ADA}": ${kartu.length} hasil`);
    expect(kartu.map((k) => k.nama), '❌ Kata yang tidak ada seharusnya tidak menghasilkan lomba').toEqual([]);
    const pesan = await page.getByText(/tidak ada|belum ada|tidak ditemukan|kosong/i).first().isVisible().catch(() => false);
    console.log(`   ${pesan ? '✅' : 'ℹ️'} Pesan daftar kosong ${pesan ? 'tampil' : 'tidak terdeteksi'}`);
  });

  test('TC-MHS-046 Pencarian digabung dengan filter tingkat', async ({ page }) => {
    const semua = await semuaLomba(page);
    const contoh = semua.find((k) => k.tingkat);
    test.skip(!contoh, 'Tidak ada lomba dengan tingkat yang terbaca');

    const kata = contoh!.nama.split(' ')[0];
    await cariLomba(page, kata);
    await filterTingkat(page, contoh!.tingkat);
    await pastikanTidakError(page);

    const hasil = await ambilSemua(page);
    console.log(`🔎 "${kata}" + ${contoh!.tingkat}: ${hasil.length} lomba`);
    expect.soft(kartuTidakSesuai(hasil, undefined, contoh!.tingkat), `❌ Ada lomba yang bukan tingkat ${contoh!.tingkat}`).toEqual([]);
    expect.soft(hasil.filter((k) => !memuat(k, kata)).map((k) => k.nama), `❌ Ada hasil yang tidak memuat "${kata}"`).toEqual([]);
    expect.soft(himpunan(hasil).has(contoh!.href), `❌ Lomba "${contoh!.nama}" seharusnya ikut muncul`).toBe(true);
  });

  // ================= Detail lomba =================
  test('TC-MHS-046 Kartu lomba dapat dibuka dan menampilkan detail lomba', async ({ page }) => {
    const semua = await semuaLomba(page);
    test.skip(semua.length === 0, 'Jelajah kosong');
    const contoh = semua[0];

    await page.goto(contoh.href);
    await page.waitForLoadState('networkidle').catch(() => {});
    await expect(page).toHaveURL(new RegExp(contoh.href.replace(/\//g, '\\/')));
    await expect(page.locator('body')).not.toContainText(/terjadi kesalahan|server error|404/i);
    console.log(`🔎 Detail dibuka: ${contoh.nama} (${contoh.href})`);
    expect.soft(
      await page.getByText(contoh.nama.slice(0, 25), { exact: false }).first().isVisible().catch(() => false),
      `❌ Detail tidak menampilkan nama lomba "${contoh.nama}"`,
    ).toBe(true);
  });

  // ================= Reset =================
  test('TC-MHS-046 Mengembalikan filter dan pencarian ke awal menampilkan semua lomba lagi', async ({ page }) => {
    const total = (await semuaLomba(page)).length;

    await filterKategori(page, KATEGORI[0]);
    await filterTingkat(page, TINGKAT[0]);
    await cariLomba(page, PENCARIAN[0].kata);

    await pilihFilter(page, 'Semua Kategori', 'Semua Kategori');
    await pilihFilter(page, 'Semua Tingkat', 'Semua Tingkat');
    await cariLomba(page, '');

    const setelah = (await ambilSemua(page)).length;
    console.log(`↩️ Setelah reset: ${setelah} (total awal ${total})`);
    expect(setelah, 'Jumlah lomba setelah reset harus sama dengan total awal').toBe(total);
  });

  // ================= TC-MHS-048: tampilan =================
  test('TC-MHS-048 Tampilan halaman Jelajah: komponen tampil, tidak bertumpuk, tidak terpotong', async ({ page }, info) => {
    await tungguStabil(page);

    // 1. Komponen halaman
    const komponen: [string, Locator][] = [
      ['Judul "Jelajah Lomba"', page.getByRole('heading', { name: /jelajah lomba/i })],
      ['Kolom cari nama lomba atau penyelenggara', page.getByPlaceholder(/cari nama lomba/i)],
      ['Dropdown "Semua Kategori"', dropdown(page, 'Semua Kategori')],
      ['Dropdown "Semua Tingkat"', dropdown(page, 'Semua Tingkat')],
      ['Menu Jelajah di sidebar', page.getByRole('link', { name: 'Jelajah', exact: true })],
    ];
    console.log('\n🖼️ KOMPONEN HALAMAN JELAJAH');
    for (const [nama, lokator] of komponen) {
      const tampil = await lokator.first().isVisible().catch(() => false);
      console.log(`   ${tampil ? '✅' : '❌'} ${nama}`);
      expect.soft(tampil, `❌ Komponen tidak tampil: ${nama}`).toBe(true);
    }

    // 2. Isi tiap kartu: nama, kategori, tingkat, info pendaftaran
    const kartu = await bacaKartu(page);
    console.log(`   ℹ️ Kartu lomba yang tampil di halaman ini: ${kartu.length}`);
    expect.soft(kartu.length, '❌ Tidak ada kartu lomba yang tampil').toBeGreaterThan(0);
    for (const k of kartu) {
      const kurang = [
        !k.nama && 'nama lomba',
        !k.kategori && 'kategori',
        !k.tingkat && 'tingkat',
        !/pendaftaran/i.test(k.teks) && 'info pendaftaran',
      ].filter(Boolean);
      if (kurang.length) console.log(`   ❌ Kartu "${k.nama || k.href}" tidak memuat: ${kurang.join(', ')} | isi: ${k.teks}`);
      expect.soft(kurang, `❌ Kartu "${k.nama || k.href}" tidak lengkap`).toEqual([]);
    }

    // 3. Gambar poster yang gagal dimuat dicatat sebagai informasi (sering berasal dari data uji, bukan kerusakan halaman)
    const gambarRusak = await page.evaluate(() =>
      Array.from(document.images).filter((i) => i.complete && i.naturalWidth === 0).map((i) => (i.alt || i.src).slice(0, 60)),
    );
    console.log(`   ${gambarRusak.length ? '⚠️' : '✅'} Gambar poster yang gagal dimuat: ${gambarRusak.length}${gambarRusak.length ? ` (${gambarRusak.join(' | ')})` : ''}`);
    if (gambarRusak.length) {
      info.annotations.push({ type: 'gambar-rusak', description: `${gambarRusak.length} gambar poster gagal dimuat: ${gambarRusak.join(' | ')}` });
    }

    // 4. Tidak bertumpuk dan tidak terpotong
    const { tumpang, terpotong } = await periksaTataLetak(page);
    console.log(`   ${tumpang.length ? '❌' : '✅'} Tidak ada elemen yang bertumpuk${tumpang.length ? `: ${tumpang.join('; ')}` : ''}`);
    console.log(`   ${terpotong.length ? '❌' : '✅'} Tidak ada teks terpotong / keluar layar${terpotong.length ? `: ${terpotong.join('; ')}` : ''}`);
    expect.soft(tumpang, '❌ Ada elemen yang saling menimpa').toEqual([]);
    expect.soft(terpotong, '❌ Ada teks terpotong atau elemen keluar layar').toEqual([]);

    // 5. Bukti untuk penilaian manual (rapi dan jelas dinilai penguji)
    await info.attach('tampilan-jelajah-mahasiswa', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  });
});