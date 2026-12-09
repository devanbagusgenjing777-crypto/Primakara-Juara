import { test, expect, type Page } from '@playwright/test';
import { bacaLomba, simpanLomba } from '../data/lomba.state';
import { kasusPersetujuan } from '../data/persetujuan.data';

const MAKS_HALAMAN = 30;

// ---------------------------------------------------------------
// Helper
// ---------------------------------------------------------------

type HasilTanda = { ketemu: boolean; id: string; semuaId: string[]; jumlahKartu: number };

// Tandai kartu sasaran di halaman dengan atribut data-target-lomba="1".
// Kartu = elemen terkecil yang memuat link lomba DAN tombol "Setujui", tanpa mencakup kartu lain.
// Sasaran: lomba dengan id tertentu, atau kartu ke-n (urutan) yang masih punya tombol Setujui.
async function tandaiKartu(page: Page, sasaran: { id?: string; urutan?: number }): Promise<HasilTanda> {
  return page.evaluate((s) => {
    document.querySelectorAll('[data-target-lomba]').forEach((e) => e.removeAttribute('data-target-lomba'));
    const rx = /\/lomba\/(\d+)(?:[/?#]|$)/;
    const idDari = (a: Element) => (a.getAttribute('href') || '').match(rx)?.[1];
    const semuaLink = Array.from(document.querySelectorAll('a[href*="/lomba/"]')).filter((a) => idDari(a));

    const sudah = new Set<string>();
    const kartu: { el: HTMLElement; id: string }[] = [];
    for (const link of semuaLink) {
      const id = idDari(link)!;
      if (sudah.has(id)) continue;
      sudah.add(id);

      let cur: HTMLElement | null = link as HTMLElement;
      while (cur && cur !== document.body) {
        const ids = new Set(Array.from(cur.querySelectorAll('a[href*="/lomba/"]')).map(idDari).filter(Boolean) as string[]);
        const diri = cur.matches('a[href*="/lomba/"]') ? idDari(cur) : undefined;
        if (diri) ids.add(diri);
        if (ids.size > 1) break; // sudah terlalu jauh naik (mencakup kartu lain)
        const adaSetujui = Array.from(cur.querySelectorAll('button')).some((b) => (b.textContent || '').trim() === 'Setujui');
        if (adaSetujui) {
          kartu.push({ el: cur, id });
          break;
        }
        cur = cur.parentElement;
      }
    }

    const pilih = s.id ? kartu.find((k) => k.id === s.id) : kartu[s.urutan ?? 0];
    if (pilih) pilih.el.setAttribute('data-target-lomba', '1');
    return { ketemu: !!pilih, id: pilih?.id ?? '', semuaId: Array.from(sudah), jumlahKartu: kartu.length };
  }, sasaran);
}

async function bukaDaftarPengajuan(page: Page, hal = 1) {
  await page.goto(`/kemahasiswaan/lomba?page=${hal}`);
  await expect(
    page.getByRole('heading', { name: 'Pengajuan' }),
    `❌ Halaman Pengajuan (page=${hal}) tidak terbuka.`,
  ).toBeVisible({ timeout: 15_000 });
  await page.waitForLoadState('networkidle');
}

// Cari lomba dengan id tertentu, halaman demi halaman. Berhenti kalau halaman tidak memuat lomba baru.
async function cariBerdasarkanId(page: Page, idLomba: string): Promise<HasilTanda | null> {
  const dilihat = new Set<string>();
  for (let hal = 1; hal <= MAKS_HALAMAN; hal++) {
    console.log(`🌐 Membuka halaman ${hal}...`);
    await bukaDaftarPengajuan(page, hal);

    const h = await tandaiKartu(page, { id: idLomba });
    if (h.ketemu) return h;

    const baru = h.semuaId.filter((x) => !dilihat.has(x));
    if (baru.length === 0) {
      console.log(`🔎 Halaman ${hal} tidak memuat lomba baru, berhenti mencari`);
      return null;
    }
    baru.forEach((x) => dilihat.add(x));
    console.log(`🔎 Lomba #${idLomba} belum ditemukan di halaman ${hal} (${h.semuaId.length} lomba, ${h.jumlahKartu} masih punya tombol Setujui)`);
  }
  return null;
}

// Cari lewat kolom pencarian, lalu ambil kartu ke-n yang masih punya tombol Setujui (halaman pertama hasil)
async function cariBerdasarkanKata(page: Page, kata: string, urutan: number): Promise<HasilTanda | null> {
  await bukaDaftarPengajuan(page, 1);
  const kolom = page.getByPlaceholder(/cari nama lomba/i);
  await kolom.fill(kata);
  await kolom.press('Enter'); // tidak masalah kalau pencarian sudah otomatis saat mengetik
  await page.waitForTimeout(800);
  await page.waitForLoadState('networkidle');

  // tunggu hasil pencarian stabil (jumlah lomba sama dua kali berturut-turut)
  let sebelumnya = -1;
  let h: HasilTanda | null = null;
  for (let i = 0; i < 10; i++) {
    h = await tandaiKartu(page, { urutan });
    if (h.semuaId.length === sebelumnya) break;
    sebelumnya = h.semuaId.length;
    await page.waitForTimeout(700);
  }
  console.log(`🔎 Pencarian "${kata}": ${h?.semuaId.length ?? 0} lomba, ${h?.jumlahKartu ?? 0} masih punya tombol Setujui`);
  return h && h.ketemu ? h : null;
}

// ---------------------------------------------------------------
// Test
// ---------------------------------------------------------------

for (const k of kasusPersetujuan) {
  test(`${k.id} ${k.judul}`, async ({ page }) => {
    test.setTimeout(180_000);
    console.log(`\n🚀 ${k.id}: PERSETUJUAN LOMBA (sumber: ${k.sumber.jenis})`);

    const kolomST = page.getByRole('textbox', { name: 'Nomor Surat Tugas *' });
    const tombolSetujui = page.getByRole('button', { name: 'Setujui', exact: true });

    // 0 + 1. Tentukan lomba sasaran dan cari kartunya
    let idLomba = '';
    let hasil: HasilTanda | null = null;

    if (k.sumber.jenis === 'catatan') {
      const catatan = bacaLomba();
      expect(catatan, '❌ Tidak ada catatan lomba dari tahap pengajuan. Jalankan pengajuan.lomba.spec.ts dulu.').toBeTruthy();
      idLomba = catatan!.url.match(/\/lomba\/(\d+)/)?.[1] ?? '';
      expect(idLomba, `❌ ID lomba tidak terbaca dari catatan: ${catatan!.url}`).toBeTruthy();
      console.log(`🎯 Lomba target: #${idLomba} (status catatan: ${catatan!.status})`);

      // Gagal cepat: lomba yang sudah lewat tahap pengajuan tidak punya tombol Setujui lagi
      expect(
        String(catatan!.status).toLowerCase(),
        `❌ Catatan menunjuk lomba #${idLomba} yang berstatus "${catatan!.status}", bukan "Diajukan", jadi sudah melewati tahap persetujuan. ` +
          'Jalankan dulu: npx playwright test tests/mahasiswa/pengajuan.lomba.spec.ts --project=mahasiswa -g "TC-MHS-PGJ-001" ' +
          'untuk membuat pengajuan baru, atau ganti "sumber" di tests/data/persetujuan.data.ts.',
      ).toBe('diajukan');

      hasil = await cariBerdasarkanId(page, idLomba);
    } else if (k.sumber.jenis === 'id') {
      idLomba = k.sumber.id;
      console.log(`🎯 Lomba target: #${idLomba} (dari data uji)`);
      hasil = await cariBerdasarkanId(page, idLomba);
    } else {
      console.log(`🎯 Kartu ke-${k.sumber.urutan + 1} hasil pencarian "${k.sumber.kata}" yang masih punya tombol Setujui`);
      hasil = await cariBerdasarkanKata(page, k.sumber.kata, k.sumber.urutan);
      idLomba = hasil?.id ?? '';
    }

    expect(
      hasil,
      k.sumber.jenis === 'cari'
        ? `❌ Tidak ada pengajuan hasil pencarian "${k.sumber.kata}" (urutan ${k.sumber.urutan}) yang masih punya tombol "Setujui". Mungkin semuanya sudah diproses.`
        : `❌ Kartu lomba #${idLomba} dengan tombol "Setujui" tidak ditemukan di daftar pengajuan. Mungkin sudah disetujui, atau statusnya bukan Diajukan.`,
    ).toBeTruthy();
    console.log(`✅ Kartu lomba #${idLomba} ditemukan`);

    // 2. Setujui hanya lomba sasaran
    const kartu = page.locator('[data-target-lomba="1"]');
    console.log('🖱️ Mengklik tombol Setujui pada lomba sasaran...');
    await kartu.getByRole('button', { name: 'Setujui', exact: true }).click();

    const noST = `${k.awalanST}-${Date.now()}`;
    console.log(`📝 Mengisi Nomor Surat Tugas: ${noST}`);
    await kolomST.fill(noST);

    console.log('📨 Mengirim konfirmasi persetujuan...');
    await tombolSetujui.last().click();
    await expect(kolomST, 'Dialog Surat Tugas tidak tertutup').toBeHidden();

    // 3. Verifikasi lewat halaman detail lomba itu sendiri
    console.log('🔍 Memverifikasi status di halaman detail...');
    await page.goto(`/kemahasiswaan/lomba/${idLomba}`);
    await expect(
      page.getByText('Disetujui').first(),
      `❌ Status lomba #${idLomba} tidak berubah menjadi "Disetujui"`,
    ).toBeVisible({ timeout: 15_000 });

    // 4. Catat untuk tahap berikutnya (pasca lomba, finalisasi)
    if (k.catat) {
      simpanLomba(`/lomba/${idLomba}`, 'Disetujui');
      console.log(`📝 Catatan diperbarui: /lomba/${idLomba} → Disetujui`);
    }
    console.log(`🏆 TEST BERHASIL: lomba #${idLomba} disetujui (No. ST: ${noST})`);
  });
}