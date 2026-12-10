import { createInterface } from 'node:readline/promises';
import { publishLive } from '../src/local/live-publish.mjs';

const flags = process.argv.slice(2);
if (flags.some((flag) => !['--dry-run', '--rollback', '--force-overwrite-live'].includes(flag))) {
  console.error('Usage: npm run publish:live -- [--dry-run | --rollback] [--force-overwrite-live]');
  process.exitCode = 2;
} else {
  const dryRun = flags.includes('--dry-run');
  try {
    if (!dryRun && !process.stdin.isTTY) throw new Error('A terminal is required to confirm a live publish.');
    await publishLive({
      dryRun, rollback: flags.includes('--rollback'), forceOverwriteLive: flags.includes('--force-overwrite-live'), report: console.log,
      confirm: async (warning, phrase) => {
        const terminal = createInterface({ input: process.stdin, output: process.stdout });
        try { return await terminal.question(warning + '\nType ' + phrase + ' to continue: '); }
        finally { terminal.close(); }
      },
    });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
