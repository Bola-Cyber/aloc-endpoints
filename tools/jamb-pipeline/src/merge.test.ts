import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeQuestions } from './merge.js';

const q = { question: 'What is 2 + 2?', options: { A: '3', B: '4' },
  correctAnswer: 'B', subject: 'Mathematics', year: 2020 };
test('merges duplicates and records their origins', () => {
  const result = mergeQuestions([
    { name: 'a.json', data: [q] },
    { name: 'b.json', data: { questions: [{ ...q, question: 'What is  2 + 2?' }] } },
  ]);
  assert.equal(result.questions.length, 1);
  assert.equal(result.report.duplicates, 1);
  assert.equal(result.report.provenance[0].sources.length, 2);
});
test('excludes conflicting answers and reports invalid rows', () => {
  const result = mergeQuestions([{ name: 'a.json', data: [q, { ...q, correctAnswer: 'A' }, {}] }]);
  assert.equal(result.questions.length, 0);
  assert.equal(result.report.conflicts.length, 1);
  assert.equal(result.report.errors.length, 1);
});
