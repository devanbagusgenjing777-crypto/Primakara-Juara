// =====================================================================
// Dashboard Dosen Pembina | tipe: Fungsional (role DOSEN PEMBINA)
// Memastikan papan peringkat partisipasi terbanyak ditampilkan
// Langkah   : 1. Buka Dashboard.
//             2. Periksa papan peringkat Partisipasi Terbanyak.
//             3. Periksa urutan peringkat.
// Ekspektasi: Papan peringkat menampilkan urutan partisipasi sesuai data
//             dan aturan peringkat sistem.
// Jalankan  : npx playwright test tests/dosen/dashboard-peringkat-partisipasi-dosen.spec.ts --project=dosen --reporter=list
// Hanya MEMBACA data (tidak mengubah data apa pun).
// =====================================================================
import { test, expect, type Page } from '@playwright/test';

// ===================== DATA (ubah di sini bila label berbeda) =====================
const URL_DASHBOARD = '/dashboard';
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

const adalahAngka = (s: string) => /^\d[\d.,]*$/.test(s);
const keAngka = (s: string) => Number(s.replace(/[.,]/g, ''));

const idx = (baris: string[], judul: RegExp, dari = 0) =>
  baris.findIndex((b, i) => i >= dari && judul.test(b));

type EntriPeringkat = { rank: number; nama: string; jumlah: number };

function bacaPartisipasiTerbanyak(baris: string[]): EntriPeringkat[] | null {
  const p = idx(baris, /^Papan Peringkat$/i);
  if (p < 0) return null;
  const iPart = idx(baris, /^Partisipasi Terbanyak$/i, p);
  const iJuara = idx(baris, /^Juara Terbanyak$/i, p);
  if (iPart < 0) return null;

  const urai = (potong: string[]) => {
    const out: EntriPeringkat[] = [];
    for (let i = 0; i < potong.length; ) {
      const satu = potong[i].match(/^(\d{1,2})\s+(.+?)\s+(\d[\d.,]*)$/);
      if (satu) {
        out.push({ rank: Number(satu[1]), nama: satu[2].trim(), jumlah: keAngka(satu[3]) });
        i += 1;
        continue;
      }
      if (i + 2 < potong.length && /^\d{1,2}$/.test(potong[i]) && adalahAngka(potong[i + 2])) {
        out.push({ rank: Number(potong[i]), nama: potong[i + 1].trim(), jumlah: keAngka(potong[i + 2]) });
        i += 3;
        continue;
      }
      i += 1;
    }
    return out;
  };

  // Jika Partisipasi dan Juara berdampingan (2 kolom) di DOM
  if (iJuara >= 0) {
    const [awal, akhir] = iPart < iJuara ? [iPart, iJuara] : [iJuara, iPart];
    const antara = urai(baris.slice(awal + 1, akhir));
    const sesudah = urai(baris.slice(akhir + 1));

    if (antara.length === 0) {
      const potongan: EntriPeringkat[][] = [];
      sesudah.forEach((e) => {
        if (e.rank === 1 || potongan.length === 0) potongan.push([e]);
        else potongan[potongan.length - 1].push(e);
      });
      const [d1 = [], d2 = []] = potongan;
      return iPart < iJuara ? d1 : d2;
    }
    return iPart < iJuara ? antara : sesudah;
  }

  return urai(baris.slice(iPart + 1));
}

function validasiAturanPeringkat(daftar: EntriPeringkat[], labelMode: string) {
  expect(daftar.length, `❌ [${labelMode}] Daftar Partisipasi Terbanyak kosong`).toBeGreaterThan(0);

  // Setiap entri harus punya nama valid, rank >= 1, dan jumlah >= 0
  for (const [i, entri] of daftar.entries()) {
    expect.soft(entri.nama.length, `❌ [${labelMode}] Baris #${i + 1} tidak memiliki nama`).toBeGreaterThan(0);
    expect
      .soft(entri.nama, `❌ [${labelMode}] Baris #${i + 1} mengandung teks rusak: "${entri.nama}"`)
      .not.toMatch(TEKS_RUSAK);
    expect.soft(entri.jumlah, `❌ [${labelMode}] Jumlah partisipasi "${entri.nama}" negatif`).toBeGreaterThanOrEqual(0);
  }

  // Nomor peringkat berurutan dari 1, 2, 3, ...
  const ranks = daftar.map((x) => x.rank);
  const rankHarapan = daftar.map((_, i) => i + 1);
  expect
    .soft(ranks, `❌ [${labelMode}] Urutan peringkat tidak berurutan dari 1: [${ranks.join(', ')}]`)
    .toEqual(rankHarapan);

  // Jumlah partisipasi terurut menurun (terbanyak ke terkecil)
  const jumlah = daftar.map((x) => x.jumlah);
  const jumlahTerurut = [...jumlah].sort((a, b) => b - a);
  expect
    .soft(jumlah, `❌ [${labelMode}] Jumlah partisipasi tidak terurut menurun: [${jumlah.join(', ')}]`)
    .toEqual(jumlahTerurut);

  // Tidak ada nama duplikat dalam papan peringkat yang sama
  const namaUnik = new Set(daftar.map((x) => x.nama.toLowerCase()));
  expect
    .soft(namaUnik.size, `❌ [${labelMode}] Terdapat nama mahasiswa duplikat di Partisipasi Terbanyak`)
    .toBe(daftar.length);
}

// ===================== TES =====================
test.describe('Dashboard Dosen Pembina', () => {
  test.describe.configure({ timeout: 180_000 });

  test('TC-DP-004 Memastikan papan peringkat partisipasi terbanyak ditampilkan', async ({ page }) => {
    console.log('\n🥇 [TC-DP-004] Memastikan papan peringkat Partisipasi Terbanyak di Dashboard');

    // 1) Buka Dashboard
    langkah('1. Buka Dashboard Dosen Pembina');
    await page.goto(URL_DASHBOARD);
    await expect(page.getByText(/Mahasiswa Bimbingan Aktif/i).first()).toBeVisible({ timeout: 30_000 });
    await tungguIsiStabil(page);
    await expect(page.getByText(PESAN_GALAT), '❌ Halaman Dashboard menampilkan pesan galat').toHaveCount(0);

    // 2) Periksa papan peringkat Partisipasi Terbanyak
    langkah('2. Periksa papan peringkat Partisipasi Terbanyak');
    const judulPapan = page.getByText(/^Papan Peringkat$/i).first();
    await expect(judulPapan, '❌ Bagian "Papan Peringkat" tidak tampil di Dashboard').toBeVisible({
      timeout: 15_000,
    });
    await judulPapan.scrollIntoViewIfNeeded().catch(() => {});
    await expect(
      page.getByText(/^Partisipasi Terbanyak$/i).first(),
      '❌ Subjudul "Partisipasi Terbanyak" tidak tampil',
    ).toBeVisible();

    // 3) Periksa urutan peringkat (mode Bimbingan Saya & Semua Mahasiswa bila tersedia)
    langkah('3. Periksa urutan peringkat dan aturan pengurutan');
    const modeFilter = ['Bimbingan Saya', 'Semua Mahasiswa'];
    let sudahCekMinimalSatu = false;

    for (const mode of modeFilter) {
      const btn = page.getByRole('button', { name: new RegExp(`^${mode}$`, 'i') }).first();
      if (await btn.isVisible().catch(() => false)) {
        await btn.click();
        await tungguIsiStabil(page);
      } else if (mode === 'Semua Mahasiswa') {
        continue;
      }

      const baris = await barisHalaman(page);
      const daftar = bacaPartisipasiTerbanyak(baris);
      expect(daftar, `❌ [${mode}] Data "Partisipasi Terbanyak" gagal dibaca`).not.toBeNull();

      if (daftar) {
        sudahCekMinimalSatu = true;
        console.log(`   📊 Mode "${mode}" (${daftar.length} peringkat):`);
        daftar.slice(0, 5).forEach((x) => console.log(`      ${x.rank}. ${x.nama} — ${x.jumlah}`));
        validasiAturanPeringkat(daftar, mode);
      }
    }

    expect(sudahCekMinimalSatu, '❌ Tidak ada papan peringkat Partisipasi Terbanyak yang berhasil diperiksa').toBe(true);
    console.log('✅🎉 [TC-DP-004] papan peringkat Partisipasi Terbanyak tampil dan terurut sesuai aturan');
  });
});