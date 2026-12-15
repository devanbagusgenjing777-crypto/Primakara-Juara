import { test, expect, type Page } from '@playwright/test';
import { FILE_UPLOAD as FILE } from '../data/pasca.lomba.data';
import { bacaLomba } from '../data/lomba.state';

// ============================================================================
// MAHASISWA — TC-MHS-070: Laporan pasca-lomba, tidak lolos final
// Alur: Disetujui → Update Pasca Lomba (Tidak) → Tidak Lolos Final → Arsip
// File tujuan : tests/Mahasiswa/pasca-lomba-tidak-lolos.spec.ts
// Jalankan    : npx playwright test tests/Mahasiswa/pasca-lomba-tidak-lolos.spec.ts --project=mahasiswa --headed
// Opsional    : isi LOMBA_ID=70 di .env untuk memilih lomba tertentu
// ============================================================================

const mulai = (id: string, t: string) => console.log(`\n🚦 [${id}] ${t}`);
const langkah = (m: string) => console.log(`   ➡️  ${m}`);
const sukses = (id: string, m: string) => console.log(`✅🎉 [${id}] BERHASIL — ${m}`);

const kunci = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

async function bukaMenuLomba(page: Page, menu: 'Pengajuan' | 'Pelaporan' | 'Arsip') {
  const nama = new RegExp(`^\\s*${menu}\\s*$`, 'i');
  const kandidat = () =>
    page
      .getByRole('link', { name: nama })
      .or(page.getByRole('button', { name: nama }))
      .or(page.getByRole('menuitem', { name: nama }))
      .or(page.getByText(nama))
      .first();

  await page.waitForLoadState('networkidle').catch(() => {});
  const adaDalam = (loc: ReturnType<typeof kandidat>, ms: number) =>
    loc.waitFor({ state: 'visible', timeout: ms }).then(() => true, () => false);

  if (await adaDalam(kandidat(), 8_000)) {
    await kandidat().click();
    return;
  }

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

  await page.goto(`/lomba/${menu.toLowerCase()}`);
}

async function cariLombaDisetujui(page: Page): Promise<string> {
  if (process.env.LOMBA_ID) {
    const url = `/lomba/${process.env.LOMBA_ID}`;
    langkah(`Memakai LOMBA_ID dari .env → ${url}`);
    return url;
  }

  const catatan = bacaLomba();
  if (catatan && catatan.status === 'Disetujui') {
    langkah(`Memakai lomba dari catatan terakhir → ${catatan.url} (${catatan.status})`);
    return catatan.url;
  }

  langkah('📚 Membuka menu Pengajuan untuk mencari lomba berstatus "Disetujui"');
  await page.goto('/dashboard');
  await bukaMenuLomba(page, 'Pengajuan');
  await page.waitForLoadState('networkidle');

  let terfilter = false;
  const dd = page.locator('select').filter({ has: page.locator('option', { hasText: /semua status/i }) }).first();
  if (await dd.waitFor({ state: 'visible', timeout: 8_000 }).then(() => true, () => false)) {
    const opsi = (await dd.locator('option').allInnerTexts()).map((o) => o.trim());
    const cocok = opsi.find((o) => kunci(o) === kunci('Disetujui'));
    if (cocok) {
      await dd.selectOption({ label: cocok });
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForTimeout(1_000);
      terfilter = true;
      langkah(`🔽 Filter status "${cocok}" dipilih`);
    }
  }

  const awalUrl = page.url();
  let href: string | null = null;
  for (let hal = 1; hal <= 10 && !href; hal++) {
    if (hal > 1) {
      const u = new URL(awalUrl);
      u.searchParams.set('page', String(hal));
      await page.goto(u.toString());
      await page.waitForLoadState('networkidle').catch(() => {});
    }
    href = await page.evaluate(
      ({ status, terfilter }) => {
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
        if (terfilter) {
          const semua = [...document.querySelectorAll<HTMLAnchorElement>('a[href]')]
            .filter((a) => !a.closest('aside, nav, header'))
            .map((a) => a.getAttribute('href') || '')
            .filter((h) => /\/lomba\/\d+/.test(h.split('?')[0]));
          return semua.find((h) => /\/lomba\/\d+\/?$/.test(h.split('?')[0])) ?? semua.find((h) => !/wizard/.test(h)) ?? null;
        }
        return null;
      },
      { status: 'Disetujui', terfilter }
    );
    if (!href && terfilter && hal >= 3) break;
  }

  expect(
    href,
    '❌ Tidak ada lomba berstatus "Disetujui" di menu Pengajuan. Setujui pengajuan lewat Ditmawa dulu atau isi LOMBA_ID di .env.'
  ).toBeTruthy();

  const url = new URL(href!, page.url()).pathname;
  langkah(`🎯 Lomba terpilih: ${url}`);
  return url;
}

test.describe('Mahasiswa › Pelaporan Pasca-Lomba › Tidak Lolos Final', () => {
  test('TC-MHS-070: Update Pasca Lomba (Tidak) → Tidak Lolos Final & masuk Arsip', async ({ page }) => {
    mulai('TC-MHS-070', 'Laporan pasca-lomba tidak lolos final');

    const urlLomba = await cariLombaDisetujui(page);
    await page.goto(urlLomba);
    await page.waitForLoadState('networkidle');

    // 1. Gulir ke bagian Update Pasca Lomba
    langkah('⬇️ Gulir ke bagian "Update Pasca Lomba"');
    const bagianPasca = page.getByText('Update Pasca Lomba', { exact: true }).first();
    await expect(bagianPasca, '❌ Bagian "Update Pasca Lomba" tidak ada di detail lomba').toBeVisible({
      timeout: 15_000,
    });
    await bagianPasca.evaluate((el) => el.scrollIntoView({ block: 'start' }));

    // 2. Unggah bukti pasca-lomba
    langkah('📎 Unggah bukti pasca-lomba');
    await page.getByLabel('Pilih File').first().setInputFiles(FILE);

    // 3. Pilih opsi Tidak pada Status Kelolosan Final
    langkah('🏁 Pilih hasil: Tidak');
    const tombolTidak = page.getByRole('button', { name: 'Tidak', exact: true }).first();
    await expect(tombolTidak, '❌ Tombol "Tidak" tidak ditemukan').toBeVisible({ timeout: 5_000 });
    await tombolTidak.click();

    // 4. Simpan Update Pasca Lomba
    langkah('💾 Simpan Update Pasca Lomba');
    await page.getByRole('button', { name: 'Simpan Update Pasca Lomba' }).click();

    // Konfirmasi dialog jika ada
    const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog')).first();
    if (await dialog.isVisible({ timeout: 2_500 }).catch(() => false)) {
      await dialog.getByRole('button', { name: /simpan|ya|konfirmasi|lanjut/i }).last().click();
    }

    // 5. Verifikasi status berubah menjadi "Tidak Lolos Final"
    await expect(
      page.getByText('Tidak Lolos Final').first(),
      '❌ Status tidak berubah menjadi "Tidak Lolos Final"'
    ).toBeVisible({ timeout: 15_000 });

    // 6. Verifikasi lomba masuk ke menu Arsip
    langkah('🗄️ Memverifikasi lomba masuk ke menu Arsip');
    await bukaMenuLomba(page, 'Arsip');
    await page.waitForLoadState('networkidle');

    const idLomba = urlLomba.match(/\/lomba\/(\d+)/)?.[1] ?? '';
    let ketemuDiArsip = false;
    const baseArsip = page.url().split('?')[0];

    for (let hal = 1; hal <= 10 && !ketemuDiArsip; hal++) {
      if (hal > 1) {
        await page.goto(`${baseArsip}?page=${hal}`);
        await page.waitForLoadState('networkidle');
      }
      ketemuDiArsip = await page.evaluate((id) => {
        return [...document.querySelectorAll('a[href]')].some((a) =>
          (a.getAttribute('href') || '').includes(`/lomba/${id}`)
        );
      }, idLomba);
      const jumlahLink = await page.evaluate(() => document.querySelectorAll('main a[href*="/lomba/"]').length);
      if (jumlahLink === 0) break;
    }

    expect(
      ketemuDiArsip,
      `❌ Lomba #${idLomba} (${urlLomba}) tidak ditemukan di menu Arsip setelah berstatus "Tidak Lolos Final"`
    ).toBe(true);

    sukses('TC-MHS-070', `${urlLomba} → status "Tidak Lolos Final" dan masuk Arsip`);
  });
});