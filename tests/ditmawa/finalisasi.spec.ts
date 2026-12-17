import { test, expect, type Page } from '@playwright/test';
import {
  URL_PELAPORAN,
  URL_ARSIP,
  STATUS_AWAL,
  STATUS_LAPORAN_HASIL,
  STATUS_AKHIR,
  BAGIAN_DETAIL,
  LABEL_LAPORAN,
  POLA_TOMBOL_UNDUH,
  TOMBOL_FINALISASI,
  TEKS_KUNCI,
} from '../data/finalisasi.data';
import { bacaLomba, simpanLomba } from '../data/lomba.state';

const STATUS_DIDUKUNG = [STATUS_AWAL, STATUS_LAPORAN_HASIL] as const;
type StatusDidukung = (typeof STATUS_DIDUKUNG)[number];

const keAlamatDitmawa = (url: string) => {
  const id = url.match(/\/lomba\/(\d+)/)?.[1];
  return id ? `/kemahasiswaan/lomba/${id}` : url;
};

const ID = 'TC-DIT-FINAL';
const langkah = (m: string) => console.log(`   ➡️  ${m}`);

async function hitungStatus(page: Page, status: string): Promise<number> {
  return page.evaluate((s) => {
    return [...document.querySelectorAll('body *')]
      .filter((e) => e.children.length === 0 && (e.textContent || '').trim() === s)
      .filter((e) => !e.closest('select, option, nav, aside, [role="tab"], [role="listbox"], [role="option"], [role="menu"]')).length;
  }, status);
}

async function jumlahSelesaiDiArsip(page: Page): Promise<number> {
  let total = 0;
  for (let hal = 1; hal <= 50; hal++) {
    await page.goto(`${URL_ARSIP}?page=${hal}`);
    await page.waitForLoadState('networkidle');
    const n = await hitungStatus(page, STATUS_AKHIR);
    const semua = await page.evaluate(() => document.querySelectorAll('main a[href*="/lomba/"]').length);
    if (n === 0 && semua === 0 && hal > 1) break;
    total += n;
    if (n === 0 && hal > 1) break;
  }
  return total;
}

async function cariLombaPelaporan(page: Page): Promise<{ href: string; status: StatusDidukung } | null> {
  await page.goto(URL_PELAPORAN);
  await page.waitForLoadState('networkidle');

  for (const targetStatus of STATUS_DIDUKUNG) {
    const href = await page.evaluate((status) => {
      const el = [...document.querySelectorAll('body *')].find(
        (e) => e.children.length === 0 && (e.textContent || '').trim() === status,
      ) as HTMLElement | undefined;
      if (!el) return null;
      const a = el.closest('a') as HTMLAnchorElement | null;
      if (a) return a.getAttribute('href');
      let cur: HTMLElement | null = el;
      while (cur) {
        const link = cur.querySelector('a[href*="/lomba/"]') as HTMLAnchorElement | null;
        if (link) return link.getAttribute('href');
        cur = cur.parentElement;
      }
      return null;
    }, targetStatus);

    if (href) {
      return { href: new URL(href, page.url()).pathname, status: targetStatus };
    }
  }

  return null;
}

async function prosesUnduh(page: Page, statusSaatIni: StatusDidukung): Promise<void> {
  const tombolUnduh = page
    .getByRole('button', { name: POLA_TOMBOL_UNDUH })
    .or(page.getByRole('link', { name: POLA_TOMBOL_UNDUH }))
    .first();

  await expect(
    tombolUnduh,
    `❌ Tombol/tautan unduh tidak ditemukan pada status "${statusSaatIni}"`,
  ).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 10_000 }).catch(() => null),
    tombolUnduh.click(),
  ]);

  if (download) {
    langkah(`📥 [${statusSaatIni}] File terunduh: ${download.suggestedFilename()}`);
  } else {
    langkah(`📥 [${statusSaatIni}] Tombol unduh diklik`);
  }
}

async function bacaStatusDetail(page: Page): Promise<StatusDidukung | null> {
  for (const st of STATUS_DIDUKUNG) {
    const terlihat = await page
      .getByText(st, { exact: true })
      .first()
      .isVisible()
      .catch(() => false);
    if (terlihat) return st;
  }
  return null;
}

test(`${ID} — Ditmawa memproses & mengunduh lomba (Menunggu Finalisasi / Menunggu Laporan Hasil)`, async ({ page }) => {
  console.log(`\n🚦 [${ID}] Proses & unduh lomba oleh Ditmawa`);

  let urlDetail = process.env.LOMBA_ID ? `/kemahasiswaan/lomba/${process.env.LOMBA_ID}` : '';
  let statusTerdeteksi: StatusDidukung | null = null;

  const catatan = bacaLomba();
  if (!urlDetail && catatan && STATUS_DIDUKUNG.includes(catatan.status as StatusDidukung)) {
    urlDetail = keAlamatDitmawa(catatan.url);
    statusTerdeteksi = catatan.status as StatusDidukung;
    langkah(`🔗 Memakai lomba dari catatan (status: ${statusTerdeteksi}, dicatat ${catatan.waktu})`);
  }

  if (!urlDetail) {
    langkah(`📚 Membuka menu Pelaporan, mencari status "${STATUS_DIDUKUNG.join('" atau "')}"`);
    const ditemukan = await cariLombaPelaporan(page);
    test.skip(
      !ditemukan,
      `Tidak ada lomba berstatus "${STATUS_DIDUKUNG.join('" maupun "')}" di menu Pelaporan.`,
    );
    urlDetail = ditemukan!.href;
    statusTerdeteksi = ditemukan!.status;
  }

  langkah(`🎯 Lomba terpilih: ${urlDetail}`);

  await page.goto(urlDetail);
  await page.waitForLoadState('networkidle');

  const statusHalaman = (await bacaStatusDetail(page)) ?? statusTerdeteksi ?? STATUS_LAPORAN_HASIL;
  langkah(`📌 Status di halaman detail: ${statusHalaman}`);

  await prosesUnduh(page, statusHalaman);

  if (statusHalaman === STATUS_LAPORAN_HASIL) {
    console.log(`✅ [${ID}] SELESAI — ${urlDetail} diproses & diunduh pada status "${STATUS_LAPORAN_HASIL}"`);
    return;
  }

  const sebelum = await jumlahSelesaiDiArsip(page);
  langkah(`🗄️ Arsip sebelum: ${sebelum} lomba berstatus ${STATUS_AKHIR}`);

  await page.goto(urlDetail);
  await page.waitForLoadState('networkidle');

  for (const b of BAGIAN_DETAIL) {
    await expect(page.getByText(b, { exact: true }).first(), `❌ Bagian "${b}" tidak tampil`).toBeVisible();
  }
  for (const l of LABEL_LAPORAN.filter((x) => !/^rekening$/i.test(x))) {
    await expect(page.getByText(l, { exact: true }).first(), `❌ Isian laporan "${l}" tidak tampil`).toBeVisible();
  }
  langkah('📄 Laporan hasil lengkap');

  const tombol = page.getByRole('button', { name: TOMBOL_FINALISASI });
  await expect(tombol, `❌ Tombol "${TOMBOL_FINALISASI}" tidak ditemukan`).toBeVisible();
  await expect(page.getByText(TEKS_KUNCI)).toBeVisible();
  await tombol.click();
  langkah('✅ Klik "Tandai Selesai"');

  const dialog = page.getByRole('dialog');
  if (await dialog.isVisible({ timeout: 300_000 }).catch(() => false)) {
    langkah('🔔 Ada dialog konfirmasi, melanjutkan');
    await dialog
      .getByRole('button', { name: /selesai|ya|konfirmasi|lanjut/i })
      .last()
      .click();
  }

  await expect(tombol, '❌ Tombol "Tandai Selesai" masih ada setelah finalisasi').toBeHidden();

  const sesudah = await jumlahSelesaiDiArsip(page);
  langkah(`🗄️ Arsip sesudah: ${sesudah} lomba berstatus ${STATUS_AKHIR}`);
  expect(sesudah, `❌ Arsip tidak bertambah (sebelum ${sebelum}, sesudah ${sesudah})`).toBe(sebelum + 1);

  simpanLomba(urlDetail, STATUS_AKHIR);
  console.log(`✅🎉 [${ID}] BERHASIL — ${urlDetail} ditandai Selesai dan masuk Arsip (${sebelum} → ${sesudah})`);
});
