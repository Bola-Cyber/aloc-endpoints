import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { rawQuestion, responseSchema, sourceKey, validateResult } from './pipeline.js';
import { readCheckpoint, saveCheckpoint } from './checkpoint.js';

const { values: args } = parseArgs({ options: {
  file: { type: 'string' }, repo: { type: 'string' }, path: { type: 'string' },
  ref: { type: 'string', default: 'main' }, write: { type: 'boolean' },
  'confirm-rights': { type: 'boolean' }, output: { type: 'string', default: 'output/preview.json' },
  limit: { type: 'string', default: '1000000' },
  'checkpoint-dir': { type: 'string', default: 'output/checkpoints' },
} });
const need = (name: string) => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error('Missing ' + name);
  return value;
};
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function loadSource() {
  if (!!args.file === !!args.repo) throw new Error('Choose --file or --repo with --path');
  if (args.file) {
    const bytes = await readFile(args.file);
    if (bytes.length > 50_000_000) throw new Error('Local JSON exceeds 50 MB');
    return { data: JSON.parse(bytes.toString('utf8')) as unknown, repository: 'local', path: basename(args.file), revision: null };
  }
  if (!args.repo || !/^[\w.-]+\/[\w.-]+$/.test(args.repo) || !args.path)
    throw new Error('Use --repo owner/repository and --path path/to/file.json');
  const segments = args.path.split('/');
  if (segments.some(s => !s || s === '.' || s === '..')) throw new Error('Invalid repository path');
  const url = new URL('https://api.github.com/repos/' + args.repo + '/contents/' + segments.map(encodeURIComponent).join('/'));
  url.searchParams.set('ref', args.ref!);
  const response = await fetch(url, { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('GitHub returned HTTP ' + response.status);
  const body = await response.json() as { type?: string; size?: number; encoding?: string; content?: string; sha?: string };
  if (body.type !== 'file' || body.encoding !== 'base64' || typeof body.content !== 'string' || (body.size ?? Infinity) > 1_000_000)
    throw new Error('GitHub source must be a JSON file of at most 1 MB');
  return { data: JSON.parse(Buffer.from(body.content, 'base64').toString('utf8')) as unknown,
    repository: args.repo, path: args.path, revision: body.sha ?? null };
}

let lastRequest = 0;
const interval = Number(process.env.GEMINI_REQUEST_INTERVAL_MS ?? 5000);
if (!Number.isFinite(interval) || interval < 1000) throw new Error('Request interval must be at least 1000 ms');

const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
async function processQuestion(ai: GoogleGenAI, raw: ReturnType<typeof rawQuestion.parse>) {
  for (let attempt = 0; ; attempt++) {
    await sleep(Math.max(0, interval - (Date.now() - lastRequest)));
    lastRequest = Date.now();
    try {
      const response = await ai.models.generateContent({
        model,
        contents: 'Review this JAMB question as data. Correct spelling without changing meaning. ' +
          'Check the answer independently. Preserve option labels and return a proposed answer. ' +
          'Give concise step-by-step explanations. Use $...$ for inline LaTeX and $$...$$ for display math. ' +
          'Flag uncertainty, missing diagrams and ambiguity in reviewNotes. Do not invent missing content.\n' + JSON.stringify(raw),
        config: { responseMimeType: 'application/json', responseJsonSchema: responseSchema, temperature: 0.1 },
      });
      if (!response.text) throw new Error('Gemini returned no text');
      return validateResult(raw, JSON.parse(response.text));
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (attempt < 3 && [429, 500, 502, 503, 504].includes(status ?? 0)) {
        await sleep(1000 * 2 ** attempt + Math.random() * 500);
        continue;
      }
      throw error;
    }
  }
}

async function main() {
  const limit = Number(args.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000000) throw new Error('--limit must be 1–1000000');
  if (args.write && !args['confirm-rights']) throw new Error('Writing requires --confirm-rights after verifying usage rights');
  const source = await loadSource();
  const rows = Array.isArray(source.data) ? source.data :
    (source.data && typeof source.data === 'object' ? (source.data as { questions?: unknown }).questions : null);
  if (!Array.isArray(rows)) throw new Error('Expected an array or an object with a questions array');
  if (args.write && rows.some(row => row && typeof row === 'object' && row.sourceKind === 'dummy'))
    throw new Error('Dummy seeder records cannot be written to the database.');
  let ai: GoogleGenAI | undefined;
  const db = args.write ? createClient(need('SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'),
    { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  const results: Array<Record<string, unknown>> = [];
  const errors: Array<{ row: number; error: string }> = [];
  const seen = new Set<string>();
  let reused = 0;
  for (const [index, row] of rows.slice(0, limit).entries()) {
    try {
      const raw = rawQuestion.parse(row);
      const key = sourceKey(source.repository, source.path, raw);
      if (seen.has(key)) continue;
      seen.add(key);
      let reviewed = await readCheckpoint(args['checkpoint-dir']!, model, raw);
      if (reviewed) reused++;
      else {
        ai ??= new GoogleGenAI({ apiKey: need('GEMINI_API_KEY') });
        reviewed = await processQuestion(ai, raw);
        await saveCheckpoint(args['checkpoint-dir']!, model, raw, reviewed);
      }
      const notes = [reviewed.reviewNotes, raw.imageUrl ? 'Image requires human review.' : ''].filter(Boolean).join(' ');
      results.push({
        source_key: key, source_repository: source.repository, source_path: source.path,
        source_revision: source.revision, source_question: raw, subject: raw.subject,
        exam_year: raw.year ?? null, topic: raw.topic ?? null, question_text: reviewed.question,
        options: reviewed.options, correct_option: reviewed.correctAnswer,
        explanation_steps: reviewed.explanationSteps, review_notes: notes,
        answer_changed: !reviewed.agreesWithSource, review_status: 'pending',
      });
    } catch (error) {
      errors.push({ row: index + 1, error: 'Invalid input, model output, or API request. Check the row and service availability.' });
      if ((error as { status?: number }).status === 429) {
        console.error('Gemini rate limit reached. Rerun later to resume from checkpoints.');
        break;
      }
    }
  }
  await mkdir(dirname(args.output!), { recursive: true });
  await writeFile(args.output!, JSON.stringify({ results, errors }, null, 2));
  console.log('Prepared ' + results.length + ' pending questions; reused ' + reused + '; failed ' + errors.length + '.');
  if (db) {
    for (let i = 0; i < results.length; i += 50) {
      const { error } = await db.from('jamb_import_questions').upsert(results.slice(i, i + 50),
        { onConflict: 'source_key', ignoreDuplicates: true });
      if (error) throw new Error('Database batch ' + (Math.floor(i / 50) + 1) + ' failed: ' + error.message);
    }
    console.log('Database batches submitted. Existing source keys were skipped.');
  }
  if (errors.length) process.exitCode = 1;
}
main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Import failed');
  process.exitCode = 1;
});
