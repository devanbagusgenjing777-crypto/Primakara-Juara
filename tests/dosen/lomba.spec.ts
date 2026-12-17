import { test, expect, type Page } from '@playwright/test';

// Menu Lomba (Dosen Pembina): /pembimbing/lomba
// Login As sudah dilakukan di auth.setup.ts (sesi .auth/dosen.json)

const SEMUA_BADGE = [
  'Diajukan', 'Disetujui', 'Ditolak', 'Tidak Lolos Final',
  'Menunggu Laporan Hasil', 'Menunggu Finalisasi', 'Selesai',
];

// Badge yang boleh tampil di kartu untuk tiap pilihan filter Status.
// "Tidak Lolos Final" di filter bisa tampil sebagai "Ditolak" di kartu.
const STATUS = [
  { pilihan: 'Disetujui', badge: ['Disetujui'] },
  { pilihan: 'Tidak Lolos Final', badge: ['Tidak Lolos Final', 'Ditolak'] },
  { pilihan: 'Menunggu Laporan Hasil', badge: ['Menunggu Laporan Hasil'] },
  { pilihan: 'Menunggu Finalisasi', badge: ['Menunggu Finalisasi'] },
  { pilihan: 'Selesai', badge: ['Selesai'] },
];

const KATEGORI = ['Akademik', 'Non-Akademik'];
const TINGKAT = ['Internasional', 'Nasional', 'Lokal'];

// ---------------------------------------------------------------
// Helper
// ---------------------------------------------------------------

// Teks badge status semua kartu di halaman yang sedang tampil (1 kartu = 1 badge).
// <option>/<select> dikecualikan supaya isi dropdown tidak ikut terhitung.
async function badgeKartu(page: Page): Promise<string[]> {
  return page.evaluate((set) => {
    return [...document.querySelectorAll('body *')]
      .filter((e) => e.children.length === 0 && !['OPTION', 'SELECT', 'SCRIPT', 'STYLE'].includes(e.tagName))
      .map((e) => (e.textContent || '').trim())
      .filter((t) => set.includes(t));
  }, SEMUA_BADGE);
}

// Tunggu daftar selesai dimuat ulang: jumlah kartu sama dua kali berturut-turut
async function tungguStabil(page: Page) {
  await page.waitForLoadState('networkidle');
  let sebelumnya = -1;
  for (let i = 0; i < 10; i++) {
    const n = (await badgeKartu(page)).length;
    if (n === sebelumnya) return;
    sebelumnya = n;
    await page.waitForTimeout(700);
  }
}

type HasilHitung = { badge: string[]; perHalaman: number[]; url: string };

// Kartu SEMUA halaman hasil filter saat ini (pagination lewat ?page=).
// Berhenti hanya kalau halaman kosong atau isinya sama dengan halaman sebelumnya.
async function ambilSemuaHalaman(page: Page): Promise<HasilHitung> {
  const awal = page.url();
  const halamanIni = (await badgeKartu(page)).length;
  const badge: string[] = [];
  const perHalaman: number[] = [];
  let teksSebelumnya = '';

  for (let p = 1; p <= 30; p++) {
    const u = new URL(awal);
    u.searchParams.set('page', String(p));
    await page.goto(u.toString());
    await tungguStabil(page);

    const b = await badgeKartu(page);

    // Pengaman: halaman 1 harus sama dengan tampilan sebelumnya.
    // Kalau beda, filter tidak ikut tersimpan di URL (jadi hitungan tidak valid).
    if (p === 1 && b.length !== halamanIni) {
      throw new Error(
        `Filter tidak ada di URL (${awal}): halaman 1 berisi ${b.length}, tampilan tadi ${halamanIni}`,
      );
    }
    if (b.length === 0) break;

    // Halaman di luar batas yang mengulang halaman terakhir: berhenti
    const teks = await page.locator('body').innerText();
    if (teks === teksSebelumnya) break;
    teksSebelumnya = teks;

    perHalaman.push(b.length);
    badge.push(...b);
  }

  await page.goto(awal);
  await tungguStabil(page);
  return { badge, perHalaman, url: awal };
}

const hitungSemua = async (page: Page) => (await ambilSemuaHalaman(page)).badge.length;

async function bukaLomba(page: Page) {
  await page.goto('/pembimbing/lomba');
  await expect(page).toHaveURL(/\/pembimbing\/lomba/);
  await expect(page.getByText(/anda sedang login sebagai/i)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Lomba Bimbingan' })).toBeVisible();
  await tungguStabil(page);
}

// Dropdown filter dikenali lewat salah satu opsinya
const dropdownDenganOpsi = (page: Page, opsi: string) =>
  page.locator('select').filter({ has: page.locator('option', { hasText: opsi }) }).first();

async function pilihFilter(page: Page, opsiPengenal: string, pilihan: string) {
  const dropdown = dropdownDenganOpsi(page, opsiPengenal);
  await dropdown.selectOption({ label: pilihan });
  await expect(dropdown.locator('option:checked')).toHaveText(pilihan);
  await tungguStabil(page);
}

async function pastikanTidakError(page: Page) {
  await expect(page.getByText(/terjadi kesalahan|server error|something went wrong/i)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Lomba Bimbingan' })).toBeVisible();
}

// Pilih satu nilai filter, lalu hitung semua kartu hasilnya (dengan log bukti)
async function hitungDenganFilter(page: Page, label: string, pilihan: string) {
  await dropdownDenganOpsi(page, pilihan).selectOption({ label: pilihan });
  await tungguStabil(page);
  const h = await ambilSemuaHalaman(page);
  console.log(`   ${label}: ${h.badge.length} lomba | per halaman: [${h.perHalaman.join(', ')}] | ${h.url}`);
  return h.badge.length;
}

// ---------------------------------------------------------------
// Test
// ---------------------------------------------------------------

test.describe('Dosen Pembina › Lomba Bimbingan › Filter', () => {
  // Naikkan timeout untuk tes yang melakukan pagination lintas banyak halaman
  test.setTimeout(5 * 60_000);

  test.beforeEach(async ({ page }) => {
    await bukaLomba(page);
  });

  // ---------------- Kategori ----------------
  for (const k of KATEGORI) {
    test(`TC-DP-016 Filter Kategori: ${k}`, async ({ page }) => {
      const total = await hitungSemua(page);
      await pilihFilter(page, 'Semua Kategori', k);
      await pastikanTidakError(page);

      const hasil = await hitungSemua(page);
      console.log(`📂 Kategori ${k}: ${hasil} dari ${total} lomba`);
      expect(hasil, 'Hasil filter tidak boleh melebihi total').toBeLessThanOrEqual(total);
      if (hasil === 0) {
        test.info().annotations.push({ type: 'data', description: `Tidak ada lomba kategori ${k}` });
      }
    });
  }

  test('TC-DP-016 Jumlah Akademik + Non-Akademik = total lomba', async ({ page }) => {
    const total = await hitungSemua(page);
    console.log(`📂 Total tanpa filter: ${total}`);
    let jumlah = 0;
    for (const k of KATEGORI) jumlah += await hitungDenganFilter(page, k, k);
    console.log(`📂 Jumlah ${jumlah} (total ${total})`);
    expect(jumlah, `Akademik + Non-Akademik (${jumlah}) harus sama dengan total (${total})`).toBe(total);
  });

  // ---------------- Tingkat ----------------
  for (const t of TINGKAT) {
    test(`TC-DP-016 Filter Tingkat: ${t}`, async ({ page }) => {
      const total = await hitungSemua(page);
      await pilihFilter(page, 'Semua Tingkat', t);
      await pastikanTidakError(page);

      const hasil = await hitungSemua(page);
      console.log(`🌏 Tingkat ${t}: ${hasil} dari ${total} lomba`);
      expect(hasil).toBeLessThanOrEqual(total);
      if (hasil === 0) {
        test.info().annotations.push({ type: 'data', description: `Tidak ada lomba tingkat ${t}` });
      }
    });
  }

  test('TC-DP-016 Jumlah Internasional + Nasional + Lokal = total lomba', async ({ page }) => {
    const total = await hitungSemua(page);
    console.log(`🌏 Total tanpa filter: ${total}`);
    let jumlah = 0;
    for (const t of TINGKAT) jumlah += await hitungDenganFilter(page, t, t);
    console.log(`🌏 Jumlah ${jumlah} (total ${total})`);
    expect(jumlah, `Internasional + Nasional + Lokal (${jumlah}) harus sama dengan total (${total})`).toBe(total);
  });

  // ---------------- Status ----------------
  for (const s of STATUS) {
    test(`TC-DP-016 Filter Status: ${s.pilihan}`, async ({ page }) => {
      await pilihFilter(page, 'Semua Status', s.pilihan);
      await pastikanTidakError(page);

      // Semua kartu di SEMUA halaman harus berstatus sesuai filter
      const { badge } = await ambilSemuaHalaman(page);
      console.log(`📌 Status ${s.pilihan}: ${badge.length} lomba`);

      if (badge.length === 0) {
        test.info().annotations.push({ type: 'data', description: `Tidak ada lomba berstatus ${s.pilihan}` });
        return;
      }
      const salah = badge.filter((b) => !s.badge.includes(b));
      expect(salah, `Ada kartu dengan status lain: ${salah.join(', ')}`).toEqual([]);
    });
  }

  test('TC-DP-016 Jumlah semua status tidak melebihi total lomba', async ({ page }) => {
    const total = await hitungSemua(page);
    console.log(`📌 Total tanpa filter: ${total}`);
    let jumlah = 0;
    for (const s of STATUS) jumlah += await hitungDenganFilter(page, s.pilihan, s.pilihan);
    // Status seperti "Diajukan" tidak ada di filter, jadi jumlah boleh lebih kecil dari total,
    // tetapi tidak boleh lebih besar (satu lomba hanya punya satu status).
    console.log(`📌 Jumlah ${jumlah} (total ${total})`);
    expect(jumlah, `Jumlah semua status (${jumlah}) melebihi total lomba (${total})`).toBeLessThanOrEqual(total);
    expect(jumlah).toBeGreaterThan(0);
  });

  // ---------------- Kombinasi & reset ----------------
  test('TC-DP-016 Kombinasi Kategori + Tingkat + Status lalu reset ke Semua', async ({ page }) => {
    const total = await hitungSemua(page);

    await pilihFilter(page, 'Semua Kategori', 'Akademik');
    await pilihFilter(page, 'Semua Tingkat', 'Nasional');
    await pilihFilter(page, 'Semua Status', 'Selesai');
    await pastikanTidakError(page);

    const { badge } = await ambilSemuaHalaman(page);
    console.log(`🔗 Kombinasi Akademik + Nasional + Selesai: ${badge.length} lomba`);
    expect(badge.filter((b) => b !== 'Selesai')).toEqual([]);

    // Reset: kembalikan ketiga filter ke "Semua ..."
    for (const [pilihan, semua] of [
      ['Akademik', 'Semua Kategori'],
      ['Nasional', 'Semua Tingkat'],
      ['Selesai', 'Semua Status'],
    ]) {
      await dropdownDenganOpsi(page, pilihan).selectOption({ label: semua });
    }
    await tungguStabil(page);
    expect(await hitungSemua(page)).toBe(total);
  });

  // ---------------- Dinamis: Dashboard vs daftar Lomba ----------------
  // Angka kartu "Selesai" di Dashboard harus sama dengan jumlah lomba berstatus Selesai.
  // Tidak ada angka yang ditulis mati, jadi aman kalau data bertambah.
  test('TC-DP-004 Kartu Selesai di Dashboard sama dengan jumlah lomba berstatus Selesai', async ({ page }) => {
    test.setTimeout(5 * 60_000);

    await page.goto('/dashboard');
    await expect(page.getByText(/Mahasiswa Bimbingan Aktif/i).first()).toBeVisible({ timeout: 30_000 });
    await page.waitForLoadState('networkidle');

    // Baca angka di bawah label kartu "Selesai" (label pertama di halaman = kartu)
    const baris = (await page.locator('body').innerText())
      .split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const i = baris.findIndex((b) => /^Selesai$/i.test(b));
    expect(i, 'Label kartu "Selesai" tidak ditemukan di Dashboard').toBeGreaterThanOrEqual(0);
    const angka = baris.slice(i + 1, i + 3).find((b) => /^\d[\d.,]*$/.test(b));
    expect(angka, 'Angka kartu "Selesai" tidak terbaca').toBeDefined();
    const kartu = Number(angka!.replace(/[.,]/g, ''));

    await bukaLomba(page);
    await pilihFilter(page, 'Semua Status', 'Selesai');
    const daftar = await hitungSemua(page);

    console.log(`📊 Kartu Selesai ${kartu} | daftar status Selesai ${daftar}`);
    expect(daftar, `Kartu Selesai (${kartu}) harus sama dengan jumlah lomba Selesai (${daftar})`).toBe(kartu);
  });

  // ---------------- Bukti untuk laporan bug ----------------
  // Mencetak jumlah kartu per halaman dan sebaran badge untuk tiap kondisi.
  // Jalankan sendiri: npx playwright test tests/dosen/lomba.spec.ts --project=dosen -g "BUKTI"
  test('BUKTI Rincian jumlah per halaman dan sebaran status', async ({ page }) => {
    test.setTimeout(15 * 60_000);

    const kondisi: { nama: string; opsi?: string; pilihan?: string }[] = [
      { nama: 'Tanpa filter' },
      { nama: 'Internasional', opsi: 'Semua Tingkat', pilihan: 'Internasional' },
      { nama: 'Nasional', opsi: 'Semua Tingkat', pilihan: 'Nasional' },
      { nama: 'Akademik', opsi: 'Semua Kategori', pilihan: 'Akademik' },
      { nama: 'Disetujui', opsi: 'Semua Status', pilihan: 'Disetujui' },
      { nama: 'Selesai', opsi: 'Semua Status', pilihan: 'Selesai' },
    ];

    for (const k of kondisi) {
      await bukaLomba(page);
      if (k.opsi && k.pilihan) await pilihFilter(page, k.opsi, k.pilihan);

      const h = await ambilSemuaHalaman(page);
      const sebaran: Record<string, number> = {};
      for (const b of h.badge) sebaran[b] = (sebaran[b] || 0) + 1;

      console.log(`\n=== ${k.nama}`);
      console.log(`    URL    : ${h.url}`);
      console.log(`    Total  : ${h.badge.length}`);
      console.log(`    Halaman: [${h.perHalaman.join(', ')}]`);
      console.log(`    Status : ${JSON.stringify(sebaran)}`);
    }
  });
});
