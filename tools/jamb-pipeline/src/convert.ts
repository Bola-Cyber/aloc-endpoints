import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { parseDummySeeder } from './seeder.js';

const { values } = parseArgs({ options: { input: { type: 'string' }, output: { type: 'string' } } });
if (!values.input || !values.output) throw new Error('Provide --input and --output');
const { records, warnings } = parseDummySeeder(await readFile(values.input, 'utf8'));
if (!records.length) throw new Error('No supported JAMB dummy inserts found');
await mkdir(dirname(values.output), { recursive: true });
await writeFile(values.output, JSON.stringify({ questions: records, warnings }, null, 2));
console.log('Converted ' + records.length + ' dummy records; warnings ' + warnings.length + '.');
