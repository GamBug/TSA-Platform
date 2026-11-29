import pg from 'pg';

const { Pool } = pg;
const APPLICATION_ROLES = new Set(['tsa_web', 'tsa_bank', 'tsa_factory', 'tsa_exam', 'tsa_identity']);

/** Create a node-postgres pool without logging or retaining a second DSN copy. */
export function createDatabasePool(connectionConfig, options = {}) {
  if (typeof connectionConfig !== 'string' && (connectionConfig === null || typeof connectionConfig !== 'object')) {
    throw new TypeError('A PostgreSQL connection string or configuration object is required');
  }
  const pool = new Pool({
    ...(typeof connectionConfig === 'string' ? { connectionString: connectionConfig } : connectionConfig),
    max: options.max ?? 4,
    idleTimeoutMillis: options.idleTimeoutMillis ?? 5_000,
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? 5_000,
    application_name: options.applicationName ?? 'tsa-database',
  });
  // pg removes a failed idle client before emitting this event. Keep that
  // background disconnect from becoming an uncaught process error. Query and
  // transaction failures still reject normally; never retry uncertain writes.
  // Do not log the error/client here: they may contain private connection data.
  pool.on('error', () => {});
  // A checked-out client can disconnect between transaction queries too. pg
  // marks it non-queryable and rejects pending/future queries before emitting
  // this event. COMMIT must still fail; this listener only prevents a fatal event.
  pool.on('connect', (client) => client.on('error', () => {}));
  return pool;
}

/** Execute a parameterized query. Callers must provide values separately. */
export function query(poolOrClient, text, values = []) {
  if (typeof text !== 'string' || text.length === 0) throw new TypeError('SQL text is required');
  if (!Array.isArray(values)) throw new TypeError('Query values must be an array');
  return poolOrClient.query(text, values);
}

/** Run work on one checked-out connection and commit or roll back atomically. */
export async function withTransaction(pool, work, { role, enableNumericPractice = false, enableFullSimulation = false, enableMixedSimulation = false, enableClozeMatching = false } = {}) {
  if (typeof work !== 'function') throw new TypeError('Transaction callback is required');
  if (role !== undefined && !APPLICATION_ROLES.has(role)) throw new TypeError('Database role is not allowlisted');
  if (typeof enableNumericPractice !== 'boolean' || (enableNumericPractice && role !== 'tsa_exam')) {
    throw new TypeError('Numeric practice context requires the exam role');
  }

  if (typeof enableFullSimulation !== 'boolean' || (enableFullSimulation && role !== 'tsa_exam')) throw new TypeError('Simulation context requires the exam role');
  if (typeof enableMixedSimulation !== 'boolean' || (enableMixedSimulation && !enableFullSimulation)) throw new TypeError('The mixed simulation is a simulation context');
  if (typeof enableClozeMatching !== 'boolean' || (enableClozeMatching && role !== 'tsa_exam')) throw new TypeError('Cloze/matching context requires the exam role');
  const client = await pool.connect();
  let transactionOpen = false;
  let released = false;
  const release = (destroy = false) => {
    if (released) return;
    released = true;
    client.release(destroy);
  };
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    if (role !== undefined) await client.query(`SET LOCAL ROLE ${role}`);
    if (enableNumericPractice) await client.query("SET LOCAL tsa.enable_numeric_practice = 'true'");
    if (enableFullSimulation) await client.query("SET LOCAL tsa.enable_full_simulation = 'true'");
    if (enableMixedSimulation) await client.query("SET LOCAL tsa.enable_mixed_simulation = 'true'");
    if (enableClozeMatching) await client.query("SET LOCAL tsa.enable_cloze_matching = 'true'");
    const result = await work(client);
    await client.query('COMMIT');
    transactionOpen = false;
    return result;
  } catch (error) {
    if (transactionOpen) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Preserve the operation error; the connection is released as broken below.
        release(true);
        throw error;
      }
    }
    throw error;
  } finally {
    release();
  }
}

export const allowedApplicationRoles = Object.freeze([...APPLICATION_ROLES]);
