import { test as setup, expect, Page } from '@playwright/test';

function ambil(nama: string) {
  const v = process.env[nama];
  if (!v) throw new Error(`Isi ${nama} di file .env`);
  return v;
}

async function loginSSO(page: Page, user: string, pass: string) {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Masuk dengan Primakara SSO' }).click();
  await page.getByRole('textbox', { name: 'Email atau NIM' }).fill(user);
  await page.getByRole('textbox', { name: 'Password' }).fill(pass);
  await page.getByRole('button', { name: 'Log in' }).click();
}

async function masukSebagaiDitmawa(page: Page) {
  await loginSSO(page, ambil('DITMAWA_USER'), ambil('DITMAWA_PASS'));
  await page.getByRole('button', { name: 'Direktorat Kemahasiswaan' }).click();
  await expect(page.getByText('Dashboard').first()).toBeVisible({ timeout: 30_000 });
}

// =====================================================================
// 1) DITMAWA
// =====================================================================
setup('TC-LOGIN-DIT-001 Login Ditmawa (SSO) dan simpan sesi', async ({ page }) => {
  await masukSebagaiDitmawa(page);
  await page.context().storageState({ path: '.auth/ditmawa.json' });
});

// =====================================================================
// 2) DOSEN PEMBINA
//    Masuk dengan auth Ditmawa (akun & peran yang sama seperti nomor 1),
//    lalu di DALAM halaman Ditmawa buka menu "Login As", pilih dosen,
//    pastikan sudah di Dashboard dosen, baru simpan sesi.
//    Bisa diubah lewat .env:  DOSEN_NAMA=...   DOSEN_CARI=...   MENU_LOGIN_AS=Login As
// =====================================================================
const DOSEN_NAMA = process.env.DOSEN_NAMA || 'A.A. ISTRI ITA PARAMITHA, S.PD., M.KOM.';
const DOSEN_CARI = process.env.DOSEN_CARI || 'ISTRI ITA PARAMITHA';
const NAMA_MENU = new RegExp(process.env.MENU_LOGIN_AS || 'login\\s*as', 'i');

setup('TC-LOGIN-DP-001 Login As Dosen Pembina lewat akun Ditmawa dan simpan sesi', async ({ page }, info) => {
  // 1) auth Ditmawa
  await masukSebagaiDitmawa(page);
  console.log(`   ➡️  Masuk sebagai Ditmawa, alamat sekarang: ${page.url()}`);

  // 2) menu "Login As" di dalam halaman Ditmawa
  const menu = page.getByRole('link', { name: NAMA_MENU }).or(page.getByRole('button', { name: NAMA_MENU })).or(page.getByText(NAMA_MENU)).first();
  if (!(await menu.isVisible({ timeout: 8_000 }).catch(() => false))) {
    const semua = [...(await page.getByRole('link').allInnerTexts()), ...(await page.getByRole('button').allInnerTexts())]
      .map((t) => t.trim().replace(/\s+/g, ' ')).filter(Boolean);
    await info.attach('menu-ditmawa', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
    throw new Error(`❌ Menu "Login As" tidak ditemukan di halaman Ditmawa. Menu/tombol yang tampil: ${semua.join(' | ')}. Isi MENU_LOGIN_AS di .env dengan nama menu yang benar.`);
  }
  await menu.click();
  // tunggu benar-benar pindah ke halaman Login As (sebelumnya langkah berikutnya jalan saat masih di Dashboard)
  await page.waitForURL(/impersonate/, { timeout: 30_000 });
  await page.waitForLoadState('networkidle');
  console.log(`   ➡️  Membuka menu Login As: ${page.url()}`);

  // 3) cari dosen: kolom cari halaman ini memakai ?search=, jadi daftar disaring lewat alamatnya
  const alamat = new URL(page.url());
  alamat.searchParams.set('search', DOSEN_CARI);
  await page.goto(alamat.toString());
  await page.waitForLoadState('networkidle');
  const namaRe = new RegExp(DOSEN_CARI.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  // baris tabel dosen → tombol "Masuk sebagai" di kolom AKSI
  // tombol "Masuk sebagai" di baris dosen (kolom AKSI)
  const barisTabel = page.getByRole('row').filter({ hasText: namaRe });
  let masuk = barisTabel.first().getByRole('button', { name: /masuk sebagai/i }).or(barisTabel.first().getByRole('link', { name: /masuk sebagai/i })).first();
  if (!(await masuk.isVisible({ timeout: 10_000 }).catch(() => false))) {
    // daftar bukan <table>: aman dipakai hanya bila hasil pencarian tinggal 1 dosen
    const semua = page.getByRole('button', { name: /masuk sebagai/i }).or(page.getByRole('link', { name: /masuk sebagai/i }));
    await expect(page.getByText(namaRe).first(), `❌ Dosen "${DOSEN_NAMA}" tidak ada di halaman Login As`).toBeVisible({ timeout: 10_000 });
    expect(await semua.count(), '❌ Tombol "Masuk sebagai" tidak ditemukan / lebih dari satu (pencarian belum menyaring)').toBe(1);
    masuk = semua.first();
  }
  console.log('   ➡️  Klik "Masuk sebagai"');
  await masuk.click();

  const konfirmasi = page.getByRole('dialog').getByRole('button', { name: /ya|lanjut|konfirmasi|login|masuk/i }).last();
  if (await konfirmasi.isVisible({ timeout: 3_000 }).catch(() => false)) await konfirmasi.click();

  // 4) pastikan sudah di Dashboard dosen
  await expect(page.getByText(/Anda sedang login sebagai/i), '❌ Banner "Anda sedang login sebagai ..." tidak tampil').toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(namaRe).first(), `❌ Banner tidak menyebut ${DOSEN_NAMA}`).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: /Mahasiswa Bimbingan/i }), '❌ Bukan Dashboard dosen pembina').toBeVisible({ timeout: 30_000 });
  console.log(`   ✅ Dashboard dosen: ${DOSEN_NAMA}`);

  await page.context().storageState({ path: '.auth/dosen.json' });
});

// =====================================================================
// 3) MAHASISWA
// =====================================================================
setup('TC-LOGIN-MHS-001 Login Mahasiswa (SSO) dan simpan sesi', async ({ page }) => {
  await loginSSO(page, ambil('MAHASISWA_USER'), ambil('MAHASISWA_PASS'));

  // kalau muncul pilihan peran, pilih Mahasiswa (aman kalau tidak muncul)
  const pilihMhs = page.getByRole('button', { name: /mahasiswa/i });
  if (await pilihMhs.isVisible({ timeout: 5_000 }).catch(() => false)) {
    await pilihMhs.click();
  }

  // tunggu sampai benar-benar masuk, baru simpan sesi
  await expect(page.getByText('Dashboard').first()).toBeVisible({ timeout: 30_000 });
  await page.context().storageState({ path: '.auth/mahasiswa.json' });
});