// Installed only on the disposable demo copy. Keep admission, expiry and grading in the database clock path.
import { withTransaction } from '../modules/database/pool.mjs';

export async function installDemoPreparation(pool, seconds = 300) {
  if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 300) throw new RangeError('Invalid preparation window');
  await withTransaction(pool, async (client) => {
    async function patch(signature, before, after) {
      const { rows: [{ sql }] } = await client.query('SELECT pg_get_functiondef($1::regprocedure) AS sql', [signature]);
      if (sql.split(before).length !== 2) throw new Error('Unexpected demo timing definition for ' + signature);
      await client.query(sql.replace(before, () => after));
    }
    await patch('tsa.prepare_attempt_insert()', "interval '600 seconds'", "interval '" + seconds + " seconds'");
    // Once the running clock has been reconciled, wall time minus spent section budgets is the
    // cumulative time waiting for another section. Reopening the page cannot renew it.
    await patch('tsa_private.simulation_remaining(uuid,timestamptz)', 'SELECT COALESCE(sum(',
      `SELECT CASE WHEN bool_and(opened_at IS NULL) AND
        observed >= (SELECT started_at FROM tsa.attempts WHERE id=target_attempt)
          + make_interval(secs => (sum(elapsed_seconds) + ${seconds})::double precision)
        THEN 0 ELSE 1 END * COALESCE(sum(`);
    await patch('tsa_private.simulation_sweep(integer)', "candidate.state='IN_PROGRESS' AND (",
      "candidate.state='IN_PROGRESS' AND (tsa_private.simulation_remaining(candidate.id,clock_timestamp())=0 OR ");
  });
}
