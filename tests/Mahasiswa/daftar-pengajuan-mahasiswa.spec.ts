import { test, expect, type Page } from '@playwright/test';
import { URL_PENGAJUAN, STATUS_PENGAJUAN } from '../data/daftar-pengajuan-mahasiswa.data';

// TC-MHS-049: Melihat daftar lomba yang diajukan (Mahasiswa)
// Menu: Lomba > Pengajuan (/lomba). Login memakai sesi mahasiswa dari auth.setup.ts.
// Test ini hanya MEMBACA dan membuka halaman, tidak menghapus atau mengubah pengajuan apa pun.

type Kartu = { i: number; status: string; nama: string; tanggal: string; penyelenggara: string; adaAksi: boolean; teks: string };

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

// ---------------------------------------------------------------
// Helper
// ---------------------------------------------------------------

// Kartu = pembungkus terkecil yang memuat TEPAT SATU badge status (dan belum mencakup kolom cari/dropdown).
// Setiap kartu diberi atribut data-kartu="i" supaya bisa diklik per nomor.
async function bacaKartu(page: Page): Promise<{ kartu: Kartu[]; jumlahInfoTanggal: number }> {
  return page.evaluate((daftarStatus) => {
    document.querySelectorAll('[data-kartu]').forEach((e) => e.removeAttribute('data-kartu'));
    const rapi = (s: string) => s.replace(/\s+/g, ' ').trim();
    const status = new Set(daftarStatus.map((s) => s.toLowerCase()));

    const badge = Array.from(document.querySelectorAll<HTMLElement>('body *')).filter(
      (e) =>
        !['OPTION', 'SELECT', 'SCRIPT', 'STYLE'].includes(e.tagName) &&
        !e.closest('select') &&
        e.children.length === 0 &&
        status.has(rapi(e.textContent || '').toLowerCase()),
    );

    const rxMeta = /^(\d{4}-\d{2}-\d{2})\s*[^\w\s]+\s*(.+)$/;
    const kartu: Kartu[] = [];
    badge.forEach((b, i) => {
      let el: HTMLElement = b;
      while (el.parentElement && el.parentElement !== document.body) {
        const induk = el.parentElement;
        if (induk.querySelector('input, select')) break; // sudah sampai area filter
        if (badge.filter((x) => induk.contains(x)).length > 1) break; // sudah memuat kartu lain
        el = induk;
      }
      el.setAttribute('data-kartu', String(i));
      const baris = (el.innerText || '').split('\n').map(rapi).filter(Boolean);
      const statusKartu = rapi(b.textContent || '');
      const meta = baris.map((l) => l.match(rxMeta)).find(Boolean);
      const nama = baris.find((l) => l !== statusKartu && !rxMeta.test(l)) ?? '';
      kartu.push({
        i,
        status: statusKartu,
        nama,
        tanggal: meta?.[1] ?? '',
        penyelenggara: meta?.[2] ?? '',
        adaAksi: !!el.querySelector('button'),
        teks: baris.join(' | '),
      });
    });

    // Pembanding: jumlah baris info "tanggal • penyelenggara" di halaman (satu per kartu)
    const cocok = Array.from(document.querySelectorAll<HTMLElement>('body *')).filter((e) => rxMeta.test(rapi(e.textContent || '')));
    const terkecil = cocok.filter((e) => !cocok.some((x) => x !== e && e.contains(x)));
    return { kartu, jumlahInfoTanggal: terkecil.length };
  }, STATUS_PENGAJUAN) as Promise<{ kartu: Kartu[]; jumlahInfoTanggal: number }>;
}

// Tunggu daftar selesai dimuat: jumlah kartu sama dua kali berturut-turut
async function tungguStabil(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  let sebelumnya = -1;
  for (let i = 0; i < 10; i++) {
    const n = (await bacaKartu(page)).kartu.length;
    if (n === sebelumnya) return;
    sebelumnya = n;
    await page.waitForTimeout(700);
  }
}

async function bukaPengajuan(page: Page, hal = 1) {
  await page.goto(hal > 1 ? `${URL_PENGAJUAN}?page=${hal}` : URL_PENGAJUAN);
  await expect(page.getByRole('heading', { name: 'Pengajuan', exact: true })).toBeVisible();
  await tungguStabil(page);
}

// Semua kartu di semua halaman (?page=). Berhenti kalau halaman kosong atau isinya sama dengan halaman sebelumnya.
async function bacaSemuaHalaman(page: Page) {
  const semua: Kartu[] = [];
  const perHalaman: number[] = [];
  let infoTanggal = 0;
  let teksSebelumnya = '';

  for (let p = 1; p <= 30; p++) {
    await bukaPengajuan(page, p);
    const { kartu, jumlahInfoTanggal } = await bacaKartu(page);
    if (kartu.length === 0) break;
    const teks = await page.locator('body').innerText();
    if (teks === teksSebelumnya) break;
    teksSebelumnya = teks;
    perHalaman.push(kartu.length);
    infoTanggal += jumlahInfoTanggal;
    semua.push(...kartu);
  }
  console.log(`   📄 ${semua.length} pengajuan | per halaman: [${perHalaman.join(', ')}]`);
  return { semua, perHalaman, infoTanggal };
}

// Dropdown dikenali lewat opsi default-nya
const dropdown = (page: Page, semua: string) =>
  page.locator('select').filter({ has: page.locator('option', { hasText: semua }) }).first();

// Dua tombol pengganti tampilan (kartu, tabel) tepat sesudah dropdown "Semua Status".
// Sengaja TIDAK memakai pencarian "tombol tanpa teks", karena ikon hapus di kartu Draft juga tanpa teks.
const tombolTampilan = (page: Page) => dropdown(page, 'Semua Status').locator('xpath=following::button[position()<=2]');

// ---------------------------------------------------------------
// Test
// ---------------------------------------------------------------

test.describe('Mahasiswa › Lomba › Pengajuan › Daftar pengajuan', () => {
  test.setTimeout(5 * 60_000);

  test('TC-MHS-049 Menu Lomba > Pengajuan membuka halaman daftar pengajuan', async ({ page }) => {
    await page.goto('/dashboard');
    const menu = page.getByRole('link', { name: 'Pengajuan', exact: true });
    // klik diulang kalau tertimpa proses lain (pola yang sama dengan menu lain di aplikasi ini)
    await expect(async () => {
      await menu.click();
      await expect(page).toHaveURL(/\/lomba\/?(\?.*)?$/, { timeout: 4_000 });
    }).toPass({ timeout: 20_000 });

    await expect(page.getByRole('heading', { name: 'Pengajuan', exact: true })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/terjadi kesalahan|server error|something went wrong/i);
    console.log(`📌 Halaman terbuka: ${page.url()}`);
  });

  test('TC-MHS-049 Komponen halaman Pengajuan tampil', async ({ page }) => {
    await bukaPengajuan(page);

    const komponen: [string, import('@playwright/test').Locator][] = [
      ['Judul "Pengajuan"', page.getByRole('heading', { name: 'Pengajuan', exact: true })],
      ['Keterangan "Pantau status pengajuan lomba Anda"', page.getByText(/pantau status pengajuan lomba anda/i)],
      ['Tombol "Ajukan Lomba Baru"', page.getByRole('link', { name: /ajukan lomba baru/i }).or(page.getByRole('button', { name: /ajukan lomba baru/i }))],
      ['Kolom cari nama lomba atau penyelenggara', page.getByPlaceholder(/cari nama lomba/i)],
      ['Dropdown "Semua Kategori"', dropdown(page, 'Semua Kategori')],
      ['Dropdown "Semua Tingkat"', dropdown(page, 'Semua Tingkat')],
      ['Dropdown "Semua Status"', dropdown(page, 'Semua Status')],
    ];
    console.log('\n🖼️ KOMPONEN HALAMAN PENGAJUAN');
    for (const [nama, lokator] of komponen) {
      const tampil = await lokator.first().isVisible().catch(() => false);
      console.log(`   ${tampil ? '✅' : '❌'} ${nama}`);
      expect.soft(tampil, `❌ Komponen tidak tampil: ${nama}`).toBe(true);
    }
    const jumlahTombol = await tombolTampilan(page).count();
    console.log(`   ${jumlahTombol === 2 ? '✅' : '❌'} Dua tombol pengganti tampilan (kartu dan tabel): ${jumlahTombol}`);
    expect.soft(jumlahTombol, '❌ Tombol pengganti tampilan kartu/tabel tidak terdeteksi').toBe(2);
  });

  test('TC-MHS-049 Daftar menampilkan pengajuan lengkap dengan status, nama, tanggal, dan penyelenggara', async ({ page }) => {
    const { semua, infoTanggal } = await bacaSemuaHalaman(page);

    const sebaran: Record<string, number> = {};
    for (const k of semua) sebaran[k.status] = (sebaran[k.status] || 0) + 1;
    console.log(`📊 ${semua.length} pengajuan | sebaran status: ${JSON.stringify(sebaran)}`);

    expect(semua.length, 'Tidak ada pengajuan yang tampil di daftar').toBeGreaterThan(0);

    // Setiap kartu lengkap
    const cacat = semua
      .map((k) => ({ k, kurang: [!k.nama && 'nama lomba', !k.tanggal && 'tanggal', !k.penyelenggara && 'penyelenggara'].filter(Boolean) as string[] }))
      .filter((x) => x.kurang.length);
    cacat.forEach((x) => console.log(`   ❌ Kartu [${x.k.status}] "${x.k.nama || '(tanpa nama)'}" tidak memuat: ${x.kurang.join(', ')} | isi: ${x.k.teks}`));
    expect.soft(cacat.map((x) => x.k.teks), '❌ Ada kartu pengajuan dengan informasi tidak lengkap').toEqual([]);

    // Pembanding: jumlah baris info tanggal harus sama dengan jumlah kartu. Beda = ada kartu dengan badge status yang tidak dikenal.
    console.log(`   ℹ️ Kartu terbaca ${semua.length} | baris info tanggal di halaman ${infoTanggal}`);
    expect.soft(infoTanggal, '❌ Ada kartu dengan badge status yang tidak ada di daftar status (STATUS_PENGAJUAN). Tambahkan di file data.').toBe(semua.length);

    // Informasi aksi hapus: seharusnya hanya Draft yang punya (ikon hapus). Dicatat, bukan kegagalan.
    const draft = semua.filter((k) => k.status === 'Draft');
    const lainBerAksi = semua.filter((k) => k.status !== 'Draft' && k.adaAksi);
    console.log(`   🗑️ Draft dengan tombol aksi: ${draft.filter((k) => k.adaAksi).length}/${draft.length} | non-Draft dengan tombol aksi: ${lainBerAksi.length}`);
    if (lainBerAksi.length) {
      test.info().annotations.push({ type: 'info', description: `Pengajuan non-Draft yang punya tombol aksi: ${lainBerAksi.map((k) => `${k.nama} [${k.status}]`).join(' | ')}` });
    }
  });

  test('TC-MHS-049 Tampilan tabel memuat data yang sama dengan tampilan kartu', async ({ page }) => {
    await bukaPengajuan(page);
    const kartu = (await bacaKartu(page)).kartu;
    test.skip(kartu.length === 0, 'Tidak ada pengajuan');

    const tombol = tombolTampilan(page);
    test.skip((await tombol.count()) < 2, 'Tombol pengganti tampilan tidak terdeteksi');
    await tombol.nth(1).click();
    await page.waitForTimeout(800);

    // Pengaman: kalau yang terklik ternyata membuka dialog (mis. tombol hapus), batalkan dan hentikan
    if (await page.getByRole('dialog').or(page.getByRole('alertdialog')).first().isVisible().catch(() => false)) {
      await page.keyboard.press('Escape');
      throw new Error('❌ Klik tombol tampilan malah membuka dialog (kemungkinan tombol hapus). Kirim screenshot halaman Pengajuan.');
    }
    await tungguStabil(page);
    test.skip((await page.locator('table').count()) === 0, 'Tampilan tabel tidak ditemukan setelah klik tombol kedua');

    const header = (await page.locator('table thead th').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim());
    const baris = await page.locator('table tbody tr').evaluateAll((trs) =>
      trs.map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => ((td as HTMLElement).innerText || '').replace(/\s+/g, ' ').trim())),
    );
    console.log(`🧾 Kolom tabel: ${header.join(' | ')} | baris: ${baris.length} (kartu halaman 1: ${kartu.length})`);

    const iNama = Math.max(0, header.findIndex((h) => /lomba|nama/i.test(h)));
    const namaTabel = baris.map((b) => norm(b[iNama] ?? '')).sort();
    const namaKartu = kartu.map((k) => norm(k.nama)).sort();
    expect.soft(baris.length, '❌ Jumlah baris tabel berbeda dengan jumlah kartu di halaman pertama').toBe(kartu.length);
    expect.soft(namaTabel, '❌ Nama lomba di tabel berbeda dengan nama di kartu').toEqual(namaKartu);

      const iStatus = header.findIndex((h) => /status/i.test(h));
    if (iStatus >= 0) {
      // Di tabel, status Draft ditulis lengkap dengan progres ("Draft Langkah 6/6"), di kartu hanya "Draft"
      const bersih = (s: string) => norm(s).replace(/\s*langkah\s*\d+\s*\/\s*\d+\s*$/, '');
      const statusTabel = baris.map((b) => bersih(b[iStatus] ?? '')).sort();
      expect.soft(statusTabel, '❌ Status di tabel berbeda dengan status di kartu').toEqual(kartu.map((k) => norm(k.status)).sort());
    }
  });

   test('TC-MHS-049 Kartu pengajuan yang sudah dikirim dapat dibuka', async ({ page }) => {
    await bukaPengajuan(page);
    const { kartu } = await bacaKartu(page);
    const contoh = kartu.find((k) => k.status !== 'Draft');
    test.skip(!contoh, 'Tidak ada pengajuan non-Draft di halaman pertama');

    // Kartu memakai link tak kasatmata yang menutupi seluruh kartu, jadi yang diklik link itu
    // (sama seperti saat pengguna mengklik judul kartu)
    const tautan = page.locator(`[data-kartu="${contoh!.i}"] a[href^="/lomba/"]`).first();
    const href = await tautan.getAttribute('href');
    console.log(`🔎 Membuka kartu: ${contoh!.nama} [${contoh!.status}] -> ${href}`);
    expect(href, `❌ Kartu "${contoh!.nama}" tidak punya link ke detail lomba`).toMatch(/^\/lomba\/\d+/);

    await tautan.click();
    await page.waitForURL(/\/lomba\/\d+/, { timeout: 15_000 });
    await page.waitForLoadState('networkidle').catch(() => {});
    console.log(`   ➡️ URL setelah klik: ${page.url()}`);

    expect(new URL(page.url()).pathname, '❌ Kartu membuka halaman yang berbeda dari link-nya').toBe(href!.split('?')[0]);
    await expect(page.locator('body')).not.toContainText(/terjadi kesalahan|server error|404/i);
  });
});