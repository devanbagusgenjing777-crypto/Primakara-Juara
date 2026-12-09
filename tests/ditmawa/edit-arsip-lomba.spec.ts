import { test, expect, type Page } from '@playwright/test';
import { dataEditArsip as d } from '../data/edit-arsip-lomba.data';

// TC-DIT-019 (lanjutan): Ditmawa dapat mengedit lomba yang sudah diarsipkan.
// Login memakai sesi Ditmawa dari auth.setup.ts.
// Test mengubah satu kolom, memastikan tersimpan di server, lalu mengembalikan nilai asli.

const URL_ARSIP = '/kemahasiswaan/lomba/arsip';

// Kolom teks yang bisa diisi di form (tanpa file, tanggal, angka, centang, dan pilihan)
const SELEKTOR_TEKS =
  'input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=radio]):not([type=date]):not([type=number]):not([type=button]):not([type=submit]):not([disabled]):not([readonly]), textarea:not([disabled]):not([readonly])';

type Kolom = { i: number; label: string; nilai: string; tampil: boolean };

// ---------------------------------------------------------------
// Helper
// ---------------------------------------------------------------

// Daftar kolom teks di halaman beserta labelnya (label terhubung, aria-label, placeholder, nama, atau label terdekat)
async function daftarKolom(page: Page): Promise<Kolom[]> {
  return page.locator(SELEKTOR_TEKS).evaluateAll((els) =>
    els.map((e, i) => {
      const el = e as HTMLInputElement;
      const dekat = el.closest('div')?.querySelector('label')?.textContent || '';
      const label = (el.labels && el.labels[0]?.innerText) || el.getAttribute('aria-label') || el.placeholder || dekat || el.name || '';
      return {
        i,
        label: label.replace(/\s+/g, ' ').trim(),
        nilai: el.value,
        tampil: !!(el.offsetWidth || el.offsetHeight),
      };
    }),
  );
}

function cetakKolom(daftar: Kolom[]) {
  console.log('📝 Kolom teks di form Edit:');
  daftar.filter((k) => k.tampil).forEach((k) => console.log(`   ${k.i}. ${k.label || '(tanpa label)'} = "${k.nilai.slice(0, 40)}"`));
}

async function cariKolom(page: Page, pola: RegExp) {
  const daftar = await daftarKolom(page);
  return { daftar, cocok: daftar.find((k) => k.tampil && pola.test(k.label)) };
}

async function bukaFormEdit(page: Page, urlEdit: string) {
  await page.goto(urlEdit);
  await page.waitForLoadState('networkidle').catch(() => {});
  await expect(page.getByRole('button', { name: /simpan/i }).first(), '❌ Form Edit tidak terbuka (tombol Simpan tidak tampil)').toBeVisible({ timeout: 15_000 });
}

// Nomor semua lomba yang tampil di halaman (kartu = link /kemahasiswaan/lomba/{id})
const idDiHalaman = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll('a[href]'))
      .map((a) => (a.getAttribute('href') || '').match(/\/kemahasiswaan\/lomba\/(\d+)\/?$/)?.[1])
      .filter(Boolean) as string[],
  );

async function pilihLomba(page: Page): Promise<string> {
  if (d.idLomba) return d.idLomba;
  await page.goto(`${URL_ARSIP}?status=${d.statusArsip}`);
  await page.waitForLoadState('networkidle').catch(() => {});
  await expect(page.getByRole('heading', { name: 'Arsip', exact: true })).toBeVisible();
  const ids = await idDiHalaman(page);
  expect(ids.length, `❌ Tidak ada lomba berstatus ${d.statusArsip} di Arsip untuk diedit`).toBeGreaterThan(0);
  return ids[0];
}

// Lomba masih ada di Arsip (status tetap final) setelah diedit
async function masihDiArsip(page: Page, id: string): Promise<boolean> {
  for (let p = 1; p <= 10; p++) {
    await page.goto(`${URL_ARSIP}?status=${d.statusArsip}&page=${p}`);
    await page.waitForLoadState('networkidle').catch(() => {});
    const ids = await idDiHalaman(page);
    if (ids.length === 0) return false;
    if (ids.includes(id)) return true;
  }
  return false;
}

// Isi kolom sasaran lalu tekan Simpan. Form Edit harus sudah terbuka.
async function isiDanSimpan(page: Page, nilai: string) {
  const { daftar, cocok } = await cariKolom(page, d.kolom.pola);
  if (!cocok) {
    cetakKolom(daftar);
    throw new Error(`❌ Kolom "${d.kolom.nama}" tidak ditemukan di form Edit. Kirim daftar kolom di log supaya pola di data bisa disesuaikan.`);
  }
  await page.locator(SELEKTOR_TEKS).nth(cocok.i).fill(nilai);

  const simpan = page.getByRole('button', { name: /simpan/i }).first();
  await expect(simpan, '❌ Tombol Simpan tidak aktif').toBeEnabled();

  // Tunggu permintaan simpan selesai sebelum berpindah halaman (kalau tidak, permintaannya bisa terputus)
  const asal = new URL(page.url()).origin;
  const [respon] = await Promise.all([
    page.waitForResponse((r) => r.request().method() !== 'GET' && r.url().startsWith(asal), { timeout: 20_000 }).catch(() => null),
    simpan.click(),
  ]);
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(1_000);

  console.log(`   💾 Simpan "${nilai.slice(0, 40)}" -> respons server: ${respon ? respon.status() : '(tidak terdeteksi)'}`);
  if (respon && respon.status() >= 400) throw new Error(`❌ Server menolak penyimpanan (status ${respon.status()})`);

  // Pesan galat yang tampil di halaman (kalau ada)
  const pesan = (await page.locator('body').innerText())
    .split('\n').map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s && s.length < 140 && /wajib|harus|tidak valid|gagal|galat|error|periksa kembali/i.test(s));
  if (pesan.length) console.log(`   💬 Pesan di halaman: ${pesan.slice(0, 3).join(' | ')}`);
}

async function bacaNilai(page: Page, urlEdit: string, pola: RegExp): Promise<string | null> {
  await bukaFormEdit(page, urlEdit);
  const { cocok } = await cariKolom(page, pola);
  return cocok ? cocok.nilai : null;
}

// ---------------------------------------------------------------
// Test
// ---------------------------------------------------------------

test.describe('Ditmawa › Arsip Lomba › Edit', () => {
  test.describe.configure({ mode: 'serial' });
  test.setTimeout(3 * 60_000);

  test('TC-DIT-019 Lomba di Arsip dapat dibuka di form Edit dengan data yang terisi', async ({ page }, info) => {
    const id = await pilihLomba(page);
    const urlDetail = `/kemahasiswaan/lomba/${id}`;
    console.log(`🎯 Lomba di Arsip: #${id} (${urlDetail})`);

    // Tombol Edit tersedia di detail lomba untuk Ditmawa
    await page.goto(urlDetail);
    await page.waitForLoadState('networkidle').catch(() => {});
    const edit = page.getByRole('link', { name: /^edit$/i }).or(page.getByRole('button', { name: /^edit$/i })).first();
    await expect(edit, `❌ Tombol Edit tidak tampil di detail lomba #${id}`).toBeVisible();
    await edit.click();
    await page.waitForURL(/\/edit/, { timeout: 15_000 }).catch(() => console.log('   ℹ️ Klik Edit tidak berpindah halaman, membuka form lewat alamat langsung'));
    await bukaFormEdit(page, `${urlDetail}/edit`);
    console.log(`   ➡️ Form Edit terbuka: ${page.url()}`);

    // Kolom penting sudah terisi dengan data lomba
    const daftar = await daftarKolom(page);
    cetakKolom(daftar);
    for (const w of d.kolomWajibTerisi) {
      const k = daftar.find((x) => x.tampil && w.pola.test(x.label));
      expect.soft(k, `❌ Kolom "${w.nama}" tidak ditemukan di form Edit`).toBeTruthy();
      if (k) expect.soft(k.nilai.trim().length, `❌ Kolom "${w.nama}" kosong padahal lomba sudah punya data`).toBeGreaterThan(0);
    }
    await info.attach('form-edit-arsip', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  });

  test('TC-DIT-019 Ditmawa dapat mengedit lomba di Arsip dan perubahan tersimpan', async ({ page }) => {
    const id = await pilihLomba(page);
    const urlEdit = `/kemahasiswaan/lomba/${id}/edit`;
    console.log(`🎯 Lomba di Arsip: #${id}, kolom yang diubah: ${d.kolom.nama}`);

    await bukaFormEdit(page, urlEdit);
    const awal = await cariKolom(page, d.kolom.pola);
    if (!awal.cocok) cetakKolom(awal.daftar);
    expect(awal.cocok, `❌ Kolom "${d.kolom.nama}" tidak ditemukan di form Edit. Lihat daftar kolom di log.`).toBeTruthy();

    const asli = awal.cocok!.nilai;
    const baru = `${asli}${d.kolom.tambahan}`;
    console.log(`   ✏️ ${d.kolom.nama}: "${asli}" -> "${baru}"`);

    try {
      // 1. Ubah dan simpan
      await isiDanSimpan(page, baru);

      // 2. Buka ulang form: nilai baru harus tersimpan di server
      const setelah = await bacaNilai(page, urlEdit, d.kolom.pola);
      console.log(`   🔍 Nilai setelah dibuka ulang: "${setelah}"`);
      expect(setelah, `❌ Perubahan ${d.kolom.nama} tidak tersimpan: setelah dibuka ulang nilainya "${setelah}"`).toBe(baru);

      // 3. Lomba tetap ada di Arsip (status tetap final)
      const adaDiArsip = await masihDiArsip(page, id);
      expect(adaDiArsip, `❌ Lomba #${id} hilang dari Arsip (status ${d.statusArsip}) setelah diedit`).toBe(true);
      console.log(`✅ Edit tersimpan dan lomba #${id} tetap ada di Arsip`);
    } finally {
      // 4. Kembalikan nilai asli supaya data uji tidak berubah (dijalankan walau test di atas gagal)
      try {
        const sekarang = await bacaNilai(page, urlEdit, d.kolom.pola);
        if (sekarang !== null && sekarang !== asli) {
          await isiDanSimpan(page, asli);
          const cek = await bacaNilai(page, urlEdit, d.kolom.pola);
          console.log(cek === asli ? `↩️ Nilai asli dikembalikan: "${asli}"` : `⚠️ Nilai belum kembali. Kembalikan manual: lomba #${id}, ${d.kolom.nama} = "${asli}"`);
        } else {
          console.log('↩️ Tidak ada yang perlu dikembalikan');
        }
      } catch (e) {
        console.log(`⚠️ Gagal mengembalikan nilai asli otomatis. Kembalikan manual: lomba #${id}, ${d.kolom.nama} = "${asli}" (${(e as Error).message.split('\n')[0]})`);
      }
    }
  });
});