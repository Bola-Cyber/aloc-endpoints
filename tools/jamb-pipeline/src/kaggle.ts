import { rawQuestion } from './pipeline.js';

// Common JSON exports use varying field casing and option column names.
// Unknown answer formats are rejected instead of guessed.
export function normalizeQuestion(value: unknown, defaultSubject?: string) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected an object');
  const row = value as Record<string, unknown>;
  const fields = Object.fromEntries(Object.entries(row).map(([k, v]) => [k.toLowerCase().replace(/[^a-z0-9]/g, ''), v]));
  const pick = (...keys: string[]) => keys.map(k => fields[k]).find(v => v !== undefined && v !== null && v !== '');
  const exam = pick('examtype', 'exam');
  if (typeof exam === 'string' && !['jamb', 'utme'].includes(exam.trim().toLowerCase()))
    throw new Error('Not a JAMB question');
  const nested = pick('options', 'choices');
  const optionFields = nested && typeof nested === 'object' && !Array.isArray(nested)
    ? Object.fromEntries(Object.entries(nested).map(([k, v]) => [k.toUpperCase().trim(), v])) : {};
  const options: Record<string, unknown> = {};
  for (const label of ['A', 'B', 'C', 'D', 'E']) {
    const option = optionFields[label] ?? pick('option' + label.toLowerCase(), label.toLowerCase());
    if (option !== undefined && option !== null && option !== '') options[label] = option;
  }
  const answer = pick('correctanswer', 'correctoption', 'answer');
  let correctAnswer = typeof answer === 'string' ? answer.trim().toUpperCase().replace(/[.)]$/, '') : '';
  if (!/^[A-E]$/.test(correctAnswer) && typeof answer === 'string') {
    const matching = Object.entries(options).filter(([, v]) => typeof v === 'string' && v.trim() === answer.trim());
    if (matching.length === 1) correctAnswer = matching[0][0];
  }
  const year = pick('year', 'examyear');
  return rawQuestion.parse({
    id: pick('id'), question: pick('question', 'questiontext', 'text'), options, correctAnswer,
    subject: pick('subject') ?? defaultSubject, year: year === undefined ? undefined : Number(year),
    topic: pick('topic'), imageUrl: pick('imageurl'), sourceKind: pick('sourcekind'),
  });
}
