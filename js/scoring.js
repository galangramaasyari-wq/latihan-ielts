// Tabel konversi skor mentah (dari 40 soal) → band, mengikuti tabel konversi publik IELTS.
const LISTENING = [[39, 9.0], [37, 8.5], [35, 8.0], [32, 7.5], [30, 7.0], [26, 6.5], [23, 6.0], [18, 5.5], [16, 5.0], [13, 4.5], [10, 4.0]];
const READING_ACADEMIC = [[39, 9.0], [37, 8.5], [35, 8.0], [33, 7.5], [30, 7.0], [27, 6.5], [23, 6.0], [19, 5.5], [15, 5.0], [13, 4.5], [10, 4.0]];
const READING_GENERAL = [[40, 9.0], [39, 8.5], [37, 8.0], [36, 7.5], [34, 7.0], [32, 6.5], [30, 6.0], [27, 5.5], [23, 5.0], [19, 4.5], [15, 4.0]];

function lookup(table, scaled) {
  for (const [min, band] of table) if (scaled >= min) return band;
  return 3.5;
}

/**
 * Konversi jawaban benar → band. Jika total soal bukan 40, skor diproyeksikan ke skala 40
 * (estimasi kasar — semakin sedikit soal, semakin tidak presisi).
 * @param {'listening'|'reading'} skill
 * @param {string} track 'Academic' | 'General Training'
 */
export function rawScoreToBand(correct, total = 40, skill = 'listening', track = 'Academic') {
  if (!total) return 4.0;
  const scaled = Math.round((correct / total) * 40);
  if (skill === 'reading') {
    return lookup(track === 'General Training' ? READING_GENERAL : READING_ACADEMIC, scaled);
  }
  return lookup(LISTENING, scaled);
}

/** Overall band IELTS: rata-rata 4 skill, dibulatkan ke 0.5 terdekat (.25 → .5, .75 → 1.0). */
export function overallBand(bands) {
  if (!bands.length) return 0;
  const avg = bands.reduce((a, b) => a + b, 0) / bands.length;
  return Math.round(avg * 2) / 2;
}
