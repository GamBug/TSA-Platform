#!/usr/bin/env node
// Original papers (ADR-017): register the owner's whole example papers and their slots in a Bank.
//   npm run bank:papers -- apply [--definitions data/original-papers.json] [--inbox question-inbox]
//       Dry run against the Bank of TRACK_B_DATA_DIRECTORY (default .local/track-b): papers to add, slot rows to append,
//       unchanged slots and the gaps of every section.
//   npm run bank:papers -- apply ... --confirm "PAPERS n SLOTS m"
//       Backs up the Bank (<data directory>-backups), then appends the rows. Re-running writes only what changed.
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { backupLocalDatabase } from '../src/local/database-backup.mjs';
import { paperConfirmation, parsePaperDefinitions, planPaperWrites, readInboxIndex, writePapers } from '../src/local/original-papers.mjs';
import { startPersistentPostgres } from '../src/local/postgres.mjs';
import { isMainModule } from '../src/local/is-main-module.mjs';
import { migrate } from '../src/modules/database/migrate.mjs';
import { withTransaction } from '../src/modules/database/pool.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exists = (file) => access(file).then(() => true, () => false);

export async function apply({ definitions = path.join(ROOT, 'data', 'original-papers.json'), inbox = path.join(ROOT, 'question-inbox'),
  confirm = null, dataDirectory = process.env.TRACK_B_DATA_DIRECTORY ?? path.join(ROOT, '.local', 'track-b'),
  recordedBy = 'bank:papers', log = console.log } = {}) {
  const retained = path.resolve(dataDirectory) === path.join(ROOT, '.local', 'track-b');
  if (retained && await exists(path.join(ROOT, '.local', 'bank-sync-enabled'))) {
    throw new Error('Shared-Bank mode: the VPS Bank is authoritative. Register the papers there, or set TRACK_B_DATA_DIRECTORY to a copy.');
  }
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
      for (const [section, { filled, gaps }] of Object.entries(paper.sections)) {
        log(`  ${paper.code} ${section}: ${filled} filled${gaps.length ? `, gaps ${gaps.join(', ')}` : ''}`);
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

if (isMainModule(import.meta.url)) {
  const [command, ...rest] = process.argv.slice(2);
  const names = { '--definitions': 'definitions', '--inbox': 'inbox', '--confirm': 'confirm' };
  const options = {};
  const usage = 'Usage: npm run bank:papers -- apply [--definitions f] [--inbox dir] [--confirm "PAPERS n SLOTS m"]\n';
  for (let index = 0; index < rest.length; index += 2) {
    const name = names[rest[index]];
    if (!name || rest[index + 1] === undefined) { process.stderr.write(usage); process.exit(2); }
    options[name] = rest[index + 1];
  }
  if (command !== 'apply') { process.stderr.write(usage); process.exit(2); }
  apply(options).catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
}
