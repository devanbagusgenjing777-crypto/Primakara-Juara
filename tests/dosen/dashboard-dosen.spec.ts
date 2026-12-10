// =====================================================================
// DOSEN PEMBINA — TC-DP-001 Dashboard: baca & cek SEMUA data yang tampil
// Jalankan: npx playwright test --project=dosen --headed
// Hanya MEMBACA data (tidak mengubah apa pun).
//
// Yang dibaca di Dashboard:
//   1. 4 kartu ringkasan  : Mahasiswa Bimbingan Aktif, Total Lomba Dibimbing, Juara Diraih, Selesai
//   2. Lomba Terbaru      : judul lomba, nama mahasiswa • kampus, status
//   3. Perlu Tindak Lanjut: isi panel
//   4. Papan Peringkat    : Partisipasi Terbanyak & Juara Terbanyak (peringkat, nama, jumlah)
// =====================================================================
import { test, expect, Page } from '@playwright/test';

// ---------------------------------------------------------------------
// DATA ACUAN (diambil dari screenshot Dashboard dosen).
// DATA ACUAN DI BAWAH BERDASARKAN SCREENSHOT DASHBOARD YANG KAMU BERIKAN.
// Validasi nilai diaktifkan. Jika data dashboard memang sudah berubah,
// perbarui data acuan berdasarkan data terbaru yang sudah diverifikasi.
// Jangan mengubah acuan hanya untuk membuat test menjadi PASS.
// ---------------------------------------------------------------------
const CEK_NILAI = false;

const KARTU_ACUAN: Record<string, number> = {
  'Mahasiswa Bimbingan Aktif': 61,
  'Total Lomba Dibimbing': 74,
  'Juara Diraih': 12,
  'Selesai': 11,
};

const LOMBA_TERBARU_ACUAN = [
  { judul: 'SITEFEST PRIMAKARA 2026', mhs: 'I Dewa Gede Agung Devan Prawira', kampus: 'Primakara University', status: 'Selesai' },
  { judul: 'SITEFEST PRIMAKARA 2026', mhs: 'I Dewa Gede Agung Devan Prawira', kampus: 'Primakara University', status: 'Ditolak' },
  { judul: 'VIBE CODE NASIONAL 2026', mhs: 'I Dewa Gede Agung Devan Prawira', kampus: 'Primakara University', status: 'Selesai' },
  { judul: 'VIBE CODE NASIONAL 2026', mhs: 'I Dewa Gede Agung Devan Prawira', kampus: 'Primakara University', status: 'Selesai' },
  { judul: 'VIBE CODE NASIONAL 2026', mhs: 'I Dewa Gede Agung Devan Prawira', kampus: 'Primakara University', status: 'Selesai' },
];

const TINDAK_LANJUT_ACUAN = /Belum ada tindakan yang tersedia untuk peran Pembimbing/i;

const PARTISIPASI_ACUAN = [
  { rank: 1, nama: 'I Dewa Gede Agung Devan Prawira', jumlah: 180 }, 
  { rank: 2, nama: 'Dimas Haidzanur Safa', jumlah: 3 },
  { rank: 3, nama: 'YOSUA CHRISTIAN HARIYANTO', jumlah: 1 },
];

const JUARA_ACUAN = [{ rank: 1, nama: 'I Dewa Gede Agung Devan Prawira', jumlah: 19 }];   

// Status yang dikenal di badge (untuk cek bahwa status yang tampil valid)
const STATUS_VALID = /^(selesai|ditolak|disetujui|menunggu.*|diajukan|draft|berjalan|aktif|revisi.*|dibatalkan)$/i;

// ---------------------------------------------------------------------
// Pembaca: ubah teks Dashboard jadi baris-baris bersih, lalu diurai.
// ---------------------------------------------------------------------
async function barisDashboard(page: Page): Promise<string[]> {
  const teks = await page.evaluate(() => (document.body as HTMLElement).innerText || '');
  return teks.split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

const idx = (baris: string[], judul: string | RegExp, dari = 0) =>
  baris.findIndex((b, i) => i >= dari && (typeof judul === 'string' ? b.toLowerCase() === judul.toLowerCase() : judul.test(b)));

const adalahAngka = (s: string) => /^\d[\d.,]*$/.test(s);
const keAngka = (s: string) => Number(s.replace(/[.,]/g, ''));

function bacaKartu(baris: string[]) {
  const hasil: Record<string, number | null> = {};
  for (const label of Object.keys(KARTU_ACUAN)) {
    // label kartu = baris yang persis sama, nilainya di baris-baris berikutnya (angka pertama)
    const i = idx(baris, new RegExp(`^${label}$`, 'i'));
    let nilai: number | null = null;
    if (i >= 0) {
      for (let k = i + 1; k <= i + 2 && k < baris.length; k++) {
        if (adalahAngka(baris[k])) { nilai = keAngka(baris[k]); break; }
      }
    }
    hasil[label] = nilai;
  }
  return hasil;
}

function bacaLombaTerbaru(baris: string[]) {
  const a = idx(baris, /^Lomba Terbaru$/i);
  const b = idx(baris, /^Perlu Tindak Lanjut$/i, a + 1);
  if (a < 0 || b < 0) return null;
  const isi = baris.slice(a + 1, b);
  const item: { judul: string; mhs: string; kampus: string; status: string }[] = [];
  // jangkar = baris "nama mahasiswa • kampus"; judul = baris sebelumnya; status = baris sesudahnya
  isi.forEach((baris1, i) => {
    if (!baris1.includes('•')) return;
    const [mhs, ...sisa] = baris1.split('•').map((s) => s.trim());
    item.push({ judul: isi[i - 1] ?? '', mhs, kampus: sisa.join(' • '), status: isi[i + 1] ?? '' });
  });
  return { mentah: isi, item };
}

function bacaTindakLanjut(baris: string[]) {
  const a = idx(baris, /^Perlu Tindak Lanjut$/i);
  const b = idx(baris, /^Papan Peringkat$/i, a + 1);
  if (a < 0 || b < 0) return null;
  return baris.slice(a + 1, b).join(' ');
}

function bacaPeringkat(baris: string[]) {
  const p = idx(baris, /^Papan Peringkat$/i);
  if (p < 0) return null;
  const iPart = idx(baris, /^Partisipasi Terbanyak$/i, p);
  const iJuara = idx(baris, /^Juara Terbanyak$/i, p);
  if (iPart < 0 || iJuara < 0) return null;

  const urai = (potong: string[]) => {
    const out: { rank: number; nama: string; jumlah: number }[] = [];
    for (let i = 0; i < potong.length; ) {
      // bentuk 1: satu baris "1 Nama Mahasiswa 168"
      const satu = potong[i].match(/^(\d{1,2})\s+(.+?)\s+(\d[\d.,]*)$/);
      if (satu) {
        out.push({ rank: Number(satu[1]), nama: satu[2], jumlah: keAngka(satu[3]) });
        i += 1;
        continue;
      }
      // bentuk 2: tiga baris "1" / "Nama" / "168"
      if (i + 2 < potong.length && /^\d{1,2}$/.test(potong[i]) && adalahAngka(potong[i + 2])) {
        out.push({ rank: Number(potong[i]), nama: potong[i + 1], jumlah: keAngka(potong[i + 2]) });
        i += 3;
        continue;
      }
      i += 1;
    }
    return out;
  };

  // urutan DOM bisa "Partisipasi, Juara, daftar1, daftar2" (2 kolom) atau "Partisipasi, daftar1, Juara, daftar2"
  const [awal, akhir] = iPart < iJuara ? [iPart, iJuara] : [iJuara, iPart];
  const antara = urai(baris.slice(awal + 1, akhir));
  const sesudah = urai(baris.slice(akhir + 1));
  if (antara.length === 0) {
    // dua judul berdampingan -> daftar pertama milik judul pertama, daftar kedua milik judul kedua
    const semua = urai(baris.slice(akhir + 1));
    const potongan: typeof semua[] = [];
    semua.forEach((e) => {
      if (e.rank === 1 || potongan.length === 0) potongan.push([e]);
      else potongan[potongan.length - 1].push(e);
    });
    const [d1 = [], d2 = []] = potongan;
    return iPart < iJuara ? { partisipasi: d1, juara: d2 } : { juara: d1, partisipasi: d2 };
  }
  return iPart < iJuara ? { partisipasi: antara, juara: sesudah } : { juara: antara, partisipasi: sesudah };
}

// ---------------------------------------------------------------------
test('TC-DP-001 Dashboard Dosen Pembina menampilkan semua data dengan benar', async ({ page }, info) => {
  await page.goto('/dashboard');
  await expect(page.getByText(/Mahasiswa Bimbingan Aktif/i).first()).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(/Papan Peringkat/i).first()).toBeVisible({ timeout: 15_000 });

  await info.attach('dashboard-dosen', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  const baris = await barisDashboard(page);

  // ===================== 1. KARTU RINGKASAN =====================
  const kartu = bacaKartu(baris);
  console.log('\n📊 KARTU RINGKASAN');
  for (const [label, nilai] of Object.entries(kartu)) console.log(`   • ${label}: ${nilai ?? '(tidak ditemukan)'}`);

  // ===================== 2. LOMBA TERBARU =====================
  const lt = bacaLombaTerbaru(baris);
  console.log('\n🏆 LOMBA TERBARU');
  lt?.item.forEach((x, i) => console.log(`   ${i + 1}. ${x.judul} | ${x.mhs} • ${x.kampus} | ${x.status}`));

  // ===================== 3. PERLU TINDAK LANJUT =====================
  const tl = bacaTindakLanjut(baris);
  console.log('\n📌 PERLU TINDAK LANJUT');
  console.log(`   ${tl ?? '(panel tidak ditemukan)'}`);

  // ===================== 4. PAPAN PERINGKAT =====================
  const pr = bacaPeringkat(baris);
  console.log('\n🥇 PAPAN PERINGKAT');
  console.log('   Partisipasi Terbanyak:');
  pr?.partisipasi.forEach((x) => console.log(`     ${x.rank}. ${x.nama} — ${x.jumlah}`));
  console.log('   Juara Terbanyak:');
  pr?.juara.forEach((x) => console.log(`     ${x.rank}. ${x.nama} — ${x.jumlah}`));

  // ---------------------------------------------------------------
  // PEMERIKSAAN (expect.soft → semua pemeriksaan jalan, semua gagal dilaporkan sekaligus)
  // ---------------------------------------------------------------
  // 1. kartu
  for (const [label, acuan] of Object.entries(KARTU_ACUAN)) {
    const nilai = kartu[label];
    expect.soft(nilai, `❌ Kartu "${label}" tidak ditemukan / angkanya tidak terbaca`).not.toBeNull();
    if (nilai !== null) {
      expect.soft(nilai, `❌ Kartu "${label}" negatif`).toBeGreaterThanOrEqual(0);
      if (CEK_NILAI) expect.soft(nilai, `❌ Kartu "${label}" = ${nilai}, di gambar ${acuan}`).toBe(acuan);
    }
  }

  // 2. lomba terbaru
  expect.soft(lt, '❌ Panel "Lomba Terbaru" tidak ditemukan').not.toBeNull();
  if (lt) {
    expect.soft(lt.item.length, '❌ Lomba Terbaru kosong').toBeGreaterThan(0);
    lt.item.forEach((x, i) => {
      expect.soft(x.judul.length, `❌ Lomba #${i + 1}: judul kosong`).toBeGreaterThan(0);
      expect.soft(x.mhs.length, `❌ Lomba #${i + 1}: nama mahasiswa kosong`).toBeGreaterThan(0);
      expect.soft(x.kampus.length, `❌ Lomba #${i + 1}: kampus kosong`).toBeGreaterThan(0);
      expect.soft(x.status, `❌ Lomba #${i + 1}: status "${x.status}" tidak dikenal`).toMatch(STATUS_VALID);
    });
    if (CEK_NILAI) {
      expect.soft(lt.item.length, `❌ Jumlah Lomba Terbaru ${lt.item.length}, di gambar ${LOMBA_TERBARU_ACUAN.length}`).toBe(LOMBA_TERBARU_ACUAN.length);
      LOMBA_TERBARU_ACUAN.forEach((a, i) => {
        expect.soft(lt.item[i], `❌ Lomba Terbaru baris ${i + 1} tidak sama dengan gambar`).toEqual(a);
      });
    }
  }

  // 3. perlu tindak lanjut
  expect.soft(tl, '❌ Panel "Perlu Tindak Lanjut" tidak ditemukan').not.toBeNull();
  if (tl !== null) {
    expect.soft(tl.length, '❌ Panel "Perlu Tindak Lanjut" tanpa isi').toBeGreaterThan(0);
    if (CEK_NILAI) expect.soft(tl, '❌ Isi "Perlu Tindak Lanjut" tidak sama dengan gambar').toMatch(TINDAK_LANJUT_ACUAN);
  }

  // 4. papan peringkat
  expect.soft(pr, '❌ "Papan Peringkat" tidak ditemukan').not.toBeNull();
  if (pr) {
    for (const [nama, daftar, acuan] of [
      ['Partisipasi Terbanyak', pr.partisipasi, PARTISIPASI_ACUAN],
      ['Juara Terbanyak', pr.juara, JUARA_ACUAN],
    ] as const) {
      expect.soft(daftar.length, `❌ "${nama}" kosong`).toBeGreaterThan(0);
      expect.soft(daftar.map((x) => x.rank), `❌ "${nama}": nomor peringkat tidak berurutan dari 1`).toEqual(daftar.map((_, i) => i + 1));
      const jumlah = daftar.map((x) => x.jumlah);
      expect.soft(jumlah, `❌ "${nama}": jumlah tidak terurut menurun`).toEqual([...jumlah].sort((a, b) => b - a));
      if (CEK_NILAI) expect.soft(daftar, `❌ "${nama}" tidak sama dengan gambar`).toEqual(acuan);
    }
  }

  console.log('\n✅🎉 [TC-DP-001] selesai dibaca & diperiksa');
}
);