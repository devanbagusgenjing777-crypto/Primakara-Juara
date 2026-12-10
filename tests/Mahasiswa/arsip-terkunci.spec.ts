// =====================================================================
// Lomba — Arsip | tipe: Fungsional (role MAHASISWA)
// Memastikan data lomba yang diarsipkan tidak dapat diubah
// Langkah   : 1. Buka Arsip.
//             2. Pilih data lomba.
//             3. Periksa aksi edit atau perubahan data.
// Ekspektasi: Data arsip tidak dapat diubah melalui fitur yang tersedia
//             bagi mahasiswa.
// Jalankan  : npx playwright test tests/mahasiswa/arsip-terkunci.spec.ts --project=mahasiswa --reporter=list
// Hanya MEMBACA dan memeriksa tidak adanya aksi perubahan data.
// =====================================================================
import { test, expect, type Page } from '@playwright/test';

// ===================== DATA (ubah di sini bila label berbeda) =====================
const URL_DASHBOARD = '/dashboard';
const STATUS_ARSIP = ['Selesai', 'Ditolak', 'Tidak Lolos Final'];
const POLA_LOMBA = '^/lomba/\\d+(/|$)';
const PESAN_KOSONG = /belum ada|tidak ada/i;
const PESAN_GALAT = /terjadi kesalahan|server error|something went wrong|404|tidak ditemukan halaman|not found/i;

// Label tombol/tautan yang menandakan aksi edit atau perubahan data (seharusnya TIDAK aktif di Arsip)
const POLA_AKSI_UBAH =
  /^(edit|ubah|perbarui|update|hapus|delete|simpan|save|ajukan|kirim|submit|batalkan|tarik|unggah|upload|ganti|tambah|isi laporan|finalisasi|selesaikan)(\b|\s|$)/i;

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

type Kartu = { href: string; nama: string; status: string };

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

  return mentah.map((m) => {
    const barisStatus = m.baris.find((b) =>
      STATUS_ARSIP.some((s) => kunci(b) === kunci(s)),
    );
    const status = barisStatus
      ? STATUS_ARSIP.find((s) => kunci(barisStatus).startsWith(kunci(s))) ?? ''
      : '';
    const sisa = m.baris.filter((b) => b !== barisStatus);
    return { href: m.href, nama: sisa[0] ?? '', status };
  });
}

// ===================== TES =====================
test.describe('Lomba — Arsip', () => {
  test.describe.configure({ timeout: 180_000 });

  test('TC-MHS-ARS-02 Memastikan data lomba yang diarsipkan tidak dapat diubah', async ({ page }) => {
    console.log('\n🔒 [TC-MHS-ARS-02] Memastikan data lomba yang diarsipkan tidak dapat diubah');

    // 1) Buka Arsip
    langkah('1. Buka Arsip (menu Lomba -> Arsip)');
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
      await page.waitForTimeout(400);
    }

    await expect(linkArsip.first(), '❌ Submenu "Arsip" tidak ditemukan di sidebar').toBeVisible();
    await linkArsip.first().click();
    await tungguIsiStabil(page);

    await expect(page, '❌ Halaman Arsip tidak terbuka di /lomba/arsip').toHaveURL(/\/lomba\/arsip/);
    await expect(page.getByText(PESAN_GALAT), '❌ Halaman Arsip menampilkan pesan galat').toHaveCount(0);

    // 2) Pilih data lomba
    langkah('2. Pilih data lomba dari daftar Arsip');
    const kartu = await bacaHalamanIni(page);
    console.log(`   📄 Lomba tampil di halaman 1 Arsip: ${kartu.length}`);

    if (kartu.length === 0) {
      const teks = (await barisHalaman(page)).join('\n');
      expect(teks, '❌ Daftar Arsip kosong, tetapi halaman tidak menampilkan pesan kosong').toMatch(
        PESAN_KOSONG,
      );
      test.skip(true, 'Belum ada lomba di Arsip untuk diperiksa.');
    }

    const contoh = kartu.find((k) => k.status === 'Selesai') ?? kartu[0];
    console.log(`   📌 Memilih lomba: "${contoh.nama}" [${contoh.status || '-'}] (${contoh.href})`);

    const tautanKartu = page.locator(`a[href="${contoh.href}"]`).first();
    await expect(tautanKartu, `❌ Kartu lomba ${contoh.href} tidak dapat diklik`).toBeVisible();
    await tautanKartu.click();
    await tungguIsiStabil(page);

    await expect(page, '❌ Halaman detail lomba arsip tidak terbuka').toHaveURL(
      new RegExp(`${contoh.href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
    );
    await expect(page.getByText(PESAN_GALAT), '❌ Halaman detail lomba arsip menampilkan pesan galat').toHaveCount(0);

    // 3) Periksa aksi edit atau perubahan data
    langkah('3. Periksa aksi edit atau perubahan data pada detail lomba arsip');

    const pemeriksaan = await page.evaluate((polaStr) => {
      const rxUbah = new RegExp(polaStr, 'i');
      const terlihat = (el: HTMLElement) => {
        const st = window.getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return (
          st.display !== 'none' &&
          st.visibility !== 'hidden' &&
          parseFloat(st.opacity || '1') > 0 &&
          r.width > 0 &&
          r.height > 0
        );
      };

      const areaUtama = document.querySelector('main') || document.body;

      // Cari tombol atau tautan aksi ubah yang terlihat & aktif
      const tombolAktif: string[] = [];
      for (const el of Array.from(
        areaUtama.querySelectorAll<HTMLElement>('button, a[href], input[type="submit"], input[type="button"], [role="button"]'),
      )) {
        if (!terlihat(el)) continue;
        const disabled =
          (el as HTMLButtonElement).disabled ||
          el.getAttribute('aria-disabled') === 'true';
        if (disabled) continue;

        const teks = (el.innerText || (el as HTMLInputElement).value || el.getAttribute('aria-label') || '')
          .replace(/\s+/g, ' ')
          .trim();
        const href = el.getAttribute('href') || '';

        if (rxUbah.test(teks) || /\/(edit|ubah)(\/|\?|$)/i.test(href)) {
          tombolAktif.push(`${el.tagName.toLowerCase()}: "${teks}"${href ? ` (${href})` : ''}`);
        }
      }

      // Cari field form yang bisa diisi/diubah di area utama
      const fieldAktif: string[] = [];
      for (const el of Array.from(
        areaUtama.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
          'input:not([type="hidden"]), textarea, select',
        ),
      )) {
        if (!terlihat(el)) continue;
        const disabled = el.disabled || el.getAttribute('aria-disabled') === 'true';
        const readOnly = 'readOnly' in el ? el.readOnly : false;
        if (!disabled && !readOnly) {
          const label = el.name || el.id || el.getAttribute('placeholder') || el.type || el.tagName;
          fieldAktif.push(`${el.tagName.toLowerCase()}[${label}]`);
        }
      }

      // Cari input file aktif (unggah bukti/dokumen)
      const uploadAktif = Array.from(
        areaUtama.querySelectorAll<HTMLInputElement>('input[type="file"]'),
      ).filter((el) => !el.disabled).length;

      return { tombolAktif, fieldAktif, uploadAktif };
    }, POLA_AKSI_UBAH.source);

    console.log(`   🔍 Tombol/link ubah aktif : ${pemeriksaan.tombolAktif.length}`);
    console.log(`   🔍 Field form aktif       : ${pemeriksaan.fieldAktif.length}`);
    console.log(`   🔍 Input upload aktif     : ${pemeriksaan.uploadAktif}`);

    expect(
      pemeriksaan.tombolAktif,
      `❌ Data arsip masih memiliki tombol/tautan perubahan yang aktif: ${pemeriksaan.tombolAktif.join(', ')}`,
    ).toEqual([]);
    expect(
      pemeriksaan.fieldAktif,
      `❌ Data arsip masih memiliki field input yang dapat diubah: ${pemeriksaan.fieldAktif.join(', ')}`,
    ).toEqual([]);
    expect(
      pemeriksaan.uploadAktif,
      '❌ Data arsip masih memiliki input unggah berkas yang aktif',
    ).toBe(0);

    console.log(`   ✅ Data arsip "${contoh.nama}" terkunci dan tidak dapat diubah oleh mahasiswa`);
    console.log('✅🎉 [TC-MHS-ARS-02] selesai diperiksa');
  });
});