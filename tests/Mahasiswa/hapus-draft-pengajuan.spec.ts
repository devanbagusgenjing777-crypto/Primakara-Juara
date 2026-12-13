import { test, expect, type Locator, type Page } from '@playwright/test';
import { kasus } from '../data/pengajuan.data';
import { URL_PENGAJUAN, STATUS_PENGAJUAN, AWALAN_NAMA_DRAFT } from '../data/hapus-draft-pengajuan.data';

// TC-MHS-050: Menghapus pengajuan yang masih berstatus Draft
// TC-MHS-051: Pengajuan yang sudah dikirim tidak dapat dihapus lewat aksi khusus Draft
// TC-MHS-052: Membatalkan penghapusan pengajuan Draft
// Menu: Lomba > Pengajuan (/lomba). Login memakai sesi mahasiswa dari auth.setup.ts.
// PERHATIAN: test ini MENGHAPUS data, tetapi hanya Draft yang dibuat sendiri oleh test (nama berawalan QA-HAPUS-DRAFT).

type Kartu = { i: number; id: string; status: string; nama: string; adaTombol: boolean; teks: string };

const BATAL = /batal|tidak|cancel|tutup|close|kembali/i;
const dasar = kasus[0]; // data pengajuan valid, dipakai untuk mengisi langkah 2 wizard

// ---------------------------------------------------------------
// Membaca daftar pengajuan
// ---------------------------------------------------------------

// Kartu = pembungkus terkecil yang memuat TEPAT SATU badge status (dan belum mencakup kolom cari/dropdown).
// Setiap kartu diberi atribut data-kartu="i". Nomor lomba diambil dari link di dalam kartu (/lomba/{id}...).
async function bacaKartu(page: Page): Promise<Kartu[]> {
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
    const hasil: { i: number; id: string; status: string; nama: string; adaTombol: boolean; teks: string }[] = [];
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
      const id =
        Array.from(el.querySelectorAll('a[href]'))
          .map((a) => (a.getAttribute('href') || '').match(/\/lomba\/(\d+)/)?.[1])
          .find(Boolean) ?? '';
      hasil.push({
        i,
        id,
        status: statusKartu,
        nama: baris.find((l) => l !== statusKartu && !rxMeta.test(l)) ?? '',
        adaTombol: !!el.querySelector('button'),
        teks: baris.join(' | '),
      });
    });
    return hasil;
  }, STATUS_PENGAJUAN) as Promise<Kartu[]>;
}

// Tunggu daftar selesai dimuat: jumlah kartu sama dua kali berturut-turut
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

async function bukaPengajuan(page: Page) {
  await page.goto(URL_PENGAJUAN);
  await expect(page.getByRole('heading', { name: 'Pengajuan', exact: true })).toBeVisible();
  await tungguStabil(page);
}

// Dropdown dikenali lewat opsi default-nya
const dropdown = (page: Page, semua: string) =>
  page.locator('select').filter({ has: page.locator('option', { hasText: semua }) }).first();

// Buka daftar, lalu pilih filter status "Draft" kalau opsinya ada (lebih cepat). Mengembalikan alamat dasar untuk paginasi.
async function siapkanDaftarDraft(page: Page): Promise<string> {
  await bukaPengajuan(page);
  const dd = dropdown(page, 'Semua Status');
  const opsi = (await dd.locator('option').allInnerTexts()).map((o) => o.trim());
  const draft = opsi.find((o) => /^draft/i.test(o));
  if (draft) {
    await dd.selectOption({ label: draft });
    await page.waitForTimeout(500);
    await tungguStabil(page);
  } else {
    console.log('   ℹ️ Filter status tidak punya opsi Draft, memindai semua halaman (lebih lama)');
  }
  return page.url();
}

// Semua kartu lintas halaman (?page=) mulai dari alamat dasar. Berhenti kalau halaman tidak memberi kartu baru.
async function bacaSemua(page: Page, dasarUrl: string): Promise<Kartu[]> {
  const peta = new Map<string, Kartu>();
  const perHalaman: number[] = [];
  for (let p = 1; p <= 40; p++) {
    const u = new URL(dasarUrl);
    u.searchParams.set('page', String(p));
    await page.goto(u.toString());
    await tungguStabil(page);
    const kartu = await bacaKartu(page);
    const baru = kartu.filter((k) => !peta.has(k.id || k.teks));
    if (baru.length === 0) break;
    baru.forEach((k) => peta.set(k.id || k.teks, k));
    perHalaman.push(kartu.length);
  }
  console.log(`   📄 ${peta.size} pengajuan terbaca | per halaman: [${perHalaman.join(', ')}]`);
  return [...peta.values()];
}

async function bacaDraft(page: Page): Promise<Kartu[]> {
  const dasarUrl = await siapkanDaftarDraft(page);
  return (await bacaSemua(page, dasarUrl)).filter((k) => k.status === 'Draft');
}

// Buka halaman daftar yang memuat kartu dengan nomor tertentu, supaya kartunya bisa diklik
async function kartuDraft(page: Page, id: string): Promise<Locator> {
  const dasarUrl = await siapkanDaftarDraft(page);
  for (let p = 1; p <= 40; p++) {
    const u = new URL(dasarUrl);
    u.searchParams.set('page', String(p));
    await page.goto(u.toString());
    await tungguStabil(page);
    const kartu = await bacaKartu(page);
    if (kartu.length === 0) break;
    const ketemu = kartu.find((k) => k.id === id);
    if (ketemu) return page.locator(`[data-kartu="${ketemu.i}"]`);
  }
  throw new Error(`❌ Draft #${id} tidak ditemukan di daftar pengajuan`);
}

// ---------------------------------------------------------------
// Membuat Draft dan menghapusnya
// ---------------------------------------------------------------

const unik = () => `${AWALAN_NAMA_DRAFT}-${Date.now().toString(36).toUpperCase().slice(-6)}`;

// Buka wizard lewat "Ajukan Lomba Baru", isi nama unik di langkah 2, lalu lanjut supaya tersimpan.
// Catatan: aplikasi membuka ulang Draft yang belum terkirim, jadi bisa saja yang terbuka Draft lama.
async function buatDraft(page: Page): Promise<{ id: string; nama: string; dipakaiUlang: boolean; namaLama: string }> {
  const sebelum = await bacaDraft(page);

  await bukaPengajuan(page);
  await page.getByRole('link', { name: /ajukan lomba baru/i }).or(page.getByRole('button', { name: /ajukan lomba baru/i })).first().click();
  await expect(page).toHaveURL(/\/lomba\/\d+\/wizard\//);
  const id = page.url().match(/\/lomba\/(\d+)\//)![1];
  const lama = sebelum.find((k) => k.id === id);
  const nama = unik();
  console.log(lama ? `♻️ Wizard membuka Draft yang sudah ada: #${id} ("${lama.nama}"). Draft itu dipakai dan akan dihapus oleh test` : `🆕 Draft baru #${id}`);

  await page.getByRole('button', { name: '1. Tim' }).click();
  await page.getByRole('button', { name: 'Lanjut' }).click();
  await expect(page.getByLabel('Nama Lomba')).toBeVisible();
  await page.getByLabel('Nama Lomba').fill(nama);
  await page.getByRole('button', { name: dasar.jenis, exact: true }).click();
  await page.getByLabel('Penyelenggara').fill(dasar.penyelenggara);
  await page.getByLabel(/Link/i).fill(dasar.link);
  await page.locator('input[type=file]').first().setInputFiles(dasar.poster);
  await page.getByRole('button', { name: dasar.bersamaTeman ? 'Ya' : 'Tidak', exact: true }).click();
  await page.getByRole('button', { name: 'Lanjut' }).click();
  await expect(page.getByLabel('Tanggal Daftar')).toBeVisible();

  const sesudah = await bacaDraft(page);
  const ketemu = sesudah.find((k) => k.id === id);
  expect(ketemu, `❌ Draft #${id} tidak muncul di daftar Draft setelah dibuat. Kirim screenshot halaman Pengajuan.`).toBeTruthy();
  console.log(`   ✅ Draft #${id} tampil di daftar dengan nama "${ketemu!.nama}"`);
  return { id, nama, dipakaiUlang: !!lama, namaLama: lama?.nama ?? '' };
}

async function klikIkonHapus(kartu: Locator) {
  await kartu.scrollIntoViewIfNeeded();
  const tombol = kartu.getByRole('button', { name: /hapus|delete/i }).or(kartu.locator('button')).first();
  await expect(tombol, '❌ Kartu Draft tidak punya tombol hapus').toBeVisible();
  await tombol.click();
}

// Dialog konfirmasi di halaman (modal). null kalau tidak muncul dalam 5 detik.
async function tungguDialog(page: Page): Promise<Locator | null> {
  const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog')).first();
  const ada = await dialog.waitFor({ state: 'visible', timeout: 5_000 }).then(() => true).catch(() => false);
  if (!ada) return null;
  const teks = (await dialog.innerText()).replace(/\s+/g, ' ').trim();
  const tombol = (await dialog.getByRole('button').allInnerTexts()).map((s) => s.trim()).filter(Boolean);
  console.log(`   💬 Dialog konfirmasi: "${teks.slice(0, 160)}" | tombol: ${tombol.join(' / ')}`);
  return dialog;
}

// Dialog bawaan browser (confirm()). Tanpa pemantau ini, Playwright otomatis membatalkannya.
function pantauDialogBawaan(page: Page, aksi: 'terima' | 'tolak') {
  const catatan = { pesan: '' };
  page.on('dialog', async (dlg) => {
    catatan.pesan = dlg.message();
    console.log(`   💬 Dialog bawaan browser: "${catatan.pesan}"`);
    if (aksi === 'terima') await dlg.accept();
    else await dlg.dismiss();
  });
  return catatan;
}

// Dipakai di akhir test: bersihkan Draft buatan test (tidak menggagalkan test kalau gagal)
async function bersihkan(page: Page, id: string) {
  try {
    if (!(await bacaDraft(page)).some((k) => k.id === id)) {
      console.log(`   🧹 Draft #${id} sudah tidak ada`);
      return;
    }
    const kartu = await kartuDraft(page, id);
    await klikIkonHapus(kartu);
    const dialog = await tungguDialog(page);
    if (dialog) await dialog.getByRole('button').filter({ hasNotText: BATAL }).last().click();
    await page.waitForTimeout(1_500);
    console.log(`   🧹 Draft #${id} dibersihkan`);
  } catch (e) {
    console.log(`   ⚠️ Draft #${id} tidak bisa dibersihkan otomatis, hapus manual (nama berawalan ${AWALAN_NAMA_DRAFT}): ${(e as Error).message.split('\n')[0]}`);
  }
}

// ---------------------------------------------------------------
// Test
// ---------------------------------------------------------------

test.describe('Mahasiswa › Lomba › Pengajuan › Hapus Draft', () => {
  test.describe.configure({ mode: 'serial' });
  test.setTimeout(10 * 60_000);

  // ================= TC-MHS-050 =================
  test('TC-MHS-050 Menghapus pengajuan yang masih berstatus Draft', async ({ page }, info) => {
    const native = pantauDialogBawaan(page, 'terima');
    const d = await buatDraft(page);

    const sebelum = await bacaDraft(page);
    expect(sebelum.some((k) => k.id === d.id), `❌ Draft #${d.id} tidak ada di daftar sebelum dihapus`).toBe(true);
    console.log(`🗑️ Menghapus Draft #${d.id} (${d.nama}). Draft di daftar sebelum dihapus: ${sebelum.length}`);

    const kartu = await kartuDraft(page, d.id);
    await klikIkonHapus(kartu);

    // Konfirmasi (kalau diminta): dialog di halaman atau dialog bawaan browser
    const dialog = await tungguDialog(page);
    if (dialog) {
      await dialog.getByRole('button').filter({ hasNotText: BATAL }).last().click();
      await expect(dialog).toBeHidden({ timeout: 15_000 });
    } else if (native.pesan) {
      console.log('   ✅ Konfirmasi lewat dialog bawaan browser (diterima)');
    } else {
      console.log('   ℹ️ Tidak ada dialog konfirmasi: Draft terhapus langsung saat ikon diklik');
      info.annotations.push({ type: 'temuan', description: 'Ikon hapus pada Draft menghapus langsung tanpa dialog konfirmasi' });
    }
    await page.waitForTimeout(1_500);
    await tungguStabil(page);

    // Verifikasi dari server: muat ulang daftar Draft
    const sesudah = await bacaDraft(page);
    console.log(`   📊 Draft di daftar sesudah dihapus: ${sesudah.length} (sebelumnya ${sebelum.length})`);
    expect(sesudah.some((k) => k.id === d.id), `❌ Draft #${d.id} masih ada di daftar setelah dihapus`).toBe(false);

    // Draft lain tidak boleh ikut terhapus
    const harapan = sebelum.map((k) => k.id).filter((x) => x !== d.id).sort();
    expect(sesudah.map((k) => k.id).sort(), '❌ Daftar Draft lain berubah (ada Draft lain yang ikut terhapus atau muncul)').toEqual(harapan);

    // Halaman wizard Draft itu tidak boleh bisa dibuka lagi
    const respon = await page.goto(`/lomba/${d.id}/wizard/1`);
    await page.waitForLoadState('networkidle').catch(() => {});
    const kode = respon?.status() ?? 0;
    const adaTeksTidakAda = await page.getByText(/404|tidak ditemukan|not found/i).first().isVisible().catch(() => false);
    const masihWizard = /\/lomba\/\d+\/wizard\//.test(page.url()) && kode < 400 && !adaTeksTidakAda;
    console.log(`   🔎 Membuka kembali /lomba/${d.id}/wizard/1 -> status ${kode}, URL ${page.url()}, wizard masih terbuka: ${masihWizard}`);
    expect.soft(masihWizard, `❌ Draft #${d.id} sudah dihapus, tetapi halaman wizard-nya masih bisa dibuka`).toBe(false);

    console.log(`✅🎉 Draft #${d.id} berhasil dihapus`);
  });

  // ================= TC-MHS-052 =================
  test('TC-MHS-052 Membatalkan penghapusan pengajuan Draft', async ({ page }, info) => {
    const native = pantauDialogBawaan(page, 'tolak');
    const d = await buatDraft(page);
    try {
      const kartu = await kartuDraft(page, d.id);
      await klikIkonHapus(kartu);

      const dialog = await tungguDialog(page);
      if (dialog) {
        await dialog.getByRole('button', { name: BATAL }).first().click();
        await expect(dialog).toBeHidden({ timeout: 15_000 });
      } else if (native.pesan) {
        console.log('   ✅ Konfirmasi lewat dialog bawaan browser (dibatalkan)');
      } else {
        info.annotations.push({ type: 'temuan', description: 'Tidak ada dialog konfirmasi saat ikon hapus Draft diklik' });
        expect(false, '❌ Tidak ada dialog konfirmasi: ikon hapus langsung menghapus Draft, sehingga penghapusan tidak dapat dibatalkan').toBe(true);
      }
      await page.waitForTimeout(1_500);

      // Draft harus tetap ada setelah dibatalkan (diperiksa dari server)
      const sesudah = await bacaDraft(page);
      const masihAda = sesudah.find((k) => k.id === d.id);
      expect(masihAda, `❌ Draft #${d.id} hilang padahal penghapusan dibatalkan`).toBeTruthy();
      console.log(`✅🎉 Draft #${d.id} tetap tersimpan setelah penghapusan dibatalkan (nama: "${masihAda!.nama}")`);
    } finally {
      await bersihkan(page, d.id);
    }
  });

  // ================= TC-MHS-051 =================
  test('TC-MHS-051 Pengajuan yang sudah dikirim tidak dapat dihapus lewat aksi khusus Draft', async ({ page }) => {
    await bukaPengajuan(page);
    const semua = await bacaSemua(page, page.url());

    const sebaran: Record<string, number> = {};
    for (const k of semua) sebaran[k.status] = (sebaran[k.status] || 0) + 1;
    console.log(`📊 ${semua.length} pengajuan | sebaran status: ${JSON.stringify(sebaran)}`);

    // 1. Pastikan seluruh pengajuan terkirim (non-Draft) tidak punya tombol hapus di kartu daftar
    const terkirim = semua.filter((k) => k.status !== 'Draft');
    expect(terkirim.length, 'Tidak ada pengajuan yang sudah dikirim untuk diperiksa').toBeGreaterThan(0);

    const berAksi = terkirim.filter((k) => k.adaTombol).map((k) => `#${k.id} ${k.nama} [${k.status}]`);
    console.log(`🔒 Pengajuan terkirim dengan tombol aksi: ${berAksi.length} dari ${terkirim.length}`);
    expect(berAksi, '❌ Ada pengajuan yang sudah dikirim tetapi punya tombol aksi (hapus) seperti Draft').toEqual([]);

    // 2. Fokus khusus status "Diajukan": cek kartu dan buka halaman detailnya
    const diajukan = semua.filter((k) => k.status === 'Diajukan');
    console.log(`📨 Pengajuan berstatus "Diajukan": ${diajukan.length}`);
    if (diajukan.length > 0) {
      const contoh = diajukan[0];
      expect(
        contoh.adaTombol,
        `❌ Kartu pengajuan "Diajukan" #${contoh.id} (${contoh.nama}) masih memiliki tombol aksi`,
      ).toBe(false);

      await page.goto(`/lomba/${contoh.id}`);
      await page.waitForLoadState('networkidle').catch(() => {});

      const tombolHapusDetail = page
        .getByRole('button', { name: /hapus|delete/i })
        .or(page.getByRole('link', { name: /hapus|delete/i }));
      const jumlahHapusDetail = await tombolHapusDetail.count();
      console.log(`   🔎 Detail #${contoh.id} (${contoh.nama}): tombol/link hapus = ${jumlahHapusDetail}`);
      expect(
        jumlahHapusDetail,
        `❌ Halaman detail pengajuan "Diajukan" #${contoh.id} masih menampilkan aksi Hapus`,
      ).toBe(0);
    } else {
      console.log('   ℹ️ Belum ada pengajuan berstatus "Diajukan", pengecekan detail dilewati');
    }

    // 3. Pembanding: Draft memang punya tombol hapus
    const draft = semua.filter((k) => k.status === 'Draft');
    console.log(`🗑️ Draft dengan tombol hapus: ${draft.filter((k) => k.adaTombol).length} dari ${draft.length}`);
    expect.soft(draft.filter((k) => !k.adaTombol).map((k) => `#${k.id} ${k.nama}`), '❌ Ada Draft tanpa tombol hapus').toEqual([]);
  });
});