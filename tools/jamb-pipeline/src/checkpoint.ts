import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { rawQuestion, validateResult } from './pipeline.js';

type Question = ReturnType<typeof rawQuestion.parse>;
// Increment when the review prompt or output contract changes.
const VERSION = 'review-v1';

export function checkpointKey(model: string, raw: Question) {
  return createHash('sha256').update(JSON.stringify([VERSION, model, raw])).digest('hex');
}

export async function readCheckpoint(directory: string, model: string, raw: Question) {
  const path = join(directory, checkpointKey(model, raw) + '.json');
  let text: string;
  try { text = await readFile(path, 'utf8'); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  try { return validateResult(raw, JSON.parse(text)); }
  catch { return null; }
}

export async function saveCheckpoint(directory: string, model: string, raw: Question, result: unknown) {
  const validated = validateResult(raw, result);
  await mkdir(directory, { recursive: true });
  const path = join(directory, checkpointKey(model, raw) + '.json');
  const temporary = path + '.' + randomUUID() + '.tmp';
  await writeFile(temporary, JSON.stringify(validated), { flag: 'wx' });
  await rename(temporary, path);
}
