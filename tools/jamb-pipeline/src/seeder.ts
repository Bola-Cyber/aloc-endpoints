import { rawQuestion } from './pipeline.js';

// Reads the literal insert format in the legacy LoadDummyQuestions seeder.
// It never executes PHP.
export function parseDummySeeder(text: string) {
  const records: Array<ReturnType<typeof rawQuestion.parse>> = [];
  const warnings: string[] = [];
  const inserts = /DB::table\('([a-z_]+)'\)->insert\(\[([\s\S]*?)\]\);/g;
  let match: RegExpExecArray | null;
  while ((match = inserts.exec(text)) !== null) {
    const fields: Record<string, string> = {};
    const literals = /'(\w+)'\s*=>\s*'((?:\\.|[^'\\])*)'/g;
    let field: RegExpExecArray | null;
    while ((field = literals.exec(match[2])) !== null)
      fields[field[1]] = field[2].replace(/\\(['\\])/g, '$1');
    if (fields.examtype?.toUpperCase() !== 'JAMB') continue;
    const parsed = rawQuestion.safeParse({
      question: fields.question,
      options: { A: fields.optionA, B: fields.optionB, C: fields.optionC, D: fields.optionD },
      correctAnswer: fields.answer?.toUpperCase(),
      subject: match[1].charAt(0).toUpperCase() + match[1].slice(1),
      year: Number(fields.examyear),
      sourceKind: 'dummy',
    });
    if (parsed.success) records.push(parsed.data);
    else warnings.push('Could not parse insert for ' + match[1] + ' at offset ' + match.index);
  }
  return { records, warnings };
}
