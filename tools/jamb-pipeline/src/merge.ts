import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { rawQuestion } from './pipeline.js';
import { normalizeQuestion } from './kaggle.js';

type Question = ReturnType<typeof rawQuestion.parse>;
type Entry = { question: Question; sources: string[]; conflict: boolean; dummy: boolean };
const normalize = (value: string) => value.normalize('NFC').trim().replace(/\s+/g, ' ');

export function mergeQuestions(inputs: Array<{ name: string; data: unknown }>, defaultSubject?: string) {
  const groups = new Map<string, Entry>();
  const errors: Array<{ source: string; row: number; reason: string }> = [];
  let duplicates = 0;
  for (const input of inputs) {
    const rows = Array.isArray(input.data) ? input.data :
      input.data && typeof input.data === 'object' ? (input.data as { questions?: unknown }).questions : null;
    if (!Array.isArray(rows)) {
      errors.push({ source: input.name, row: 0, reason: 'Expected an array or questions array' });
      continue;
    }
    for (const [index, row] of rows.entries()) {
      let q: Question;
      try { q = normalizeQuestion(row, defaultSubject); }
      catch {
        errors.push({ source: input.name, row: index + 1, reason: 'Invalid question format' });
        continue;
      }
      // Preserve case in question and options because it can change mathematical meaning.
      const identity = JSON.stringify([
        normalize(q.subject).toLowerCase(), normalize(q.question),
        Object.entries(q.options).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, normalize(v)]),
        q.imageUrl ?? null,
      ]);
      const key = createHash('sha256').update(identity).digest('hex');
      const location = input.name + ':row ' + (index + 1);
      const existing = groups.get(key);
      if (existing) {
        duplicates++;
        existing.sources.push(location);
        existing.conflict ||= existing.question.correctAnswer !== q.correctAnswer;
        existing.dummy ||= q.sourceKind === 'dummy';
      } else {
        groups.set(key, { question: { ...q, id: key }, sources: [location],
          conflict: false, dummy: q.sourceKind === 'dummy' });
      }
    }
  }
  const questions: Question[] = [];
  const conflicts: Array<{ question: Question; sources: string[] }> = [];
  const provenance: Array<{ id: string; sources: string[] }> = [];
  for (const [id, entry] of groups) {
    const question = { ...entry.question, ...(entry.dummy ? { sourceKind: 'dummy' as const } : {}) };
    provenance.push({ id, sources: entry.sources });
    if (entry.conflict) conflicts.push({ question, sources: entry.sources });
    else questions.push(question);
  }
  return { questions, report: { duplicates, conflicts, errors, provenance } };
}

async function main() {
  const { values } = parseArgs({ options: {
    input: { type: 'string', multiple: true }, output: { type: 'string' }, subject: { type: 'string' },
  } });
  if (!values.input?.length || !values.output)
    throw new Error('Provide one or more --input files and --output master.json');
  const inputs = await Promise.all(values.input.map(async name => ({
    name, data: JSON.parse(await readFile(name, 'utf8')) as unknown,
  })));
  const { questions, report } = mergeQuestions(inputs, values.subject);
  await mkdir(dirname(values.output), { recursive: true });
  await writeFile(values.output, JSON.stringify({ questions }, null, 2), { flag: 'wx' });
  await writeFile(values.output + '.report.json', JSON.stringify(report, null, 2), { flag: 'wx' });
  console.log('Merged ' + questions.length + ' questions; duplicates ' + report.duplicates +
    ', answer conflicts ' + report.conflicts.length + ', invalid rows ' + report.errors.length + '.');
  if (report.conflicts.length || report.errors.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(error => { console.error(error instanceof Error ? error.message : 'Merge failed'); process.exitCode = 1; });
