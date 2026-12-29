import { createHash } from 'node:crypto';
import { z } from 'zod';

export const letter = z.enum(['A', 'B', 'C', 'D', 'E']);
const optionMap = z.partialRecord(letter, z.string().trim().min(1));
export const rawQuestion = z.object({
  id: z.union([z.string(), z.number()]).optional(),
  question: z.string().trim().min(1),
  options: optionMap,
  correctAnswer: letter,
  subject: z.string().trim().min(1),
  year: z.number().int().min(1900).max(2100).optional(),
  topic: z.string().optional(),
  imageUrl: z.string().url().nullable().optional(),
  sourceKind: z.enum(['dummy', 'historical']).optional(),
}).refine(q => Object.keys(q.options).length >= 2 && !!q.options[q.correctAnswer],
  'Options must include the supplied answer');

export const resultSchema = z.object({
  question: z.string().trim().min(1),
  options: optionMap,
  correctAnswer: letter,
  agreesWithSource: z.boolean(),
  explanationSteps: z.array(z.string().trim().min(1)).min(1).max(12),
  reviewNotes: z.string(),
}).strict();

// A portable JSON Schema for Gemini structured output. Local validation remains authoritative.
export const responseSchema = {
  type: 'object',
  properties: {
    question: { type: 'string' },
    options: {
      type: 'object',
      properties: Object.fromEntries(['A','B','C','D','E'].map(k => [k, { type: 'string' }])),
      additionalProperties: false,
    },
    correctAnswer: { type: 'string', enum: ['A','B','C','D','E'] },
    agreesWithSource: { type: 'boolean' },
    explanationSteps: { type: 'array', items: { type: 'string' } },
    reviewNotes: { type: 'string' },
  },
  required: ['question','options','correctAnswer','agreesWithSource','explanationSteps','reviewNotes'],
  additionalProperties: false,
};

export function validateResult(raw: z.infer<typeof rawQuestion>, value: unknown) {
  const result = resultSchema.parse(value);
  const before = Object.keys(raw.options).sort().join(',');
  const after = Object.keys(result.options).sort().join(',');
  if (before !== after || !result.options[result.correctAnswer])
    throw new Error('Model changed option labels or returned an absent answer');
  if (result.agreesWithSource !== (result.correctAnswer === raw.correctAnswer))
    throw new Error('Inconsistent answer agreement');
  return result;
}

export function sourceKey(repository: string, path: string, raw: z.infer<typeof rawQuestion>) {
  const identity = raw.id !== undefined ? ['id', String(raw.id)] :
    ['content', raw.subject, raw.year ?? null, raw.question, raw.options];
  return createHash('sha256').update(JSON.stringify([repository, path, identity])).digest('hex');
}
