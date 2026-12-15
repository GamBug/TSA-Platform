// Installed only on the disposable demo copy. Keep admission, expiry and grading in the database clock path.
import { withTransaction } from '../modules/database/pool.mjs';

export async function installDemoPreparation(pool, seconds = 300) {
  if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 300) throw new RangeError('Invalid preparation window');
  await withTransaction(pool, async (client) => {
    const getDefinition = async (signature) => (
      await client.query('SELECT pg_get_functiondef($1::regprocedure) AS sql', [signature])
    ).rows[0].sql;

    const prepareSql = await getDefinition('tsa.prepare_attempt_insert()');
    const prepareTarget = `LEAST(observed_at + interval '${seconds} seconds', admission_end)`;
    const prepareMatches = prepareSql.match(/LEAST\(observed_at \+ interval '\d+ seconds', admission_end\)/g) ?? [];
    if (prepareMatches.length !== 1) {
      throw new Error('Unexpected demo timing definition for tsa.prepare_attempt_insert()');
    }
    if (prepareMatches[0] !== prepareTarget) {
      await client.query(prepareSql.replace(prepareMatches[0], () => prepareTarget));
    }

    // Once the running clock has been reconciled, wall time minus spent section budgets is the
    // cumulative time waiting for another section. Reopening the page cannot renew it.
    const remainingSql = await getDefinition('tsa_private.simulation_remaining(uuid,timestamptz)');
    const remainingAfter = `SELECT CASE WHEN bool_and(opened_at IS NULL) AND
        observed >= (SELECT started_at FROM tsa.attempts WHERE id=target_attempt)
          + make_interval(secs => (sum(elapsed_seconds) + ${seconds})::double precision)
        THEN 0 ELSE 1 END * COALESCE(sum(`;
    if (remainingSql.includes('tsa.attempts WHERE id=target_attempt')) {
      const existingPatch = remainingSql.match(/\+ make_interval\(secs => \(sum\(elapsed_seconds\) \+ \d+\)::double precision\)/g) ?? [];
      if (existingPatch.length !== 1) {
        throw new Error('Unexpected demo timing definition for tsa_private.simulation_remaining(uuid,timestamptz)');
      }
      const wantedPatch = `+ make_interval(secs => (sum(elapsed_seconds) + ${seconds})::double precision)`;
      if (existingPatch[0] !== wantedPatch) {
        await client.query(remainingSql.replace(existingPatch[0], () => wantedPatch));
      }
    } else {
      if (remainingSql.split('SELECT COALESCE(sum(').length !== 2) {
        throw new Error('Unexpected demo timing definition for tsa_private.simulation_remaining(uuid,timestamptz)');
      }
      await client.query(remainingSql.replace('SELECT COALESCE(sum(', () => remainingAfter));
    }

    const sweepSql = await getDefinition('tsa_private.simulation_sweep(integer)');
    if (!sweepSql.includes('tsa_private.simulation_remaining(candidate.id,clock_timestamp())=0')) {
      if (sweepSql.split("candidate.state='IN_PROGRESS' AND (").length !== 2) {
        throw new Error('Unexpected demo timing definition for tsa_private.simulation_sweep(integer)');
      }
      await client.query(sweepSql.replace(
        "candidate.state='IN_PROGRESS' AND (",
        () => "candidate.state='IN_PROGRESS' AND (tsa_private.simulation_remaining(candidate.id,clock_timestamp())=0 OR ",
      ));
    }
  });
}
