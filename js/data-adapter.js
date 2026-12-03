
export function normalizeAppData(raw) {
  const vocabulary = (raw.vocabulary || []).map((item, i) => ({
    ...item,
    id: item.id ?? `voc-${i}`,
    word: item.word ?? item.term ?? '',
    ipa: item.ipa ?? item.phonetic ?? '',
    category: item.category ?? item.topic ?? 'General',
    meaningId: item.meaningId ?? item.meaning_id ?? item.translation ?? item.meaning ?? '-',
    definitionEn: item.definitionEn ?? item.definition_en ?? item.definition ?? '-',
    example: item.example ?? item.exampleSentence ?? ''
  }));

  const grammar = (raw.grammar || []).map((topic, tIdx) => ({
    ...topic,
    id: topic.id ?? `gram-${tIdx}`,
    title: topic.title ?? topic.name ?? `Topik Grammar ${tIdx + 1}`,
    level: topic.level ?? '',
    explanation: topic.explanation ?? topic.summary ?? '',
    questions: (topic.questions || topic.exercises || []).map((q, qIdx) => ({
      ...q,
      id: q.id ?? `gq-${tIdx}-${qIdx}`,
      question: q.question ?? q.prompt ?? '',
      options: q.options ?? q.choices ?? [],
      answer: q.answer ?? q.correctAnswer ?? '',
      explanation: q.explanation ?? ''
    }))
  }));

  const listening = (raw.listening || []).map((set, sIdx) => ({
    ...set,
    id: set.id ?? `lis-${sIdx}`,
    title: set.title ?? `Listening Set ${sIdx + 1}`,
    audioSrc: set.audioSrc ?? set.audio ?? '',
    transcript: set.transcript ?? set.script ?? '',
    questions: (set.questions || []).map((q, qIdx) => ({
      ...q,
      id: q.id ?? `lq-${sIdx}-${qIdx}`,
      question: q.question ?? q.prompt ?? '',
      options: q.options ?? [],
      answer: q.answer ?? '',
      explanation: q.explanation ?? ''
    }))
  }));

  const reading = (raw.reading || []).map((passage, pIdx) => ({
    ...passage,
    id: passage.id ?? `read-${pIdx}`,
    title: passage.title ?? `Passage ${pIdx + 1}`,
    text: passage.text ?? passage.passage ?? '',
    questions: (passage.questions || []).map((q, qIdx) => ({
      ...q,
      id: q.id ?? `rq-${pIdx}-${qIdx}`,
      question: q.question ?? q.prompt ?? '',
      options: q.options ?? [],
      answer: q.answer ?? '',
      explanation: q.explanation ?? ''
    }))
  }));

  const writing = (raw.writing || []).map((task, wIdx) => ({
    ...task,
    id: task.id ?? `wrt-${wIdx}`,
    title: task.title ?? `Writing Task ${wIdx + 1}`,
    prompt: task.prompt ?? task.description ?? '',
    minWords: task.minWords ?? (task.taskType === 'Task 2' ? 250 : 150),
    sampleAnswer: task.sampleAnswer ?? ''
  }));

  const speaking = (raw.speaking || []).map((q, kIdx) => ({
    ...q,
    id: q.id ?? `spk-${kIdx}`,
    question: q.question ?? q.prompt ?? ''
  }));

  const cueCards = (raw.cueCards || []).map((c, cIdx) => ({
    ...c,
    id: c.id ?? `cue-${cIdx}`,
    topic: c.topic ?? c.title ?? `Cue Card ${cIdx + 1}`,
    bullets: c.bullets ?? []
  }));

  const placement = (raw.placement || []).map((q, i) => ({
    ...q,
    id: q.id ?? `pl-${i}`,
    question: q.question ?? q.prompt ?? '',
    options: q.options ?? [],
    answer: q.answer ?? ''
  }));

  const mockPackages = (raw.mockPackages || []).map((pkg, mIdx) => ({
    ...pkg,
    id: pkg.id ?? `mock-${mIdx}`,
    title: pkg.title ?? `Mock Test ${mIdx + 1}`,
    track: pkg.track ?? 'Academic',
    durationMinutes: pkg.durationMinutes ?? 60,
    totalQuestions: pkg.totalQuestions ?? 40
  }));

  return {
    ...raw,
    vocabulary,
    grammar,
    listening,
    reading,
    writing,
    speaking,
    cueCards,
    placement,
    mockPackages
  };
}
