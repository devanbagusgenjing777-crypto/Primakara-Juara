import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';

// TC-DIT-014: Mengubah data pengajuan (Ditmawa) - status Diajukan dan Disetujui, masing-masing 1 pengajuan.
// Alur: Lomba > Pengajuan > filter status > buka 1 pengajuan > Edit > ubah 1 isian aman > Simpan > cek > kembalikan nilai asli.
// Login memakai sesi Ditmawa dari auth.setup.ts. Data, helper, dan tes semuanya ada di file ini.

// ================= DATA =================
const URL_PENGAJUAN = '/kemahasiswaan/lomba';

// Teks badge status yang mungkin tampil di kartu (untuk mengenali baris status)
const SEMUA_BADGE = [
  'Draft',
  'Diajukan',
  'Disetujui',
  'Ditolak',
  'Menunggu Laporan Hasil',
  'Menunggu Finalisasi',
  'Tidak Lolos Final',
  'Selesai',
];

// Penanda yang ditambahkan ke isian saat uji. Nilai asli dikembalikan setelah tes selesai.
const PENANDA = '[uji-otomasi]';

// Tombol / tautan untuk membuka mode ubah
const AKSI_EDIT = /^(edit|ubah|perbarui data|edit data|ubah data)/i;

// Tombol untuk menyimpan perubahan (sengaja TIDAK memuat "Setujui" / "Tolak")
const AKSI_SIMPAN = /^(simpan|perbarui|update|save)/i;

// Tombol konfirmasi bila sistem menampilkan dialog "Apakah yakin menyimpan?"
const AKSI_KONFIRMASI = /^(ya|ok|ya, simpan|konfirmasi|lanjutkan|yakin)/i;

// Isian yang AMAN diubah (tidak memengaruhi alur/status/validasi): dicari lebih dulu
const BIDANG_AMAN = /deskripsi|catatan|keterangan|penyelenggara|lokasi|tempat|alamat|syarat|hadiah|manfaat|tujuan|alasan/i;

// Isian yang DIHINDARI (nama, tanggal, biaya, jumlah, tautan, dst.) agar validasi tidak ikut terpicu
const BIDANG_HINDARI = /nama|judul|tanggal|tgl|biaya|harga|peserta|jumlah|link|url|tautan|email|telp|telepon|nomor|no\.|kategori|tingkat|status|dosen|tim|anggota|cari|search|password|kata sandi/i;

// Pesan galat/validasi yang menandakan simpan gagal
const PESAN_GALAT = /wajib diisi|tidak valid|gagal|terjadi kesalahan|server error|something went wrong/i;

// ================= HELPER =================

// Alur bersama TC-DIT-014 (dipakai ubah-pengajuan-diajukan.spec.ts dan ubah-pengajuan-disetujui.spec.ts):
// buka satu pengajuan berstatus tertentu -> Edit -> ubah satu isian aman -> Simpan -> cek tersimpan -> kembalikan nilai asli.

type Kartu = { href: string; nama: string; status: string };
type Bidang = { index: number; jenis: string; label: string; nilai: string; maxlength: number };

const kunci = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

// ---------------------------------------------------------------
// Daftar pengajuan
// ---------------------------------------------------------------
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
        if (induk.querySelector('input, select')) break;
        const hrefs = new Set(Array.from(induk.querySelectorAll<HTMLAnchorElement>('a[href]')).map(hrefOf).filter((h) => rx.test(h)));
        if (hrefs.size !== 1) break;
        el = induk;
      }
      keluar.push({ href, baris: (el.innerText || '').split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean) });
    }
    return keluar;
  });
  return mentah.map((m) => {
    const status = m.baris.find((b) => SEMUA_BADGE.some((s) => kunci(s) === kunci(b))) ?? '';
    const nama = m.baris.filter((b) => b !== status && !/^(tolak|setujui)$/i.test(b))[0] ?? '';
    return { href: m.href, nama, status };
  });
}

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

async function tungguHalaman(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  let sebelumnya = '';
  for (let i = 0; i < 10; i++) {
    const t = await page.locator('body').innerText();
    if (t === sebelumnya && t.trim().length > 0) return;
    sebelumnya = t;
    await page.waitForTimeout(700);
  }
}

async function kartuPertama(page: Page, status: string): Promise<Kartu | undefined> {
  await page.goto(URL_PENGAJUAN);
  await expect(page.getByRole('heading', { name: 'Pengajuan', exact: true })).toBeVisible();
  await tungguStabil(page);
  const dd = page.locator('select').filter({ has: page.locator('option', { hasText: 'Semua Status' }) }).first();
  await expect(dd, '❌ Dropdown "Semua Status" tidak ditemukan').toBeVisible();
  const opsi = (await dd.locator('option').allInnerTexts()).map((o) => o.trim());
  const cocok = opsi.find((o) => kunci(o) === kunci(status));
  expect(cocok, `❌ Opsi "${status}" tidak ada di dropdown. Opsi yang ada: ${opsi.join(', ')}`).toBeDefined();
  await dd.selectOption({ label: cocok! });
  await page.waitForTimeout(500);
  await tungguStabil(page);
  const kartu = await bacaKartu(page);
  return kartu.find((k) => kunci(k.status) === kunci(status));
}

// ---------------------------------------------------------------
// Detail & form edit
// ---------------------------------------------------------------
async function daftarAksi(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const terlihat = (e: Element) => {
      const r = (e as HTMLElement).getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    return Array.from(document.querySelectorAll('button, a[href], [role=button]'))
      .filter(terlihat)
      .map((e) => ((e as HTMLElement).innerText || e.getAttribute('aria-label') || e.getAttribute('title') || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
  });
}

async function tombolEdit(page: Page): Promise<Locator | null> {
  const kandidat = [
    page.getByRole('button', { name: AKSI_EDIT }),
    page.getByRole('link', { name: AKSI_EDIT }),
    page.locator('[aria-label*="edit" i], [title*="edit" i], [aria-label*="ubah" i], [title*="ubah" i]'),
  ];
  for (const k of kandidat) {
    if ((await k.count()) > 0 && (await k.first().isVisible().catch(() => false))) return k.first();
  }
  return null;
}

function ruangForm(page: Page): Locator {
  const dialog = page.getByRole('dialog');
  return dialog.first();
}

// Ruang tempat form berada: dialog kalau muncul, kalau tidak area utama halaman
async function ruang(page: Page): Promise<Locator> {
  const d = ruangForm(page);
  if ((await d.count()) > 0 && (await d.isVisible().catch(() => false))) return d;
  return (await page.locator('main').count()) > 0 ? page.locator('main').first() : page.locator('body');
}

async function bacaBidang(r: Locator): Promise<Bidang[]> {
  return r.evaluate((root) => {
    const terlihat = (e: Element) => {
      const b = (e as HTMLElement).getBoundingClientRect();
      return b.width > 0 && b.height > 0;
    };
    const semua = Array.from(root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('textarea, input'));
    const hasil: { index: number; jenis: string; label: string; nilai: string; maxlength: number }[] = [];
    semua.forEach((el, index) => {
      const tipe = (el.getAttribute('type') || 'text').toLowerCase();
      if (el.tagName === 'INPUT' && !['text', 'search', ''].includes(tipe)) return;
      if (!terlihat(el) || el.disabled || el.readOnly) return;
      const id = el.getAttribute('id');
      const lbl =
        el.getAttribute('aria-label') ||
        (id ? document.querySelector(`label[for="${id}"]`)?.textContent : '') ||
        el.closest('label')?.textContent ||
        el.parentElement?.querySelector('label')?.textContent ||
        el.parentElement?.parentElement?.querySelector('label')?.textContent ||
        el.getAttribute('placeholder') ||
        el.getAttribute('name') ||
        '';
      hasil.push({
        index,
        jenis: el.tagName.toLowerCase(),
        label: lbl.replace(/\s+/g, ' ').trim(),
        nilai: el.value,
        maxlength: el.maxLength > 0 ? el.maxLength : 0,
      });
    });
    return hasil;
  });
}

// Prioritas: textarea > isian bertema aman > isian lain yang tidak termasuk daftar hindari
function pilihBidang(daftar: Bidang[]): Bidang | undefined {
  const layak = (b: Bidang) => !BIDANG_HINDARI.test(b.label);
  return (
    daftar.find((b) => b.jenis === 'textarea' && layak(b)) ??
    daftar.find((b) => BIDANG_AMAN.test(b.label)) ??
    daftar.find(layak)
  );
}

function nilaiBaru(asli: string, maxlength: number): string {
  const tambahan = ` ${PENANDA}`;
  if (maxlength > 0 && asli.length + tambahan.length > maxlength) {
    return asli.slice(0, Math.max(0, maxlength - tambahan.length)) + tambahan;
  }
  return asli + tambahan;
}

async function klikSimpan(page: Page, r: Locator) {
  const simpan = r.getByRole('button', { name: AKSI_SIMPAN }).last();
  await expect(simpan, '❌ Tombol Simpan tidak ditemukan di form edit').toBeVisible();
  await expect(simpan, '❌ Tombol Simpan tidak aktif').toBeEnabled();
  await simpan.click();
  await page.waitForTimeout(800);
  // Bila sistem meminta konfirmasi
  const konfirm = page.getByRole('button', { name: AKSI_KONFIRMASI });
  if ((await konfirm.count()) > 0 && (await konfirm.last().isVisible().catch(() => false))) {
    console.log('   ❓ Dialog konfirmasi muncul, dikonfirmasi');
    await konfirm.last().click();
  }
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(1000);
}

async function bacaToast(page: Page): Promise<string> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('[role=status], [role=alert], [class*=toast i], [class*=Toastify], [class*=snackbar i], [class*=notif i]'))
      .map((e) => (e as HTMLElement).innerText.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join(' | '),
  );
}

async function bukaEdit(page: Page, href: string): Promise<Locator> {
  await page.goto(href);
  await tungguHalaman(page);
  const edit = await tombolEdit(page);
  expect(edit, `❌ Tombol/tautan Edit tidak ditemukan di detail pengajuan. Aksi yang tampil: ${(await daftarAksi(page)).join(' | ')}`).not.toBeNull();
  await edit!.click();
  await page.waitForTimeout(800);
  await page.waitForLoadState('networkidle').catch(() => {});
  return ruang(page);
}

// ---------------------------------------------------------------
// Alur utama TC-DIT-014
// ---------------------------------------------------------------
async function ujiUbahPengajuan(page: Page, info: TestInfo, status: string) {
  // 1) cari satu pengajuan dengan status yang diminta
  const kartu = await kartuPertama(page, status);
  test.skip(!kartu, `Tidak ada pengajuan berstatus ${status}`);
  console.log(`📌 Pengajuan uji: "${kartu!.nama}" (${kartu!.status}) → ${kartu!.href}`);

  // 2) detail -> Edit -> form
  const form = await bukaEdit(page, kartu!.href);
  const bidang = await bacaBidang(form);
  console.log(`   ⌨️ Isian di form edit: ${bidang.map((b) => `${b.jenis}:${b.label || '?'}`).join(' | ') || '(tidak ada)'}`);
  const target = pilihBidang(bidang);
  expect(target, `❌ Tidak ada isian aman yang bisa diubah di form edit. Isian yang ada: ${bidang.map((b) => b.label || '?').join(', ') || '(tidak ada)'}`).toBeDefined();

  const asli = target!.nilai;
  const baru = nilaiBaru(asli, target!.maxlength);
  console.log(`   ✏️ Mengubah "${target!.label}": "${asli.slice(0, 60)}" → "${baru.slice(0, 60)}"`);

  let tersimpan = false;
  try {
    // 3) ubah & simpan
    await form.locator('textarea, input').nth(target!.index).fill(baru);
    tersimpan = true; // anggap sudah ada kemungkinan tersimpan, supaya nilai asli tetap dipulihkan
    await klikSimpan(page, form);

    const toast = await bacaToast(page);
    if (toast) console.log(`   💬 Notifikasi: ${toast}`);
    const galat = await page.getByText(PESAN_GALAT).allInnerTexts();
    expect.soft(galat, `❌ Muncul pesan galat setelah Simpan: ${galat.join(' | ')}`).toEqual([]);

    // 4) muat ulang detail: perubahan tampil, status tidak ikut berubah
    await page.goto(kartu!.href);
    await tungguHalaman(page);
    const teks = await page.locator('body').innerText();
    let tampil = teks.includes(PENANDA);
    if (!tampil) {
      // belum tentu ditampilkan di detail: cek isi form edit
      const f2 = await bukaEdit(page, kartu!.href);
      const lagi = await bacaBidang(f2);
      tampil = lagi.some((b) => b.nilai.includes(PENANDA));
    }
    console.log(`   ${tampil ? '✅' : '❌'} Perubahan ${tampil ? 'tersimpan dan tampil setelah dimuat ulang' : 'TIDAK ditemukan setelah dimuat ulang'}`);
    expect(tampil, `❌ Perubahan pada "${target!.label}" tidak tersimpan (penanda ${PENANDA} tidak ditemukan setelah muat ulang)`).toBe(true);

    await page.goto(kartu!.href);
    await tungguHalaman(page);
    const teksStatus = await page.locator('body').innerText();
    const statusMasihAda = teksStatus.split('\n').some((b) => kunci(b) === kunci(status));
    expect.soft(statusMasihAda, `❌ Status "${status}" tidak lagi tampil di detail setelah data diubah (status tidak seharusnya berubah)`).toBe(true);
    if (!statusMasihAda) info.annotations.push({ type: 'temuan', description: `Status ${status} tidak tampil lagi setelah edit` });
  } finally {
    // 5) kembalikan nilai asli agar data uji tidak berubah permanen
    if (tersimpan) {
      try {
        const f3 = await bukaEdit(page, kartu!.href);
        const lagi = await bacaBidang(f3);
        const sama = lagi.find((b) => b.index === target!.index && b.nilai.includes(PENANDA)) ?? lagi.find((b) => b.nilai.includes(PENANDA));
        if (sama) {
          await f3.locator('textarea, input').nth(sama.index).fill(asli);
          await klikSimpan(page, f3);
          console.log('   ♻️ Nilai asli dikembalikan');
        } else {
          console.log('   ♻️ Tidak ada yang perlu dikembalikan (perubahan tidak tersimpan)');
        }
      } catch (e) {
        console.log(`   ⚠️ Gagal mengembalikan nilai asli: ${(e as Error).message.split('\n')[0]}. Cek manual: "${target!.label}" di ${kartu!.href} (hapus "${PENANDA}")`);
        info.annotations.push({ type: 'perlu-dipulihkan', description: `${kartu!.href} → "${target!.label}" masih berisi ${PENANDA}` });
      }
    }
  }
}

// ================= TES =================
test.describe('Ditmawa › Pengajuan › Ubah data', () => {
  test.setTimeout(180_000);

  for (const status of ['Diajukan', 'Disetujui']) {
    test(`TC-DIT-014 Mengubah data pengajuan berstatus ${status}`, async ({ page }, info) => {
      await ujiUbahPengajuan(page, info, status);
    });
  }
});