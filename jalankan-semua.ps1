# Tahap 1: alur berantai, harus berurutan
npx playwright test tests/mahasiswa/pengajuan.lomba.spec.ts --project=mahasiswa
npx playwright test tests/ditmawa/persetujuan.spec.ts --project=ditmawa
npx playwright test tests/mahasiswa/pasca.lomba.spec.ts --project=mahasiswa
npx playwright test tests/ditmawa/finalisasi.spec.ts --project=ditmawa

# Tahap 2: sisanya (tiga test berantai dilewati karena sudah dijalankan di atas)
$env:FORCE_COLOR=0
npx playwright test --reporter=list --grep-invert "TC-DIT-015|TC-MHS-006|TC-MHS-007|TC-DIT-FINAL" *> hasil-run.txt