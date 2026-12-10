#!/usr/bin/env node
// Resumable Vietnamese explanation backfill CLI (CONTENT-105, Phase 8 Track 8A).
//   npm run bank:backfill-explanations -- --status [--section MATH|READING|SCIENCE] [--pool-only]
//   npm run bank:backfill-explanations -- --generate [--limit 10] [--batch-size 5] [--writer agy] [--reviewer claude] [--state .local/explanation-backfill/state.json]
//   npm run bank:backfill-explanations -- --apply [--state .local/explanation-backfill/state.json] [--confirm "EXPLAIN <N> QUESTIONS"]
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  applyExplanationBackfill,
  generateExplanationDrafts,
  listMissingExplanations,
  loadBackfillState,
} from '../src/local/explanation-backfill.mjs';
import { startPersistentPostgres } from '../src/local/postgres.mjs';
import { withTransaction } from '../src/modules/database/pool.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_DATA = process.env.TRACK_B_DATA_DIRECTORY ?? path.join(ROOT, '.local', 'track-b');
const DEFAULT_STATE = path.join(ROOT, '.local', 'explanation-backfill', 'state.json');

const USAGE = [
  'Usage:',
  '  npm run bank:backfill-explanations -- --status [--data <dir>] [--section MATH|READING|SCIENCE] [--pool-only] [--state <file>]',
  '  npm run bank:backfill-explanations -- --generate [--data <dir>] [--limit 10] [--batch-size 5] [--writer agy|claude|openrouter-free] [--writer-model <id>] [--reviewer claude|agy|openrouter-free] [--reviewer-model <id>] [--section ...] [--pool-only] [--state <file>]',
  '  npm run bank:backfill-explanations -- --apply [--data <dir>] [--state <file>] [--confirm "EXPLAIN <N> QUESTIONS"]',
].join('\n') + '\n';

function parseArgs(argv) {
  const options = {
    mode: null,
    dataDirectory: DEFAULT_DATA,
    stateFile: DEFAULT_STATE,
    section: null,
    poolOnly: false,
    limit: 10,
    batchSize: 5,
    writerProvider: 'agy',
    writerModel: 'gemini-4-hydrogen-medium',
    reviewerProvider: 'claude',
    reviewerModel: 'sonnet',
    confirm: undefined,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--status') options.mode = 'status';
    else if (arg === '--generate') options.mode = 'generate';
    else if (arg === '--apply') options.mode = 'apply';
    else if (arg === '--pool-only') options.poolOnly = true;
    else if (arg === '--data' && next) { options.dataDirectory = path.resolve(next); i += 1; }
    else if (arg === '--state' && next) { options.stateFile = path.resolve(next); i += 1; }
    else if (arg === '--section' && next) { options.section = next.toUpperCase(); i += 1; }
    else if (arg === '--limit' && next) { options.limit = Number(next); i += 1; }
    else if (arg === '--batch-size' && next) { options.batchSize = Number(next); i += 1; }
    else if (arg === '--writer' && next) { options.writerProvider = next; i += 1; }
    else if (arg === '--writer-model' && next) { options.writerModel = next; i += 1; }
    else if (arg === '--reviewer' && next) { options.reviewerProvider = next; i += 1; }
    else if (arg === '--reviewer-model' && next) { options.reviewerModel = next; i += 1; }
    else if (arg === '--confirm' && next) { options.confirm = next; i += 1; }
    else throw new TypeError(`Unknown or incomplete option: ${arg}`);
  }
  if (!options.mode) throw new TypeError('Choose one of --status, --generate, or --apply');
  return options;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.mode === 'status') {
      const db = await startPersistentPostgres(options.dataDirectory);
      try {
        const missing = await withTransaction(db.ownerPool, (client) => listMissingExplanations(client, {
          section: options.section,
          poolOnly: options.poolOnly,
        }));
        const state = await loadBackfillState(options.stateFile);
        const bySection = { MATH: 0, READING: 0, SCIENCE: 0 };
        let standalone = 0;
        let passage = 0;
        for (const row of missing) {
          bySection[row.section] = (bySection[row.section] ?? 0) + 1;
          if (row.stimulus_version_id) passage += 1;
          else standalone += 1;
        }
        const stateCounts = { READY_TO_APPLY: 0, APPLIED: 0, NEEDS_OWNER: 0 };
        for (const item of Object.values(state.items)) {
          if (Object.hasOwn(stateCounts, item.status)) stateCounts[item.status] += 1;
        }
        process.stdout.write(JSON.stringify({
          missingTotal: missing.length,
          standalone,
          passage,
          bySection,
          stateFile: options.stateFile,
          stateCounts,
        }, null, 2) + '\n');
      } finally {
        await db.stop();
      }
    } else if (options.mode === 'generate') {
      const summary = await generateExplanationDrafts({
        dataDirectory: options.dataDirectory,
        stateFile: options.stateFile,
        section: options.section,
        poolOnly: options.poolOnly,
        limit: options.limit,
        batchSize: options.batchSize,
        writer: { provider: options.writerProvider, model: options.writerModel },
        reviewer: { provider: options.reviewerProvider, model: options.reviewerModel },
      });
      process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
    } else if (options.mode === 'apply') {
      const result = await applyExplanationBackfill({
        dataDirectory: options.dataDirectory,
        stateFile: options.stateFile,
        confirm: options.confirm,
      });
      if (!result.ok) process.exitCode = 2;
    }
  } catch (error) {
    process.stderr.write(`${error.message}\n${USAGE}`);
    process.exitCode = 1;
  }
}
