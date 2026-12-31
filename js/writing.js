import { store } from './storage.js';
import { showToast, escapeHtml } from './utils.js';
import { awardXp } from './gamification.js';
import { aiAssistant } from './ai-assistant.js';
import { APP_CONFIG } from './config.js';
import { getAccessToken } from './supabase-sync.js';

const BAND_OPTIONS = ['4.5', '5.0', '5.5', '6.0', '6.5', '7.0', '7.5', '8.0', '8.5', '9.0'];

const LINKERS = ['however', 'moreover', 'furthermore', 'in addition', 'therefore', 'consequently', 'nevertheless', 'although', 'whereas', 'while', 'for example', 'for instance', 'in contrast', 'on the other hand', 'as a result', 'in conclusion', 'to conclude', 'overall', 'firstly', 'secondly', 'finally', 'despite', 'in spite of', 'because of', 'due to', 'similarly', 'by contrast'];
const STOP = new Set('the a an and or but of to in on at for with by from as is are was were be been it this that these those they their there which who has have had not can will would should may might more most than also into over under such very much many'.split(' '));

export function analyzeText(text) {
  const clean = text.trim();
  const words = clean ? clean.split(/\s+/) : [];
  const sentences = clean ? clean.split(/[.!?]+(?:\s|$)/).filter(x => x.trim()).length : 0;
  const paragraphs = clean ? clean.split(/\n\s*\n/).filter(x => x.trim()).length : 0;
  const lower = clean.toLowerCase();
  const linkersUsed = LINKERS.filter(l => new RegExp(`\\b${l}\\b`).test(lower));
  const tokens = (lower.match(/[a-z']+/g) || []);
  const unique = new Set(tokens).size;
  const freq = {};
  tokens.forEach(t => { if (t.length > 3 && !STOP.has(t)) freq[t] = (freq[t] || 0) + 1; });
  const repeated = Object.entries(freq).filter(([, n]) => n >= 4).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return {
    words: words.length,
    sentences,
    paragraphs,
    avgSentence: sentences ? Math.round((words.length / sentences) * 10) / 10 : 0,
    lexicalVariety: tokens.length ? Math.round((unique / tokens.length) * 100) : 0,
    linkersUsed,
    repeated
  };
}

function insightsHtml(text, minWords) {
  const a = analyzeText(text);
  if (!a.words) return '<p style="font-size:0.85rem;color:var(--color-text-muted);margin-top:8px;">Mulai menulis untuk melihat analisis cepat (jumlah kalimat, kata hubung, variasi kosakata).</p>';
  const tips = [];
  if (a.words < minWords) tips.push(`Tambahkan ±${minWords - a.words} kata lagi untuk mencapai batas minimum.`);
  if (a.avgSentence && a.avgSentence < 12) tips.push('Kalimat cenderung pendek — coba gabungkan dengan klausa kompleks (although, which, while).');
  if (a.avgSentence > 30) tips.push('Kalimat sangat panjang — pecah agar mudah dipahami.');
  if (a.linkersUsed.length < 3) tips.push('Gunakan lebih banyak kata hubung (however, moreover, as a result) untuk Coherence & Cohesion.');
  if (a.paragraphs && a.paragraphs < 3) tips.push('Pisahkan esai menjadi minimal 3–4 paragraf (pendahuluan, isi, kesimpulan).');
  if (a.repeated.length) tips.push(`Kata sering berulang: ${a.repeated.map(([w, n]) => `${escapeHtml(w)} (${n}×)`).join(', ')} — cari sinonim.`);
  return `
    <div class="text-insights">
      <div class="text-insight"><strong>${a.sentences}</strong>kalimat</div>
      <div class="text-insight"><strong>${a.paragraphs}</strong>paragraf</div>
      <div class="text-insight"><strong>${a.avgSentence}</strong>kata / kalimat</div>
      <div class="text-insight"><strong>${a.lexicalVariety}%</strong>variasi kosakata</div>
      <div class="text-insight"><strong>${a.linkersUsed.length}</strong>kata hubung</div>
    </div>
    ${tips.length ? `<ul style="margin-top:8px;padding-left:18px;font-size:0.86rem;color:var(--color-text-muted);display:grid;gap:3px;">${tips.map(t => `<li>${t}</li>`).join('')}</ul>` : '<p class="word-ok" style="margin-top:8px;font-size:0.86rem;">Struktur dasar terlihat baik — fokus sekarang pada akurasi grammar dan ketepatan kosakata.</p>'}`;
}


// ===== IELTS Academic Task 1 Visual Renderers (Offline SVG + HTML/CSS) =====
function renderLegend(items) {
  return `<div style="display:flex;flex-wrap:wrap;gap:10px 16px;justify-content:center;margin-top:10px;font-size:0.82rem;color:var(--color-text-muted);">
    ${items.map(it => `
      <span style="display:inline-flex;align-items:center;gap:6px;">
        <span style="width:11px;height:11px;border-radius:3px;background:${escapeHtml(it.color)};display:inline-block;flex-shrink:0;"></span>
        <span>${escapeHtml(it.name)}</span>
      </span>`).join('')}
  </div>`;
}

function renderLineChartSvg(chart) {
  const labels = chart.labels || [];
  const series = chart.series || [];
  const unit = chart.unit || '';
  const allVals = series.flatMap(s => s.values || []);
  const rawMax = chart.yMax || Math.max(...allVals, 10);
  const yMax = chart.yMax ? chart.yMax : (rawMax <= 10 ? Math.ceil(rawMax) : Math.ceil(rawMax / 10) * 10);

  const W = 560, H = 250;
  const pad = { top: 20, right: 24, bottom: 36, left: 46 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const xPos = i => pad.left + (labels.length > 1 ? (i / (labels.length - 1)) * plotW : plotW / 2);
  const yPos = v => pad.top + plotH - (v / yMax) * plotH;

  const ticks = 4;
  let gridHtml = '';
  for (let i = 0; i <= ticks; i++) {
    const rawVal = (yMax / ticks) * i;
    const val = Number.isInteger(rawVal) ? rawVal : Number(rawVal.toFixed(1));
    const y = yPos(val);
    gridHtml += `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="currentColor" stroke-opacity="0.12" stroke-dasharray="${i === 0 ? '' : '4 4'}"/>`;
    gridHtml += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="currentColor" fill-opacity="0.65">${val}${escapeHtml(unit)}</text>`;
  }

  const xLabelsHtml = labels.map((lbl, i) =>
    `<text x="${xPos(i)}" y="${H - 12}" text-anchor="middle" font-size="11.5" font-weight="600" fill="currentColor" fill-opacity="0.78">${escapeHtml(lbl)}</text>`
  ).join('');

  const linesHtml = series.map(s => {
    const pts = (s.values || []).map((v, i) => `${xPos(i).toFixed(1)},${yPos(v).toFixed(1)}`).join(' ');
    const dots = (s.values || []).map((v, i) => {
      const cx = xPos(i).toFixed(1);
      const cy = yPos(v).toFixed(1);
      const lblY = (yPos(v) - 8).toFixed(1);
      return `<circle cx="${cx}" cy="${cy}" r="4.5" fill="${escapeHtml(s.color)}" stroke="#fff" stroke-width="1.8"><title>${escapeHtml(s.name)} (${escapeHtml(labels[i])}): ${v}${escapeHtml(unit)}</title></circle>
        <text x="${cx}" y="${lblY}" text-anchor="middle" font-size="10" font-weight="700" fill="${escapeHtml(s.color)}">${v}${escapeHtml(unit)}</text>`;
    }).join('');
    return `<polyline fill="none" stroke="${escapeHtml(s.color)}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" points="${pts}"/>${dots}`;
  }).join('');

  return `
    <div style="width:100%;overflow-x:auto;">
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:640px;height:auto;display:block;margin:0 auto;" role="img" aria-label="${escapeHtml(chart.title || 'Line Graph')}">
        ${gridHtml}
        ${xLabelsHtml}
        ${linesHtml}
      </svg>
    </div>
    ${renderLegend(series.map(s => ({ name: s.name, color: s.color })))}`;
}

function renderBarChartSvg(chart) {
  const labels = chart.labels || [];
  const series = chart.series || [];
  const unit = chart.unit || '';
  const allVals = series.flatMap(s => s.values || []);
  const rawMax = chart.yMax || Math.max(...allVals, 10);
  const yMax = chart.yMax ? chart.yMax : (rawMax <= 10 ? Math.ceil(rawMax) : Math.ceil(rawMax / 20) * 20);

  const W = 560, H = 250;
  const pad = { top: 22, right: 18, bottom: 38, left: 46 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const yPos = v => pad.top + plotH - (v / yMax) * plotH;
  const ticks = 4;
  let gridHtml = '';
  for (let i = 0; i <= ticks; i++) {
    const rawVal = (yMax / ticks) * i;
    const val = Number.isInteger(rawVal) ? rawVal : Number(rawVal.toFixed(1));
    const y = yPos(val);
    gridHtml += `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="currentColor" stroke-opacity="0.12" stroke-dasharray="${i === 0 ? '' : '4 4'}"/>`;
    gridHtml += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="currentColor" fill-opacity="0.65">${val}${escapeHtml(unit)}</text>`;
  }

  const groupW = labels.length ? plotW / labels.length : plotW;
  const innerW = groupW * 0.74;
  const barGap = 4;
  const barW = series.length ? Math.max(8, (innerW - barGap * (series.length - 1)) / series.length) : 16;

  const barsHtml = labels.map((lbl, gi) => {
    const groupStart = pad.left + gi * groupW + (groupW - innerW) / 2;
    const xCenter = pad.left + gi * groupW + groupW / 2;
    const rects = series.map((s, si) => {
      const v = s.values?.[gi] ?? 0;
      const x = groupStart + si * (barW + barGap);
      const y = yPos(v);
      const h = Math.max(2, pad.top + plotH - y);
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${escapeHtml(s.color)}"><title>${escapeHtml(s.name)} (${escapeHtml(lbl)}): ${v}${escapeHtml(unit)}</title></rect>
        <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="currentColor" fill-opacity="0.82">${v}</text>`;
    }).join('');
    return `${rects}<text x="${xCenter.toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="11.5" font-weight="600" fill="currentColor" fill-opacity="0.8">${escapeHtml(lbl)}</text>`;
  }).join('');

  return `
    <div style="width:100%;overflow-x:auto;">
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:640px;height:auto;display:block;margin:0 auto;" role="img" aria-label="${escapeHtml(chart.title || 'Bar Chart')}">
        ${gridHtml}
        ${barsHtml}
      </svg>
    </div>
    ${renderLegend(series.map(s => ({ name: s.name, color: s.color })))}`;
}

function renderPieChartsSvg(chart) {
  const pies = chart.pies || [];
  const unit = chart.unit || '%';

  const makeSinglePie = (pie) => {
    const segs = pie.segments || [];
    const total = segs.reduce((sum, s) => sum + Number(s.value || 0), 0) || 100;
    const cx = 90, cy = 90, r = 68;
    let angle = -Math.PI / 2;

    const slices = segs.map(seg => {
      const frac = Number(seg.value || 0) / total;
      const sweep = frac * Math.PI * 2;
      const x1 = cx + r * Math.cos(angle);
      const y1 = cy + r * Math.sin(angle);
      const endAngle = angle + sweep;
      const x2 = cx + r * Math.cos(endAngle);
      const y2 = cy + r * Math.sin(endAngle);
      const largeArc = sweep > Math.PI ? 1 : 0;

      const midAngle = angle + sweep / 2;
      const lx = cx + r * 0.64 * Math.cos(midAngle);
      const ly = cy + r * 0.64 * Math.sin(midAngle);
      angle = endAngle;

      const pathD = `M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
      const showLbl = frac >= 0.08;
      return `<path d="${pathD}" fill="${escapeHtml(seg.color)}" stroke="#fff" stroke-width="1.8"><title>${escapeHtml(seg.name)}: ${seg.value}${escapeHtml(unit)}</title></path>
        ${showLbl ? `<text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">${seg.value}${escapeHtml(unit)}</text>` : ''}`;
    }).join('');

    return `
      <div style="display:flex;flex-direction:column;align-items:center;min-width:190px;flex:1;">
        <div style="font-weight:700;font-size:0.9rem;margin-bottom:4px;">${escapeHtml(pie.label || '')}</div>
        <svg viewBox="0 0 180 180" style="width:176px;height:176px;" role="img" aria-label="${escapeHtml(pie.label || 'Pie Chart')}">
          ${slices}
        </svg>
        <div style="display:grid;gap:3px;font-size:0.78rem;margin-top:6px;width:100%;max-width:210px;">
          ${segs.map(s => `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <span style="display:inline-flex;align-items:center;gap:5px;color:var(--color-text-muted);">
                <span style="width:9px;height:9px;border-radius:2px;background:${escapeHtml(s.color)};display:inline-block;"></span>
                ${escapeHtml(s.name)}
              </span>
              <strong>${s.value}${escapeHtml(unit)}</strong>
            </div>`).join('')}
        </div>
      </div>`;
  };

  return `<div style="display:flex;flex-wrap:wrap;gap:20px;justify-content:center;align-items:flex-start;">${pies.map(makeSinglePie).join('')}</div>`;
}

function renderTableChart(chart) {
  const headers = chart.headers || [];
  const rows = chart.rows || [];
  return `
    <div style="overflow-x:auto;border:1px solid var(--color-border);border-radius:10px;">
      <table style="width:100%;border-collapse:collapse;font-size:0.87rem;min-width:460px;">
        <thead>
          <tr style="background:var(--color-primary-soft);">
            ${headers.map((h, i) => `<th style="padding:10px 12px;text-align:${i === 0 ? 'left' : 'center'};font-weight:700;border-bottom:1px solid var(--color-border);color:var(--color-primary);">${escapeHtml(h)}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${rows.map((r, ri) => `
            <tr style="background:${ri % 2 === 0 ? 'transparent' : 'var(--color-surface)'};">
              ${r.map((cell, ci) => `<td style="padding:9px 12px;text-align:${ci === 0 ? 'left' : 'center'};font-weight:${ci === 0 ? '600' : '500'};border-bottom:1px solid var(--color-border);">${escapeHtml(String(cell))}</td>`).join('')}
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

function renderProcessDiagram(chart) {
  const steps = chart.steps || [];
  return `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;">
      ${steps.map((st, idx) => `
        <div style="position:relative;padding:12px 10px;border-radius:10px;background:var(--color-surface);border:1px solid var(--color-border);display:grid;gap:4px;align-content:start;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <span style="width:22px;height:22px;border-radius:50%;background:var(--color-primary);color:#fff;font-size:0.74rem;font-weight:700;display:inline-flex;align-items:center;justify-content:center;">${escapeHtml(String(st.num ?? (idx + 1)))}</span>
            ${idx < steps.length - 1 ? `<span style="font-size:0.85rem;color:var(--color-primary);font-weight:700;">→</span>` : (chart.isCircular ? `<span style="font-size:0.75rem;color:var(--color-accent);font-weight:700;">↻ Loop</span>` : '')}
          </div>
          <strong style="font-size:0.86rem;line-height:1.25;">${escapeHtml(st.label || '')}</strong>
          <span style="font-size:0.78rem;color:var(--color-text-muted);line-height:1.35;">${escapeHtml(st.desc || '')}</span>
        </div>`).join('')}
    </div>`;
}

function renderMapComparison(chart) {
  const panels = chart.panels || [];
  const kindColors = {
    academic: { bg: 'rgba(37,99,235,0.14)', border: '#2563eb' },
    green: { bg: 'rgba(13,148,136,0.16)', border: '#0d9488' },
    parking: { bg: 'rgba(100,116,139,0.2)', border: '#64748b' },
    road: { bg: 'rgba(245,158,11,0.18)', border: '#d97706' },
    new: { bg: 'rgba(139,92,246,0.18)', border: '#7c3aed' }
  };

  return `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px;">
      ${panels.map(p => `
        <div style="border:1px solid var(--color-border);border-radius:12px;padding:12px;background:var(--color-surface);">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <strong style="font-size:0.92rem;">${escapeHtml(p.label || '')}</strong>
            <span style="font-size:0.75rem;color:var(--color-text-muted);font-weight:700;">N ↑</span>
          </div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,minmax(56px,auto));gap:6px;">
            ${(p.zones || []).map(z => {
              const c = kindColors[z.kind] || kindColors.academic;
              return `<div style="grid-area:${escapeHtml(z.grid || 'auto')};padding:7px 6px;border-radius:8px;background:${c.bg};border:1.5px dashed ${c.border};display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;gap:2px;">
                <span style="font-size:0.66rem;font-weight:700;opacity:0.7;">${escapeHtml(z.pos || '')}</span>
                <span style="font-size:0.76rem;font-weight:600;line-height:1.2;">${escapeHtml(z.name || '')}</span>
              </div>`;
            }).join('')}
          </div>
        </div>`).join('')}
    </div>
    ${Array.isArray(chart.legend) && chart.legend.length ? `
      <div style="display:flex;flex-wrap:wrap;gap:8px 14px;justify-content:center;margin-top:10px;font-size:0.78rem;color:var(--color-text-muted);">
        ${chart.legend.map(l => {
          const c = kindColors[l.kind] || kindColors.academic;
          return `<span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:10px;height:10px;border-radius:3px;background:${c.bg};border:1.5px solid ${c.border};display:inline-block;"></span>${escapeHtml(l.label)}</span>`;
        }).join('')}
      </div>` : ''}`;
}

function renderWritingChartBody(chart) {
  if (!chart || !chart.type) return '';
  if (chart.type === 'line') return renderLineChartSvg(chart);
  if (chart.type === 'bar') return renderBarChartSvg(chart);
  if (chart.type === 'pie') return renderPieChartsSvg(chart);
  if (chart.type === 'table') return renderTableChart(chart);
  if (chart.type === 'process') return renderProcessDiagram(chart);
  if (chart.type === 'map') return renderMapComparison(chart);
  if (chart.type === 'mixed') {
    return `<div style="display:grid;gap:16px;">
      ${(chart.charts || []).map(sub => `
        <div style="padding:12px;border-radius:10px;background:var(--color-surface);border:1px solid var(--color-border);">
          <div style="font-weight:700;font-size:0.88rem;margin-bottom:2px;">${escapeHtml(sub.title || '')}</div>
          ${sub.subtitle ? `<div style="font-size:0.78rem;color:var(--color-text-muted);margin-bottom:8px;">${escapeHtml(sub.subtitle)}</div>` : ''}
          ${renderWritingChartBody(sub)}
        </div>`).join('')}
    </div>`;
  }
  return '';
}

function renderWritingChart(chart) {
  if (!chart || !chart.type) return '';
  const typeLabelMap = {
    line: '📈 Line Graph',
    bar: '📊 Bar Chart',
    pie: '🥧 Pie Chart',
    table: '📋 Table',
    process: '🔄 Process Diagram',
    map: '🗺️ Map Comparison',
    mixed: '📊🥧 Mixed Chart'
  };
  return `
    <div class="writing-chart-box" style="margin-bottom:14px;padding:16px;border-radius:12px;background:var(--color-surface-alt);border:1px solid var(--color-border);">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:12px;">
        <div>
          <span class="badge-tag" style="font-size:0.74rem;">${escapeHtml(typeLabelMap[chart.type] || chart.type)}</span>
          <h4 style="margin-top:6px;font-size:0.98rem;line-height:1.3;">${escapeHtml(chart.title || '')}</h4>
          ${chart.subtitle ? `<div style="font-size:0.8rem;color:var(--color-text-muted);margin-top:2px;">${escapeHtml(chart.subtitle)}</div>` : ''}
        </div>
      </div>
      ${renderWritingChartBody(chart)}
      ${chart.note ? `<div style="margin-top:10px;font-size:0.78rem;color:var(--color-text-muted);text-align:center;"><em>${escapeHtml(chart.note)}</em></div>` : ''}
    </div>`;
}

function summarizeChartForAI(chart) {
  if (!chart) return '';
  try {
    return `Data Visual (${chart.type.toUpperCase()} — ${chart.title || ''}):\n${JSON.stringify(chart)}`;
  } catch {
    return '';
  }
}

function renderTask1Guide() {
  const chips = ['rose steadily', 'declined sharply', 'fluctuated', 'remained stable', 'accounted for', 'whereas', 'by contrast', 'respectively', 'peaked at', 'overtook'];
  return `
    <details style="margin-bottom:12px;">
      <summary style="cursor:pointer;"><strong>📘 Struktur 4 Paragraf & Kosakata Tren (Academic Task 1)</strong></summary>
      <div style="margin-top:10px;padding:12px 14px;border-radius:10px;background:var(--color-surface-alt);border:1px solid var(--color-border);display:grid;gap:8px;font-size:0.86rem;">
        <div><strong>1. Introduction:</strong> Parafrase kalimat prompt (apa yang ditunjukkan visual, kategori, periode waktu).</div>
        <div><strong>2. Overview (Wajib!):</strong> 2–3 fitur paling dominan secara umum — <em>jangan tulis angka spesifik</em>. Tanpa overview, skor Task Achievement akan tertahan.</div>
        <div><strong>3. Detail Paragraph 1 & 2:</strong> Kelompokkan data secara logis, dukung dengan angka akurat, dan buat perbandingan (jangan sekadar mendaftar semua angka satu per satu).</div>
        <div style="margin-top:2px;">
          <div style="font-size:0.78rem;color:var(--color-text-muted);margin-bottom:5px;">Klik frasa untuk menyalin ke editor:</div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;">
            ${chips.map(ch => `<button type="button" class="btn btn-secondary wrt-vocab-chip" data-chip="${escapeHtml(ch)}" style="min-height:26px;padding:2px 9px;font-size:0.76rem;border-radius:999px;">+ ${escapeHtml(ch)}</button>`).join('')}
          </div>
        </div>
      </div>
    </details>`;
}

export function renderWritingView(container, appData) {
  const tasks = appData.writing || [];
  const rubric = appData.writingRubric || {};
  const criteria = rubric.criteria || [];
  const bandSamples = rubric.bandSamples || [];

  let activeFilter = 'all';
  let tIdx = 0;
  let draftText = '';

  function matchesFilter(task, f) {
    if (f === 'all') return true;
    const isTask2 = /task\s*2/i.test(task.taskType || '') || /task\s*2/i.test(task.title || '');
    if (f === 't2') return isTask2;
    if (f === 't1-visual') return !isTask2 && Boolean(task.chart);
    if (f === 't1-letter') return !isTask2 && !task.chart;
    return true;
  }

  function getFilteredIndices() {
    const arr = [];
    tasks.forEach((t, i) => { if (matchesFilter(t, activeFilter)) arr.push(i); });
    return arr.length ? arr : tasks.map((_, i) => i);
  }
  let aiEvaluating = false;
  let aiResult = null;
  let aiError = null;
  const selfScores = {
    taskAchievement: '6.5',
    coherenceCohesion: '6.5',
    lexicalResource: '6.5',
    grammaticalRange: '6.5'
  };

  const countWords = txt => (txt.trim() ? txt.trim().split(/\s+/).length : 0);

  function computeEstimatedWritingBand() {
    const vals = Object.values(selfScores).map(Number).filter(n => !Number.isNaN(n));
    if (!vals.length) return '6.5';
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    return (Math.round(avg * 2) / 2).toFixed(1);
  }

  function loadSavedTaskState(taskId) {
    const st = store.getState().progress;
    const saved = st.writingSubmissions?.[taskId];
    const autosaved = st.writingDrafts?.[taskId];
    draftText = typeof autosaved === 'string' ? autosaved : (saved?.text || '');
    if (saved?.selfAssessment) {
      Object.assign(selfScores, saved.selfAssessment);
    }
    aiResult = saved?.aiEvaluation || null;
    aiError = null;
  }

  function formatAiFeedbackHtml(text) {
    let html = escapeHtml(text || '');
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
    html = html.replace(/^[\-\*]\s+(.+)$/gm, '<li>$1</li>');
    html = html.replace(/(<li>.*<\/li>\n?)+/g, m => `<ul style="padding-left:18px;margin:6px 0;display:grid;gap:4px;">${m}</ul>`);
    html = html.replace(/\n{2,}/g, '</p><p style="margin-top:8px;">').replace(/\n/g, '<br/>');
    return `<p>${html}</p>`;
  }

  async function evaluateWritingWithAI(task) {
    const aiCfg = store.getState().ai || {};
    const useProxy = Boolean(APP_CONFIG.USE_GEMINI_PROXY) && !aiCfg.apiKey;
    if (!useProxy && !aiCfg.apiKey) {
      aiAssistant.openDrawer();
      aiAssistant.toggleSettings(true);
      showToast('Masukkan Gemini API Key terlebih dahulu untuk penilaian AI.', 'warning');
      return;
    }

    const editorEl = document.getElementById('writing-editor');
    const cleanEssay = (editorEl ? editorEl.value : draftText).trim();
    draftText = editorEl ? editorEl.value : draftText;

    if (!cleanEssay) {
      showToast('Tulis esai atau laporan Anda terlebih dahulu sebelum menilai dengan AI.', 'warning');
      return;
    }

    const currentWords = countWords(cleanEssay);
    aiEvaluating = true;
    aiError = null;
    render();

    const modelId = aiAssistant.getEffectiveModel();
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;

    const isTask1 = /task\s*1/i.test(task.taskType || '') || /task\s*1/i.test(task.title || '');
    const crit1Label = isTask1 ? 'Task Achievement' : 'Task Response';

    const promptText = [
      'Anda adalah Penguji Resmi IELTS Writing yang KETAT, OBJEKTIF, dan TIDAK MEMANJAKAN kandidat. Berikan skor yang JUJUR dan REALISTIS sesuai band descriptor resmi IELTS—JANGAN menaikkan skor karena kasihan atau kesopanan. Aturan tegas: jika jumlah kata jauh di bawah minimum (<60%), jawaban tidak menjawab prompt, berulang-ulang, atau tata bahasa dasar sering salah, berikan Band 3.0–5.0 secara objektif. Hanya berikan Band 7.5+ bila argumen berkembang tajam, kohesi alami, kosakata presisi, dan kalimat bebas error mengganggu.',
      `Tipe Tugas: ${task.taskType || 'Writing'}`,
      `Judul: ${task.title || '-'}`,
      `Prompt:
${task.prompt}`,
      task.chart ? summarizeChartForAI(task.chart) : '',
      task.chart ? 'PENTING (Task 1 Visual): Periksa secara KETAT apakah angka, tren, dan perbandingan dalam tulisan kandidat BENAR-BENAR sesuai dengan Data Visual di atas, dan apakah terdapat Overview yang jelas tanpa opini pribadi.' : '',
      `Batas Minimal Kata: ${task.minWords} kata (Jumlah kata kandidat: ${currentWords} kata)`,
      `Tulisan Kandidat:
"${cleanEssay}"`,
      'Berikan hasil penilaian dalam format JSON valid persis seperti struktur berikut (tanpa markdown code block di luar JSON):',
      `{
  "overallBand": "6.5",
  "criteria": {
    "taskAchievement": { "band": "6.5", "feedback": "Analisis singkat ${crit1Label} (relevansi prompt, cakupan ide, kecukupan kata) dalam Bahasa Indonesia" },
    "coherenceCohesion": { "band": "6.5", "feedback": "Analisis struktur paragraf, alur ide, dan penggunaan kata hubung" },
    "lexicalResource": { "band": "6.5", "feedback": "Analisis variasi kosakata, kolokasi akademik, dan ketepatan diksi" },
    "grammaticalRange": { "band": "6.0", "feedback": "Analisis variasi struktur kalimat dan akurasi tata bahasa" }
  },
  "strengths": ["Poin kekuatan 1", "Poin kekuatan 2"],
  "improvements": ["Saran perbaikan konkret 1", "Saran perbaikan konkret 2"],
  "sampleUpgrade": "Contoh perbaikan paragraf atau beberapa kalimat utama ke level Band 8.0+ dalam Bahasa Inggris akademik alami sesuai esai kandidat."
}`
    ].filter(Boolean).join('\n\n');

    try {
      const reqPayload = {
        contents: [{ role: 'user', parts: [{ text: promptText }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 1400,
          responseMimeType: 'application/json'
        }
      };

      let targetUrl = endpoint;
      let headers = { 'Content-Type': 'application/json', 'x-goog-api-key': aiCfg.apiKey };
      let bodyObj = reqPayload;

      if (useProxy) {
        const accessToken = await getAccessToken();
        if (!accessToken) {
          throw new Error('Silakan login terlebih dahulu untuk menggunakan penilaian AI.');
        }
        targetUrl = APP_CONFIG.GEMINI_PROXY_URL;
        headers = {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${accessToken}`
        };
        bodyObj = { model: modelId, ...reqPayload };
      }

      const response = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(bodyObj)
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error?.message || `HTTP ${response.status} dari Gemini API`);
      }

      const rawText =
        data?.candidates?.[0]?.content?.parts
          ?.map(p => p.text || '')
          .join('')
          .trim() || '';

      let parsed = null;
      try {
        const cleanedJson = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        parsed = JSON.parse(cleanedJson);
      } catch {
        parsed = {
          overallBand: computeEstimatedWritingBand(),
          rawFeedback: rawText
        };
      }

      aiResult = {
        ...parsed,
        modelUsed: modelId,
        evaluatedAt: new Date().toLocaleString('id-ID')
      };

      store.update(s => {
        s.progress.writingSubmissions = s.progress.writingSubmissions || {};
        const prev = s.progress.writingSubmissions[task.id] || {};
        s.progress.writingSubmissions[task.id] = {
          ...prev,
          text: draftText,
          words: currentWords,
          selfAssessment: prev.selfAssessment || { ...selfScores },
          estimatedBand: prev.estimatedBand || computeEstimatedWritingBand(),
          aiEvaluation: aiResult,
          savedAt: prev.savedAt || Date.now()
        };
        s.progress.writingDrafts = s.progress.writingDrafts || {};
        s.progress.writingDrafts[task.id] = draftText;
      });

      showToast(`Penilaian AI Writing selesai! Estimasi Band: ${aiResult.overallBand || '-'}`, 'success');
    } catch (err) {
      aiError = err.message || 'Gagal melakukan penilaian Writing dengan AI.';
      showToast('Gagal menilai esai dengan AI. Periksa koneksi atau coba ulangi.', 'error');
    } finally {
      aiEvaluating = false;
      render();
    }
  }

  function renderAiEvaluationResult(task) {
    if (aiEvaluating) {
      return `
        <div style="padding:18px;border-radius:12px;background:var(--color-surface-alt);border:1px solid var(--color-border);display:flex;align-items:center;gap:12px;">
          <span style="font-size:1.4rem;">⏳</span>
          <div>
            <strong>AI Examiner sedang menganalisis esai Writing Anda...</strong>
            <div style="font-size:0.85rem;color:var(--color-text-muted);">Mengevaluasi Task Achievement/Response, Coherence & Cohesion, Lexical Resource, dan Grammatical Range.</div>
          </div>
        </div>
      `;
    }

    if (aiError) {
      return `
        <div style="padding:14px 16px;border-radius:12px;background:var(--color-danger-soft);border:1px solid var(--color-danger);color:var(--color-danger);font-size:0.9rem;">
          <strong>⚠️ Penilaian AI Gagal:</strong> ${escapeHtml(aiError)}
          <div style="margin-top:6px;font-size:0.83rem;">Pastikan Anda sudah login dan layanan AI server aktif (atau isi API Key pribadi di pengaturan <strong>✨ Tanya AI (⚙️)</strong>).</div>
        </div>
      `;
    }

    if (!aiResult) {
      return `
        <div style="padding:14px 16px;border-radius:12px;background:var(--color-surface-alt);border:1px dashed var(--color-border);color:var(--color-text-muted);font-size:0.9rem;">
          Tulis jawaban Anda di editor di atas, lalu klik tombol <strong>✨ Nilai Esai dengan AI</strong> untuk mendapatkan estimasi Band dan umpan balik penguji IELTS secara otomatis.
        </div>
      `;
    }

    if (aiResult.rawFeedback && !aiResult.criteria) {
      return `
        <div style="padding:16px;border-radius:12px;background:var(--color-surface-alt);border:1px solid var(--color-border);font-size:0.92rem;line-height:1.55;">
          ${formatAiFeedbackHtml(aiResult.rawFeedback)}
        </div>
      `;
    }

    const isTask1 = /task\s*1/i.test(task.taskType || '') || /task\s*1/i.test(task.title || '');
    const critList = [
      { key: 'taskAchievement', label: isTask1 ? 'Task Achievement' : 'Task Response' },
      { key: 'coherenceCohesion', label: 'Coherence & Cohesion' },
      { key: 'lexicalResource', label: 'Lexical Resource' },
      { key: 'grammaticalRange', label: 'Grammatical Range & Accuracy' }
    ];

    return `
      <div style="display:grid;gap:14px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;padding:14px 16px;border-radius:12px;background:var(--color-primary-soft);border:1px solid var(--color-primary);">
          <div>
            <div style="font-size:0.82rem;font-weight:700;color:var(--color-primary);text-transform:uppercase;letter-spacing:0.03em;">Hasil Evaluasi IELTS Writing AI Examiner</div>
            <div style="font-size:0.82rem;color:var(--color-text-muted);margin-top:2px;">
              Model: <strong>${escapeHtml(aiResult.modelUsed || aiAssistant.getEffectiveModel())}</strong> • ${escapeHtml(aiResult.evaluatedAt || '')}
            </div>
          </div>
          <span class="band-pill" style="font-size:1rem;padding:7px 14px;">Estimasi Band Latihan: ${escapeHtml(String(aiResult.overallBand || '-'))}</span>
          <small style="display:block;width:100%;color:var(--color-text-muted);font-size:0.78rem;margin-top:4px;">Skor AI adalah estimasi latihan mandiri, bukan skor IELTS resmi. <button type="button" id="writing-retry-focus-btn" class="btn btn-secondary" style="margin-left:8px;min-height:28px;padding:2px 10px;font-size:0.75rem;">🔁 Ulangi & Perbaiki</button></small>
        </div>

        <div class="rubric-grid">
          ${critList.map(c => {
            const detail = aiResult.criteria?.[c.key] || {};
            return `
              <div class="rubric-card">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
                  <strong style="font-size:0.94rem;">${escapeHtml(c.label)}</strong>
                  <span class="badge-tag" style="color:var(--color-primary);">Band ${escapeHtml(String(detail.band || '-'))}</span>
                </div>
                <p style="font-size:0.87rem;color:var(--color-text-muted);line-height:1.5;">${escapeHtml(detail.feedback || '-')}</p>
              </div>
            `;
          }).join('')}
        </div>

        ${(Array.isArray(aiResult.strengths) && aiResult.strengths.length) || (Array.isArray(aiResult.improvements) && aiResult.improvements.length) ? `
          <div class="rubric-grid">
            ${Array.isArray(aiResult.strengths) && aiResult.strengths.length ? `
              <div class="rubric-card">
                <h4 style="color:var(--color-accent);margin-bottom:6px;">✅ Kekuatan Tulisan</h4>
                <ul style="padding-left:18px;font-size:0.87rem;display:grid;gap:4px;">
                  ${aiResult.strengths.map(st => `<li>${escapeHtml(st)}</li>`).join('')}
                </ul>
              </div>
            ` : ''}
            ${Array.isArray(aiResult.improvements) && aiResult.improvements.length ? `
              <div class="rubric-card">
                <h4 style="color:var(--color-warning);margin-bottom:6px;">🎯 Fokus Peningkatan</h4>
                <ul style="padding-left:18px;font-size:0.87rem;display:grid;gap:4px;">
                  ${aiResult.improvements.map(imp => `<li>${escapeHtml(imp)}</li>`).join('')}
                </ul>
              </div>
            ` : ''}
          </div>
        ` : ''}

        ${aiResult.sampleUpgrade ? `
          <div class="rubric-card" style="background:var(--color-surface-alt);">
            <h4 style="margin-bottom:6px;">🌟 Contoh Perbaikan Band 8.0+ (Model Upgrade)</h4>
            <p style="font-size:0.9rem;font-style:italic;line-height:1.55;">"${escapeHtml(aiResult.sampleUpgrade)}"</p>
          </div>
        ` : ''}
      </div>
    `;
  }

  if (tasks.length) {
    loadSavedTaskState(tasks[0].id);
  }

  function render() {
    if (!tasks.length) {
      container.innerHTML = `<div class="card"><p>Data tugas Writing belum tersedia.</p></div>`;
      return;
    }

    const filteredIndices = getFilteredIndices();
    if (!filteredIndices.includes(tIdx)) {
      tIdx = filteredIndices[0];
      loadSavedTaskState(tasks[tIdx].id);
    }
    const task = tasks[tIdx];
    const posInFilter = filteredIndices.indexOf(tIdx) + 1;
    const words = countWords(draftText);
    const estBand = computeEstimatedWritingBand();

    const countAll = tasks.length;
    const countT1Visual = tasks.filter(t => matchesFilter(t, 't1-visual')).length;
    const countT1Letter = tasks.filter(t => matchesFilter(t, 't1-letter')).length;
    const countT2 = tasks.filter(t => matchesFilter(t, 't2')).length;
    const filterTabs = [
      { id: 'all', label: `Semua (${countAll})` },
      { id: 't1-visual', label: `Task 1 Visual (${countT1Visual})` },
      { id: 't1-letter', label: `Task 1 Surat (${countT1Letter})` },
      { id: 't2', label: `Task 2 Esai (${countT2})` }
    ];

    container.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header">
          <div>
            <span class="badge-tag">${escapeHtml(task.taskType || 'Writing')}</span>
            <h2 class="card-title" style="margin-top:6px;">Writing Studio (${posInFilter}/${filteredIndices.length})</h2>
          </div>
          <select id="writing-task-select" aria-label="Pilih Tugas Writing">
            ${filteredIndices.map(i => `<option value="${i}" ${i === tIdx ? 'selected' : ''}>${escapeHtml(tasks[i].title)}</option>`).join('')}
          </select>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;">
          ${filterTabs.map(ft => `
            <button type="button" class="btn ${activeFilter === ft.id ? 'btn-primary' : 'btn-secondary'} wrt-filter-btn" data-filter="${ft.id}" style="min-height:30px;padding:4px 11px;font-size:0.78rem;border-radius:999px;">
              ${escapeHtml(ft.label)}
            </button>`).join('')}
        </div>

        <div style="padding:14px 16px;background:var(--color-surface-alt);border-radius:12px;border:1px solid var(--color-border);margin-bottom:14px;white-space:pre-line;">
          <strong>Prompt:</strong>
${escapeHtml(task.prompt)}
        </div>

        ${task.chart ? renderWritingChart(task.chart) : ''}
        ${task.chart ? renderTask1Guide() : ''}

        <details style="margin-bottom:12px;">
          <summary style="cursor:pointer;"><strong>📋 Panduan Rubrik Resmi IELTS Writing (4 Kriteria & Sample Band)</strong></summary>
          <div style="margin-top:12px;">
            <div class="rubric-grid">
              ${criteria.map(c => `
                <div class="rubric-card">
                  <h4>${escapeHtml(c.name)} (${escapeHtml(c.weight || '25%')})</h4>
                  <p style="font-size:0.9rem;margin-bottom:8px;">${escapeHtml(c.focusId || '')}</p>
                  <ul style="padding-left:16px;font-size:0.85rem;color:var(--color-text-muted);display:grid;gap:4px;">
                    ${Object.entries(c.bandDescriptors || {}).map(([b, desc]) => `
                      <li><strong>Band ${escapeHtml(b)}:</strong> ${escapeHtml(desc)}</li>
                    `).join('')}
                  </ul>
                </div>
              `).join('')}
            </div>

            ${bandSamples.length ? `
              <div style="margin-top:14px;display:grid;gap:10px;">
                <strong>Perbandingan Contoh Kalimat Antar-Band:</strong>
                ${bandSamples.map(s => `
                  <div class="rubric-card">
                    <span class="band-pill">${escapeHtml(s.band)}</span>
                    <p style="margin:8px 0 6px;font-style:italic;">"${escapeHtml(s.excerpt)}"</p>
                    <p style="font-size:0.88rem;color:var(--color-text-muted);"><strong>Catatan Penilai:</strong> ${escapeHtml(s.analysis)}</p>
                  </div>
                `).join('')}
              </div>
            ` : ''}
          </div>
        </details>

        ${task.sampleAnswer ? `
          <details style="margin-bottom:14px;">
            <summary style="cursor:pointer;"><strong>✨ Lihat Model Sample Answer (${escapeHtml(task.sampleBand || 'Band 7.5')})</strong></summary>
            <div style="margin-top:8px;padding:14px;background:var(--color-surface-alt);border-radius:10px;border:1px solid var(--color-border);">
              <div style="white-space:pre-line;line-height:1.75;">${escapeHtml(task.sampleAnswer)}</div>
              ${task.examinerNotes ? `<p style="margin-top:10px;font-size:0.9rem;color:var(--color-text-muted);"><strong>Analisis Band:</strong> ${escapeHtml(task.examinerNotes)}</p>` : ''}
            </div>
          </details>
        ` : ''}

        <textarea id="writing-editor" rows="10" placeholder="Tulis esai atau laporan Anda di sini..." style="width:100%;padding:14px;">${escapeHtml(draftText)}</textarea>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;flex-wrap:wrap;gap:8px;">
          <span id="word-count">Jumlah kata: <strong class="${words >= task.minWords ? 'word-ok' : 'word-low'}">${words}</strong> (Rekomendasi minimal: ${task.minWords} kata)</span>
          <small id="autosave-status" style="color:var(--color-text-muted);">Draf tersimpan otomatis</small>
        </div>
        <div id="writing-insights">${insightsHtml(draftText, task.minWords)}</div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:14px;">
          <button id="wrt-ai-eval-btn" class="btn btn-primary" type="button" style="background:linear-gradient(135deg,#2563eb,#0d9488);" ${aiEvaluating ? 'disabled' : ''}>
            ${aiEvaluating ? '⏳ Menilai Esai...' : '✨ Nilai Esai dengan AI'}
          </button>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Self-Assessment Rubrik Writing</h3>
          <span id="writing-est-band" class="band-pill">Estimasi Band: ${estBand}</span>
        </div>
        <p style="font-size:0.92rem;color:var(--color-text-muted);margin-bottom:12px;">
          Evaluasi tulisan Anda berdasarkan keempat kriteria resmi IELTS sebelum menyimpan draf.
        </p>
        <div style="display:grid;gap:10px;margin-bottom:16px;">
          ${criteria.map(c => `
            <div class="rubric-band-row">
              <div>
                <strong>${escapeHtml(c.name)}</strong>
                <div style="font-size:0.84rem;color:var(--color-text-muted);">${escapeHtml(c.focusId || '')}</div>
              </div>
              <select data-writing-criterion="${escapeHtml(c.key)}" aria-label="Skor ${escapeHtml(c.name)}">
                ${BAND_OPTIONS.map(b => `<option value="${b}" ${selfScores[c.key] === b ? 'selected' : ''}>Band ${b}</option>`).join('')}
              </select>
            </div>
          `).join('')}
        </div>
        <button id="save-writing" class="btn btn-primary" type="button">Simpan Draf & Self-Assessment (+25 XP pertama kali)</button>
      </div>

      <div class="card" style="margin-top:16px;">
        <div class="card-header">
          <div>
            <h3 class="card-title">✨ Penilaian Writing dengan AI</h3>
            <p style="font-size:0.86rem;color:var(--color-text-muted);margin-top:3px;">
              Evaluasi otomatis berbasis rubrik resmi IELTS Writing menggunakan Gemini AI.
            </p>
          </div>
          <button id="wrt-ai-eval-card-btn" class="btn btn-primary" type="button" ${aiEvaluating ? 'disabled' : ''}>
            ${aiEvaluating ? '⏳ Menganalisis...' : aiResult ? '🔄 Nilai Ulang dengan AI' : '✨ Mulai Penilaian AI'}
          </button>
        </div>
        ${renderAiEvaluationResult(task)}
      </div>
    `;

    container.querySelectorAll('.wrt-filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextFilter = btn.getAttribute('data-filter') || 'all';
        if (nextFilter === activeFilter) return;
        activeFilter = nextFilter;
        const nextList = getFilteredIndices();
        tIdx = nextList[0];
        loadSavedTaskState(tasks[tIdx].id);
        render();
      });
    });

    document.getElementById('writing-task-select')?.addEventListener('change', e => {
      tIdx = Number(e.target.value);
      loadSavedTaskState(tasks[tIdx].id);
      render();
    });

    let autosaveTimer = null;
    let insightTimer = null;
    document.getElementById('writing-editor')?.addEventListener('input', e => {
      draftText = e.target.value;
      const n = countWords(draftText);
      const wcEl = document.getElementById('word-count');
      if (wcEl) {
        wcEl.innerHTML = `Jumlah kata: <strong class="${n >= task.minWords ? 'word-ok' : 'word-low'}">${n}</strong> (Rekomendasi minimal: ${task.minWords} kata)`;
      }
      const status = document.getElementById('autosave-status');
      if (status) status.textContent = 'Menyimpan…';
      clearTimeout(autosaveTimer);
      autosaveTimer = setTimeout(() => {
        const text = draftText;
        store.update(s => {
          s.progress.writingDrafts = s.progress.writingDrafts || {};
          s.progress.writingDrafts[task.id] = text;
        });
        const st = document.getElementById('autosave-status');
        if (st) st.textContent = 'Draf tersimpan otomatis ✓';
      }, 700);
      clearTimeout(insightTimer);
      insightTimer = setTimeout(() => {
        const box = document.getElementById('writing-insights');
        if (box) box.innerHTML = insightsHtml(draftText, task.minWords);
      }, 400);
    });

    container.querySelectorAll('[data-writing-criterion]').forEach(sel => {
      sel.addEventListener('change', e => {
        const key = e.target.getAttribute('data-writing-criterion');
        selfScores[key] = e.target.value;
        const badge = document.getElementById('writing-est-band');
        if (badge) badge.textContent = `Estimasi Band: ${computeEstimatedWritingBand()}`;
      });
    });

    document.getElementById('wrt-ai-eval-btn')?.addEventListener('click', () => evaluateWritingWithAI(task));
    document.getElementById('wrt-ai-eval-card-btn')?.addEventListener('click', () => evaluateWritingWithAI(task));

    document.getElementById('save-writing')?.addEventListener('click', () => {
      const currentWords = countWords(draftText);
      const estimatedBand = computeEstimatedWritingBand();
      const firstSave = !store.getState().progress.writingSubmissions?.[task.id];
      store.update(s => {
        s.progress.writingSubmissions = s.progress.writingSubmissions || {};
        s.progress.writingSubmissions[task.id] = {
          text: draftText,
          words: currentWords,
          selfAssessment: { ...selfScores },
          estimatedBand,
          aiEvaluation: aiResult,
          savedAt: Date.now()
        };
        s.progress.writingDrafts = s.progress.writingDrafts || {};
        s.progress.writingDrafts[task.id] = draftText;
      });
      const gained = firstSave && currentWords >= Math.round(task.minWords * 0.5) ? awardXp(25) : 0;
      showToast(`Draf Writing (Band ${estimatedBand}) tersimpan${gained ? ` (+${gained} XP)` : ''}!`, 'success');
    });
    container.querySelectorAll('.wrt-vocab-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const phrase = btn.getAttribute('data-chip') || '';
        const ed = document.getElementById('writing-editor');
        if (!ed || !phrase) return;
        const start = ed.selectionStart ?? ed.value.length;
        const end = ed.selectionEnd ?? ed.value.length;
        const before = ed.value.slice(0, start);
        const needSpace = before.length && !/\s$/.test(before) ? ' ' : '';
        ed.value = before + needSpace + phrase + ' ' + ed.value.slice(end);
        draftText = ed.value;
        ed.focus();
        ed.dispatchEvent(new Event('input', { bubbles: true }));
      });
    });

    document.getElementById('writing-retry-focus-btn')?.addEventListener('click', () => {
      const el = document.getElementById('writing-editor') || container.querySelector('textarea');
      if (el) { el.focus(); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      showToast('Silakan perbaiki jawaban Anda lalu jalankan penilaian AI ulang!', 'info');
    });
  }

  render();
}
