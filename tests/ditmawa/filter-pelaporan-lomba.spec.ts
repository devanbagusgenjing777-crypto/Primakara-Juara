import { test, expect, type Page } from '@playwright/test';
import { KATEGORI, TINGKAT, STATUS, SEMUA_BADGE, PENCARIAN, KATA_TIDAK_ADA, KATA_KOMBINASI, STATUS_KOMBINASI } from '../data/filter-pelaporan-lomba.data';

// TC-DIT-018: Mencari dan melihat data pelaporan lomba (Ditmawa)
// Menu: Lomba > Pelaporan. Login memakai sesi Ditmawa dari auth.setup.ts.
// Hanya MEMBACA data (tidak mengubah apa pun).

type Kartu = { href: string; raw: string; nama: string; status: string; teks: string };

// huruf kecil tanpa spasi/tanda baca: "Non-Akademik" = "non-akademik" = "Non Akademik"
const kunci = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

// Alamat menu Pelaporan milik Ditmawa. Dicoba berurutan; kalau tidak ada yang cocok, lewat menu di sidebar.
const KANDIDAT_URL = ['/kemahasiswaan/lomba/pelaporan', '/kemahasiswaan/pelaporan'];

// ---------------------------------------------------------------
// Helper
// ---------------------------------------------------------------

// Kartu pelaporan = link ke .../lomba/{id}. Teks kartu diambil dari pembungkus terkecil
// yang hanya memuat satu lomba (naik dari link sampai sebelum bertemu kartu lain atau kolom cari/dropdown).
async function bacaKartu(page: Page): Promise<Kartu[]> {
  const mentah = await page.evaluate(() => {
    const rx = /\/lomba\/\d+\/?$/;
    const hrefOf = (a: HTMLAnchorElement) => (a.getAttribute('href') || '').split('?')[0];
    const tautan = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')).filter((a) => rx.test(hrefOf(a)) && !a.closest('aside, nav, header'));
    const keluar: { href: string; raw: string; baris: string[] }[] = [];
    const sudah = new Set<string>();
    for (const a of tautan) {
      const href = hrefOf(a);
      if (sudah.has(href)) continue;
      sudah.add(href);
      let el: HTMLElement = a;
      while (el.parentElement && el.parentElement !== document.body) {
        const induk = el.parentElement;
        if (induk.querySelector('input, select')) break; // sudah sampai area filter
        const hrefs = new Set(
          Array.from(induk.querySelectorAll<HTMLAnchorElement>('a[href]'))
            .map(hrefOf)
            .filter((h) => rx.test(h)),
        );
        if (hrefs.size !== 1) break; // sudah memuat kartu lain
        el = induk;
      }
      keluar.push({
        href,
        raw: a.getAttribute('href') || '',
        baris: (el.innerText || '')
          .split('\n')
          .map((s) => s.replace(/\s+/g, ' ').trim())
          .filter(Boolean),
      });
    }
    return keluar;
  });

  return mentah.map((m) => {
    const status = m.baris.find((b) => SEMUA_BADGE.some((s) => kunci(s) === kunci(b))) ?? '';
    const nama = m.baris.filter((b) => b !== status && !/^(tolak|setujui)$/i.test(b))[0] ?? '';
    return { href: m.href, raw: m.raw, nama, status, teks: m.baris.join(' | ') };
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

  console.log(`   📄 ${peta.size} lomba | per halaman: [${perHalaman.join(', ')}] | ${awal}`);
  await page.goto(awal);
  await tungguStabil(page);
  return [...peta.values()];
}

// Daftar lengkap tanpa filter, dibaca sekali lalu dipakai ulang (data tidak berubah selama run)
let cacheSemua: Kartu[] | null = null;
async function semuaPelaporan(page: Page): Promise<Kartu[]> {
  if (!cacheSemua) cacheSemua = await ambilSemua(page);
  return cacheSemua;
}

const judulHalaman = (page: Page) => page.getByRole('heading', { name: 'Pelaporan', exact: true });

async function bukaPelaporan(page: Page) {
  // 1) alamat langsung
  for (const url of KANDIDAT_URL) {
    await page.goto(url);
    if (
      await judulHalaman(page)
        .waitFor({ state: 'visible', timeout: 6_000 })
        .then(
          () => true,
          () => false,
        )
    ) {
      await tungguStabil(page);
      return;
    }
  }
  // 2) lewat sidebar: Lomba > Pelaporan
  await page.goto('/dashboard');
  await page.waitForLoadState('networkidle').catch(() => {});
  const menu = page
    .getByRole('link', { name: /^\s*Pelaporan\s*$/i })
    .or(page.getByText(/^\s*Pelaporan\s*$/i))
    .first();
  if (
    !(await menu.waitFor({ state: 'visible', timeout: 5_000 }).then(
      () => true,
      () => false,
    ))
  ) {
    await page
      .getByText(/^\s*Lomba\s*$/i)
      .first()
      .click(); // buka menu induk
  }
  await menu.click();
  await expect(judulHalaman(page), '❌ Halaman "Pelaporan" tidak terbuka (alamat langsung maupun lewat sidebar)').toBeVisible();
  await tungguStabil(page);
}

// Dropdown dikenali lewat opsi default-nya ("Semua Kategori" / "Semua Tingkat" / "Semua Status")
const dropdown = (page: Page, semua: string) =>
  page
    .locator('select')
    .filter({ has: page.locator('option', { hasText: semua }) })
    .first();

const opsiDropdown = async (page: Page, semua: string) => (await dropdown(page, semua).locator('option').allInnerTexts()).map((o) => o.trim());

// Pilih opsi dengan pencocokan longgar (huruf besar/kecil dan tanda hubung diabaikan)
async function pilihFilter(page: Page, semua: string, pilihan: string) {
  const dd = dropdown(page, semua);
  await expect(dd, `❌ Dropdown "${semua}" tidak ditemukan`).toBeVisible();
  const opsi = await opsiDropdown(page, semua);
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
  await expect(judulHalaman(page)).toBeVisible();
}

const himpunan = (kartu: Kartu[]) => new Set(kartu.map((k) => k.href));
const irisan = (a: Set<string>, b: Set<string>) => [...a].filter((x) => b.has(x));
const memuat = (k: Kartu, kata: string) => kunci(k.teks).includes(kunci(kata));
const berstatus = (k: Kartu, badge: string[]) => badge.some((b) => kunci(b) === kunci(k.status));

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
  const baris = await page.locator('table tbody tr').evaluateAll((trs) => trs.map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => ((td as HTMLElement).innerText || '').replace(/\s+/g, ' ').trim())));
  return { header, baris };
}

// ---------------------------------------------------------------
// Test
// ---------------------------------------------------------------

test.describe('Ditmawa › Pelaporan › Filter dan Pencarian', () => {
  test.setTimeout(10 * 60_000);

  test.beforeEach(async ({ page }) => {
    await bukaPelaporan(page);
  });

  // ---------------- Halaman & pilihan filter ----------------
  test('TC-DIT-018 Halaman Pelaporan tampil dengan daftar lomba dan semua filter', async ({ page }, info) => {
    console.log(`🌐 Halaman Pelaporan: ${page.url()}`);
    await info.attach('pelaporan-awal', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
    await pastikanTidakError(page);
    await expect(page.getByPlaceholder(/cari nama lomba/i), '❌ Kolom pencarian tidak ada').toBeVisible();
    for (const semua of ['Semua Kategori', 'Semua Tingkat', 'Semua Status']) {
      await expect.soft(dropdown(page, semua), `❌ Dropdown "${semua}" tidak ditemukan`).toBeVisible();
    }
    const kartu = await bacaKartu(page);
    console.log(`📋 Kartu di halaman 1: ${kartu.length}`);
    kartu.slice(0, 5).forEach((k) => console.log(`   • [${k.status || '?'}] ${k.nama}`));
    expect(kartu.length, '❌ Tidak ada kartu pelaporan yang terbaca di halaman 1').toBeGreaterThan(0);
    kartu.forEach((k) => expect.soft(k.status, `❌ Kartu "${k.nama}" tanpa badge status yang dikenal`).not.toBe(''));
  });

  test('TC-DIT-018 Dropdown filter berisi pilihan kategori, tingkat, dan status', async ({ page }, info) => {
    const opsi = async (semua: string) => (await opsiDropdown(page, semua)).map((o) => kunci(o));
    const [k, t, s] = [await opsi('Semua Kategori'), await opsi('Semua Tingkat'), await opsi('Semua Status')];
    console.log(`📂 Kategori: ${k.join(', ')}\n🌏 Tingkat: ${t.join(', ')}\n📌 Status: ${s.join(', ')}`);

    for (const x of KATEGORI) expect.soft(k, `❌ Opsi kategori "${x}" tidak ada`).toContain(kunci(x));
    for (const x of TINGKAT) expect.soft(t, `❌ Opsi tingkat "${x}" tidak ada`).toContain(kunci(x));
    for (const x of STATUS) {
      const ada = s.includes(kunci(x.pilihan));
      if (x.wajib) expect.soft(s, `❌ Opsi status "${x.pilihan}" tidak ada`).toContain(kunci(x.pilihan));
      else if (!ada) {
        console.log(`   ℹ️ Opsi status "${x.pilihan}" tidak ada di menu Pelaporan (opsional, tidak dianggap gagal)`);
        info.annotations.push({ type: 'opsi-tidak-ada', description: `Status "${x.pilihan}" tidak ada di dropdown Pelaporan` });
      }
    }
  });

  // ---------------- Status (diperiksa lewat badge di kartu) ----------------
  for (const st of STATUS.filter((x) => x.wajib)) {
    test(`TC-DIT-018 Filter Status: ${st.pilihan}`, async ({ page }, info) => {
      const ada = (await opsiDropdown(page, 'Semua Status')).some((o) => kunci(o) === kunci(st.pilihan));
      expect(ada, `❌ Opsi status "${st.pilihan}" wajib ada di dropdown Pelaporan`).toBe(true);

      const total = await semuaPelaporan(page);
      const harapan = total.filter((k) => berstatus(k, st.badge)).length;

      await filterStatus(page, st.pilihan);
      await pastikanTidakError(page);
      const hasil = await ambilSemua(page);
      console.log(`📌 Status ${st.pilihan}: ${hasil.length} lomba (di daftar lengkap ada ${harapan} berbadge itu)`);
      if (hasil.length === 0) info.annotations.push({ type: 'data', description: `Tidak ada lomba berstatus ${st.pilihan}` });

      const salah = hasil.filter((k) => !berstatus(k, st.badge)).map((k) => `${k.nama} [${k.status || 'status tidak terbaca'}]`);
      expect.soft(salah, `❌ Ada lomba dengan status selain ${st.badge.join('/')}`).toEqual([]);
      expect.soft(hasil.length, `❌ Filter "${st.pilihan}" menampilkan ${hasil.length} lomba, padahal di daftar lengkap ada ${harapan} berbadge itu`).toBe(harapan);
    });
  }

  test('TC-DIT-018 Hasil antar status tidak tumpang tindih dan tidak melebihi total', async ({ page }, info) => {
    const total = await semuaPelaporan(page);
    const hrefTotal = himpunan(total);
    const adaOpsi = (await opsiDropdown(page, 'Semua Status')).map(kunci);
    const peta = new Map<string, Set<string>>();

    for (const st of STATUS.filter((x) => x.wajib && adaOpsi.includes(kunci(x.pilihan)))) {
      await bukaPelaporan(page);
      await filterStatus(page, st.pilihan);
      peta.set(st.pilihan, himpunan(await ambilSemua(page)));
    }

    let jumlah = 0;
    const namaStatus = [...peta.keys()];
    for (let i = 0; i < namaStatus.length; i++) {
      jumlah += peta.get(namaStatus[i])!.size;
      for (let j = i + 1; j < namaStatus.length; j++) {
        const sama = irisan(peta.get(namaStatus[i])!, peta.get(namaStatus[j])!);
        expect.soft(sama, `❌ Lomba yang sama muncul di status "${namaStatus[i]}" dan "${namaStatus[j]}": ${sama.join(', ')}`).toEqual([]);
      }
    }
    console.log(`📌 Jumlah semua status ${jumlah} (total tanpa filter ${total.length})`);
    expect.soft(jumlah, `Jumlah semua status (${jumlah}) melebihi total lomba (${total.length})`).toBeLessThanOrEqual(total.length);
    if (jumlah < total.length) {
      const pesan = `${total.length - jumlah} lomba di daftar lengkap tidak muncul di filter status mana pun yang diuji`;
      console.log(`   ℹ️ ${pesan}`);
      info.annotations.push({ type: 'informasi', description: pesan });
    }

    const diLuarTotal = [...peta.values()].flatMap((s) => [...s]).filter((h) => !hrefTotal.has(h));
    expect.soft(diLuarTotal, '❌ Ada lomba di hasil filter status yang tidak ada di daftar tanpa filter').toEqual([]);
  });

  // ---------------- Kategori dan Tingkat (kartu tidak menampilkan keduanya) ----------------
  for (const [nama, pilih, daftar] of [
    ['Kategori', filterKategori, KATEGORI],
    ['Tingkat', filterTingkat, TINGKAT],
  ] as const) {
    for (const nilai of daftar) {
      test(`TC-DIT-018 Filter ${nama}: ${nilai}`, async ({ page }, info) => {
        const total = await semuaPelaporan(page);
        await pilih(page, nilai);
        await pastikanTidakError(page);

        const hasil = await ambilSemua(page);
        console.log(`${nama === 'Kategori' ? '📂' : '🌏'} ${nama} ${nilai}: ${hasil.length} dari ${total.length} lomba`);
        const luar = hasil.filter((k) => !himpunan(total).has(k.href)).map((k) => k.nama);
        expect(luar, `❌ Ada lomba di hasil filter yang tidak ada di daftar tanpa filter`).toEqual([]);
        expect.soft(hasil.length, `❌ Hasil filter (${hasil.length}) melebihi total (${total.length})`).toBeLessThanOrEqual(total.length);
        if (hasil.length === 0) info.annotations.push({ type: 'data', description: `Tidak ada lomba ${nama.toLowerCase()} ${nilai}` });
      });
    }

    test(`TC-DIT-018 ${daftar.join(' + ')} = total lomba dan tidak tumpang tindih`, async ({ page }) => {
      const total = himpunan(await semuaPelaporan(page));
      const peta = new Map<string, Set<string>>();
      for (const nilai of daftar) {
        await bukaPelaporan(page);
        await pilih(page, nilai);
        peta.set(nilai, himpunan(await ambilSemua(page)));
      }
      const nama2 = [...peta.keys()];
      for (let i = 0; i < nama2.length; i++) {
        for (let j = i + 1; j < nama2.length; j++) {
          const sama = irisan(peta.get(nama2[i])!, peta.get(nama2[j])!);
          expect.soft(sama, `❌ Lomba yang sama muncul di "${nama2[i]}" dan "${nama2[j]}": ${sama.join(', ')}`).toEqual([]);
        }
      }
      const jumlah = [...peta.values()].reduce((n, s) => n + s.size, 0);
      console.log(`🔢 ${nama2.map((n) => `${n} ${peta.get(n)!.size}`).join(' + ')} = ${jumlah} (total ${total.size})`);
      expect.soft(jumlah, `${daftar.join(' + ')} (${jumlah}) harus sama dengan total (${total.size})`).toBe(total.size);
    });

    // Cek isi kolom di tampilan tabel (kalau tabel punya kolomnya). Hanya halaman pertama.
    for (const nilai of daftar) {
      test(`TC-DIT-018 Tampilan tabel: ${nama} ${nilai} hanya menampilkan baris yang sesuai`, async ({ page }) => {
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

  // ---------------- Kombinasi filter ----------------
  test('TC-DIT-018 Kombinasi Kategori + Tingkat sama dengan irisan kedua filter', async ({ page }) => {
    const total = himpunan(await semuaPelaporan(page));
    const satuan = async (pilih: typeof filterKategori, nilai: string) => {
      await bukaPelaporan(page);
      await pilih(page, nilai);
      return himpunan(await ambilSemua(page));
    };
    const setKategori = new Map<string, Set<string>>();
    const setTingkat = new Map<string, Set<string>>();
    for (const k of KATEGORI) setKategori.set(k, await satuan(filterKategori, k));
    for (const t of TINGKAT) setTingkat.set(t, await satuan(filterTingkat, t));

    for (const k of KATEGORI) {
      for (const t of TINGKAT) {
        await bukaPelaporan(page);
        await filterKategori(page, k);
        await filterTingkat(page, t);
        await pastikanTidakError(page);
        const gabungan = himpunan(await ambilSemua(page));
        const harapan = irisan(setKategori.get(k)!, setTingkat.get(t)!);
        console.log(`🔗 ${k} + ${t}: ${gabungan.size} (irisan kedua filter: ${harapan.length})`);

        expect
          .soft(
            [...gabungan].filter((h) => !total.has(h)),
            `❌ ${k} + ${t}: ada lomba di luar total`,
          )
          .toEqual([]);
        expect.soft([...gabungan].sort(), `❌ Hasil ${k} + ${t} tidak sama dengan irisan filter ${k} dan filter ${t}`).toEqual(harapan.sort());
      }
    }
  });

  test(`TC-DIT-018 Kombinasi Status + Kategori + Tingkat: status tetap sesuai (${STATUS_KOMBINASI})`, async ({ page }) => {
    await filterStatus(page, STATUS_KOMBINASI);
    await filterKategori(page, KATEGORI[0]);
    await filterTingkat(page, TINGKAT[0]);
    await pastikanTidakError(page);

    const hasil = await ambilSemua(page);
    console.log(`🔗 ${STATUS_KOMBINASI} + ${KATEGORI[0]} + ${TINGKAT[0]}: ${hasil.length} lomba`);
    expect(
      hasil.filter((k) => kunci(k.status) !== kunci(STATUS_KOMBINASI)).map((k) => `${k.nama} [${k.status}]`),
      `❌ Ada lomba yang bukan ${STATUS_KOMBINASI}`,
    ).toEqual([]);
  });

  // ---------------- Pencarian ----------------
  for (const c of PENCARIAN) {
    test(`TC-DIT-018 Pencarian: ${c.judul} ("${c.kata}")`, async ({ page }) => {
      const semua = await semuaPelaporan(page);
      const harapan = semua.filter((k) => memuat(k, c.kata));
      test.skip(harapan.length === 0, `Tidak ada lomba yang memuat "${c.kata}" di daftar Pelaporan, ganti kata kunci di data`);

      await cariLomba(page, c.kata);
      await pastikanTidakError(page);
      const hasil = await ambilSemua(page);
      const hrefHasil = himpunan(hasil);
      console.log(`🔎 "${c.kata}": ${hasil.length} hasil, diharapkan minimal ${harapan.length}`);

      const hilang = harapan.filter((k) => !hrefHasil.has(k.href)).map((k) => k.nama);
      expect(hilang, `❌ Lomba yang memuat "${c.kata}" tidak muncul di hasil pencarian`).toEqual([]);

      const takRelevan = hasil.filter((k) => !memuat(k, c.kata)).map((k) => k.nama);
      expect.soft(takRelevan, `❌ Hasil pencarian "${c.kata}" memuat lomba yang tidak mengandung kata itu di kartu`).toEqual([]);
    });
  }

  test('TC-DIT-018 Pencarian tanpa hasil menampilkan daftar kosong tanpa error', async ({ page }) => {
    await cariLomba(page, KATA_TIDAK_ADA);
    await pastikanTidakError(page);

    const kartu = await bacaKartu(page);
    console.log(`🔎 "${KATA_TIDAK_ADA}": ${kartu.length} hasil`);
    expect(
      kartu.map((k) => k.nama),
      '❌ Kata yang tidak ada seharusnya tidak menghasilkan lomba',
    ).toEqual([]);
    const pesan = await page
      .getByText(/tidak ada|belum ada|tidak ditemukan|kosong/i)
      .first()
      .isVisible()
      .catch(() => false);
    console.log(`   ${pesan ? '✅' : 'ℹ️'} Pesan daftar kosong ${pesan ? 'tampil' : 'tidak terdeteksi'}`);
  });

  test(`TC-DIT-018 Pencarian digabung dengan filter status (${STATUS_KOMBINASI})`, async ({ page }) => {
    const semua = await semuaPelaporan(page);
    const st = STATUS.find((x) => x.pilihan === STATUS_KOMBINASI)!;
    test.skip(!semua.some((k) => memuat(k, KATA_KOMBINASI) && berstatus(k, st.badge)), `Tidak ada lomba "${KATA_KOMBINASI}" berstatus ${STATUS_KOMBINASI}`);

    await cariLomba(page, KATA_KOMBINASI);
    await filterStatus(page, STATUS_KOMBINASI);
    await pastikanTidakError(page);

    const hasil = await ambilSemua(page);
    const harapan = semua.filter((k) => memuat(k, KATA_KOMBINASI) && berstatus(k, st.badge)).length;
    console.log(`🔎 "${KATA_KOMBINASI}" + ${STATUS_KOMBINASI}: ${hasil.length} lomba (diharapkan ${harapan})`);
    expect
      .soft(
        hasil.filter((k) => !berstatus(k, st.badge)).map((k) => `${k.nama} [${k.status}]`),
        `❌ Ada lomba yang bukan ${STATUS_KOMBINASI}`,
      )
      .toEqual([]);
    expect
      .soft(
        hasil.filter((k) => !memuat(k, KATA_KOMBINASI)).map((k) => k.nama),
        `❌ Ada hasil yang tidak memuat "${KATA_KOMBINASI}"`,
      )
      .toEqual([]);
    expect.soft(hasil.length, `❌ Jumlah hasil (${hasil.length}) tidak sama dengan yang diharapkan (${harapan})`).toBe(harapan);
  });

  // ---------------- Melihat detail (langkah 4 TC-DIT-018) ----------------
  test('TC-DIT-018 Membuka salah satu data pelaporan menampilkan detailnya', async ({ page }, info) => {
    const kartu = await bacaKartu(page);
    test.skip(kartu.length === 0, 'Tidak ada data pelaporan untuk dibuka');
    const k = kartu[0];
    const id = k.href.match(/\/lomba\/(\d+)/)![1];
    console.log(`🔍 Membuka: [${k.status}] ${k.nama} (#${id})`);

    await page.locator(`a[href="${k.raw}"]`).first().click();
    await expect(page, `❌ Setelah klik kartu, alamat tidak berpindah ke detail lomba #${id}`).toHaveURL(new RegExp(`/lomba/${id}(/|\\?|$)`));
    await page.waitForLoadState('networkidle').catch(() => {});
    await info.attach('detail-pelaporan', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });

    await expect(page.getByText(/terjadi kesalahan|server error|something went wrong|404|not found/i)).toHaveCount(0);
    const teks = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    expect.soft(kunci(teks).includes(kunci(k.nama)), `❌ Detail tidak menampilkan nama lomba "${k.nama}"`).toBe(true);
    expect.soft(kunci(teks).includes(kunci(k.status)), `❌ Detail tidak menampilkan status "${k.status}" yang sama dengan kartu`).toBe(true);
    console.log(`   ✅ Detail tampil: ${page.url()}`);
  });

  // ---------------- Reset ----------------
  test('TC-DIT-018 Mengembalikan filter dan pencarian ke awal menampilkan semua lomba lagi', async ({ page }) => {
    const total = (await semuaPelaporan(page)).length;

    await filterKategori(page, KATEGORI[0]);
    await filterTingkat(page, TINGKAT[0]);
    await cariLomba(page, KATA_KOMBINASI);

    await pilihFilter(page, 'Semua Kategori', 'Semua Kategori');
    await pilihFilter(page, 'Semua Tingkat', 'Semua Tingkat');
    await cariLomba(page, '');

    const setelah = (await ambilSemua(page)).length;
    console.log(`↩️ Setelah reset: ${setelah} (total awal ${total})`);
    expect(setelah, 'Jumlah lomba setelah reset harus sama dengan total awal').toBe(total);
  });
});
