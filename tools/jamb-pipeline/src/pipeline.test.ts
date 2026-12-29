import test from 'node:test';
import assert from 'node:assert/strict';
import { rawQuestion, sourceKey, validateResult } from './pipeline.js';

const raw = rawQuestion.parse({
  id: 'example-1', question: 'What is 2 + 2?', options: { A: '3', B: '4' },
  correctAnswer: 'B', subject: 'Mathematics', year: 2020,
});
const result = {
  question: raw.question, options: raw.options, correctAnswer: 'B',
  agreesWithSource: true, explanationSteps: ['Add the two numbers.', '$2+2=4$'], reviewNotes: '',
};
test('accepts valid source and structured result', () => {
  assert.equal(validateResult(raw, result).correctAnswer, 'B');
});
test('rejects missing answer, changed labels and inconsistent agreement', () => {
  assert.equal(rawQuestion.safeParse({ ...raw, correctAnswer: 'C' }).success, false);
  assert.throws(() => validateResult(raw, { ...result, options: { A: '3', C: '4' } }));
  assert.throws(() => validateResult(raw, { ...result, agreesWithSource: false }));
});
test('source identity is stable and scoped to repository and path', () => {
  assert.equal(sourceKey('owner/repo', 'a.json', raw), sourceKey('owner/repo', 'a.json', raw));
  assert.notEqual(sourceKey('owner/repo', 'a.json', raw), sourceKey('owner/repo', 'b.json', raw));
});
