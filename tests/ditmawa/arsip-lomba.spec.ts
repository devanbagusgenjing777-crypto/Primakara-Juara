import { test, expect, type Page } from '@playwright/test';
import { KATEGORI, TINGKAT, STATUS, BADGE_FINAL, SEMUA_BADGE, PENCARIAN, KATA_TIDAK_ADA } from '../data/arsip-lomba.data';

// TC-DIT-019: Memeriksa data lomba yang telah diarsipkan (Ditmawa)
// Menu: Lomba > Arsip (/kemahasiswaan/lomba/arsip). Login memakai sesi Ditmawa dari auth.setup.ts.

type Kartu = { href: string; nama: string; status: string; teks: string };

// huruf kecil tanpa spasi/tanda baca: "Non-Akademik" = "non-akademik" = "Non Akademik"
const kunci = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const URL_ARSIP = '/kemahasiswaan/lomba/arsip';

// ---------------------------------------------------------------
// Helper
// ---------------------------------------------------------------

// Kartu = link ke /kemahasiswaan/lomba/{id}. Teks kartu diambil dari pembungkus terkecil
// yang hanya memuat satu lomba (naik dari link sampai bertemu kartu lain atau area filter).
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
    const nama = m.baris.filter((b) => b !== status)[0] ?? '';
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

  console.log(`   📄 ${peta.size} lomba | per halaman: [${perHalaman.join(', ')}] | ${awal}`);
  await page.goto(awal);
  await tungguStabil(page);
  return [...peta.values()];
}

// Daftar lengkap tanpa filter, dibaca sekali lalu dipakai ulang (data tidak berubah selama run)
let cacheSemua: Kartu[] | null = null;
async function semuaArsip(page: Page): Promise<Kartu[]> {
  if (!cacheSemua) cacheSemua = await ambilSemua(page);
  return cacheSemua;
}

async function bukaArsip(page: Page) {
  await page.goto(URL_ARSIP);
  await expect(page).toHaveURL(/\/kemahasiswaan\/lomba\/arsip/);
  await expect(page.getByRole('heading', { name: 'Arsip', exact: true })).toBeVisible();
  await tungguStabil(page);
}

// Dropdown dikenali lewat opsi default-nya ("Semua Kategori" / "Semua Tingkat" / "Semua Status")
const dropdown = (page: Page, semua: string) =>
  page.locator('select').filter({ has: page.locator('option', { hasText: semua }) }).first();

const opsiDropdown = async (page: Page, semua: string) =>
  (await dropdown(page, semua).locator('option').allInnerTexts()).map((o) => o.trim());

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
  await expect(page.getByRole('heading', { name: 'Arsip', exact: true })).toBeVisible();
}

const himpunan = (kartu: Kartu[]) => new Set(kartu.map((k) => k.href));
const irisan = (a: Set<string>, b: Set<string>) => [...a].filter((x) => b.has(x));
const memuat = (k: Kartu, kata: string) => kunci(k.teks).includes(kunci(kata));
const statusFinal = (s: string) => BADGE_FINAL.some((b) => kunci(b) === kunci(s));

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

test.describe('Ditmawa › Arsip Lomba', () => {
  test.setTimeout(10 * 60_000);

  test.beforeEach(async ({ page }) => {
    await bukaArsip(page);
  });

  // ================= Isi arsip =================
  test('TC-DIT-019 Halaman Arsip tampil dan semua lomba berstatus final', async ({ page }) => {
    await expect(page.getByText(/telah selesai dan terkunci/i)).toBeVisible();
    const semua = await semuaArsip(page);
    const sebaran: Record<string, number> = {};
    for (const k of semua) sebaran[k.status || '(tidak terbaca)'] = (sebaran[k.status || '(tidak terbaca)'] || 0) + 1;
    console.log(`🗄️ Arsip berisi ${semua.length} lomba | sebaran status: ${JSON.stringify(sebaran)}`);

    expect(semua.length, 'Arsip kosong, tidak ada lomba yang bisa diperiksa').toBeGreaterThan(0);
    const bukanFinal = semua.filter((k) => !statusFinal(k.status)).map((k) => `${k.nama} [${k.status || 'status tidak terbaca'}]`);
    expect(bukanFinal, `❌ Ada lomba di Arsip yang belum berstatus final (${BADGE_FINAL.join('/')})`).toEqual([]);
  });

  test('TC-DIT-019 Setiap kartu Arsip memuat nama lomba, mahasiswa, tanggal, dan universitas', async ({ page }) => {
    const semua = await semuaArsip(page);
    const cacat = semua
      .filter((k) => !k.nama || !/\d{4}-\d{2}-\d{2}/.test(k.teks) || !/university|universitas/i.test(k.teks) || k.teks.split(' | ').length < 4)
      .map((k) => k.teks);
    expect(cacat, '❌ Ada kartu Arsip dengan informasi tidak lengkap').toEqual([]);
  });

  // ================= Arsip terkunci =================
  test('TC-DIT-019 Kartu di Arsip tidak punya tombol aksi (Setujui, Tolak, Edit, Hapus)', async ({ page }) => {
    await tungguStabil(page);
    const aksi = (
      await page.locator('main button, main a, button, a').evaluateAll((els) =>
        els.map((e) => ((e as HTMLElement).innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean),
      )
    ).filter((t) => /^(setujui|tolak|edit|ubah|hapus)$/i.test(t));
    console.log(`🔒 Tombol aksi di halaman Arsip: ${aksi.length ? aksi.join(', ') : '(tidak ada)'}`);
    expect(aksi, '❌ Ada tombol aksi pada lomba di Arsip, padahal arsip seharusnya terkunci').toEqual([]);
  });

  test('TC-DIT-019 Detail lomba di Arsip dapat dibuka', async ({ page }) => {
    const semua = await semuaArsip(page);
    test.skip(semua.length === 0, 'Arsip kosong');
    const contoh = semua.find((k) => k.status === 'Selesai') ?? semua[0];

    await page.goto(contoh.href);
    await page.waitForLoadState('networkidle').catch(() => {});
    await expect(page).toHaveURL(new RegExp(contoh.href.replace(/\//g, '\\/')));
    await expect(page.locator('body')).not.toContainText(/terjadi kesalahan|server error|404|tidak ditemukan/i);
    console.log(`🔎 Detail dibuka: ${contoh.nama} (${contoh.href})`);
  });

  // Arsip "terkunci dari perubahan": kalau tombol Edit ada, form yang terbuka tidak boleh bisa diisi dan disimpan.
  // Test ini TIDAK menekan Simpan, jadi tidak ada data yang berubah.
  test('TC-DIT-019 Lomba di Arsip terkunci: Edit tidak membuka form yang bisa disimpan', async ({ page }, info) => {
    const semua = await semuaArsip(page);
    test.skip(semua.length === 0, 'Arsip kosong');
    const contoh = semua.find((k) => k.status === 'Selesai') ?? semua[0];

    await page.goto(contoh.href);
    await page.waitForLoadState('networkidle').catch(() => {});

    const edit = page.getByRole('link', { name: /^edit$/i }).or(page.getByRole('button', { name: /^edit$/i })).first();
    if (!(await edit.isVisible().catch(() => false))) {
      console.log('🔒 Tidak ada tombol Edit di detail lomba Arsip: terkunci');
      return;
    }

    console.log(`⚠️ Tombol Edit TAMPIL di detail lomba Arsip: ${contoh.nama} (${contoh.href}). Memeriksa isi form...`);
    info.annotations.push({ type: 'temuan', description: 'Tombol Edit tampil di detail lomba berstatus final (Arsip)' });

    await edit.click();
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(1_500);
    console.log(`   ➡️ URL setelah klik Edit: ${page.url()}`);

    // Nama setiap kolom yang masih bisa diisi (label, aria-label, placeholder, atau name) sebagai bukti laporan
    const kolom = await page
      .locator('input:not([type=hidden]):not([type=file]):not([disabled]):not([readonly]), textarea:not([disabled]):not([readonly]), select:not([disabled])')
      .evaluateAll((els) =>
        els.map((e) => {
          const el = e as HTMLInputElement;
          const nama = (el.labels && el.labels[0]?.innerText) || el.getAttribute('aria-label') || el.placeholder || el.name || el.tagName.toLowerCase();
          return nama.replace(/\s+/g, ' ').trim().slice(0, 40);
        }),
      );
    const dapatDiisi = kolom.length;

    const simpan = page.getByRole('button', { name: /simpan/i }).first();
    const adaSimpan = await simpan.isVisible().catch(() => false);
    const simpanAktif = adaSimpan && (await simpan.isEnabled().catch(() => false));
    console.log(`   ✍️ Kolom yang bisa diisi: ${dapatDiisi} | tombol Simpan: ${adaSimpan ? (simpanAktif ? 'aktif' : 'nonaktif') : 'tidak ada'}`);
    console.log(`   📝 Daftar kolom: ${kolom.join(' | ')}`);
    await info.attach('edit-di-arsip', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });

    expect(
      dapatDiisi > 0 && simpanAktif,
      `❌ Lomba ${contoh.nama} (${contoh.href}) berstatus ${contoh.status} di Arsip, tetapi tombol Edit membuka form yang bisa diisi (${dapatDiisi} kolom) dan tombol Simpan aktif. Arsip seharusnya terkunci dari perubahan.`,
    ).toBe(false);
  });

  // ================= Status =================
  for (const st of STATUS) {
    test(`TC-DIT-019 Filter Status: ${st.pilihan}${st.final ? '' : ' (belum final, tidak boleh ada di Arsip)'}`, async ({ page }) => {
      const opsi = await opsiDropdown(page, 'Semua Status');
      const ada = opsi.some((o) => kunci(o) === kunci(st.pilihan));
      console.log(`📌 Opsi status di Arsip: ${opsi.join(', ')}`);

      if (!ada && !st.final) {
        test.skip(true, `Opsi "${st.pilihan}" tidak ada di filter Arsip (wajar, status belum final)`);
        return;
      }

      await filterStatus(page, st.pilihan);
      await pastikanTidakError(page);
      const hasil = await ambilSemua(page);
      console.log(`📌 Status ${st.pilihan}: ${hasil.length} lomba`);

      if (!st.final) {
        expect(hasil.map((k) => `${k.nama} [${k.status}]`), `❌ Arsip memuat lomba berstatus ${st.pilihan}, padahal belum final`).toEqual([]);
        return;
      }
      if (hasil.length === 0) {
        test.info().annotations.push({ type: 'data', description: `Tidak ada lomba berstatus ${st.pilihan} di Arsip` });
        return;
      }
      const salah = hasil.filter((k) => !st.badge.some((b) => kunci(b) === kunci(k.status))).map((k) => `${k.nama} [${k.status || 'status tidak terbaca'}]`);
      expect(salah, `❌ Ada lomba dengan status selain ${st.badge.join('/')}`).toEqual([]);
    });
  }

  test('TC-DIT-019 Hasil antar status tidak tumpang tindih dan tidak melebihi total Arsip', async ({ page }) => {
    const total = await semuaArsip(page);
    const hrefTotal = himpunan(total);
    const peta = new Map<string, Set<string>>();

    for (const st of STATUS.filter((s) => s.final)) {
      await bukaArsip(page);
      await filterStatus(page, st.pilihan);
      peta.set(st.pilihan, himpunan(await ambilSemua(page)));
    }

    const nama = [...peta.keys()];
    for (let i = 0; i < nama.length; i++) {
      for (let j = i + 1; j < nama.length; j++) {
        const sama = irisan(peta.get(nama[i])!, peta.get(nama[j])!);
        expect.soft(sama, `❌ Lomba yang sama muncul di status "${nama[i]}" dan "${nama[j]}": ${sama.join(', ')}`).toEqual([]);
      }
    }
    const jumlah = [...peta.values()].reduce((n, s) => n + s.size, 0);
    console.log(`📌 ${nama.map((n) => `${n} ${peta.get(n)!.size}`).join(' + ')} = ${jumlah} (total Arsip ${total.length})`);
    expect.soft(jumlah, `Jumlah status final (${jumlah}) harus sama dengan total Arsip (${total.length}), karena semua isi Arsip berstatus final`).toBe(total.length);

    const diLuar = [...peta.values()].flatMap((s) => [...s]).filter((h) => !hrefTotal.has(h));
    expect.soft(diLuar, '❌ Ada lomba di hasil filter status yang tidak ada di daftar tanpa filter').toEqual([]);
  });

  // ================= Kategori dan Tingkat (kartu tidak menampilkan keduanya) =================
  for (const [nama, pilih, daftar] of [
    ['Kategori', filterKategori, KATEGORI],
    ['Tingkat', filterTingkat, TINGKAT],
  ] as const) {
    for (const nilai of daftar) {
      test(`TC-DIT-019 Filter ${nama}: ${nilai}`, async ({ page }) => {
        const total = await semuaArsip(page);
        await pilih(page, nilai);
        await pastikanTidakError(page);

        const hasil = await ambilSemua(page);
        console.log(`${nama === 'Kategori' ? '📂' : '🌏'} ${nama} ${nilai}: ${hasil.length} dari ${total.length} lomba`);
        const luar = hasil.filter((k) => !himpunan(total).has(k.href)).map((k) => k.nama);
        expect(luar, '❌ Ada lomba di hasil filter yang tidak ada di daftar tanpa filter').toEqual([]);
        expect(hasil.filter((k) => !statusFinal(k.status)).map((k) => `${k.nama} [${k.status}]`), '❌ Hasil filter memuat lomba yang belum final').toEqual([]);
        if (hasil.length === 0) test.info().annotations.push({ type: 'data', description: `Tidak ada lomba ${nama.toLowerCase()} ${nilai} di Arsip` });
      });
    }

    test(`TC-DIT-019 ${daftar.join(' + ')} = total Arsip dan tidak tumpang tindih`, async ({ page }) => {
      const total = himpunan(await semuaArsip(page));
      const peta = new Map<string, Set<string>>();
      for (const nilai of daftar) {
        await bukaArsip(page);
        await pilih(page, nilai);
        peta.set(nilai, himpunan(await ambilSemua(page)));
      }
      const n2 = [...peta.keys()];
      for (let i = 0; i < n2.length; i++) {
        for (let j = i + 1; j < n2.length; j++) {
          const sama = irisan(peta.get(n2[i])!, peta.get(n2[j])!);
          expect.soft(sama, `❌ Lomba yang sama muncul di "${n2[i]}" dan "${n2[j]}": ${sama.join(', ')}`).toEqual([]);
        }
      }
      const jumlah = [...peta.values()].reduce((n, s) => n + s.size, 0);
      console.log(`🔢 ${n2.map((n) => `${n} ${peta.get(n)!.size}`).join(' + ')} = ${jumlah} (total ${total.size})`);
      expect.soft(jumlah, `${daftar.join(' + ')} (${jumlah}) harus sama dengan total (${total.size})`).toBe(total.size);
    });

    // Cek isi kolom di tampilan tabel (kalau tabel punya kolomnya). Hanya halaman pertama.
    for (const nilai of daftar) {
      test(`TC-DIT-019 Tampilan tabel: ${nama} ${nilai} hanya menampilkan baris yang sesuai`, async ({ page }) => {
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

  // ================= Kombinasi =================
  test('TC-DIT-019 Kombinasi Kategori + Tingkat sama dengan irisan kedua filter', async ({ page }) => {
    const total = himpunan(await semuaArsip(page));
    const satuan = async (pilih: typeof filterKategori, nilai: string) => {
      await bukaArsip(page);
      await pilih(page, nilai);
      return himpunan(await ambilSemua(page));
    };
    const setKategori = new Map<string, Set<string>>();
    const setTingkat = new Map<string, Set<string>>();
    for (const k of KATEGORI) setKategori.set(k, await satuan(filterKategori, k));
    for (const t of TINGKAT) setTingkat.set(t, await satuan(filterTingkat, t));

    for (const k of KATEGORI) {
      for (const t of TINGKAT) {
        await bukaArsip(page);
        await filterKategori(page, k);
        await filterTingkat(page, t);
        await pastikanTidakError(page);
        const gabungan = himpunan(await ambilSemua(page));
        const harapan = irisan(setKategori.get(k)!, setTingkat.get(t)!);
        console.log(`🔗 ${k} + ${t}: ${gabungan.size} (irisan kedua filter: ${harapan.length})`);

        expect.soft([...gabungan].filter((h) => !total.has(h)), `❌ ${k} + ${t}: ada lomba di luar total`).toEqual([]);
        expect.soft([...gabungan].sort(), `❌ Hasil ${k} + ${t} tidak sama dengan irisan filter ${k} dan filter ${t}`).toEqual(harapan.sort());
      }
    }
  });

  test('TC-DIT-019 Kombinasi Status Selesai + Kategori + Tingkat: status tetap sesuai', async ({ page }) => {
    await filterStatus(page, 'Selesai');
    await filterKategori(page, KATEGORI[0]);
    await filterTingkat(page, TINGKAT[0]);
    await pastikanTidakError(page);

    const hasil = await ambilSemua(page);
    console.log(`🔗 Selesai + ${KATEGORI[0]} + ${TINGKAT[0]}: ${hasil.length} lomba`);
    expect(hasil.filter((k) => kunci(k.status) !== kunci('Selesai')).map((k) => `${k.nama} [${k.status}]`), '❌ Ada lomba yang bukan Selesai').toEqual([]);
  });

  // ================= Pencarian =================
  for (const c of PENCARIAN) {
    test(`TC-DIT-019 Pencarian: ${c.judul} ("${c.kata}")`, async ({ page }) => {
      const semua = await semuaArsip(page);
      const harapan = semua.filter((k) => memuat(k, c.kata));
      test.skip(harapan.length === 0, `Tidak ada lomba di Arsip yang memuat "${c.kata}", ganti kata kunci di data`);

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

  test('TC-DIT-019 Pencarian tanpa hasil menampilkan daftar kosong tanpa error', async ({ page }) => {
    await cariLomba(page, KATA_TIDAK_ADA);
    await pastikanTidakError(page);

    const kartu = await bacaKartu(page);
    console.log(`🔎 "${KATA_TIDAK_ADA}": ${kartu.length} hasil`);
    expect(kartu.map((k) => k.nama), '❌ Kata yang tidak ada seharusnya tidak menghasilkan lomba').toEqual([]);
    const pesan = await page.getByText(/tidak ada|belum ada|tidak ditemukan|kosong/i).first().isVisible().catch(() => false);
    console.log(`   ${pesan ? '✅' : 'ℹ️'} Pesan daftar kosong ${pesan ? 'tampil' : 'tidak terdeteksi'}`);
  });

  test('TC-DIT-019 Pencarian digabung dengan filter status Selesai', async ({ page }) => {
    const semua = await semuaArsip(page);
    const kata = PENCARIAN[0].kata;
    test.skip(!semua.some((k) => memuat(k, kata) && k.status === 'Selesai'), `Tidak ada lomba Selesai yang memuat "${kata}"`);

    await cariLomba(page, kata);
    await filterStatus(page, 'Selesai');
    await pastikanTidakError(page);

    const hasil = await ambilSemua(page);
    console.log(`🔎 "${kata}" + Selesai: ${hasil.length} lomba`);
    expect.soft(hasil.filter((k) => kunci(k.status) !== kunci('Selesai')).map((k) => `${k.nama} [${k.status}]`), '❌ Ada lomba yang bukan Selesai').toEqual([]);
    expect.soft(hasil.filter((k) => !memuat(k, kata)).map((k) => k.nama), `❌ Ada hasil yang tidak memuat "${kata}"`).toEqual([]);
  });

  // ================= Reset =================
  test('TC-DIT-019 Mengembalikan filter dan pencarian ke awal menampilkan semua lomba Arsip lagi', async ({ page }) => {
    const total = (await semuaArsip(page)).length;

    await filterKategori(page, KATEGORI[0]);
    await filterTingkat(page, TINGKAT[0]);
    await filterStatus(page, 'Selesai');
    await cariLomba(page, PENCARIAN[0].kata);

    await pilihFilter(page, 'Semua Kategori', 'Semua Kategori');
    await pilihFilter(page, 'Semua Tingkat', 'Semua Tingkat');
    await pilihFilter(page, 'Semua Status', 'Semua Status');
    await cariLomba(page, '');

    const setelah = (await ambilSemua(page)).length;
    console.log(`↩️ Setelah reset: ${setelah} (total awal ${total})`);
    expect(setelah, 'Jumlah lomba setelah reset harus sama dengan total awal').toBe(total);
  });
});