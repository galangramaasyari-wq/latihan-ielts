import { ensureArray, ensureString, ensureNumber } from './utils.js';

const DEFAULT_AUDIO_SRC = 'assets/audio/listening-intro.wav';

function normalizeQuestionList(rawList, prefix) {
  return ensureArray(rawList)
    .filter(item => item && typeof item === 'object')
    .map((q, idx) => {
      const options = ensureArray(q.options ?? q.choices)
        .map(opt => ensureString(opt))
        .filter(Boolean);
      const qType = ensureString(q.type, options.length > 0 ? 'mcq' : 'completion');
      const questionText = ensureString(q.question ?? q.prompt);
      const answerText = ensureString(q.answer ?? q.correctAnswer, options[0] || '');
      const acceptedAnswers = ensureArray(q.acceptedAnswers)
        .map(a => ensureString(a))
        .filter(Boolean);
      if (answerText && !acceptedAnswers.some(a => a.toLowerCase() === answerText.toLowerCase())) {
        acceptedAnswers.unshift(answerText);
      }
      return {
        ...q,
        id: ensureString(q.id, `${prefix}-${idx}`),
        type: qType,
        wordLimit: ensureString(q.wordLimit, 'NO MORE THAN TWO WORDS'),
        question: questionText,
        options,
        answer: answerText,
        acceptedAnswers,
        explanation: ensureString(q.explanation, 'Periksa kembali kata kunci pada materi.')
      };
    })
    .filter(q => q.question && (q.options.length > 0 || q.type === 'completion'));
}

function normalizeRubric(rawRubric, defaultCriteria) {
  const src = rawRubric && typeof rawRubric === 'object' ? rawRubric : {};
  const rawCriteria = ensureArray(src.criteria);
  const criteria = rawCriteria.length
    ? rawCriteria.map((c, idx) => {
        if (typeof c === 'string') {
          return {
            key: `crit-${idx}`,
            name: c,
            weight: '25%',
            focusId: 'Evaluasi kesesuaian dan akurasi penggunaan bahasa.',
            bandDescriptors: {}
          };
        }
        return {
          key: ensureString(c.key, `crit-${idx}`),
          name: ensureString(c.name, `Kriteria ${idx + 1}`),
          weight: ensureString(c.weight, '25%'),
          focusId: ensureString(c.focusId),
          bandDescriptors: c.bandDescriptors && typeof c.bandDescriptors === 'object' ? c.bandDescriptors : {}
        };
      })
    : defaultCriteria;

  const bandSamples = ensureArray(src.bandSamples)
    .filter(s => s && typeof s === 'object')
    .map((s, idx) => ({
      band: ensureString(s.band, `Sample ${idx + 1}`),
      question: ensureString(s.question),
      excerpt: ensureString(s.excerpt),
      response: ensureString(s.response),
      analysis: ensureString(s.analysis)
    }));

  return { criteria, bandSamples };
}

export function normalizeAppData(raw = {}) {
  const safeRaw = raw && typeof raw === 'object' ? raw : {};

  const curriculum = ensureArray(safeRaw.curriculum)
    .filter(lv => lv && typeof lv === 'object')
    .map((lv, idx) => ({
      level: ensureNumber(lv.level, idx),
      title: ensureString(lv.title, `Level ${idx}`),
      bandRange: ensureString(lv.bandRange, '4.0 - 9.0'),
      focus: ensureString(lv.focus, 'Fondasi keterampilan IELTS')
    }));

  const lessons = ensureArray(safeRaw.lessons)
    .filter(les => les && typeof les === 'object')
    .map((les, idx) => ({
      ...les,
      id: ensureString(les.id, `les-${idx}`),
      level: ensureNumber(les.level, 0),
      skill: ensureString(les.skill, 'General'),
      title: ensureString(les.title, `Modul Pembelajaran ${idx + 1}`),
      objectives: ensureArray(les.objectives).map(o => ensureString(o)).filter(Boolean),
      explanationId: ensureString(les.explanationId, 'Materi ringkasan modul.'),
      examplesEn: ensureArray(les.examplesEn).map(ex => ensureString(ex)).filter(Boolean),
      quiz: les.quiz && typeof les.quiz === 'object' && ensureArray(les.quiz.options).length
        ? {
            question: ensureString(les.quiz.question, 'Pertanyaan pemahaman modul'),
            options: ensureArray(les.quiz.options).map(o => ensureString(o)).filter(Boolean),
            answer: ensureString(les.quiz.answer)
          }
        : null
    }));

  const vocabulary = ensureArray(safeRaw.vocabulary)
    .filter(item => item && typeof item === 'object')
    .map((item, i) => ({
      ...item,
      id: ensureString(item.id, `voc-${i}`),
      word: ensureString(item.word ?? item.term),
      ipa: ensureString(item.ipa ?? item.phonetic),
      category: ensureString(item.category ?? item.topic, 'General'),
      meaningId: ensureString(item.meaningId ?? item.meaning_id ?? item.translation ?? item.meaning, '-'),
      definitionEn: ensureString(item.definitionEn ?? item.definition_en ?? item.definition, '-'),
      example: ensureString(item.example ?? item.exampleSentence)
    }))
    .filter(item => item.word);

  const grammar = ensureArray(safeRaw.grammar)
    .filter(topic => topic && typeof topic === 'object')
    .map((topic, tIdx) => ({
      ...topic,
      id: ensureString(topic.id, `gram-${tIdx}`),
      title: ensureString(topic.title ?? topic.name, `Topik Grammar ${tIdx + 1}`),
      level: ensureString(topic.level),
      explanation: ensureString(topic.explanation ?? topic.summary, 'Penjelasan tata bahasa.'),
      questions: normalizeQuestionList(topic.questions ?? topic.exercises, `gq-${tIdx}`)
    }));

  const listening = ensureArray(safeRaw.listening)
    .filter(set => set && typeof set === 'object')
    .map((set, sIdx) => ({
      ...set,
      id: ensureString(set.id, `lis-${sIdx}`),
      section: ensureString(set.section, `Section ${(sIdx % 4) + 1}`),
      title: ensureString(set.title, `Listening Set ${sIdx + 1}`),
      audioSrc: ensureString(set.audioSrc ?? set.audio, DEFAULT_AUDIO_SRC),
      transcript: ensureString(set.transcript ?? set.script, 'Transkrip audio tidak tersedia.'),
      questions: normalizeQuestionList(set.questions, `lq-${sIdx}`)
    }));

  const reading = ensureArray(safeRaw.reading)
    .filter(passage => passage && typeof passage === 'object')
    .map((passage, pIdx) => ({
      ...passage,
      id: ensureString(passage.id, `read-${pIdx}`),
      title: ensureString(passage.title, `Passage ${pIdx + 1}`),
      text: ensureString(passage.text ?? passage.passage, 'Teks bacaan belum tersedia.'),
      questions: normalizeQuestionList(passage.questions, `rq-${pIdx}`)
    }));

  const writing = ensureArray(safeRaw.writing)
    .filter(task => task && typeof task === 'object')
    .map((task, wIdx) => {
      const taskType = ensureString(task.taskType, 'Task 1');
      return {
        ...task,
        id: ensureString(task.id, `wrt-${wIdx}`),
        taskType,
        title: ensureString(task.title, `Writing Task ${wIdx + 1}`),
        prompt: ensureString(task.prompt ?? task.description, 'Tulis respons Anda sesuai instruksi.'),
        minWords: ensureNumber(task.minWords, taskType === 'Task 2' ? 250 : 150),
        sampleBand: ensureString(task.sampleBand, 'Band 7.5 Model'),
        sampleAnswer: ensureString(task.sampleAnswer),
        examinerNotes: ensureString(task.examinerNotes)
      };
    });

  const writingRubric = normalizeRubric(safeRaw.writingRubric, [
    { key: 'taskAchievement', name: 'Task Achievement / Task Response', weight: '25%', focusId: 'Ketuntasan menjawab prompt & kejelasan overview/posisi.', bandDescriptors: {} },
    { key: 'coherenceCohesion', name: 'Coherence and Cohesion', weight: '25%', focusId: 'Keterpaduan alur paragraf dan kata hubung.', bandDescriptors: {} },
    { key: 'lexicalResource', name: 'Lexical Resource', weight: '25%', focusId: 'Variasi kosakata akademik dan ketepatan kolokasi.', bandDescriptors: {} },
    { key: 'grammaticalRange', name: 'Grammatical Range and Accuracy', weight: '25%', focusId: 'Keragaman struktur kalimat kompleks dan akurasi tata bahasa.', bandDescriptors: {} }
  ]);

  const speaking = ensureArray(safeRaw.speaking)
    .filter(q => q && typeof q === 'object')
    .map((q, kIdx) => ({
      ...q,
      id: ensureString(q.id, `spk-${kIdx}`),
      part: ensureString(q.part, 'Part 1'),
      theme: ensureString(q.theme),
      question: ensureString(q.question ?? q.prompt)
    }))
    .filter(q => q.question);

  const cueCards = ensureArray(safeRaw.cueCards)
    .filter(c => c && typeof c === 'object')
    .map((c, cIdx) => ({
      ...c,
      id: ensureString(c.id, `cue-${cIdx}`),
      topic: ensureString(c.topic ?? c.title, `Cue Card ${cIdx + 1}`),
      relatedPart3Ids: ensureArray(c.relatedPart3Ids).map(id => ensureString(id)).filter(Boolean),
      bullets: ensureArray(c.bullets).map(b => ensureString(b)).filter(Boolean)
    }));

  const speakingRubric = normalizeRubric(safeRaw.speakingRubric, [
    { key: 'fluencyCoherence', name: 'Fluency and Coherence', weight: '25%', focusId: 'Kelancaran berbicara tanpa jeda panjang & keruntutan ide.', bandDescriptors: {} },
    { key: 'lexicalResource', name: 'Lexical Resource', weight: '25%', focusId: 'Variasi kosakata, kolokasi, dan kemampuan parafrase.', bandDescriptors: {} },
    { key: 'grammaticalRange', name: 'Grammatical Range and Accuracy', weight: '25%', focusId: 'Keragaman struktur kalimat & akurasi tenses.', bandDescriptors: {} },
    { key: 'pronunciation', name: 'Pronunciation', weight: '25%', focusId: 'Kejelasan pelafalan, tekanan kata, dan intonasi.', bandDescriptors: {} }
  ]);

  const placement = normalizeQuestionList(safeRaw.placement, 'pl');

  const mockPackages = ensureArray(safeRaw.mockPackages)
    .filter(pkg => pkg && typeof pkg === 'object')
    .map((pkg, mIdx) => {
      const sec = pkg.sections && typeof pkg.sections === 'object' ? pkg.sections : {};
      return {
        ...pkg,
        id: ensureString(pkg.id, `mock-${mIdx}`),
        title: ensureString(pkg.title, `Mock Test ${mIdx + 1}`),
        track: ensureString(pkg.track, 'Academic'),
        description: ensureString(pkg.description, 'Simulasi ujian IELTS terintegrasi 4 keterampilan (Listening, Reading, Writing, Speaking).'),
        durationMinutes: ensureNumber(pkg.durationMinutes, 165),
        totalQuestions: ensureNumber(pkg.totalQuestions, 40),
        sections: {
          listeningSetIds: ensureArray(sec.listeningSetIds).map(id => ensureString(id)).filter(Boolean),
          readingPassageIds: ensureArray(sec.readingPassageIds).map(id => ensureString(id)).filter(Boolean),
          writingTaskIds: ensureArray(sec.writingTaskIds).map(id => ensureString(id)).filter(Boolean),
          speakingQuestionIds: ensureArray(sec.speakingQuestionIds).map(id => ensureString(id)).filter(Boolean),
          speakingCueCardId: ensureString(sec.speakingCueCardId)
        }
      };
    });

  const achievements = ensureArray(safeRaw.achievements)
    .filter(a => a && typeof a === 'object')
    .map((a, idx) => ({
      id: ensureString(a.id, `ach-${idx}`),
      title: ensureString(a.title, `Achievement ${idx + 1}`),
      description: ensureString(a.description),
      xpReward: ensureNumber(a.xpReward, 10),
      condition: ensureString(a.condition, 'always')
    }));

  return {
    curriculum,
    lessons,
    vocabulary,
    grammar,
    listening,
    reading,
    writing,
    writingRubric,
    speaking,
    cueCards,
    speakingRubric,
    placement,
    mockPackages,
    achievements
  };
}
