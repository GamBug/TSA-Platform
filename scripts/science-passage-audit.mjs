// Owner command: list the served Science questions that have no reading passage (read-only).
//   npm run bank:science-audit                                   reads the PC cache of the live Bank
//   npm run bank:science-audit -- --snapshot <admin snapshot.json> --spec <private-spec.json>
// The spec it writes is a `bank:correct` WITHHOLD specification; apply it with `npm run bank:correct -- --spec <file>`.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { sciencePassageWithholdSpec, servedScienceWithoutPassage } from '../src/local/science-passage.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The audit of one admin snapshot (`{ bank: { details } }` or `{ details }`). Pure. */
export function auditSnapshot(snapshot) {
  const details = snapshot?.bank?.details ?? snapshot?.details ?? [];
  const served = details.filter((detail) => detail?.section === 'SCIENCE' && detail.eligible === true);
  const missing = servedScienceWithoutPassage(details);
  return { servedScience: served.length, withoutPassage: missing.length, rows: missing, spec: sciencePassageWithholdSpec(missing) };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2), options = {};
  for (let index = 0; index < args.length; index += 2) {
    if (!['--snapshot', '--spec'].includes(args[index]) || args[index + 1] === undefined) {
      process.stderr.write('Usage: science-passage-audit [--snapshot <file>] [--spec <file>]\n');
      process.exit(2);
    }
    options[args[index].slice(2)] = args[index + 1];
  }
  const file = options.snapshot ?? path.join(ROOT, '.local', 'bank-sync', 'vps', 'snapshot.json');
  const audit = auditSnapshot(JSON.parse(await readFile(file, 'utf8')));
  process.stdout.write(`Served Science questions: ${audit.servedScience}; without a passage: ${audit.withoutPassage}\n`);
  for (const row of audit.rows) process.stdout.write(`  ${row.displayId} ${row.versionId} ${row.interactionType} ${(row.sources ?? []).join(', ')}\n`);
  if (options.spec && audit.spec) {
    await writeFile(options.spec, `${JSON.stringify(audit.spec, null, 2)}\n`, { mode: 0o600 });
    process.stdout.write(`WITHHOLD spec written to ${options.spec}; dry run: npm run bank:correct -- --spec ${options.spec}\n`);
  }
}
