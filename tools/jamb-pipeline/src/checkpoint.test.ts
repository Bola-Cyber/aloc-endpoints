import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rawQuestion } from './pipeline.js';
import { readCheckpoint, saveCheckpoint } from './checkpoint.js';
import { normalizeQuestion } from './kaggle.js';

test('reuses validated checkpoints for the same model and question', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'jamb-checkpoint-'));
  const raw = rawQuestion.parse({ question: 'What is 2 + 2?', options: { A: '3', B: '4' }, correctAnswer: 'B', subject: 'Math' });
  const result = { question: raw.question, options: raw.options, correctAnswer: 'B',
    agreesWithSource: true, explanationSteps: ['$2+2=4$'], reviewNotes: '' };
  try {
    assert.equal(await readCheckpoint(dir, 'model', raw), null);
    await saveCheckpoint(dir, 'model', raw, result);
    assert.equal((await readCheckpoint(dir, 'model', raw))?.correctAnswer, 'B');
    assert.equal(await readCheckpoint(dir, 'other-model', raw), null);
  } finally {
    for (const file of await readdir(dir)) await unlink(join(dir, file));
    await rmdir(dir);
  }
});
test('normalizes common Kaggle column names without guessing answers', () => {
  const row = normalizeQuestion({ Question: 'Demo', 'Option A': 'One', 'Option B': 'Two', Answer: 'Two', ExamYear: '2020' }, 'Biology');
  assert.equal(row.correctAnswer, 'B');
  assert.equal(row.year, 2020);
  assert.throws(() => normalizeQuestion({ Question: 'Demo', A: 'One', B: 'Two', Answer: 'unknown' }, 'Biology'));
});
