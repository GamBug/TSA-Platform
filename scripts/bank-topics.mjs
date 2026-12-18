// Label served questions with the TSA handbook's subtopic codes (ADR-016).
//   npm run bank:topics -- propose [--snapshot <file>] [--out <labels.json>] [--section MATH] [--limit <calls>] [--model <agy model>]
//       Reads a Bank snapshot (default: the shared-Bank cache), takes the writer's valid code of a studio question, asks
//       agy for the rest in batches and saves a private labels file (resumable; nothing is written to a Bank).
//   npm run bank:topics -- apply --labels <labels.json> [--confirm "LABEL n"]
//       Writes the labels into the Bank of TRACK_B_DATA_DIRECTORY (default .local/track-b): a dry run unless confirmed,
//       with a backup first. In shared-Bank mode the VPS Bank is authoritative, so the retained PC Bank is refused.
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { extractJson } from './questions-inbox.mjs';
import { runAgentTask } from '../src/local/admin/ai-agents.mjs';
import { backupLocalDatabase } from '../src/local/database-backup.mjs';
import { loadKnowledgeMap } from '../src/local/knowledge-map.mjs';
import { startPersistentPostgres } from '../src/local/postgres.mjs';
import { LABELS_SCHEMA, labelBatches, labelConfirmation, labelPrompt, labelUnits, parseLabelReply, parseLabelsFile, planLabelWrites,
  topicCounts, unitItems, writeLabels } from '../src/local/topic-labels.mjs';
import { migrate } from '../src/modules/database/migrate.mjs';
import { withTransaction } from '../src/modules/database/pool.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_SNAPSHOT = path.join(ROOT, '.local', 'bank-sync', 'vps', 'snapshot.json');
const DEFAULT_LABELS = path.join(ROOT, '.local', 'topic-labels', 'labels.json');
const exists = (file) => access(file).then(() => true, () => false);

async function saveLabels(file, items) {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(file, JSON.stringify({ schemaVersion: LABELS_SCHEMA, updatedAt: new Date().toISOString(), items }, null, 1) + '\n', { mode: 0o600 });
}

export async function propose({ snapshot = DEFAULT_SNAPSHOT, out = DEFAULT_LABELS, section = null, limit = Infinity, model = null,
  agent = runAgentTask, log = console.log } = {}) {
  const map = loadKnowledgeMap();
  const document = JSON.parse(await readFile(snapshot, 'utf8'));
  const items = (await exists(out)) ? parseLabelsFile(map, JSON.parse(await readFile(out, 'utf8'))).map((item) => ({ ...item })) : [];
  const done = new Set(items.map((item) => item.versionId));
  const units = labelUnits(map, document.bank?.details ?? document.details ?? [])
    .filter((unit) => !unit.labelled && (!section || unit.section === section) && !unit.versionIds.every((id) => done.has(id)));
  const fromWriter = units.filter((unit) => unit.writer);
  for (const unit of fromWriter) items.push(...unitItems(unit, unit.writer, 'writer'));
  let pending = units.filter((unit) => !unit.writer);
  log(`${units.length} unlabelled units: ${fromWriter.length} take the writer's code, ${pending.length} go to agy.`);
  const labeller = `agy${model ? `:${model}` : ''}`;
  let calls = 0;
  for (let round = 0; round < 2 && pending.length && calls < limit; round += 1) {
    const missed = [];
    for (const batch of labelBatches(pending)) {
      if (calls >= limit) { missed.push(...batch.units); continue; }
      calls += 1;
      await mkdir(path.dirname(out), { recursive: true, mode: 0o700 });
      const directory = await mkdtemp(path.join(path.dirname(out), 'run-'));
      const answer = await agent({ provider: 'agy', model, prompt: labelPrompt(map, batch), directory, web: false })
        .finally(() => rm(directory, { recursive: true, force: true }));
      const parsed = answer.ok ? extractJson(answer.text) : { error: answer.error?.message ?? 'agy failed' };
      if (parsed.error) { log(`Call ${calls} (${batch.section}): ${parsed.error}`); missed.push(...batch.units); continue; }
      const { valid, problems } = parseLabelReply(map, batch, parsed.document);
      for (const unit of batch.units) {
        if (valid.has(unit.id)) items.push(...unitItems(unit, valid.get(unit.id), labeller));
        else missed.push(unit);
      }
      await saveLabels(out, items);
      log(`Call ${calls} (${batch.section}): ${valid.size}/${batch.units.length} labelled${problems.length ? `; ${problems.slice(0, 3).join('; ')}` : ''}`);
    }
    pending = missed;
  }
  await saveLabels(out, items);
  log(`Saved ${items.length} labels to ${path.relative(ROOT, out)}; ${pending.length} units remain unlabelled.`);
  return { items: items.length, remaining: pending.length, calls };
}

export async function apply({ labels = DEFAULT_LABELS, confirm = null, dataDirectory = process.env.TRACK_B_DATA_DIRECTORY ?? path.join(ROOT, '.local', 'track-b'),
  log = console.log } = {}) {
  const retained = path.resolve(dataDirectory) === path.join(ROOT, '.local', 'track-b');
  if (retained && await exists(path.join(ROOT, '.local', 'bank-sync-enabled'))) {
    throw new Error('Shared-Bank mode: the VPS Bank is authoritative. Apply the labels there (see docs/guides/TOPIC_LABELS.md), or set TRACK_B_DATA_DIRECTORY to a copy.');
  }
  const items = parseLabelsFile(loadKnowledgeMap(), JSON.parse(await readFile(labels, 'utf8')));
  const database = await startPersistentPostgres(dataDirectory);
  try {
    await migrate(database.ownerPool);
    const plan = await withTransaction(database.ownerPool, (client) => planLabelWrites(client, items));
    const phrase = labelConfirmation(plan.writes.length);
    log(`${plan.writes.length} labels to write, ${plan.unchanged} unchanged, ${plan.problems.length} skipped.`);
    for (const problem of plan.problems.slice(0, 10)) log(`  skipped ${problem}`);
    log(`Topics of the new labels: ${JSON.stringify(topicCounts(plan.writes))}`);
    if (confirm === null) { log(`Dry run only. To apply, run again with --confirm "${phrase}".`); return { ...plan, phrase, applied: 0 }; }
    if (confirm !== phrase) throw new Error(`Type exactly "${phrase}" to confirm.`);
    if (plan.writes.length === 0) return { ...plan, phrase, applied: 0 };
    await backupLocalDatabase({ connectionConfig: database.connectionConfig, directory: `${path.resolve(dataDirectory)}-backups` });
    const applied = await withTransaction(database.ownerPool, (client) => writeLabels(client, plan.writes));
    log(`Wrote ${applied} labels.`);
    return { ...plan, phrase, applied };
  } finally { await database.stop(); }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const [command, ...rest] = process.argv.slice(2);
  const options = {};
  const names = { '--snapshot': 'snapshot', '--out': 'out', '--section': 'section', '--limit': 'limit', '--model': 'model', '--labels': 'labels', '--confirm': 'confirm' };
  for (let index = 0; index < rest.length; index += 2) {
    const name = names[rest[index]];
    if (!name || typeof rest[index + 1] !== 'string') { options.bad = true; break; }
    options[name] = name === 'limit' ? Number(rest[index + 1]) : rest[index + 1];
  }
  const usage = 'Usage: npm run bank:topics -- propose [--snapshot f] [--out f] [--section S] [--limit n] [--model m]\n'
    + '       npm run bank:topics -- apply --labels f [--confirm "LABEL n"]\n';
  if (options.bad || !['propose', 'apply'].includes(command)) { process.stderr.write(usage); process.exit(1); }
  const { bad, ...given } = options;
  (command === 'propose' ? propose(given) : apply(given)).catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
}
