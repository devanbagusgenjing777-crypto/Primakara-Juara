import { test, expect, type Page } from '@playwright/test';
import { KATEGORI, TINGKAT, STATUS, SEMUA_BADGE, PENCARIAN, KATA_TIDAK_ADA, KATA_KOMBINASI } from '../data/filter-pengajuan-lomba.data';

// TC-DIT-012: Mencari dan memfilter pengajuan lomba mahasiswa (Ditmawa)
// Menu: Lomba > Pengajuan (/kemahasiswaan/lomba). Login memakai sesi Ditmawa dari auth.setup.ts.

type Kartu = { href: string; nama: string; status: string; teks: string };

// huruf kecil tanpa spasi/tanda baca: "Non-Akademik" = "non-akademik" = "Non Akademik"
const kunci = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const URL_PENGAJUAN = '/kemahasiswaan/lomba';

// ---------------------------------------------------------------
// Helper
// ---------------------------------------------------------------

// Kartu pengajuan = link ke /kemahasiswaan/lomba/{id}. Teks kartu diambil dari pembungkus terkecil
// yang hanya memuat satu lomba (naik dari link sampai sebelum bertemu kartu lain atau kolom cari/dropdown).
async function bacaKartu(page: Page): Promise<Kartu[]> {
  const mentah = await page.evaluate(() => {
    const rx = /\/kemahasiswaan\/lomba\/\d+\/?$/;
    const hrefOf = (a: HTMLAnchorElement) => (a.getAttribute('href') || '').split('?')[0];
    const tautan = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')).filter((a) => rx.test(hrefOf(a)));
    const keluar: { href: string; baris: string[] }[] = [];
    const sudah = new Set<string>();
    for (const a of tautan) {
      const href = hrefOf(a);
      if (sudah.has(href)) continue;
      sudah.add(href);
      let el: HTMLElement = a;
      while (el.parentElement && el.parentElement !== document.body) {
        const induk = el.parentElement;
        if (induk.querySelector('input, select')) break; // sudah sampai area filter
        const hrefs = new Set(Array.from(induk.querySelectorAll<HTMLAnchorElement>('a[href]')).map(hrefOf).filter((h) => rx.test(h)));
        if (hrefs.size !== 1) break; // sudah memuat kartu lain
        el = induk;
      }
      keluar.push({
        href,
        baris: (el.innerText || '').split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean),
      });
    }
    return keluar;
  });

  return mentah.map((m) => {
    const status = m.baris.find((b) => SEMUA_BADGE.some((s) => kunci(s) === kunci(b))) ?? '';
    const nama = m.baris.filter((b) => b !== status && !/^(tolak|setujui)$/i.test(b))[0] ?? '';
    return { href: m.href, nama, status, teks: m.baris.join(' | ') };
  });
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

  for (let p = 1; p <= 40; p++) {
    const u = new URL(awal);
    u.searchParams.set('page', String(p));
    await page.goto(u.toString());
    await tungguStabil(page);
    const kartu = await bacaKartu(page);

    // Pengaman: halaman 1 harus sama dengan tampilan sebelumnya, kalau beda filter/pencarian tidak ikut tersimpan di URL
    if (p === 1 && kartu.length !== tampil) {
      throw new Error(`Filter/pencarian tidak ada di URL (${awal}): halaman 1 berisi ${kartu.length}, tampilan tadi ${tampil}`);
    }
    const baru = kartu.filter((k) => !peta.has(k.href));
    if (baru.length === 0) break;
    baru.forEach((k) => peta.set(k.href, k));
    perHalaman.push(kartu.length);
  }

  console.log(`   📄 ${peta.size} pengajuan | per halaman: [${perHalaman.join(', ')}] | ${awal}`);
  await page.goto(awal);
  await tungguStabil(page);
  return [...peta.values()];
}

// Daftar lengkap tanpa filter, dibaca sekali lalu dipakai ulang (data tidak berubah selama run)
let cacheSemua: Kartu[] | null = null;
async function semuaPengajuan(page: Page): Promise<Kartu[]> {
  if (!cacheSemua) cacheSemua = await ambilSemua(page);
  return cacheSemua;
}

async function bukaPengajuan(page: Page) {
  await page.goto(URL_PENGAJUAN);
  await expect(page).toHaveURL(/\/kemahasiswaan\/lomba/);
  await expect(page.getByRole('heading', { name: 'Pengajuan', exact: true })).toBeVisible();
  await tungguStabil(page);
}

// Dropdown dikenali lewat opsi default-nya ("Semua Kategori" / "Semua Tingkat" / "Semua Status")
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
const filterStatus = (page: Page, v: string) => pilihFilter(page, 'Semua Status', v);

async function cariLomba(page: Page, kata: string) {
  const kolom = page.getByPlaceholder(/cari nama lomba/i);
  await kolom.fill(kata);
  await kolom.press('Enter'); // tidak masalah kalau pencarian sudah otomatis saat mengetik
  await page.waitForTimeout(800);
  await tungguStabil(page);
}

async function pastikanTidakError(page: Page) {
  await expect(page.getByText(/terjadi kesalahan|server error|something went wrong/i)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Pengajuan', exact: true })).toBeVisible();
}

const himpunan = (kartu: Kartu[]) => new Set(kartu.map((k) => k.href));
const irisan = (a: Set<string>, b: Set<string>) => [...a].filter((x) => b.has(x));
const memuat = (k: Kartu, kata: string) => kunci(k.teks).includes(kunci(kata));

// Pindah ke tampilan tabel (ikon kedua di kanan dropdown). Mengembalikan true kalau tabel tampil.
async function keTampilanTabel(page: Page): Promise<boolean> {
  const bernama = page.getByRole('button', { name: /tabel|table|daftar|list/i });
  const tombol = (await bernama.count()) > 0 ? bernama.first() : page.getByRole('button').filter({ hasText: /^$/ }).last();
  await tombol.click().catch(() => {});
  await page.waitForTimeout(800);
  await tungguStabil(page);
  return (await page.locator('table').count()) > 0;
}

async function bacaTabel(page: Page) {
  const header = (await page.locator('table thead th').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim());
  const baris = await page.locator('table tbody tr').evaluateAll((trs) =>
    trs.map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => ((td as HTMLElement).innerText || '').replace(/\s+/g, ' ').trim())),
  );
  return { header, baris };
}

// ---------------------------------------------------------------
// Test
// ---------------------------------------------------------------

test.describe('Ditmawa › Pengajuan › Filter dan Pencarian', () => {
  test.setTimeout(10 * 60_000);

  test.beforeEach(async ({ page }) => {
    await bukaPengajuan(page);
  });

  // ---------------- Pilihan filter ----------------
  test('TC-DIT-012 Dropdown filter berisi semua pilihan kategori, tingkat, dan status', async ({ page }) => {
    const opsi = async (semua: string) => (await dropdown(page, semua).locator('option').allInnerTexts()).map((o) => kunci(o));
    const [k, t, s] = [await opsi('Semua Kategori'), await opsi('Semua Tingkat'), await opsi('Semua Status')];
    console.log(`📂 Kategori: ${k.join(', ')}\n🌏 Tingkat: ${t.join(', ')}\n📌 Status: ${s.join(', ')}`);

    for (const x of KATEGORI) expect.soft(k, `❌ Opsi kategori "${x}" tidak ada`).toContain(kunci(x));
    for (const x of TINGKAT) expect.soft(t, `❌ Opsi tingkat "${x}" tidak ada`).toContain(kunci(x));
    for (const x of STATUS) expect.soft(s, `❌ Opsi status "${x.pilihan}" tidak ada`).toContain(kunci(x.pilihan));
  });

  // ---------------- Status (diperiksa lewat badge di kartu) ----------------
  for (const st of STATUS) {
    test(`TC-DIT-012 Filter Status: ${st.pilihan}`, async ({ page }) => {
      await filterStatus(page, st.pilihan);
      await pastikanTidakError(page);

      const hasil = await ambilSemua(page);
      console.log(`📌 Status ${st.pilihan}: ${hasil.length} pengajuan`);
      if (hasil.length === 0) {
        test.info().annotations.push({ type: 'data', description: `Tidak ada pengajuan berstatus ${st.pilihan}` });
        return;
      }
      const salah = hasil.filter((k) => !st.badge.some((b) => kunci(b) === kunci(k.status))).map((k) => `${k.nama} [${k.status || 'status tidak terbaca'}]`);
      expect(salah, `❌ Ada pengajuan dengan status selain ${st.badge.join('/')}`).toEqual([]);
    });
  }

  test('TC-DIT-012 Hasil antar status tidak tumpang tindih dan tidak melebihi total', async ({ page }) => {
    const total = await semuaPengajuan(page);
    const hrefTotal = himpunan(total);
    const peta = new Map<string, Set<string>>();

    for (const st of STATUS) {
      await bukaPengajuan(page);
      await filterStatus(page, st.pilihan);
      peta.set(st.pilihan, himpunan(await ambilSemua(page)));
    }

    let jumlah = 0;
    const namaStatus = [...peta.keys()];
    for (let i = 0; i < namaStatus.length; i++) {
      jumlah += peta.get(namaStatus[i])!.size;
      for (let j = i + 1; j < namaStatus.length; j++) {
        const sama = irisan(peta.get(namaStatus[i])!, peta.get(namaStatus[j])!);
        expect.soft(sama, `❌ Pengajuan yang sama muncul di status "${namaStatus[i]}" dan "${namaStatus[j]}": ${sama.join(', ')}`).toEqual([]);
      }
    }
    console.log(`📌 Jumlah semua status ${jumlah} (total tanpa filter ${total.length})`);
    expect.soft(jumlah, `Jumlah semua status (${jumlah}) melebihi total pengajuan (${total.length})`).toBeLessThanOrEqual(total.length);

    const diLuarTotal = [...peta.values()].flatMap((s) => [...s]).filter((h) => !hrefTotal.has(h));
    expect.soft(diLuarTotal, '❌ Ada pengajuan di hasil filter status yang tidak ada di daftar tanpa filter').toEqual([]);
  });

  // ---------------- Kategori dan Tingkat (kartu tidak menampilkan keduanya) ----------------
  for (const [nama, pilih, daftar] of [
    ['Kategori', filterKategori, KATEGORI],
    ['Tingkat', filterTingkat, TINGKAT],
  ] as const) {
    for (const nilai of daftar) {
      test(`TC-DIT-012 Filter ${nama}: ${nilai}`, async ({ page }) => {
        const total = await semuaPengajuan(page);
        await pilih(page, nilai);
        await pastikanTidakError(page);

        const hasil = await ambilSemua(page);
        console.log(`${nama === 'Kategori' ? '📂' : '🌏'} ${nama} ${nilai}: ${hasil.length} dari ${total.length} pengajuan`);
        const luar = hasil.filter((k) => !himpunan(total).has(k.href)).map((k) => k.nama);
        expect(luar, `❌ Ada pengajuan di hasil filter yang tidak ada di daftar tanpa filter`).toEqual([]);
        if (hasil.length === 0) test.info().annotations.push({ type: 'data', description: `Tidak ada pengajuan ${nama.toLowerCase()} ${nilai}` });
      });
    }

    test(`TC-DIT-012 ${daftar.join(' + ')} = total pengajuan dan tidak tumpang tindih`, async ({ page }) => {
      const total = himpunan(await semuaPengajuan(page));
      const peta = new Map<string, Set<string>>();
      for (const nilai of daftar) {
        await bukaPengajuan(page);
        await pilih(page, nilai);
        peta.set(nilai, himpunan(await ambilSemua(page)));
      }
      const nama2 = [...peta.keys()];
      for (let i = 0; i < nama2.length; i++) {
        for (let j = i + 1; j < nama2.length; j++) {
          const sama = irisan(peta.get(nama2[i])!, peta.get(nama2[j])!);
          expect.soft(sama, `❌ Pengajuan yang sama muncul di "${nama2[i]}" dan "${nama2[j]}": ${sama.join(', ')}`).toEqual([]);
        }
      }
      const jumlah = [...peta.values()].reduce((n, s) => n + s.size, 0);
      console.log(`🔢 ${nama2.map((n) => `${n} ${peta.get(n)!.size}`).join(' + ')} = ${jumlah} (total ${total.size})`);
      expect.soft(jumlah, `${daftar.join(' + ')} (${jumlah}) harus sama dengan total (${total.size})`).toBe(total.size);
    });

    // Cek isi kolom di tampilan tabel (kalau tabel punya kolomnya). Hanya halaman pertama.
    for (const nilai of daftar) {
      test(`TC-DIT-012 Tampilan tabel: ${nama} ${nilai} hanya menampilkan baris yang sesuai`, async ({ page }) => {
        await pilih(page, nilai);
        const adaTabel = await keTampilanTabel(page);
        test.skip(!adaTabel, 'Tampilan tabel tidak ditemukan (tombol tampilan tabel tidak terdeteksi)');

        const { header, baris } = await bacaTabel(page);
        const idx = header.findIndex((h) => new RegExp(nama, 'i').test(h));
        console.log(`🧾 Kolom tabel: ${header.join(' | ')} | baris halaman 1: ${baris.length}`);
        test.skip(idx < 0, `Tabel tidak punya kolom ${nama}`);

        const salah = baris.filter((b) => b[idx] !== undefined && kunci(b[idx]) !== kunci(nilai)).map((b) => `${b[0]} [${nama}: ${b[idx]}]`);
        expect(salah, `❌ Ada baris yang bukan ${nama} ${nilai}`).toEqual([]);
      });
    }
  }

  // ---------------- Kombinasi kategori + tingkat ----------------
  test('TC-DIT-012 Kombinasi Kategori + Tingkat sama dengan irisan kedua filter', async ({ page }) => {
    const total = himpunan(await semuaPengajuan(page));
    const satuan = async (pilih: typeof filterKategori, nilai: string) => {
      await bukaPengajuan(page);
      await pilih(page, nilai);
      return himpunan(await ambilSemua(page));
    };
    const setKategori = new Map<string, Set<string>>();
    const setTingkat = new Map<string, Set<string>>();
    for (const k of KATEGORI) setKategori.set(k, await satuan(filterKategori, k));
    for (const t of TINGKAT) setTingkat.set(t, await satuan(filterTingkat, t));

    for (const k of KATEGORI) {
      for (const t of TINGKAT) {
        await bukaPengajuan(page);
        await filterKategori(page, k);
        await filterTingkat(page, t);
        await pastikanTidakError(page);
        const gabungan = himpunan(await ambilSemua(page));
        const harapan = irisan(setKategori.get(k)!, setTingkat.get(t)!);
        console.log(`🔗 ${k} + ${t}: ${gabungan.size} (irisan kedua filter: ${harapan.length})`);

        expect.soft([...gabungan].filter((h) => !total.has(h)), `❌ ${k} + ${t}: ada pengajuan di luar total`).toEqual([]);
        expect.soft([...gabungan].sort(), `❌ Hasil ${k} + ${t} tidak sama dengan irisan filter ${k} dan filter ${t}`).toEqual(harapan.sort());
      }
    }
  });

  test('TC-DIT-012 Kombinasi Status + Kategori + Tingkat: status tetap sesuai', async ({ page }) => {
    await filterStatus(page, 'Disetujui');
    await filterKategori(page, KATEGORI[0]);
    await filterTingkat(page, TINGKAT[0]);
    await pastikanTidakError(page);

    const hasil = await ambilSemua(page);
    console.log(`🔗 Disetujui + ${KATEGORI[0]} + ${TINGKAT[0]}: ${hasil.length} pengajuan`);
    expect(hasil.filter((k) => kunci(k.status) !== kunci('Disetujui')).map((k) => `${k.nama} [${k.status}]`), '❌ Ada pengajuan yang bukan Disetujui').toEqual([]);
  });

  // ---------------- Pencarian ----------------
  for (const c of PENCARIAN) {
    test(`TC-DIT-012 Pencarian: ${c.judul} ("${c.kata}")`, async ({ page }) => {
      const semua = await semuaPengajuan(page);
      const harapan = semua.filter((k) => memuat(k, c.kata));
      test.skip(harapan.length === 0, `Tidak ada pengajuan yang memuat "${c.kata}" di daftar lengkap, ganti kata kunci di data`);

      await cariLomba(page, c.kata);
      await pastikanTidakError(page);
      const hasil = await ambilSemua(page);
      const hrefHasil = himpunan(hasil);
      console.log(`🔎 "${c.kata}": ${hasil.length} hasil, diharapkan minimal ${harapan.length}`);

      const hilang = harapan.filter((k) => !hrefHasil.has(k.href)).map((k) => k.nama);
      expect(hilang, `❌ Pengajuan yang memuat "${c.kata}" tidak muncul di hasil pencarian`).toEqual([]);

      const takRelevan = hasil.filter((k) => !memuat(k, c.kata)).map((k) => k.nama);
      expect.soft(takRelevan, `❌ Hasil pencarian "${c.kata}" memuat pengajuan yang tidak mengandung kata itu di kartu`).toEqual([]);
    });
  }

  test('TC-DIT-012 Pencarian tanpa hasil menampilkan daftar kosong tanpa error', async ({ page }) => {
    await cariLomba(page, KATA_TIDAK_ADA);
    await pastikanTidakError(page);

    const kartu = await bacaKartu(page);
    console.log(`🔎 "${KATA_TIDAK_ADA}": ${kartu.length} hasil`);
    expect(kartu.map((k) => k.nama), '❌ Kata yang tidak ada seharusnya tidak menghasilkan pengajuan').toEqual([]);
    const pesan = await page.getByText(/tidak ada|belum ada|tidak ditemukan|kosong/i).first().isVisible().catch(() => false);
    console.log(`   ${pesan ? '✅' : 'ℹ️'} Pesan daftar kosong ${pesan ? 'tampil' : 'tidak terdeteksi'}`);
  });

  test('TC-DIT-012 Pencarian digabung dengan filter status', async ({ page }) => {
    const semua = await semuaPengajuan(page);
    test.skip(!semua.some((k) => memuat(k, KATA_KOMBINASI)), `Tidak ada pengajuan yang memuat "${KATA_KOMBINASI}"`);

    await cariLomba(page, KATA_KOMBINASI);
    await filterStatus(page, 'Disetujui');
    await pastikanTidakError(page);

    const hasil = await ambilSemua(page);
    console.log(`🔎 "${KATA_KOMBINASI}" + Disetujui: ${hasil.length} pengajuan`);
    expect.soft(hasil.filter((k) => kunci(k.status) !== kunci('Disetujui')).map((k) => `${k.nama} [${k.status}]`), '❌ Ada pengajuan yang bukan Disetujui').toEqual([]);
    expect.soft(hasil.filter((k) => !memuat(k, KATA_KOMBINASI)).map((k) => k.nama), `❌ Ada hasil yang tidak memuat "${KATA_KOMBINASI}"`).toEqual([]);
  });

  // ---------------- Reset ----------------
  test('TC-DIT-012 Mengembalikan filter dan pencarian ke awal menampilkan semua pengajuan lagi', async ({ page }) => {
    const total = (await semuaPengajuan(page)).length;

    await filterKategori(page, KATEGORI[0]);
    await filterTingkat(page, TINGKAT[0]);
    await filterStatus(page, 'Disetujui');
    await cariLomba(page, KATA_KOMBINASI);

    await pilihFilter(page, 'Semua Kategori', 'Semua Kategori');
    await pilihFilter(page, 'Semua Tingkat', 'Semua Tingkat');
    await pilihFilter(page, 'Semua Status', 'Semua Status');
    await cariLomba(page, '');

    const setelah = (await ambilSemua(page)).length;
    console.log(`↩️ Setelah reset: ${setelah} (total awal ${total})`);
    expect(setelah, 'Jumlah pengajuan setelah reset harus sama dengan total awal').toBe(total);
  });
});