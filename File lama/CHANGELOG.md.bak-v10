# Changelog

## v10
### Perbaikan bug
- Streak tidak pernah bertambah (selalu 1) -> kini dihitung per hari lokal; menampilkan 0 bila terlewat lebih dari sehari.
- XP bisa di-farming dengan mengirim ulang jawaban Grammar/Reading/Listening/Placement/Speaking/Writing -> XP hanya untuk skor terbaik yang naik / penyelesaian pertama.
- `xpReward` lencana tidak pernah dibayarkan dan lencana hanya dicek saat membuka halaman tertentu -> kini otomatis setiap state berubah.
- Nama pengguna tidak di-escape (XSS tersimpan pada dashboard & input onboarding) -> di-escape; seluruh modul memakai `escapeHtml`.
- Tombol menu seluler (☰/✕) tampil di desktop karena `.icon-btn` menimpa `display:none` -> diperbaiki.
- Statistik "kosakata dikuasai" menghitung 1 kali review sebagai dikuasai -> memakai flag `mastered` SRS.
- Counter Speaking bertambah setiap klik "Selesai" -> dihitung dari jumlah item unik.
- Tanggal streak memakai UTC (salah di zona WIB dini hari) -> memakai tanggal lokal.
- Draf Writing hilang saat berpindah tugas tanpa menyimpan -> autosave.
- Gemini API key ada di query string URL -> dipindah ke header `x-goog-api-key`.

### Fitur baru
- Dashboard: target harian, grafik 7 hari, langkah berikutnya, estimasi band Mock Test, cadangan/pemulihan JSON.
- Vocabulary: antrean SRS, filter kategori, pelafalan, pintasan keyboard, +57 kata.
- Reading: stopwatch 20 menit; Reading & Grammar: penanda benar/salah + pembahasan per soal, tombol Coba Lagi.
- Writing: analisis teks lokal & autosave.
- Scoring: tabel konversi resmi Listening / Reading Academic / Reading GT.
- PWA offline (manifest + service worker).
- Modal: tutup dengan Esc / klik latar.
- Lencana baru: Word Master, Confident Speaker, On a Roll, Unstoppable Week.

### Berkas baru
`js/gamification.js`, `js/dashboard.js`, `js/quiz-ui.js`, `sw.js`, `manifest.webmanifest`.
