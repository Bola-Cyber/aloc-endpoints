# JAMB question import pipeline

## Merge local question files

Run from tools/jamb-pipeline after installing dependencies.

    npm run merge -- --input data/biology.json --input data/more-biology.json --output output/master.json
    npm start -- --file output/master.json --output output/review-preview.json

For Kaggle files without a subject column, supply the subject explicitly.

    npm run merge -- --input data/biology.json --input data/biology-2.json --subject Biology --output output/master.json

The normalizer accepts common column names such as Question, Option A, Answer and ExamYear. Answers can be A–E or an exact, unique option text. Unsupported formats are reported for manual conversion. Extract the JSON files from the Kaggle download first. Check the dataset licence and source provenance before using it.

The merge reads local files only. It removes exact duplicates after whitespace normalization, using subject, question, option labels and image URL. It preserves case in maths. Reordered options and paraphrases are not automatically merged.

The accompanying master.json.report.json lists source locations, invalid rows and conflicting answers. Conflicts are excluded from the master for review. The command exits with a nonzero code when conflicts or invalid rows exist. Output files must not already exist.

Gemini receives one request per uncached unique question. Validated results are saved individually under output/checkpoints. Rerun the same command after an interruption to reuse them. Changing the question or model creates a new checkpoint. Use --checkpoint-dir to change its location. A persistent rate-limit error stops processing so you can resume later.

Gemini's answers require review. After confirming usage rights and creating the staging table, the following reuses checkpoints and inserts pending results.

    npm start -- --file output/master.json --write --confirm-rights

## ALOC fork demo

The repository's LoadDummyQuestions.php is a demonstration seeder. Its entries repeat across subjects and contain incomplete text. They are not a verified JAMB question bank.

To inspect its literal JAMB records without executing PHP, run from this folder.

    npm run convert -- --input ../../database/seeders/LoadDummyQuestions.php --output output/dummy-preview.json

The converter marks every record as dummy. Database writes for these records are blocked. For real imports, supply a separately verified and appropriately licensed JSON dataset.

Node.js 24+ and TypeScript. Fetch a public GitHub JSON file or read a local file, propose corrections and LaTeX explanations with Gemini, then optionally insert pending rows into a separate Supabase staging table.

## Setup

Run from this folder.

    npm install
    Copy-Item .env.example .env
    npm run check
    npm test

Fill in .env locally. GEMINI_API_KEY is required for processing. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed only for database writes. Use an available Gemini model in GEMINI_MODEL. The example defaults to gemini-2.5-flash. Keep the .env file out of Git and run this script on the server.

If creating the project from scratch, the package commands are

    npm init -y
    npm install @google/genai @supabase/supabase-js dotenv zod
    npm install -D typescript tsx @types/node

## Input

Use a JSON array or an object containing a questions array. Each row needs question, options, correctAnswer and subject. Options use uppercase A–E labels. Optional fields are id, year, topic and imageUrl. See sample.json for a synthetic example.

## Preview

    npm start -- --file sample.json --output output/preview.json
    npm start -- --repo owner/repository --path data/questions.json --ref main --limit 10

Replace owner/repository and the path with a real public repository and file you have permission to use. GitHub files are limited to 1 MB; local files to 50 MB. A ref can be a commit SHA for reproducible imports. Use --limit 20 for a small trial. Gemini requests are spaced by GEMINI_REQUEST_INTERVAL_MS, with retries for transient service errors. Set the interval to fit your actual project quota. Daily quotas can still be exhausted.

The preview contains results and row errors. Gemini proposes changes and can be wrong. Questions with images need human review because the script does not send the image to Gemini. Review the original and proposed answer, wording and math before publication.

## Database

Review schema.sql and run it in the Supabase SQL editor when ready to create the separate staging table. This script does not alter the existing question bank or publish to students. Confirm the repository's content licence permits your intended storage and display. A public GitHub repository alone does not grant those rights.

    npm start -- --repo owner/repository --path data/questions.json --limit 10 --write --confirm-rights

The confirmation flag records your decision to proceed after checking usage rights. Rows are inserted in batches of 50. Existing source keys are skipped, so rerunning does not overwrite reviews. A failed batch stops the run; rerun after resolving the problem. The local preview is written before database batches. For revised source content with the same ID, review the new preview manually because existing rows are skipped.

## References

- https://docs.github.com/en/rest/repos/contents
- https://ai.google.dev/gemini-api/docs/structured-output
- https://supabase.com/docs/reference/javascript/upsert
