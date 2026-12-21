#!/usr/bin/env node
// Original papers (ADR-017): register the owner's whole example papers, fill their gaps, publish and withdraw them.
//   npm run bank:papers -- apply [--definitions data/original-papers.json] [--inbox question-inbox] [--confirm "PAPERS n SLOTS m"]
//       Dry run against the Bank of TRACK_B_DATA_DIRECTORY (default .local/track-b): papers to add, slot rows to append,
//       unchanged slots and the gaps of every section. With --confirm it backs up the Bank (<data directory>-backups) and
//       appends the rows. Re-running writes only what changed; a substitute filled into a gap the source still lacks stays.
//   npm run bank:papers -- status [--paper CODE]
//       Each section: gaps, substitutes, filled slots no longer servable and the current publication. Reads only.
//   npm run bank:papers -- fill --paper CODE --section MATH --ordinal 40 --version <question version id> [--confirm "FILL CODE MATH 40"]
//   npm run bank:papers -- publish --paper CODE --section MATH [--confirm "PUBLISH CODE MATH"]
//   npm run bank:papers -- withdraw --paper CODE --section MATH --reason "..." [--confirm "WITHDRAW CODE MATH"]
//       Without --confirm each shows the section and the phrase to type; with it, backs up the Bank and runs the action.
//       --actor NAME records who acted (the admin page passes the signed-in owner); the default is bank:papers.
//       Publishing makes the section visible to students where pre-made papers are served: it needs the owner's approval.
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { backupLocalDatabase } from '../src/local/database-backup.mjs';
import { paperActionConfirmation, paperConfirmation, parsePaperAction, parsePaperDefinitions, planPaperWrites, readInboxIndex,
  readPaperStatus, runPaperAction, writePapers } from '../src/local/original-papers.mjs';
import { startPersistentPostgres } from '../src/local/postgres.mjs';
import { isMainModule } from '../src/local/is-main-module.mjs';
import { migrate } from '../src/modules/database/migrate.mjs';
import { withTransaction } from '../src/modules/database/pool.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exists = (file) => access(file).then(() => true, () => false);
const defaultDirectory = () => process.env.TRACK_B_DATA_DIRECTORY ?? path.join(ROOT, '.local', 'track-b');

async function refuseSharedBank(dataDirectory) {
  const retained = path.resolve(dataDirectory) === path.join(ROOT, '.local', 'track-b');
  if (retained && await exists(path.join(ROOT, '.local', 'bank-sync-enabled'))) {
    throw new Error('Shared-Bank mode: the VPS Bank is authoritative. Change the papers there, or set TRACK_B_DATA_DIRECTORY to a copy.');
  }
}

function logStatus(rows, log) {
  if (!rows.length) { log('No papers are registered.'); return; }
  for (const row of rows) {
    const parts = [`${row.questionCount - row.gaps.length}/${row.questionCount} filled`];
    if (row.gaps.length) parts.push(`gaps ${row.gaps.join(', ')}`);
    if (row.substitutes) parts.push(`${row.substitutes} substitutes`);
    if (row.unusable.length) parts.push(`not servable ${row.unusable.join(', ')}`);
    parts.push(row.offeringId ? `published ${row.publishedAt} (${row.offeringId})` : 'not published');
    log(`  ${row.code} ${row.section}: ${parts.join('; ')}`);
  }
}

export async function apply({ definitions = path.join(ROOT, 'data', 'original-papers.json'), inbox = path.join(ROOT, 'question-inbox'),
  confirm = null, dataDirectory = defaultDirectory(), recordedBy = 'bank:papers', log = console.log } = {}) {
  await refuseSharedBank(dataDirectory);
  const papers = parsePaperDefinitions(JSON.parse(await readFile(definitions, 'utf8')));
  const inboxIndex = await readInboxIndex(inbox);
  const database = await startPersistentPostgres(dataDirectory);
  try {
    await migrate(database.ownerPool);
    const plan = await withTransaction(database.ownerPool, (client) => planPaperWrites(client, papers, inboxIndex));
    const phrase = paperConfirmation(plan);
    log(`${plan.papers.length} papers or sections to add, ${plan.slots.length} slot rows to append, ${plan.unchanged} unchanged, ${plan.problems.length} problems.`);
    for (const problem of plan.problems.slice(0, 20)) log(`  problem: ${problem}`);
    for (const paper of plan.summary) {
      for (const [section, { filled, substitutes, gaps }] of Object.entries(paper.sections)) {
        log(`  ${paper.code} ${section}: ${filled} filled${substitutes ? ` (${substitutes} substitutes kept)` : ''}${gaps.length ? `, gaps ${gaps.join(', ')}` : ''}`);
      }
    }
    if (confirm === null) { log(`Dry run only. To apply, run again with --confirm "${phrase}".`); return { ...plan, phrase, applied: 0 }; }
    if (confirm !== phrase) throw new Error(`Type exactly "${phrase}" to confirm.`);
    if (plan.papers.length === 0 && plan.slots.length === 0) return { ...plan, phrase, applied: 0 };
    await backupLocalDatabase({ connectionConfig: database.connectionConfig, directory: `${path.resolve(dataDirectory)}-backups` });
    const applied = await withTransaction(database.ownerPool, (client) => writePapers(client, plan, recordedBy));
    log(`Registered ${plan.papers.length} papers or sections and appended ${applied} slot rows.`);
    return { ...plan, phrase, applied };
  } finally { await database.stop(); }
}

/** Read-only: the state of every paper section. */
export async function status({ paper = null, dataDirectory = defaultDirectory(), log = console.log } = {}) {
  const database = await startPersistentPostgres(dataDirectory);
  try {
    const rows = await withTransaction(database.ownerPool, (client) => readPaperStatus(client, paper));
    logStatus(rows, log);
    return rows;
  } finally { await database.stop(); }
}

/** Fill a gap, publish a section or withdraw its publication; a dry run unless the exact phrase is confirmed. */
export async function act({ kind, paper, section, ordinal = null, version = null, reason = null, confirm = null,
  dataDirectory = defaultDirectory(), actor = 'bank:papers', log = console.log } = {}) {
  const action = parsePaperAction({ kind, code: paper, section, ordinal, versionId: version, reason, actor });
  await refuseSharedBank(dataDirectory);
  const phrase = paperActionConfirmation(action);
  const database = await startPersistentPostgres(dataDirectory);
  try {
    await migrate(database.ownerPool);
    logStatus(await withTransaction(database.ownerPool, (client) => readPaperStatus(client, action.code)), log);
    if (confirm === null) { log(`Dry run only. To ${action.kind}, run again with --confirm "${phrase}".`); return { phrase, applied: false }; }
    if (confirm !== phrase) throw new Error(`Type exactly "${phrase}" to confirm.`);
    await backupLocalDatabase({ connectionConfig: database.connectionConfig, directory: `${path.resolve(dataDirectory)}-backups` });
    const result = await withTransaction(database.ownerPool, (client) => runPaperAction(client, action));
    log(`Done: ${phrase}.`);
    logStatus(await withTransaction(database.ownerPool, (client) => readPaperStatus(client, action.code)), log);
    return { phrase, applied: true, ...result };
  } finally { await database.stop(); }
}

if (isMainModule(import.meta.url)) {
  const [command, ...rest] = process.argv.slice(2);
  const names = { '--definitions': 'definitions', '--inbox': 'inbox', '--confirm': 'confirm', '--paper': 'paper', '--section': 'section',
    '--ordinal': 'ordinal', '--version': 'version', '--reason': 'reason', '--actor': 'actor' };
  const options = {};
  const usage = 'Usage: npm run bank:papers -- apply|status|fill|publish|withdraw [options]; see scripts/bank-papers.mjs\n';
  for (let index = 0; index < rest.length; index += 2) {
    const name = names[rest[index]];
    if (!name || rest[index + 1] === undefined) { process.stderr.write(usage); process.exit(2); }
    options[name] = rest[index + 1];
  }
  const run = command === 'apply' ? apply(options) : command === 'status' ? status(options)
    : ['fill', 'publish', 'withdraw'].includes(command) ? act({ ...options, kind: command }) : null;
  if (!run) { process.stderr.write(usage); process.exit(2); }
  run.catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
}
