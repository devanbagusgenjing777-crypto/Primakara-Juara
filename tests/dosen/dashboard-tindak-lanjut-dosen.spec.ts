// =====================================================================
// Dashboard Dosen Pembina | tipe: Fungsional (role DOSEN PEMBINA)
// Memastikan informasi yang perlu tindak lanjut ditampilkan
// Langkah   : 1. Buka Dashboard.
//             2. Periksa bagian Perlu Tindak Lanjut.
//             3. Cocokkan dengan data yang memerlukan tindakan.
// Ekspektasi: Sistem menampilkan informasi lomba yang memerlukan tindak
//             lanjut sesuai kondisi aktual dan hak akses dosen.
// Jalankan  : npx playwright test tests/dosen/dashboard-tindak-lanjut-dosen.spec.ts --project=dosen --reporter=list
// Hanya MEMBACA data (tidak mengubah apa pun).
// =====================================================================
import { test, expect, type Page } from '@playwright/test';

// ===================== DATA (ubah di sini bila label berbeda) =====================
const URL_DASHBOARD = '/dashboard';
const POLA_LOMBA = '/lomba/\\d+(/|$)';
const PESAN_TIDAK_ADA_AKSI = /belum ada tindakan yang tersedia untuk peran pembimbing|tidak ada tindakan/i;
const POLA_AKSI_VERIFIKASI = /^(setujui|tolak|verifikasi|finalisasi|terima|revisi)(\b|\s|$)/i;
const PESAN_GALAT = /terjadi kesalahan|server error|something went wrong|404|tidak ditemukan halaman|not found/i;
const TEKS_RUSAK = /\b(undefined|NaN|null|\[object Object\])\b/;

const langkah = (m: string) => console.log(`   ➡️  ${m}`);

// ===================== PEMBACA =====================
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

function bacaPanelTindakLanjut(baris: string[]): string | null {
  const a = baris.findIndex((b) => /^Perlu Tindak Lanjut$/i.test(b));
  if (a < 0) return null;
  const b = baris.findIndex((x, i) => i > a && /^Papan Peringkat$/i.test(x));
  const akhir = b > a ? b : Math.min(baris.length, a + 10);
  return baris.slice(a + 1, akhir).join(' ').trim();
}

async function bacaTautanPanelTindakLanjut(page: Page): Promise<{ teks: string; href: string }[]> {
  return page.evaluate((src) => {
    const rx = new RegExp(src);
    const headings = Array.from(document.querySelectorAll<HTMLElement>('h1, h2, h3, h4, div, span, p'));
    const judul = headings.find((el) => (el.innerText || '').trim().toLowerCase() === 'perlu tindak lanjut');
    if (!judul) return [];

    let panel: HTMLElement | null = judul.parentElement;
    while (panel && panel !== document.body) {
      if ((panel.innerText || '').includes('Papan Peringkat')) {
        panel = null;
        break;
      }
      if (panel.querySelectorAll('a[href]').length > 0 || panel.getBoundingClientRect().height > 120) break;
      panel = panel.parentElement;
    }
    if (!panel) return [];

    const hasil: { teks: string; href: string }[] = [];
    for (const a of Array.from(panel.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
      if (rx.test(a.pathname)) {
        hasil.push({
          teks: (a.innerText || '').replace(/\s+/g, ' ').trim(),
          href: a.pathname,
        });
      }
    }
    return hasil;
  }, POLA_LOMBA);
}

type KartuLomba = { href: string; teks: string };

async function bacaDaftarLombaDosen(page: Page): Promise<{ url: string; daftar: KartuLomba[] }> {
  const linkLomba = page
    .getByRole('link', { name: /^Lomba$/i })
    .or(page.getByRole('button', { name: /^Lomba$/i }))
    .first();
  await expect(linkLomba, '❌ Menu "Lomba" tidak ditemukan di sidebar').toBeVisible();
  await linkLomba.click();
  await tungguIsiStabil(page);

  const urlDasar = page.url().split('?')[0];
  const peta = new Map<string, KartuLomba>();

  for (let p = 1; p <= 40; p++) {
    if (p > 1) {
      await page.goto(`${urlDasar}?page=${p}`);
      await tungguIsiStabil(page);
    }

    const ini = await page.evaluate((src) => {
      const rx = new RegExp(src);
      const idDari = (h: string) => (h.match(/\/lomba\/(\d+)/) || [])[1] || '';
      const hasil: { href: string; teks: string }[] = [];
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
        hasil.push({ href, teks: (el.innerText || '').replace(/\s+/g, ' ').trim() });
      }
      return hasil;
    }, POLA_LOMBA);

    const baru = ini.filter((k) => !peta.has(k.href));
    if (baru.length === 0) break;
    baru.forEach((k) => peta.set(k.href, k));
  }

  return { url: urlDasar, daftar: [...peta.values()] };
}

// ===================== TES =====================
test.describe('Dashboard Dosen Pembina', () => {
  test.describe.configure({ timeout: 240_000 });

  test('TC-DP-003 Memastikan informasi yang perlu tindak lanjut ditampilkan', async ({ page }) => {
    console.log('\n📌 [TC-DP-003] Memastikan informasi Perlu Tindak Lanjut di Dashboard Dosen Pembina');

    // 1) Buka Dashboard
    langkah('1. Buka Dashboard Dosen Pembina');
    await page.goto(URL_DASHBOARD);
    await expect(page.getByText(/Mahasiswa Bimbingan Aktif/i).first()).toBeVisible({ timeout: 30_000 });
    await tungguIsiStabil(page);
    await expect(page.getByText(PESAN_GALAT), '❌ Halaman Dashboard menampilkan pesan galat').toHaveCount(0);

    // 2) Periksa bagian Perlu Tindak Lanjut
    langkah('2. Periksa bagian Perlu Tindak Lanjut');
    await expect(
      page.getByText(/^Perlu Tindak Lanjut$/i).first(),
      '❌ Panel "Perlu Tindak Lanjut" tidak tampil di Dashboard',
    ).toBeVisible();

    const baris = await barisHalaman(page);
    const isiPanel = bacaPanelTindakLanjut(baris);
    const itemPanel = await bacaTautanPanelTindakLanjut(page);

    console.log(`   📝 Isi panel Perlu Tindak Lanjut : "${isiPanel ?? '(tidak terbaca)'}"`);
    console.log(`   🔗 Jumlah item lomba di panel    : ${itemPanel.length}`);

    expect(isiPanel, '❌ Panel "Perlu Tindak Lanjut" tidak ditemukan').not.toBeNull();
    expect(isiPanel!.length, '❌ Panel "Perlu Tindak Lanjut" kosong tanpa informasi').toBeGreaterThan(0);
    expect(isiPanel!, '❌ Panel "Perlu Tindak Lanjut" mengandung teks rusak').not.toMatch(TEKS_RUSAK);

    // 3) Cocokkan dengan data yang memerlukan tindakan & hak akses dosen
    langkah('3. Cocokkan dengan data lomba bimbingan dan hak akses peran Pembimbing');
    const { url: urlLomba, daftar: semuaLomba } = await bacaDaftarLombaDosen(page);
    console.log(`   📄 Daftar lomba dosen (${urlLomba}): ${semuaLomba.length} lomba`);

    if (PESAN_TIDAK_ADA_AKSI.test(isiPanel!)) {
      // Kondisi peran Pembimbing tidak memiliki aksi tindak lanjut/persetujuan
      expect(
        itemPanel.length,
        '❌ Panel menyatakan tidak ada tindakan untuk Pembimbing, tetapi tetap menampilkan item lomba',
      ).toBe(0);

      // Pastikan pada detail lomba yang statusnya masih menunggu (mis. Diajukan / Menunggu Finalisasi),
      // dosen pembina memang tidak memiliki tombol aksi verifikasi/persetujuan
      const sampelMenunggu = semuaLomba.find((k) =>
        /\b(diajukan|menunggu laporan hasil|menunggu finalisasi)\b/i.test(k.teks),
      );
      if (sampelMenunggu) {
        await page.goto(sampelMenunggu.href);
        await tungguIsiStabil(page);

        const tombolAksiDosen = await page.evaluate((polaStr) => {
          const rx = new RegExp(polaStr, 'i');
          const area = document.querySelector<HTMLElement>('main') || (document.body as HTMLElement);
          return Array.from(area.querySelectorAll<HTMLElement>('button, a[role="button"], input[type="submit"]'))
            .filter((el) => {
              const st = window.getComputedStyle(el);
              const r = el.getBoundingClientRect();
              return (
                st.display !== 'none' &&
                st.visibility !== 'hidden' &&
                r.width > 0 &&
                r.height > 0 &&
                !(el as HTMLButtonElement).disabled
              );
            })
            .map((el) => (el.innerText || (el as HTMLInputElement).value || '').replace(/\s+/g, ' ').trim())
            .filter((t) => rx.test(t));
        }, POLA_AKSI_VERIFIKASI.source);

        console.log(
          `   🔒 Sampel lomba menunggu (${sampelMenunggu.href}): tombol aksi verifikasi untuk Pembimbing = ${tombolAksiDosen.length}`,
        );
        expect(
          tombolAksiDosen,
          `❌ Peran Pembimbing memiliki tombol aksi (${tombolAksiDosen.join(', ')}), seharusnya tampil di Perlu Tindak Lanjut`,
        ).toEqual([]);
      }

      console.log('   ✅ Informasi Perlu Tindak Lanjut sesuai dengan hak akses peran Pembimbing');
    } else {
      // Jika sistem menampilkan daftar item tindak lanjut, pastikan item tsb memang ada di daftar lomba bimbingan
      expect(
        itemPanel.length,
        '❌ Panel Perlu Tindak Lanjut tidak menampilkan pesan kosong maupun daftar item lomba',
      ).toBeGreaterThan(0);

      const petaLomba = new Map(semuaLomba.map((k) => [k.href, k]));
      for (const item of itemPanel) {
        const cocok = petaLomba.get(item.href);
        expect
          .soft(cocok, `❌ Item tindak lanjut ${item.href} tidak ditemukan di daftar lomba bimbingan dosen`)
          .toBeDefined();
        if (cocok) {
          expect
            .soft(
              cocok.teks,
              `❌ Item tindak lanjut ${item.href} sudah berstatus Selesai/Ditolak`,
            )
            .not.toMatch(/\b(selesai|ditolak)\b/i);
        }
      }
      console.log(`   ✅ ${itemPanel.length} item tindak lanjut cocok dengan data lomba bimbingan aktif`);
    }

    console.log('✅🎉 [TC-DP-003] selesai diperiksa');
  });
});