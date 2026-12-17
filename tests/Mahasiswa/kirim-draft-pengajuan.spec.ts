import { test, expect, type Page } from '@playwright/test';
import { URL_PENGAJUAN, STATUS_PENGAJUAN } from '../data/hapus-draft-pengajuan.data';

// ============================================================================
// PENGAJUAN - MAHASISWA: TC-MHS-069
// Mengirim pengajuan dari Draft (menjadi Diajukan)
// Jika belum ada "Draft", skrip akan membuat & menyimpan 1 Draft lengkap dulu
// File tujuan : tests/mahasiswa/kirim-draft-pengajuan.spec.ts
// Jalankan    : npx playwright test tests/mahasiswa/kirim-draft-pengajuan.spec.ts --project=mahasiswa --headed
// ============================================================================

type Kartu = { i: number; id: string; status: string; nama: string; teks: string };

const tgl = (plus: number) => {
  const d = new Date();
  d.setDate(d.getDate() + plus);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const dataDraftDasar = {
  nama: 'LOMBA INTUISI PRIMAKARA 2026',
  jenis: 'UI/UX Design',
  penyelenggara: 'Primakara University',
  link: 'makanenak.com',
  poster: 'tests/files/logo-primakara.jpg',
  bersamaTeman: false,
  hariDaftar: 0,
  hariPelaksanaan: 3,
  hariPengumuman: 7,
  kategori: 'Non-Akademik',
  tingkat: 'Lokal',
  prestise: 'Bergengsi',
  peserta: 'Antar Mahasiswa',
  pelaksanaan: 'Offline' as const,
  lokasi: 'Dalam Bali',
  jmlPrimakara: 5,
  jmlPeserta: 40,
  dosen: true,
  dosenCari: 'ISTRI',
  dosenNama: 'A.A. ISTRI ITA PARAMITHA, S.PD., M.KOM.',
  biaya: '70000',
  dispensasi: true,
};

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
        status.has(rapi(e.textContent || '').toLowerCase())
    );

    const rxMeta = /^(\d{4}-\d{2}-\d{2})\s*[^\w\s]+\s*(.+)$/;
    const hasil: { i: number; id: string; status: string; nama: string; teks: string }[] = [];
    badge.forEach((b, i) => {
      let el: HTMLElement = b;
      while (el.parentElement && el.parentElement !== document.body) {
        const induk = el.parentElement;
        if (induk.querySelector('input, select')) break;
        if (badge.filter((x) => induk.contains(x)).length > 1) break;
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
        teks: baris.join(' | '),
      });
    });
    return hasil;
  }, STATUS_PENGAJUAN) as Promise<Kartu[]>;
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

async function buatDraftBaru(page: Page): Promise<string> {
  const lanjut = () => page.getByRole('button', { name: 'Lanjut' }).click();

  await page.goto('/dashboard');
  await page.getByRole('link', { name: 'Pengajuan', exact: true }).click();
  await page
    .getByRole('link', { name: /ajukan|buat|tambah|baru/i })
    .or(page.getByRole('button', { name: /ajukan|buat|tambah|baru/i }))
    .first()
    .click();

  await expect(page).toHaveURL(/\/lomba\/\d+\/wizard\//);
  const idLomba = page.url().match(/\/lomba\/(\d+)\//)?.[1];
  expect(idLomba, 'ID lomba pada URL wizard tidak ditemukan').toBeTruthy();

  // 1. Tim
  await page.getByRole('button', { name: '1. Tim' }).click();
  await lanjut();

  // 2. Detail
  await expect(page.getByLabel('Nama Lomba')).toBeVisible();
  await page.getByLabel('Nama Lomba').fill(dataDraftDasar.nama);
  await page.getByRole('button', { name: dataDraftDasar.jenis, exact: true }).click();
  await page.getByLabel('Penyelenggara').fill(dataDraftDasar.penyelenggara);
  await page.getByLabel(/Link/i).fill(dataDraftDasar.link);
  await page.locator('input[type=file]').first().setInputFiles(dataDraftDasar.poster);
  await page.getByRole('button', { name: dataDraftDasar.bersamaTeman ? 'Ya' : 'Tidak', exact: true }).click();
  await lanjut();

  // 3. Jadwal
  await expect(page.getByLabel('Tanggal Daftar')).toBeVisible();
  await page.getByLabel('Tanggal Daftar').fill(tgl(dataDraftDasar.hariDaftar));
  await page.getByLabel('Tanggal Pelaksanaan').fill(tgl(dataDraftDasar.hariPelaksanaan));
  await page.getByLabel('Tanggal Pengumuman').fill(tgl(dataDraftDasar.hariPengumuman));
  await page.getByRole('button', { name: dataDraftDasar.kategori, exact: true }).click();
  await page.getByRole('button', { name: dataDraftDasar.tingkat, exact: true }).click();
  await page.getByRole('button', { name: dataDraftDasar.prestise, exact: true }).click();
  await page.getByRole('button', { name: dataDraftDasar.peserta, exact: true }).click();
  await lanjut();

  // 4. Pelaksanaan
  await expect(page.getByLabel('Jumlah Mahasiswa Primakara Ikut')).toBeVisible();
  await page.getByRole('button', { name: dataDraftDasar.pelaksanaan, exact: true }).click();
  if (dataDraftDasar.lokasi) {
    await page.getByRole('button', { name: dataDraftDasar.lokasi, exact: true }).click();
  }
  await page.getByLabel('Jumlah Mahasiswa Primakara Ikut').fill(String(dataDraftDasar.jmlPrimakara));
  await page.getByLabel('Jumlah Seluruh Peserta Lomba').fill(String(dataDraftDasar.jmlPeserta));
  await page.getByRole('button', { name: dataDraftDasar.dosen ? 'Ya' : 'Tidak', exact: true }).click();
  if (dataDraftDasar.dosen) {
    const cari = page.getByRole('textbox', { name: /Cari Dosen Pendamping/i });
    const ganti = page.getByText('Ganti', { exact: true }).first();
    await cari.or(ganti).first().waitFor();

    const sudahBenar = await page.getByText(dataDraftDasar.dosenNama, { exact: false }).first().isVisible().catch(() => false);
    if (!sudahBenar) {
      if (await ganti.isVisible().catch(() => false)) {
        await ganti.click();
      }
      await expect(cari).toBeVisible();
      await cari.fill(dataDraftDasar.dosenCari);
      await page.getByText(dataDraftDasar.dosenNama, { exact: false }).first().click();
    }
    await expect(page.getByText(dataDraftDasar.dosenNama, { exact: false }).first()).toBeVisible();
  }
  await lanjut();

  // 5. Biaya
  await expect(page.getByLabel(/Biaya Pendaftaran/i)).toBeVisible();
  await page.getByLabel(/Biaya Pendaftaran/i).fill(dataDraftDasar.biaya);
  await page.locator('input[type=file]').last().setInputFiles(dataDraftDasar.poster);
  if (dataDraftDasar.dispensasi) {
    await page.getByRole('button', { name: 'Ya', exact: true }).click();
    await page.getByRole('textbox', { name: 'Tanggal Surat Dispensasi' }).fill(tgl(dataDraftDasar.hariPelaksanaan));
  }
  await lanjut();

  await expect(page.getByRole('button', { name: 'Kirim Pengajuan' })).toBeVisible({ timeout: 15_000 });

  // Keluar ke dashboard tanpa submit agar tersimpan sebagai Draft
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/dashboard/);
  console.log(`   🆕 Draft baru #${idLomba} berhasil dibuat dan disimpan`);
  return idLomba!;
}

test.describe('Mahasiswa › Lomba › Pengajuan › Kirim Draft', () => {
  test('TC-MHS-069: Mengirim pengajuan dari Draft menjadi Diajukan', async ({ page }) => {
    test.setTimeout(180_000);
    console.log('\n▶ [TC-MHS-069] Mengirim pengajuan dari status Draft menjadi Diajukan');

    page.on('dialog', async (dlg) => {
      console.log(`   💬 Dialog browser: "${dlg.message()}"`);
      await dlg.accept();
    });

    // 1. Buka halaman Pengajuan dan filter status Draft
    await page.goto(URL_PENGAJUAN);
    await expect(page.getByRole('heading', { name: 'Pengajuan', exact: true })).toBeVisible();
    await tungguStabil(page);

    const pilihFilterDraft = async () => {
      const ddStatus = page
        .locator('select')
        .filter({ has: page.locator('option', { hasText: 'Semua Status' }) })
        .first();
      const opsiDraft = (await ddStatus.locator('option').allInnerTexts())
        .map((o) => o.trim())
        .find((o) => /^draft/i.test(o));
      if (opsiDraft) {
        await ddStatus.selectOption({ label: opsiDraft });
        await page.waitForTimeout(500);
        await tungguStabil(page);
      }
    };

    await pilihFilterDraft();
    let daftarDraft = (await bacaKartu(page)).filter((k) => k.status === 'Draft' && k.id);

    // Jika tidak ada Draft, buat 1 Draft lengkap dulu lalu kembali ke daftar Draft
    if (daftarDraft.length === 0) {
      console.log('   ℹ️ Tidak ada Draft di daftar, membuat Draft baru terlebih dahulu...');
      await buatDraftBaru(page);
      await page.goto(URL_PENGAJUAN);
      await expect(page.getByRole('heading', { name: 'Pengajuan', exact: true })).toBeVisible();
      await tungguStabil(page);
      await pilihFilterDraft();
      daftarDraft = (await bacaKartu(page)).filter((k) => k.status === 'Draft' && k.id);
    }

    expect(daftarDraft.length, 'Draft tetap tidak ditemukan setelah proses pembuatan draft').toBeGreaterThan(0);

    const target = daftarDraft[0];
    console.log(`   📝 Memilih Draft #${target.id} ("${target.nama}")`);

    // 2. Buka Draft tersebut
    const kartuTarget = page.locator(`[data-kartu="${target.i}"]`);
    await kartuTarget.locator('a[href*="/lomba/"]').first().click();
    await page.waitForLoadState('networkidle');

    if (!/\/wizard\//i.test(page.url())) {
      const tombolLanjutDraft = page
        .getByRole('link', { name: /lanjutkan|ubah|edit/i })
        .or(page.getByRole('button', { name: /lanjutkan|ubah|edit/i }))
        .first();
      if (await tombolLanjutDraft.isVisible({ timeout: 3_000 }).catch(() => false)) {
        await tombolLanjutDraft.click();
        await page.waitForLoadState('networkidle');
      }
    }

    // 3. Lewati langkah wizard hingga tombol Kirim / Ajukan Pengajuan muncul
    const tombolKirim = page
      .getByRole('button', { name: /^(kirim pengajuan|kirim|ajukan pengajuan|submit)$/i })
      .first();

    for (let step = 1; step <= 6; step++) {
      console.log(`   ➡️  Step ${step}: ${page.url()}`);
      if (await tombolKirim.isVisible({ timeout: 1_500 }).catch(() => false)) break;
      const tombolNext = page.getByRole('button', { name: /^lanjut$/i }).first();
      if (!(await tombolNext.isVisible({ timeout: 1_500 }).catch(() => false))) break;
      await tombolNext.click();
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(500);
    }

    await expect(
      tombolKirim,
      `Tombol Kirim/Ajukan tidak muncul pada Draft #${target.id} (${page.url()}).`
    ).toBeVisible({ timeout: 10_000 });

    const labelTombol = (await tombolKirim.innerText()).trim();
    console.log(`   🖱️  Klik tombol: "${labelTombol}"`);
    await tombolKirim.click();

    const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog')).first();
    if (await dialog.isVisible({ timeout: 3_000 }).catch(() => false)) {
      const btnKonfirm = dialog.getByRole('button', { name: /kirim|ajukan|ya|konfirmasi|lanjut/i }).last();
      console.log(`   💬 Konfirmasi modal: "${(await btnKonfirm.innerText()).trim()}"`);
      await btnKonfirm.click();
    }

    const keluarWizard = await page
      .waitForURL((url) => !/\/wizard\//i.test(url.pathname), { timeout: 15_000 })
      .then(() => true)
      .catch(() => false);

    if (!keluarWizard) {
      const pesanError = await page
        .locator('[role="alert"], .text-red-500, .text-red-600, .text-destructive')
        .allInnerTexts()
        .catch(() => []);
      throw new Error(
        `Pengajuan #${target.id} masih tertahan di wizard (${page.url()}) setelah klik "${labelTombol}". ` +
          `Pesan validasi: ${pesanError.filter(Boolean).join(' | ') || '(tidak ada; kemungkinan data Draft belum lengkap)'}`
      );
    }

    // 4. Verifikasi di daftar Pengajuan status Draft #id berubah menjadi Diajukan
    await page.goto(URL_PENGAJUAN);
    await expect(page.getByRole('heading', { name: 'Pengajuan', exact: true })).toBeVisible();
    await tungguStabil(page);

    const hasilKartu = (await bacaKartu(page)).find((k) => k.id === target.id);
    expect(hasilKartu, `Pengajuan #${target.id} tidak ditemukan di daftar Pengajuan setelah dikirim`).toBeTruthy();
    expect(
      hasilKartu!.status,
      `Status pengajuan #${target.id} harus berubah menjadi "Diajukan", bukan "${hasilKartu!.status}"`
    ).toBe('Diajukan');

    console.log(`✅ [TC-MHS-069] LULUS — Draft #${target.id} berhasil dikirim dan berstatus "Diajukan"`);
  });
});
