import { store } from './storage.js';

export function computeAnalytics(appData) {
  const p = store.getState().progress;
  const totalLessons = (appData.lessons || []).length;
  const completedLessons = Object.keys(p.lessonsCompleted || {}).length;

  const totalVocab = (appData.vocabulary || []).length;
  const masteredVocab = Object.values(p.vocabSrs || {}).filter(v => v.mastered).length;

  const totalGrammar = (appData.grammar || []).length;
  const completedGrammar = Object.keys(p.grammarCompleted || {}).length;

  const totalListening = (appData.listening || []).length;
  const completedListening = Object.keys(p.listeningCompleted || {}).length;

  const totalReading = (appData.reading || []).length;
  const completedReading = Object.keys(p.readingCompleted || {}).length;

  const totalWriting = (appData.writing || []).length;
  const completedWriting = Object.keys(p.writingSubmissions || {}).length;

  const totalSpeaking = (appData.speaking || []).length + (appData.cueCards || []).length;
  const completedSpeaking = Math.min(totalSpeaking, Object.keys(p.speakingAssessments || {}).length);

  const pct = (done, tot) => (tot ? Math.min(100, Math.round((done / tot) * 100)) : 0);

  return {
    totalLessons,
    completedLessons,
    lessonPct: pct(completedLessons, totalLessons),
    totalVocab,
    masteredVocab,
    vocabPct: pct(masteredVocab, totalVocab),
    totalGrammar,
    completedGrammar,
    grammarPct: pct(completedGrammar, totalGrammar),
    listeningPct: pct(completedListening, totalListening),
    readingPct: pct(completedReading, totalReading),
    writingPct: pct(completedWriting, totalWriting),
    speakingPct: pct(completedSpeaking, totalSpeaking),
    dailySessionsCount: Object.keys(store.getState().dailyStudy?.sessions || {}).length,
    dailyDoneToday: (() => {
      const ds = store.getState().dailyStudy || {};
      const d = new Date();
      const dk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const ses = ds.sessions?.[dk];
      if (!ses?.status) return 0;
      return ['listening', 'writing', 'reading', 'speaking'].filter(k => ses.status[k] === 'completed').length;
    })()
  };
}
