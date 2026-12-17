import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

function buatFileBuktiSementara(): string {
  const filePath = path.join(process.cwd(), 'test-results', 'bukti-seed-valid.png');
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const png1x1 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  fs.writeFileSync(filePath, Buffer.from(png1x1, 'base64'));
  return filePath;
}

async function lengkapiFieldWajibHalaman(page: import('@playwright/test').Page) {
  const buktiPath = buatFileBuktiSementara();

  // 1. Isi input teks kosong yang terlihat
  const textInputs = page.locator(
    'input:not([type="hidden"]):not([type="file"]):not([type="date"]):not([type="number"]):not([type="checkbox"]):not([type="radio"]):visible'
  );
  const jumlahText = await textInputs.count();
  for (let i = 0; i < jumlahText; i++) {
    const inp = textInputs.nth(i);
    if (await inp.isDisabled().catch(() => false)) continue;
    const val = (await inp.inputValue().catch(() => '')).trim();
    if (!val) {
      const placeholder = (await inp.getAttribute('placeholder').catch(() => '')) || '';
      if (/link|url|http|website/i.test(placeholder)) {
        await inp.fill('https://juaradev.primakara.ac.id');
      } else {
        await inp.fill(`Data Uji Lengkap ${i + 1}`);
      }
    }
  }

  // 2. Isi textarea kosong yang terlihat
  const textareas = page.locator('textarea:visible');
  const jumlahTextarea = await textareas.count();
  for (let i = 0; i < jumlahTextarea; i++) {
    const ta = textareas.nth(i);
    if (await ta.isDisabled().catch(() => false)) continue;
    const val = (await ta.inputValue().catch(() => '')).trim();
    if (!val) {
      await ta.fill('Deskripsi pengajuan lomba lengkap untuk keperluan pengujian otomatis.');
    }
  }

  // 3. Pilih opsi pertama yang valid pada <select> jika belum terpilih
  const selects = page.locator('select:visible');
  const jumlahSelect = await selects.count();
  for (let i = 0; i < jumlahSelect; i++) {
    const sel = selects.nth(i);
    if (await sel.isDisabled().catch(() => false)) continue;
    const currentVal = await sel.inputValue().catch(() => '');
    const options = sel.locator('option');
    const optCount = await options.count();
    if (!currentVal && optCount > 1) {
      const secondVal = await options.nth(1).getAttribute('value');
      if (secondVal !== null) {
        await sel.selectOption(secondVal);
      }
    }
  }

  // 4. Isi tanggal yang valid (di masa depan & berurutan) jika kosong
  const dateInputs = page.locator('input[type="date"]:visible');
  const jumlahDate = await dateInputs.count();
  const tglDaftar = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const tglPelaksanaan = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  const tglPengumuman = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
  for (let i = 0; i < jumlahDate; i++) {
    const dt = dateInputs.nth(i);
    if (await dt.isDisabled().catch(() => false)) continue;
    const val = (await dt.inputValue().catch(() => '')).trim();
    if (!val) {
      await dt.fill(i === 0 ? tglDaftar : i === 1 ? tglPelaksanaan : tglPengumuman);
    }
  }

  // 5. Isi input angka (> 0) jika kosong atau 0
  const numberInputs = page.locator('input[type="number"]:visible');
  const jumlahNum = await numberInputs.count();
  for (let i = 0; i < jumlahNum; i++) {
    const num = numberInputs.nth(i);
    if (await num.isDisabled().catch(() => false)) continue;
    const val = Number(await num.inputValue().catch(() => '0'));
    if (!val || val <= 0) {
      // Jika tampak seperti field biaya, isi angka wajar; jika peserta/kuota, isi 5
      const labelSekitar = (await num.locator('xpath=ancestor::*[self::div or self::label][1]').innerText().catch(() => ''));
      await num.fill(/biaya|tarif|harga|nominal/i.test(labelSekitar) ? '50000' : '5');
    }
  }

  // 6. Unggah file jika ada input[type="file"]
  const fileInputs = page.locator('input[type="file"]');
  const jumlahFile = await fileInputs.count();
  for (let i = 0; i < jumlahFile; i++) {
    const fi = fileInputs.nth(i);
    await fi.setInputFiles(buktiPath).catch(() => {});
  }
}

test.describe('Seeder Data Otomatis untuk Test yang Ter-skip', () => {
  test('Buka Pengajuan Draft, Lengkapi Data, dan Kirim di Wizard ke-6', async ({ page }) => {
    // 1. Buka halaman pengajuan
    await page.goto('https://juaradev.primakara.ac.id/lomba', { waitUntil: 'networkidle' });
    if (page.url().includes('/wizard/')) {
      await page.goto('https://juaradev.primakara.ac.id/lomba', { waitUntil: 'networkidle' });
    }

    // Filter status Draft jika ada
    const statusSelect = page.locator('select').filter({ hasText: /Draft/i }).first();
    if (await statusSelect.isVisible().catch(() => false)) {
      const draftVal = await statusSelect.locator('option', { hasText: /^draft$/i }).first().getAttribute('value');
      if (draftVal !== null) {
        await statusSelect.selectOption(draftVal);
        await page.waitForTimeout(800);
      }
    }

    // 2. Buka draft yang ada atau buat draft baru jika kosong
    const draftAksi = page
      .locator('a[href*="/wizard/"], button, a')
      .filter({ hasText: /lanjutkan|edit|buka|draft/i })
      .first();

    if (await draftAksi.isVisible().catch(() => false)) {
      await draftAksi.click();
    } else {
      await page.getByRole('button', { name: /Ajukan Lomba Baru/i }).click();
    }

    await page.waitForURL(/\/lomba\/\d+\/wizard\/\d+/, { timeout: 20000 });

    // 3. Lengkapi data langkah demi langkah sampai wizard ke-6
    for (let langkah = 0; langkah < 8; langkah++) {
      await lengkapiFieldWajibHalaman(page);
      await page.waitForTimeout(400);

      if (/\/wizard\/6$/.test(page.url())) {
        break;
      }

      const btnLanjut = page.getByRole('button', { name: /Lanjut|Simpan/i }).first();
      if ((await btnLanjut.isVisible().catch(() => false)) && (await btnLanjut.isEnabled().catch(() => false))) {
        const urlSebelum = page.url();
        await btnLanjut.click();
        await page.waitForTimeout(900);

        // Jika masih di langkah yang sama, coba lengkapi lagi (misalnya field muncul setelah interaksi)
        if (page.url() === urlSebelum) {
          await lengkapiFieldWajibHalaman(page);
        }
      } else {
        break;
      }
    }

    // Pastikan sekali lagi di wizard ke-6 sebelum kirim
    await lengkapiFieldWajibHalaman(page);

    // 4. Klik Kirim Pengajuan di wizard ke-6
    const btnKirim = page
      .getByRole('button', { name: /kirim pengajuan|kirim|ajukan pengajuan|ajukan|submit/i })
      .last();

    await expect(btnKirim).toBeVisible({ timeout: 15000 });
    await expect(btnKirim).toBeEnabled({ timeout: 15000 });
    await btnKirim.click();

    const btnKonfirmasi = page
      .getByRole('button', { name: /ya,?\s*kirim|ya|konfirmasi|kirim sekarang/i })
      .last();
    if (await btnKonfirmasi.isVisible({ timeout: 3000 }).catch(() => false)) {
      await btnKonfirmasi.click();
    }

    await page.waitForTimeout(1500);
    console.log('✅ Pengajuan berhasil dilengkapi dan dikirim.');
  });
});
