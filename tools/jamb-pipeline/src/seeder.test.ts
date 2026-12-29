import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDummySeeder } from './seeder.js';

test('converts literal JAMB inserts and excludes other exams', () => {
  const line = "DB::table('biology')->insert(['question' => 'Demo', 'optionA' => 'One', 'optionB' => 'Two', 'optionC' => 'Three', 'optionD' => 'Four', 'answer' => 'b', 'examtype' => 'JAMB', 'examyear' => '2006']);";
  const result = parseDummySeeder(line + line.replace('JAMB', 'WAEC'));
  assert.equal(result.records.length, 1);
  assert.equal(result.records[0].sourceKind, 'dummy');
  assert.equal(result.records[0].correctAnswer, 'B');
});
