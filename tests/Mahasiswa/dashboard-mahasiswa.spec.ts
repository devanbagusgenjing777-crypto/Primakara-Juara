// =====================================================================
// DASHBOARD — role MAHASISWA (12 test case, satu file)
// Jalankan: npx playwright test tests/mahasiswa/dashboard-mahasiswa.spec.ts --project=mahasiswa --reporter=list
// Hanya MEMBACA data (tidak mengubah apa pun).
//
// PENTING: label di bagian "DATA" di bawah adalah tebakan dari nama test case, karena tampilan
// dashboard Mahasiswa belum pernah saya lihat. Run pertama mencetak isi dashboard ("ISI DASHBOARD")
// ke terminal; cocokkan label di KARTU / BAGIAN dengan teks itu bila ada tes yang gagal "tidak ditemukan".
// =====================================================================
import { test, expect, type Page } from '@playwright/test';

// ===================== DATA (ubah di sini bila label berbeda) =====================
const URL_DASHBOARD = '/dashboard';
const URL_DAFTAR_LOMBA = '/lomba'; // daftar pengajuan milik mahasiswa
const URL_PELAPORAN = '/lomba/pelaporan';
const URL_ARSIP = '/lomba/arsip';
// Draft dihitung di kartu Total, tetapi tidak tampil di menu Pengajuan/Pelaporan/Arsip (hanya di "Lomba Terbaru").
// Default: jumlah badge "Draft" yang terlihat di Lomba Terbaru (batas bawah, panel itu hanya memuat 5 lomba).
// Kalau jumlah Draft sebenarnya lebih banyak, isi lewat .env: LOMBA_TAK_TERLIHAT=jumlahnya
const LOMBA_TAK_TERLIHAT_ENV = process.env.LOMBA_TAK_TERLIHAT;

// Label kartu ringkasan (regex, tidak peka huruf besar/kecil)
const KARTU = {
  total: /^Total (Pengajuan|Lomba)( Lomba)?$/i,
  diproses: /^(Sedang Diproses|Dalam Proses|Diproses|Lomba Berjalan|Lomba Aktif)$/i,
  tindakan: /^Perlu Tindakan$/i,
  juara: /^Juara( Diraih)?$/i,
};

// Judul bagian di dashboard (dipakai sebagai batas antarbagian)
const BAGIAN = {
  terbaru: /^Lomba Terbaru$/i,
  tindakLanjut: /^Perlu Tindak Lanjut$/i,
  peringkat: /^Papan Peringkat$/i,
  partisipasi: /^Partisipasi Terbanyak$/i,
  juara: /^Juara Terbanyak$/i,
};

const SHORTCUT_ARSIP = /^Arsip( Lomba)?$/i;
const PESAN_TINDAK_LANJUT_KOSONG = /belum ada|tidak ada|tidak ada tindak lanjut|semua beres/i;
const PESAN_PERINGKAT_KOSONG = /belum ada data|belum ada peringkat|belum ada juara|belum ada partisipasi|belum ada/i;

// Status yang dianggap "sedang diproses" (kartu kedua)
const STATUS_DIPROSES = ['Diajukan', 'Disetujui', 'Menunggu Laporan Hasil', 'Menunggu Finalisasi'];
const SEMUA_STATUS = ['Draft', 'Diajukan', 'Disetujui', 'Ditolak', 'Menunggu Laporan Hasil', 'Menunggu Finalisasi', 'Tidak Lolos Final', 'Selesai'];

// Nama mahasiswa yang login (opsional, untuk mencocokkan kartu Juara dengan papan peringkat). Isi lewat .env: MAHASISWA_NAMA=...
const NAMA_MAHASISWA = process.env.MAHASISWA_NAMA ?? '';

// ===================== PEMBACA =====================
const kunci = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const adalahAngka = (s: string) => /^\d[\d.,]*$/.test(s);
const keAngka = (s: string) => Number(s.replace(/[.,]/g, ''));

async function barisHalaman(page: Page): Promise<string[]> {
  const teks = await page.evaluate(() => (document.body as HTMLElement).innerText || '');
  return teks.split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

async function bukaDashboard(page: Page): Promise<string[]> {
  await page.goto(URL_DASHBOARD);
  await page.waitForLoadState('networkidle').catch(() => {});
  // tunggu isi berhenti berubah
  let sebelumnya = '';
  for (let i = 0; i < 10; i++) {
    const t = (await barisHalaman(page)).join('\n');
    if (t === sebelumnya && t.length > 0) break;
    sebelumnya = t;
    await page.waitForTimeout(700);
  }
  return barisHalaman(page);
}

const idx = (baris: string[], pola: RegExp, dari = 0) => baris.findIndex((b, i) => i >= dari && pola.test(b));

// nilai kartu: angka pertama di 2 baris sesudah label; kalau tidak ada, 1 baris sebelum label
function bacaKartu(baris: string[], label: RegExp): number | null {
  const i = idx(baris, label);
  if (i < 0) return null;
  for (let k = i + 1; k <= i + 2 && k < baris.length; k++) if (adalahAngka(baris[k])) return keAngka(baris[k]);
  if (i > 0 && adalahAngka(baris[i - 1])) return keAngka(baris[i - 1]);
  return null;
}

// isi sebuah bagian = baris dari sesudah judul sampai judul bagian lain yang berikutnya
function bacaBagian(baris: string[], judul: RegExp): string[] | null {
  const a = idx(baris, judul);
  if (a < 0) return null;
  let b = baris.length;
  for (const p of Object.values(BAGIAN)) {
    if (p === judul) continue;
    const j = idx(baris, p, a + 1);
    if (j >= 0 && j < b) b = j;
  }
  return baris.slice(a + 1, b);
}

type Peringkat = { rank: number; nama: string; jumlah: number };
function uraiPeringkat(potong: string[]): Peringkat[] {
  const out: Peringkat[] = [];
  for (let i = 0; i < potong.length; ) {
    const satu = potong[i].match(/^(\d{1,2})\s+(.+?)\s+(\d[\d.,]*)(?:\s+[A-Za-z]+)?$/);
    if (satu) { out.push({ rank: Number(satu[1]), nama: satu[2], jumlah: keAngka(satu[3]) }); i += 1; continue; }
    if (i + 2 < potong.length && /^\d{1,2}$/.test(potong[i]) && adalahAngka(potong[i + 2])) {
      out.push({ rank: Number(potong[i]), nama: potong[i + 1], jumlah: keAngka(potong[i + 2]) });
      i += 3; continue;
    }
    i += 1;
  }
  return out;
}

// dua daftar peringkat (partisipasi dan juara) bisa berdampingan; bagi per "rank 1"
function bacaPeringkat(baris: string[]): { partisipasi: Peringkat[]; juara: Peringkat[] } | null {
  const p = idx(baris, BAGIAN.peringkat);
  if (p < 0) return null;
  const iPart = idx(baris, BAGIAN.partisipasi, p);
  const iJuara = idx(baris, BAGIAN.juara, p);
  if (iPart < 0 || iJuara < 0) return null;
  const [awal, akhir] = iPart < iJuara ? [iPart, iJuara] : [iJuara, iPart];
  const antara = uraiPeringkat(baris.slice(awal + 1, akhir));
  if (antara.length > 0) {
    const sesudah = uraiPeringkat(baris.slice(akhir + 1));
    return iPart < iJuara ? { partisipasi: antara, juara: sesudah } : { juara: antara, partisipasi: sesudah };
  }
  const semua = uraiPeringkat(baris.slice(akhir + 1));
  const potongan: Peringkat[][] = [];
  semua.forEach((e) => { if (e.rank === 1 || potongan.length === 0) potongan.push([e]); else potongan[potongan.length - 1].push(e); });
  const [d1 = [], d2 = []] = potongan;
  return iPart < iJuara ? { partisipasi: d1, juara: d2 } : { juara: d1, partisipasi: d2 };
}

type Kartu = { href: string; nama: string; status: string };

// semua kartu lomba milik mahasiswa di sebuah daftar, lintas halaman (?page=)
async function bacaDaftar(page: Page, url: string, pola: RegExp): Promise<Kartu[]> {
  const peta = new Map<string, Kartu>();
  for (let p = 1; p <= 30; p++) {
    await page.goto(`${url}${url.includes('?') ? '&' : '?'}page=${p}`);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(600);
    const mentah = await page.evaluate((src) => {
      const rx = new RegExp(src);
      const hrefOf = (a: HTMLAnchorElement) => (a.getAttribute('href') || '').split('?')[0];
      const hasil: { href: string; baris: string[] }[] = [];
      const sudah = new Set<string>();
      for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]'))) {
        const href = hrefOf(a);
        if (!rx.test(href) || sudah.has(href)) continue;
        sudah.add(href);
        let el: HTMLElement = a;
        while (el.parentElement && el.parentElement !== document.body) {
          const induk = el.parentElement;
          if (induk.querySelector('input, select, h1')) break; // sampai area judul/filter halaman
          const hrefs = new Set(Array.from(induk.querySelectorAll<HTMLAnchorElement>('a[href]')).map(hrefOf).filter((h) => rx.test(h)));
          if (hrefs.size !== 1) break;
          el = induk;
        }
        hasil.push({ href, baris: (el.innerText || '').split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean) });
      }
      return hasil;
    }, pola.source);
    const baru = mentah.filter((m) => !peta.has(m.href));
    if (baru.length === 0) break;
    for (const m of baru) {
      const status = m.baris.find((b) => SEMUA_STATUS.some((s) => kunci(s) === kunci(b))) ?? '';
      const nama = m.baris.filter((b) => b !== status)[0] ?? '';
      peta.set(m.href, { href: m.href, nama, status });
    }
  }
  return [...peta.values()];
}

// Dashboard menghitung lomba dari TIGA menu: Pengajuan (/lomba, hanya Diajukan/Disetujui), Pelaporan, dan Arsip.
// Maka data aktual = gabungan ketiganya (tanpa duplikat).
type KartuSumber = Kartu & { sumber: string };
let cacheDaftar: KartuSumber[] | null = null;
async function daftarLomba(page: Page): Promise<KartuSumber[]> {
  if (!cacheDaftar) {
    const gabung = new Map<string, KartuSumber>();
    for (const [sumber, url] of [['Pengajuan', URL_DAFTAR_LOMBA], ['Pelaporan', URL_PELAPORAN], ['Arsip', URL_ARSIP]] as const) {
      const daftar = await bacaDaftar(page, url, /^\/lomba\/\d+\/?$/);
      const ringkas = SEMUA_STATUS.map((st) => [st, daftar.filter((k) => kunci(k.status) === kunci(st)).length] as const).filter(([, n]) => n).map(([st, n]) => `${st}=${n}`).join(', ');
      console.log(`   📚 Menu ${sumber}: ${daftar.length} lomba | ${ringkas || 'kosong'}`);
      for (const k of daftar) if (!gabung.has(k.href)) gabung.set(k.href, { ...k, sumber });
    }
    cacheDaftar = [...gabung.values()];
    const ringkasAll = SEMUA_STATUS.map((st) => [st, cacheDaftar!.filter((k) => kunci(k.status) === kunci(st)).length] as const).filter(([, n]) => n).map(([st, n]) => `${st}=${n}`).join(', ');
    console.log(`   🧮 Gabungan tanpa duplikat: ${cacheDaftar.length} lomba | ${ringkasAll}`);
  }
  return cacheDaftar;
}

const cetakDashboard = (baris: string[]) => console.log(`\n📄 ISI DASHBOARD:\n${baris.map((b) => '      ' + b).join('\n')}\n`);

// ===================== TES =====================
test.describe('Dashboard Mahasiswa', () => {
  test.setTimeout(240_000);
  let baris: string[] = [];

  test.beforeEach(async ({ page }) => {
    baris = await bukaDashboard(page);
  });

  test('TC-MHS-DASH-01 Total pengajuan lomba sesuai data mahasiswa', async ({ page }) => {
    cetakDashboard(baris);
    const tampil = bacaKartu(baris, KARTU.total);
    expect(tampil, '❌ Kartu total pengajuan tidak ditemukan. Cocokkan KARTU.total dengan teks di "ISI DASHBOARD"').not.toBeNull();
    const daftar = await daftarLomba(page);
    const draftTerlihat = (bacaBagian(baris, BAGIAN.terbaru) ?? []).filter((b) => kunci(b) === 'draft').length;
    const draft = LOMBA_TAK_TERLIHAT_ENV !== undefined ? Number(LOMBA_TAK_TERLIHAT_ENV) : draftTerlihat;
    const aktual = daftar.length + draft;
    console.log(`   🔢 Kartu: ${tampil} | gabungan Pengajuan + Pelaporan + Arsip: ${daftar.length} + Draft tak terlihat di menu: ${draft}${LOMBA_TAK_TERLIHAT_ENV !== undefined ? ' (dari .env)' : ' (dari Lomba Terbaru)'} = ${aktual}`);
    expect(tampil, `❌ Kartu total = ${tampil}, data = ${aktual} (selisih ${tampil! - aktual}). Selisih biasanya Draft yang tidak tampil di menu mana pun; isi LOMBA_TAK_TERLIHAT di .env dengan jumlah Draft yang benar`).toBe(aktual);
  });

  test('TC-MHS-DASH-02 Total pengajuan yang sedang diproses sesuai data', async ({ page }) => {
    const tampil = bacaKartu(baris, KARTU.diproses);
    expect(tampil, '❌ Kartu "sedang diproses" tidak ditemukan. Cocokkan KARTU.diproses dengan teks di "ISI DASHBOARD"').not.toBeNull();
    const daftar = await daftarLomba(page);
    const aktual = daftar.filter((k) => STATUS_DIPROSES.some((st) => kunci(st) === kunci(k.status))).length;
    console.log(`   🔢 Kartu: ${tampil} | gabungan berstatus [${STATUS_DIPROSES.join(', ')}]: ${aktual}`);
    expect(tampil, `❌ Kartu diproses = ${tampil}, data berstatus [${STATUS_DIPROSES.join(', ')}] = ${aktual} (selisih ${tampil! - aktual}; cek apakah ada status lain yang dihitung "diproses")`).toBe(aktual);
  });

  test('TC-MHS-DASH-03 Lomba yang perlu tindak lanjut ditampilkan', async () => {
    const isi = bacaBagian(baris, BAGIAN.tindakLanjut);
    expect(isi, '❌ Bagian "Perlu Tindak Lanjut" tidak ditemukan').not.toBeNull();
    const kosong = isi!.some((b) => PESAN_TINDAK_LANJUT_KOSONG.test(b));
    test.skip(kosong, 'Akun ini tidak punya tindak lanjut (kondisi kosong dites di TC-MHS-DASH-10)');
    console.log(`   📌 Tindak lanjut:\n${isi!.map((b) => '      ' + b).join('\n')}`);
    expect(isi!.length, '❌ Bagian "Perlu Tindak Lanjut" tidak berisi apa pun').toBeGreaterThan(0);
    // kartu "Perlu Tindakan" = jumlah item di panel (tiap item = nama lomba + jenis tindakan, 2 baris)
    const kartuTindakan = bacaKartu(baris, KARTU.tindakan);
    if (kartuTindakan !== null) {
      const jumlahItem = isi!.filter((b) => /^Isi\b/i.test(b)).length || Math.floor(isi!.length / 2);
      console.log(`   🔢 Kartu Perlu Tindakan: ${kartuTindakan} | item di panel: ${jumlahItem}`);
      expect.soft(jumlahItem, `❌ Kartu "Perlu Tindakan" = ${kartuTindakan}, tetapi panel menampilkan ${jumlahItem} item`).toBe(kartuTindakan);
    }
    const bergaris = isi!.filter((b) => b.length > 3);
    expect(bergaris.length, '❌ Tidak ada nama lomba / keterangan tindak lanjut yang terbaca').toBeGreaterThan(0);
  });

  test('TC-MHS-DASH-04 Informasi juara yang diraih ditampilkan sesuai data', async () => {
    const juara = bacaKartu(baris, KARTU.juara);
    expect(juara, '❌ Kartu juara tidak ditemukan. Cocokkan KARTU.juara dengan teks di "ISI DASHBOARD"').not.toBeNull();
    expect(juara!, '❌ Jumlah juara negatif').toBeGreaterThanOrEqual(0);
    const total = bacaKartu(baris, KARTU.total);
    if (total !== null) expect.soft(juara!, `❌ Juara (${juara}) lebih banyak dari total pengajuan (${total})`).toBeLessThanOrEqual(total);

    // cocokkan dengan papan peringkat juara bila nama mahasiswa diketahui
    const pr = bacaPeringkat(baris);
    if (NAMA_MAHASISWA && pr) {
      const saya = pr.juara.find((x) => kunci(x.nama) === kunci(NAMA_MAHASISWA));
      if (saya) expect.soft(saya.jumlah, `❌ Kartu juara = ${juara}, papan peringkat juara untuk ${NAMA_MAHASISWA} = ${saya.jumlah}`).toBe(juara);
      else console.log(`   ℹ️ ${NAMA_MAHASISWA} tidak ada di papan peringkat juara (tidak dibandingkan)`);
    } else {
      console.log('   ℹ️ MAHASISWA_NAMA belum diisi di .env, kartu juara hanya diperiksa terbaca dan masuk akal');
    }
  });

  test('TC-MHS-DASH-05 Lomba terbaru menampilkan pengajuan dan statusnya', async ({ page }) => {
    const isi = bacaBagian(baris, BAGIAN.terbaru);
    expect(isi, '❌ Bagian "Lomba Terbaru" tidak ditemukan').not.toBeNull();
    const statusDiIsi = isi!.filter((b) => SEMUA_STATUS.some((s) => kunci(s) === kunci(b)));
    console.log(`   🏆 Lomba terbaru:\n${isi!.map((b) => '      ' + b).join('\n')}`);
    expect(statusDiIsi.length, '❌ Tidak ada badge status yang valid di Lomba Terbaru').toBeGreaterThan(0);

    // nama lomba yang tampil harus ada di daftar lomba mahasiswa
    const daftar = await daftarLomba(page);
    const namaDaftar = new Set(daftar.map((k) => kunci(k.nama)));
    const calonNama = isi!.filter((b) => !SEMUA_STATUS.some((s) => kunci(s) === kunci(b)) && b.length > 3 && !/^\d/.test(b));
    const cocok = calonNama.filter((n) => namaDaftar.has(kunci(n)));
    console.log(`   🔗 ${cocok.length}/${calonNama.length} teks di Lomba Terbaru cocok dengan nama lomba di daftar`);
    expect.soft(cocok.length, '❌ Tidak ada nama lomba di Lomba Terbaru yang ditemukan di daftar lomba mahasiswa').toBeGreaterThan(0);
  });

  test('TC-MHS-DASH-06 Laporan lomba yang perlu tindak lanjut ditampilkan', async ({ page }) => {
    const butuhLaporan = (await bacaDaftar(page, URL_PELAPORAN, /^\/lomba\/\d+\/?$/)).filter((k) => kunci(k.status) === kunci('Menunggu Laporan Hasil'));
    console.log(`   📝 Lomba "Menunggu Laporan Hasil" di menu Pelaporan: ${butuhLaporan.length}`);
    test.skip(butuhLaporan.length === 0, 'Tidak ada lomba yang menunggu laporan: tidak ada yang perlu tampil di dashboard');
    await page.goto(URL_DASHBOARD);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(1500);
    const isi = bacaBagian(await barisHalaman(page), BAGIAN.tindakLanjut) ?? [];
    const teks = isi.join(' | ');
    console.log(`   📌 Isi Perlu Tindak Lanjut: ${teks || '(kosong)'}`);
    expect(/laporan|pelaporan/i.test(teks), `❌ Ada ${butuhLaporan.length} lomba menunggu laporan, tetapi "Perlu Tindak Lanjut" tidak menampilkan laporan`).toBe(true);
    const namaMuncul = butuhLaporan.filter((k) => kunci(teks).includes(kunci(k.nama)));
    expect.soft(namaMuncul.length, `❌ Nama lomba yang menunggu laporan tidak tampil di dashboard (${butuhLaporan.map((k) => k.nama).join(', ')})`).toBeGreaterThan(0);
  });

  test('TC-MHS-DASH-07 Papan peringkat partisipasi terbanyak ditampilkan', async () => {
    const pr = bacaPeringkat(baris);
    expect(pr, '❌ "Papan Peringkat" / "Partisipasi Terbanyak" tidak ditemukan').not.toBeNull();
    const d = pr!.partisipasi;
    test.skip(d.length === 0 && baris.some((b) => PESAN_PERINGKAT_KOSONG.test(b)), 'Papan peringkat kosong (dites di TC-MHS-DASH-11)');
    console.log(`   🥇 Partisipasi: ${d.map((x) => `${x.rank}. ${x.nama}=${x.jumlah}`).join(' | ')}`);
    expect(d.length, '❌ Tidak ada baris peringkat partisipasi terbaca').toBeGreaterThan(0);
    expect(d.map((x) => x.rank), '❌ Nomor peringkat tidak berurutan dari 1').toEqual(d.map((_, i) => i + 1));
    const j = d.map((x) => x.jumlah);
    expect(j, '❌ Jumlah partisipasi tidak terurut menurun').toEqual([...j].sort((a, b) => b - a));
    d.forEach((x) => expect.soft(x.nama.length, `❌ Peringkat ${x.rank}: nama kosong`).toBeGreaterThan(0));
  });

  test('TC-MHS-DASH-08 Papan peringkat juara terbanyak ditampilkan', async () => {
    const pr = bacaPeringkat(baris);
    expect(pr, '❌ "Papan Peringkat" / "Juara Terbanyak" tidak ditemukan').not.toBeNull();
    const d = pr!.juara;
    test.skip(d.length === 0 && baris.some((b) => PESAN_PERINGKAT_KOSONG.test(b)), 'Papan peringkat kosong (dites di TC-MHS-DASH-11)');
    console.log(`   🏆 Juara: ${d.map((x) => `${x.rank}. ${x.nama}=${x.jumlah}`).join(' | ')}`);
    expect(d.length, '❌ Tidak ada baris peringkat juara terbaca').toBeGreaterThan(0);
    expect(d.map((x) => x.rank), '❌ Nomor peringkat tidak berurutan dari 1').toEqual(d.map((_, i) => i + 1));
    const j = d.map((x) => x.jumlah);
    expect(j, '❌ Jumlah juara tidak terurut menurun').toEqual([...j].sort((a, b) => b - a));
  });

  test('TC-MHS-DASH-09 Shortcut Arsip Lomba membuka halaman arsip', async ({ page }) => {
    const pintasan = page.getByRole('link', { name: SHORTCUT_ARSIP }).or(page.getByRole('button', { name: SHORTCUT_ARSIP })).first();
    await expect(pintasan, '❌ Shortcut "Arsip Lomba" tidak ditemukan di dashboard').toBeVisible();
    await pintasan.click();
    await page.waitForLoadState('networkidle').catch(() => {});
    await expect(page, '❌ Klik shortcut Arsip Lomba tidak membuka halaman arsip').toHaveURL(/arsip/i);
    await expect(page.getByRole('heading', { name: /arsip/i }).first(), '❌ Judul halaman Arsip tidak tampil').toBeVisible();
    await expect(page.getByText(/terjadi kesalahan|server error|404|tidak ditemukan/i)).toHaveCount(0);
    console.log(`   📂 Terbuka: ${page.url()}`);
  });

  test('TC-MHS-DASH-10 Informasi Perlu Tindak Lanjut ditampilkan ketika tidak ada data', async () => {
    const isi = bacaBagian(baris, BAGIAN.tindakLanjut);
    expect(isi, '❌ Bagian "Perlu Tindak Lanjut" tidak ditemukan').not.toBeNull();
    const kosong = isi!.some((b) => PESAN_TINDAK_LANJUT_KOSONG.test(b));
    test.skip(!kosong, 'Akun ini punya tindak lanjut, jadi kondisi kosong tidak bisa dites (pakai akun tanpa tindak lanjut)');
    console.log(`   📭 Pesan: ${isi!.join(' ')}`);
    expect(kosong).toBe(true);
  });

  test('TC-MHS-DASH-11 Papan peringkat menampilkan kondisi kosong ketika belum ada data', async () => {
    const pr = bacaPeringkat(baris);
    const adaData = !!pr && (pr.partisipasi.length > 0 || pr.juara.length > 0);
    test.skip(adaData, 'Papan peringkat sudah berisi data, kondisi kosong tidak bisa dites');
    const bagian = bacaBagian(baris, BAGIAN.peringkat) ?? [];
    expect(bagian.some((b) => PESAN_PERINGKAT_KOSONG.test(b)), `❌ Papan peringkat kosong tetapi tidak ada pesan kondisi kosong. Isi: ${bagian.join(' | ')}`).toBe(true);
  });

  test('TC-MHS-DASH-12 Tampilan komponen informasi dashboard', async ({ page }, info) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(URL_DASHBOARD);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(1500);
    const b = await barisHalaman(page);

    // 1) semua komponen utama tampil
    const komponen: [string, boolean][] = [
      ['Kartu total pengajuan', idx(b, KARTU.total) >= 0],
      ['Kartu sedang diproses', idx(b, KARTU.diproses) >= 0],
      ['Kartu juara', idx(b, KARTU.juara) >= 0],
      ['Lomba Terbaru', idx(b, BAGIAN.terbaru) >= 0],
      ['Perlu Tindak Lanjut', idx(b, BAGIAN.tindakLanjut) >= 0],
      ['Papan Peringkat', idx(b, BAGIAN.peringkat) >= 0],
      ['Partisipasi Terbanyak', idx(b, BAGIAN.partisipasi) >= 0],
      ['Juara Terbanyak', idx(b, BAGIAN.juara) >= 0],
    ];
    for (const [nama, ok] of komponen) {
      console.log(`   ${ok ? '✅' : '❌'} ${nama}`);
      expect.soft(ok, `❌ Komponen tidak tampil: ${nama}`).toBe(true);
    }

    // 2) tidak ada scroll horizontal, tidak ada elemen keluar layar
    const ukur = await page.evaluate(() => {
      const keluar: string[] = [];
      for (const e of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
        const cs = getComputedStyle(e);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const r = e.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || !(e.innerText || '').trim()) continue;
        if (r.right > window.innerWidth + 1 || r.left < -1) keluar.push(`${e.tagName.toLowerCase()} "${(e.innerText || '').replace(/\s+/g, ' ').slice(0, 40)}"`);
      }
      return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, keluar: keluar.slice(0, 10) };
    });
    expect.soft(ukur.sw, '❌ Halaman bisa digeser ke samping (ada komponen terpotong)').toBeLessThanOrEqual(ukur.cw + 2);
    expect.soft(ukur.keluar, '❌ Ada elemen keluar dari layar').toEqual([]);

    // 3) tombol/tautan utama tidak saling menimpa
    const kotak = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('button, a[href], input, select'))
        .map((e) => { const r = e.getBoundingClientRect(); return { n: (e.innerText || e.getAttribute('aria-label') || e.tagName).replace(/\s+/g, ' ').slice(0, 30), x: r.left, y: r.top, w: r.width, h: r.height }; })
        .filter((k) => k.w > 0 && k.h > 0),
    );
    const berisi = (p: typeof kotak[0], q: typeof kotak[0]) => p.x <= q.x + 1 && p.y <= q.y + 1 && p.x + p.w >= q.x + q.w - 1 && p.y + p.h >= q.y + q.h - 1;
    const tumpang: string[] = [];
    for (let i = 0; i < kotak.length; i++) for (let j = i + 1; j < kotak.length; j++) {
      const a = kotak[i], c = kotak[j];
      const lebar = Math.min(a.x + a.w, c.x + c.w) - Math.max(a.x, c.x);
      const tinggi = Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y);
      if (lebar > 2 && tinggi > 2 && !berisi(a, c) && !berisi(c, a)) tumpang.push(`"${a.n}" menimpa "${c.n}"`);
    }
    expect.soft(tumpang, '❌ Ada tombol/tautan yang saling menimpa').toEqual([]);

    // 4) dasar halaman bisa dicapai
    const sisa = await page.evaluate(() => { window.scrollTo(0, document.documentElement.scrollHeight); return document.documentElement.scrollHeight - (window.scrollY + window.innerHeight); });
    expect.soft(sisa, '❌ Dasar halaman tidak bisa dicapai dengan scroll').toBeLessThanOrEqual(5);

    await info.attach('dashboard-mahasiswa', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  });
});