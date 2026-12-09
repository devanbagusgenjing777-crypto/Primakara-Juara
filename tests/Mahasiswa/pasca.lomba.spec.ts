// =====================================================================
// MAHASISWA — Update Pasca Lomba + Kirim Laporan Hasil
//   TC-MHS-PASCA-01 : Disetujui              → Menunggu Laporan Hasil
//   TC-MHS-PASCA-02 : Menunggu Laporan Hasil → Menunggu Finalisasi
// Tujuan: membuat data untuk kartu "Menunggu Finalisasi" & "Lomba Aktif"
//         di Dashboard Ditmawa.
// Jalankan : npx playwright test tests/mahasiswa/pasca.lomba.spec.ts --project=mahasiswa --headed
// Pilih lomba tertentu : isi di .env  LOMBA_ID=70   (kalau kosong → otomatis ambil
//                        lomba pertama berstatus "Disetujui" milik mahasiswa)
// =====================================================================
import { test, expect, type Page } from '@playwright/test';
import { FILE_UPLOAD as FILE, PASCA, LAPORAN } from '../data/pasca.lomba.data';
import { simpanLomba, bacaLomba } from '../data/lomba.state';

test.describe.configure({ mode: 'serial' });

// ---------- PESAN ----------
const mulai = (id: string, t: string) => console.log(`\n🚦 [${id}] ${t}`);
const langkah = (m: string) => console.log(`   ➡️  ${m}`);
const sukses = (id: string, m: string) => console.log(`✅🎉 [${id}] BERHASIL — ${m}`);

let urlLomba = '';

// huruf kecil tanpa spasi/tanda baca: "Menunggu Laporan Hasil" = "menunggu-laporan-hasil"
const kunci = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

// ---------- CARI LOMBA ----------
// Membuka submenu (Pengajuan / Pelaporan) dengan beberapa cara, karena bentuk menunya (link/tombol/teks) bisa berbeda.
async function bukaMenuLomba(page: Page, menu: 'Pengajuan' | 'Pelaporan') {
  const nama = new RegExp(`^\\s*${menu}\\s*$`, 'i');
  const kandidat = () =>
    page
      .getByRole('link', { name: nama })
      .or(page.getByRole('button', { name: nama }))
      .or(page.getByRole('menuitem', { name: nama }))
      .or(page.getByText(nama))
      .first();

  // tunggu halaman & sidebar selesai dimuat (isVisible() tidak menunggu, jadi dulu sering salah baca "tidak ada")
  await page.waitForLoadState('networkidle').catch(() => {});
  const adaDalam = (loc: ReturnType<typeof kandidat>, ms: number) => loc.waitFor({ state: 'visible', timeout: ms }).then(() => true, () => false);

  // 1) submenu sudah terlihat (ditunggu sampai 8 detik)
  if (await adaDalam(kandidat(), 8_000)) {
    await kandidat().click();
    return;
  }
  // 2) buka menu induk "Lomba" (link / tombol / teks, tidak harus persis) lalu cari lagi
  const induk = page
    .getByRole('link', { name: /^\s*Lomba\s*$/i })
    .or(page.getByRole('button', { name: /^\s*Lomba\s*$/i }))
    .or(page.getByText(/^\s*Lomba\s*$/i))
    .first();
  if (await adaDalam(induk, 5_000)) {
    await induk.click();
    if (await adaDalam(kandidat(), 5_000)) {
      await kandidat().click();
      return;
    }
  }
  // 3) cadangan terakhir: alamat langsung (pola yang sama dengan Ditmawa: /lomba/pelaporan)
  langkah(`⚠️ Menu "${menu}" tidak ditemukan di sidebar, mencoba alamat langsung /lomba/${menu.toLowerCase()}`);
  await page.goto(`/lomba/${menu.toLowerCase()}`);
  const isi = (await page.locator('body').innerText()).slice(0, 400);
  expect(
    !/404|not found|tidak ditemukan/i.test(isi),
    `❌ Menu "${menu}" tidak ditemukan di sidebar dan alamat /lomba/${menu.toLowerCase()} juga tidak ada. Cek nama menu di screenshot test-failed-1.png.`,
  ).toBe(true);
}

// menu = tempat lomba dicari: 'Pengajuan' (status Disetujui) atau 'Pelaporan' (status Menunggu Laporan Hasil)
async function pilihLomba(page: Page, statusDicari: string, menu: 'Pengajuan' | 'Pelaporan' = 'Pengajuan') {
  if (process.env.LOMBA_ID) {
    urlLomba = `/lomba/${process.env.LOMBA_ID}`;
    langkah(`Memakai LOMBA_ID dari .env → ${urlLomba}`);
    return;
  }
  if (urlLomba) return;

  // lanjutkan lomba yang tadi diproses (kalau statusnya cocok)
  const catatan = bacaLomba();
  if (catatan && catatan.status === statusDicari) {
    urlLomba = catatan.url;
    langkah(`Melanjutkan lomba dari catatan terakhir → ${urlLomba} (${catatan.status})`);
    return;
  }

  // Disetujui → dicari di menu Pengajuan; Menunggu Laporan Hasil → dicari di menu Pelaporan.
  // Form Update Pasca Lomba / Laporan Hasil Final ada di halaman detail lomba.
  langkah(`📚 Membuka menu ${menu}`);
  await page.goto('/dashboard');
  await bukaMenuLomba(page, menu);
  await page.waitForLoadState('networkidle');

  // 1) Pilih status lewat dropdown supaya yang tampil HANYA lomba berstatus itu.
  //    (Tanpa filter, daftar diurut terbaru dulu, jadi lomba "Disetujui" bisa tertimbun jauh di halaman belakang.)
  let terfilter = false;
  const dd = page.locator('select').filter({ has: page.locator('option', { hasText: /semua status/i }) }).first();
  if (await dd.waitFor({ state: 'visible', timeout: 8_000 }).then(() => true, () => false)) {
    const opsi = (await dd.locator('option').allInnerTexts()).map((o) => o.trim());
    const cocok = opsi.find((o) => kunci(o) === kunci(statusDicari));
    expect(cocok, `❌ Opsi status "${statusDicari}" tidak ada di dropdown menu ${menu}. Opsi yang ada: ${opsi.join(', ')}`).toBeDefined();
    await dd.selectOption({ label: cocok! });
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(1_000);
    terfilter = true;
    langkah(`🔽 Filter status "${cocok}" dipilih → ${page.url()}`);
  } else {
    langkah('⚠️ Dropdown status tidak ditemukan, mencari tanpa filter (hanya 10 halaman pertama)');
  }

  // 2) Ambil kartu pertama. Dengan filter: halaman 1 saja cukup (semua kartu sudah berstatus itu), halaman lain sebagai cadangan.
  //    Tanpa filter: dicari di halaman 1..10 sampai ketemu kartu yang badge-nya persis statusDicari.
  const awalUrl = page.url();
  let href: string | null = null;
  for (let hal = 1; hal <= 10 && !href; hal++) {
    if (hal > 1) {
      const u = new URL(awalUrl);
      u.searchParams.set('page', String(hal));
      await page.goto(u.toString());
      await page.waitForLoadState('networkidle').catch(() => {});
    }
    href = await page.evaluate(({ status, terfilter }) => {
      // Cara A: badge dengan teks persis = status, naik sampai ketemu kartu yang memuat TEPAT 1 link lomba
      const penanda = [...document.querySelectorAll('body *')]
        .filter((e) => e.children.length === 0 && (e.textContent || '').trim() === status)
        .filter((e) => !e.closest('select, option, nav, aside, [role="tab"], [role="listbox"], [role="option"], [role="menu"]'));
      for (const el of penanda) {
        let cur: HTMLElement | null = el as HTMLElement;
        while (cur && cur !== document.body) {
          const link = cur.matches('a[href*="/lomba/"]') ? [cur] : [...cur.querySelectorAll('a[href*="/lomba/"]')];
          if (link.length === 1) return (link[0] as HTMLAnchorElement).getAttribute('href');
          if (link.length > 1) break;
          cur = cur.parentElement;
        }
      }
      // Cara B (hanya bila daftar sudah difilter): link lomba pertama di area isi halaman
      if (terfilter) {
        const semua = [...document.querySelectorAll<HTMLAnchorElement>('a[href]')]
          .filter((a) => !a.closest('aside, nav, header'))
          .map((a) => (a.getAttribute('href') || ''))
          .filter((h) => /\/lomba\/\d+/.test(h.split('?')[0]));
        return semua.find((h) => /\/lomba\/\d+\/?$/.test(h.split('?')[0])) ?? semua.find((h) => !/wizard/.test(h)) ?? null;
      }
      return null;
    }, { status: statusDicari, terfilter });
    if (!href && hal === 1) langkah(`🔎 Belum ada kartu "${statusDicari}" di menu ${menu} halaman 1, lanjut halaman berikutnya`);
    if (!href && terfilter && hal >= 3) break; // sudah difilter tapi 3 halaman kosong → tidak ada
  }
  if (!href) {
    const cuplikan = (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 300);
    langkah(`📄 Isi halaman saat gagal: ${cuplikan}`);
  }
  expect(
    href,
    `❌ Tidak ada lomba berstatus "${statusDicari}" di menu ${menu}. Jalankan TC-MHS-PASCA-01 dulu (atau setujui lewat Ditmawa), atau isi LOMBA_ID di .env.`,
  ).toBeTruthy();
  urlLomba = new URL(href!, page.url()).pathname;
  langkah(`Lomba terpilih: ${urlLomba}`);
}

// =====================================================================
test('TC-MHS-PASCA-01 — Update Pasca Lomba → Menunggu Laporan Hasil', async ({ page }) => {
  mulai('TC-MHS-PASCA-01', 'Update Pasca Lomba');
  await pilihLomba(page, 'Disetujui', 'Pengajuan');
  await page.goto(urlLomba);

  langkah('⬇️ Gulir ke bagian "Update Pasca Lomba"');
  const bagianPasca = page.getByText('Update Pasca Lomba', { exact: true }).first();
  await expect(bagianPasca, '❌ Bagian "Update Pasca Lomba" tidak ada di detail lomba').toBeVisible();
  await bagianPasca.evaluate((el) => el.scrollIntoView({ block: 'start' }));

  langkah('📎 Unggah bukti (file 1)');
  await page.getByLabel('Pilih File').setInputFiles(FILE);

  langkah('🏁 Pilih hasil: Lolos');
  await page.getByRole('button', { name: 'Lolos' }).click();

  langkah('📎 Unggah bukti (file 2)');
  await page.getByLabel('Pilih File').nth(1).setInputFiles(FILE);

  langkah(`📅 Tanggal pelaksanaan final: ${PASCA.tanggalFinal}`);
  await page.getByRole('textbox', { name: 'Tanggal Pelaksanaan Final' }).fill(PASCA.tanggalFinal);

  langkah(`🏟️ Pelaksanaan: ${PASCA.pelaksanaan} / ${PASCA.lokasi}`);
  await page.getByRole('button', { name: PASCA.pelaksanaan }).click();
  await page.getByRole('button', { name: PASCA.lokasi }).click();

  langkah(`🎫 Dispensasi: ${PASCA.dispensasi}`);
  await page.getByRole('button', { name: PASCA.dispensasi, exact: true }).click();
  await page.getByRole('textbox', { name: 'Tanggal Dispen Final' }).fill(PASCA.tanggalDispen);

  langkah('💾 Simpan Update Pasca Lomba');
  await page.getByRole('button', { name: 'Simpan Update Pasca Lomba' }).click();

  await expect(
    page.getByText('Menunggu Laporan Hasil').first(),
    '❌ Status tidak berubah menjadi "Menunggu Laporan Hasil"',
  ).toBeVisible();
  simpanLomba(urlLomba, 'Menunggu Laporan Hasil');
  sukses('TC-MHS-PASCA-01', `${urlLomba} → status: Menunggu Laporan Hasil`);
});

// =====================================================================
// =====================================================================
test('TC-MHS-PASCA-02 — Laporan Hasil Final → Menunggu Finalisasi', async ({ page }) => {
  mulai('TC-MHS-PASCA-02', 'Kirim Laporan Hasil Final');
  await pilihLomba(page, 'Menunggu Laporan Hasil', 'Pelaporan');
  await page.goto(urlLomba);

  langkah('⬇️ Gulir ke bagian "Laporan Hasil Final"');
  const bagianLaporan = page.getByText('Laporan Hasil Final', { exact: true }).first();
  await expect(bagianLaporan, '❌ Bagian "Laporan Hasil Final" tidak ada di detail lomba').toBeVisible();
  await bagianLaporan.evaluate((el) => el.scrollIntoView({ block: 'start' }));

  langkah(`🥇 Pilih Hasil Final: ${LAPORAN.juara}`);
  await page.getByRole('button', { name: LAPORAN.juara, exact: true }).click();

  langkah('📸 Unggah Foto Pelaksanaan Final (wajib jas Primakara)');
  await page.getByLabel('Pilih File').first().setInputFiles(FILE);

  langkah('🔗 Isi Link Publikasi Juara');
  await page.getByPlaceholder(/Instagram \/ web \/ drive pengumuman/i).fill(LAPORAN.link);

  langkah('🏆 Unggah Piagam Juara');
  await page.getByLabel('Pilih File').nth(1).setInputFiles(FILE);
  await expect(
    page.getByText('Belum ada file dipilih'),
    '❌ Masih ada file yang belum terunggah',
  ).toHaveCount(0);

  // Data rekening hanya diisi kalau field-nya muncul di halaman
  const rekening = page.getByRole('textbox', { name: 'Nomor Rekening' });
  if ((await rekening.count()) > 0) {
    langkah('🏦 Isi data rekening');
    await rekening.fill(LAPORAN.rekening);
    await page.getByRole('textbox', { name: 'Nama Bank' }).fill(LAPORAN.bank);
    await page.getByRole('textbox', { name: 'Nama Pemilik Rekening' }).fill(LAPORAN.pemilik);
  }

  // "Juara Lainnya" bersifat opsional, dilewati dulu

  langkah('📤 Kirim Laporan Hasil');
  await page.getByRole('button', { name: 'Kirim Laporan Hasil' }).click();

  await expect(
    page.getByText('Menunggu Finalisasi').first(),
    '❌ Status tidak berubah menjadi "Menunggu Finalisasi"',
  ).toBeVisible();
  // alamat mahasiswa: /lomba/70 → alamat Ditmawa: /kemahasiswaan/lomba/70
  simpanLomba(urlLomba, 'Menunggu Finalisasi');
  sukses('TC-MHS-PASCA-02', `${urlLomba} → status: Menunggu Finalisasi (tinggal difinalisasi Ditmawa)`);
});