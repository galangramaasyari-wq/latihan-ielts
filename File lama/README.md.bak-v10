# IELTS Academy — Dokumentasi Teknis & Panduan Pengguna

IELTS Academy adalah platform persiapan ujian IELTS berbasis *Single-Page Application* (SPA) statis menggunakan HTML5, arsitektur CSS berlapis, dan ES6 JavaScript modular tanpa dependensi *bundler* eksternal.

---

## 1. Menjalankan Proyek Secara Lokal

Karena aplikasi memuat modul ES6 (`type="module"`) dan mengambil database `.json` melalui `fetch()`, jalankan proyek menggunakan server HTTP lokal (bukan membuka `file://` langsung):

### Menggunakan Python 3
```bash
cd IELTS-Academy
python -m http.server 8000
```
Buka `http://localhost:8000` di peramban (Microsoft Edge, Chrome, Firefox, atau Safari).

### Menggunakan Node.js (`npx serve`)
```bash
cd IELTS-Academy
npx serve -l 8000
```

### Deploy ke GitHub Pages / Netlify
1. Unggah seluruh isi folder `IELTS-Academy/` ke repositori GitHub.
2. Buka **Settings → Pages**, lalu pilih **Deploy from a branch** (`main` / `/ (root)`).

---

## 2. Arsitektur Stylesheet (`css/`)

Stylesheet telah dikonsolidasikan menjadi **5 lapisan terstruktur** dengan titik masuk tunggal `css/style.css`:
1. **`css/tokens.css`** — Variabel desain global (`:root`), palet warna tema terang & gelap (`[data-theme="dark"]`), skala tipografi (`[data-font-scale]`), radius, dan bayangan.
2. **`css/base.css`** — *CSS Reset*, normalisasi elemen formulir, fokus aksesibilitas, dan utilitas dasar (`.hidden`).
3. **`css/layout.css`** — Kerangka aplikasi utama (`.app-shell`, `.sidebar`, `.topbar`, `.main-content`), navigasi bawah seluler (`.bottom-nav`), dan *media queries* responsif (`960px`, `860px`, `480px`).
4. **`css/components.css`** — Seluruh komponen UI (`.card`, `.btn`, `.modal-overlay`, `.toast`), widget Dashboard (`.hero-banner`, `.kpi-card`), antarmuka latihan/ujian (`.exam-option`, `.reading-split`, `.audio-panel`), serta kartu rubrik & *self-assessment* (`.rubric-grid`, `.rubric-band-row`).
5. **`css/style.css`** — *Entry point* yang mengimpor keempat lapisan di atas dan memuat aturan `@media print` di bagian akhir.

---

## 3. Alur State & Siklus Data (`js/`)

1. **Inisialisasi (`js/app.js`)**:
   - Memuat 11 berkas database JSON secara paralel via `fetchJSON()` (`js/utils.js`).
   - Melakukan sanitasi dan normalisasi defensif melalui `normalizeAppData()` (`js/data-adapter.js`) sehingga *field* kosong, tipe data tidak sesuai, atau properti opsional yang hilang tidak menyebabkan *runtime error*.
2. **Manajemen State & Persistensi (`js/storage.js`)**:
   - Menyimpan seluruh progres pelajar pada `localStorage` di bawah kunci `ielts_academy_state_v1`.
   - Struktur objek state:
     - `profile`: `{ displayName, track, targetBand, currentLevel, dailyMinutes, onboarded }`
     - `settings`: `{ theme, fontScale }`
     - `gamification`: `{ xp, streak, lastActiveDate, unlockedAchievements[] }`
     - `progress`: `{ lessonsCompleted, vocabSrs, grammarCompleted, listeningCompleted, readingCompleted, writingSubmissions, speakingPracticed, speakingAssessments, mockResults }`
   - Pola *Observer* (`store.subscribe()`) menyinkronkan badge XP, Level, dan Streak pada sidebar/topbar secara otomatis setiap kali `store.update()` dipanggil.
3. **Navigasi Hash SPA (`js/router.js` & `js/navigation.js`)**:
   - Mengelola rute berbasis *URL hash* (`#dashboard`, `#curriculum`, `#placement`, `#vocabulary`, `#grammar`, `#listening`, `#reading`, `#writing`, `#speaking`, `#mock-test`, `#achievements`) dengan fallback aman ke `#dashboard`.

---

## 4. Skema Database JSON (`data/`)

| Berkas JSON | Kunci Utama | Struktur Skema & Field Utama |
| :--- | :--- | :--- |
| `curriculum.json` | `levels[]` | `{ level: number, title: string, bandRange: string, focus: string }` |
| `lessons.json` | `lessons[]` | `{ id, level, skill, title, objectives[], explanationId, examplesEn[], quiz: { question, options[], answer } }` |
| `vocabulary.json` | `vocabulary[]` | `{ id, word, ipa, category, meaningId, definitionEn, example }` |
| `grammar.json` | `topics[]` | `{ id, title, level, explanation, questions: [{ question, options[], answer, explanation }] }` |
| `listening.json` | `sets[]` | `{ id, section, title, audioSrc, audioNote, transcript, questions: [{ question, options[], answer, explanation }] }` |
| `reading.json` | `passages[]` | `{ id, title, text, questions: [{ question, options[], answer, explanation }] }` |
| `writing.json` | `rubric`, `tasks[]` | `rubric: { criteria[], bandSamples[] }`; `tasks: [{ id, taskType, title, minWords, prompt, sampleBand, sampleAnswer, examinerNotes }]` |
| `speaking.json` | `rubric`, `questions[]`, `cueCards[]` | `rubric: { criteria[], bandSamples[] }`; `questions: [{ id, part, question }]`; `cueCards: [{ id, topic, bullets[] }]` |
| `quizzes.json` | `placement[]` | `placement: [{ question, options[], answer }]` |
| `mock-tests.json` | `packages[]` | `{ id, title, track, durationMinutes, totalQuestions }` |
| `achievements.json` | `achievements[]` | `{ id, title, description, xpReward, condition }` |

---

## 5. Panduan Optimasi Aset Audio (`assets/audio/`)

Saat ini proyek menyertakan berkas cue audio ringan (`listening-intro.wav` ~33 KB dan `section-chime.wav` ~20 KB) serta pemutar narasi *Web Speech API* (`en-GB`) sehingga ukuran paket tetap sangat ringkas dan dapat berjalan tanpa koneksi internet.

Apabila ke depan jumlah rekaman audio percakapan penuh bertambah banyak:
- **Gunakan format terkompresi `.mp3` (MPEG-1 Audio Layer III) atau `.ogg` (Ogg Vorbis / Opus)** alih-alih `.wav` tak terkompresi.
- **Rekomendasi pengaturan encoding untuk suara percakapan (speech)**:
  - Bitrate: **64 kbps – 96 kbps** (Mono) pada frekuensi sampling **22.05 kHz atau 44.1 kHz**.
  - Penghematan ukuran: Rekaman dialog 3 menit dalam format `.wav` (~15–30 MB) menyusut menjadi **~1.4–2.1 MB** pada `.mp3`/`.ogg` (hemat >85% kuota seluler) dengan kejernihan vokal yang tetap optimal untuk latihan IELTS Listening.
- Pada `data/listening.json`, cukup perbarui nilai `audioSrc` ke jalur berkas terkompresi baru (misalnya `"assets/audio/section1-library.mp3"`), dan pemutar `<audio>` HTML5 pada `js/listening.js` akan langsung memutarnya.


---

## 6. Asisten Belajar AI (IELTS AI Coach — Gemini API)

Platform ini dilengkapi modul **IELTS AI Coach** (`js/ai-assistant.js`) yang dapat diaktifkan atau dinonaktifkan kapan saja:
- **Sakelar On/Off (Toggle)**: Tersedia di bilah atas (*topbar* `✨ AI`) dan tombol daya (`⏻`) di header panel AI. Saat dimatikan, tombol melayang (*floating button*) dan panel chat disembunyikan sepenuhnya agar pengguna dapat berlatih dalam mode fokus mandiri.
- **Model Default & Multi-Model Gemini**:
  - Default menggunakan **`gemini-3.5-flash-lite`** untuk respons berlatensi rendah dan hemat kuota.
  - Mendukung pemilihan versi model lain seperti `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.1-flash-lite`, `gemini-3.1-pro-preview`, `gemini-4-hydrogen`, `gemini-4-argon`, `gemini-2.5-flash`, serta input **Custom Model ID**.
- **Kesadaran Konteks Halaman (*Context-Aware*)**: Asisten membaca profil target Band pengguna, halaman modul yang sedang dibuka (Dashboard, Reading, Listening, Grammar, Vocabulary, Speaking, dll.), hingga isi draf esai pada **Writing Studio** secara *real-time* untuk memberikan evaluasi sesuai 4 kriteria rubrik IELTS.


---

## 7. Perubahan v10 (ringkasan)

Lihat `docs/CHANGELOG.md` untuk detail. Singkatnya:
- **Gamifikasi diperbaiki**: streak harian nyata (zona waktu lokal), XP hanya untuk peningkatan skor terbaik (anti-farming), hadiah XP lencana dibayarkan + toast, 4 lencana baru.
- **Dashboard baru**: target harian (menit belajar aktif), grafik 7 hari, rekomendasi langkah berikutnya, estimasi band dari Mock Test, cadangan/pemulihan progres (JSON).
- **Vocabulary SRS**: antrean review (jatuh tempo + kata baru), filter kategori, pelafalan (Web Speech), pintasan keyboard; bank kosakata 50 → 107 kata.
- **Reading/Grammar**: umpan balik benar/salah per soal langsung pada kartu soal; timer Reading.
- **Writing**: simpan draf otomatis + analisis cepat lokal (kalimat, paragraf, kata hubung, variasi kosakata, kata berulang).
- **Mock Test**: tabel konversi band Listening / Reading Academic / Reading General Training; catatan bahwa band adalah estimasi.
- **Keamanan**: seluruh teks pengguna/data di-escape (XSS), API key Gemini dikirim lewat header (bukan URL), key tidak ikut file cadangan.
- **PWA**: `manifest.webmanifest` + `sw.js` agar bisa dipasang & dibuka offline. Naikkan `CACHE_VERSION` di `sw.js` setiap rilis.
