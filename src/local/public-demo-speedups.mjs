// Faster test creation for the disposable demo database copy (safe in both local and public modes).
//
// Creating a 40/20/40 test re-checks the whole published pool inside the database. Three changes keep
// the results identical and speed up stock capture and allocation:
//   1. The enemy-pair check of the bundle validation is planned with nested loops over intermediate results the
//      planner believes hold one row (they hold hundreds), comparing about 11 million row pairs. Switching nested
//      loops off for the three assembly functions makes the planner use hash joins. Planner choice only.
//   2. tsa.bank_question_sources(version) and tsa.bank_question_ancestors(version) are called thousands of times per
//      creation. Their inputs are immutable rows (dependencies, provenance, stimulus and asset sources, parent links),
//      and caching ONLY APPROVED, delivery-checked versions guarantees non-approved/draft versions always fall back to
//      the uncached functions (_uncached), making this safe in both local and public modes.
//   3. Adding a disposable-copy index on tsa.form_slots(question_id) eliminates full-index scans per candidate.
// The retained Bank and the migrations are never touched.
import { withTransaction } from '../modules/database/pool.mjs';

const NESTLOOP_OFF = Object.freeze([
  'tsa.assembly_standalone_stock(uuid)',
  'tsa.assembly_commit_simulation(text,text,jsonb)',
  'tsa.assembly_commit_personal(text,text,jsonb)',
]);

const SOURCE_AND_ANCESTOR_CACHE_SQL = `
DO $speedup$
DECLARE acl aclitem[]; owner_name name; grantee_role record;
BEGIN
  IF to_regclass('tsa_private.demo_question_sources') IS NULL THEN
    SELECT proacl, pg_get_userbyid(proowner) INTO acl, owner_name FROM pg_proc WHERE oid='tsa.bank_question_sources(uuid)'::regprocedure;
    ALTER FUNCTION tsa.bank_question_sources(uuid) RENAME TO bank_question_sources_uncached;
    CREATE TABLE tsa_private.demo_question_sources(
      question_version_id uuid NOT NULL, source_version_id uuid NOT NULL, PRIMARY KEY(question_version_id, source_version_id));
    CREATE TABLE tsa_private.demo_question_sources_done(question_version_id uuid PRIMARY KEY);
    INSERT INTO tsa_private.demo_question_sources_done
      SELECT q.id FROM tsa.question_versions q
      JOIN tsa.question_workflow w ON w.question_version_id=q.id AND w.state='APPROVED'
      JOIN tsa_private.question_delivery_checks c ON c.question_version_id=q.id AND c.input_hash=q.content_hash;
    INSERT INTO tsa_private.demo_question_sources
      SELECT d.question_version_id, s.id FROM tsa_private.demo_question_sources_done d
      CROSS JOIN LATERAL tsa.bank_question_sources_uncached(d.question_version_id) s;
    EXECUTE format('GRANT SELECT ON tsa_private.demo_question_sources, tsa_private.demo_question_sources_done TO %I', owner_name);
    CREATE FUNCTION tsa.bank_question_sources(version_id uuid) RETURNS TABLE(id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $body$
      SELECT c.source_version_id FROM tsa_private.demo_question_sources c WHERE c.question_version_id=version_id
      UNION ALL
      SELECT u.id FROM tsa.bank_question_sources_uncached(version_id) u
      WHERE NOT EXISTS(SELECT 1 FROM tsa_private.demo_question_sources_done d WHERE d.question_version_id=version_id)
    $body$;
    -- A SECURITY DEFINER function must run as the role that owned the original, with the same execute rights.
    EXECUTE format('ALTER FUNCTION tsa.bank_question_sources(uuid) OWNER TO %I', owner_name);
    IF acl IS NOT NULL THEN
      REVOKE ALL ON FUNCTION tsa.bank_question_sources(uuid) FROM PUBLIC;
      FOR grantee_role IN SELECT r.rolname FROM aclexplode(acl) a JOIN pg_roles r ON r.oid=a.grantee
        WHERE a.privilege_type='EXECUTE' AND r.rolname<>owner_name LOOP
        EXECUTE format('GRANT EXECUTE ON FUNCTION tsa.bank_question_sources(uuid) TO %I', grantee_role.rolname);
      END LOOP;
    END IF;
  ELSE
    INSERT INTO tsa_private.demo_question_sources_done (question_version_id)
      SELECT q.id FROM tsa.question_versions q
      JOIN tsa.question_workflow w ON w.question_version_id=q.id AND w.state='APPROVED'
      JOIN tsa_private.question_delivery_checks c ON c.question_version_id=q.id AND c.input_hash=q.content_hash
      WHERE NOT EXISTS (SELECT 1 FROM tsa_private.demo_question_sources_done d WHERE d.question_version_id=q.id)
      ON CONFLICT DO NOTHING;
    INSERT INTO tsa_private.demo_question_sources (question_version_id, source_version_id)
      SELECT d.question_version_id, s.id FROM tsa_private.demo_question_sources_done d
      CROSS JOIN LATERAL tsa.bank_question_sources_uncached(d.question_version_id) s
      WHERE NOT EXISTS (
        SELECT 1 FROM tsa_private.demo_question_sources c
         WHERE c.question_version_id=d.question_version_id AND c.source_version_id=s.id
      )
      ON CONFLICT DO NOTHING;
  END IF;

  IF to_regclass('tsa_private.demo_question_ancestors') IS NULL THEN
    SELECT proacl, pg_get_userbyid(proowner) INTO acl, owner_name FROM pg_proc WHERE oid='tsa.bank_question_ancestors(uuid)'::regprocedure;
    ALTER FUNCTION tsa.bank_question_ancestors(uuid) RENAME TO bank_question_ancestors_uncached;
    CREATE TABLE tsa_private.demo_question_ancestors(
      question_version_id uuid NOT NULL, ancestor_version_id uuid NOT NULL, PRIMARY KEY(question_version_id, ancestor_version_id));
    CREATE TABLE tsa_private.demo_question_ancestors_done(question_version_id uuid PRIMARY KEY);
    INSERT INTO tsa_private.demo_question_ancestors_done
      SELECT q.id FROM tsa.question_versions q
      JOIN tsa.question_workflow w ON w.question_version_id=q.id AND w.state='APPROVED'
      JOIN tsa_private.question_delivery_checks c ON c.question_version_id=q.id AND c.input_hash=q.content_hash;
    INSERT INTO tsa_private.demo_question_ancestors
      SELECT d.question_version_id, a.id FROM tsa_private.demo_question_ancestors_done d
      CROSS JOIN LATERAL tsa.bank_question_ancestors_uncached(d.question_version_id) a;
    EXECUTE format('GRANT SELECT ON tsa_private.demo_question_ancestors, tsa_private.demo_question_ancestors_done TO %I', owner_name);
    CREATE FUNCTION tsa.bank_question_ancestors(version_id uuid) RETURNS TABLE(id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,tsa,tsa_private AS $body$
      SELECT c.ancestor_version_id FROM tsa_private.demo_question_ancestors c WHERE c.question_version_id=version_id
      UNION ALL
      SELECT u.id FROM tsa.bank_question_ancestors_uncached(version_id) u
      WHERE NOT EXISTS(SELECT 1 FROM tsa_private.demo_question_ancestors_done d WHERE d.question_version_id=version_id)
    $body$;
    EXECUTE format('ALTER FUNCTION tsa.bank_question_ancestors(uuid) OWNER TO %I', owner_name);
    IF acl IS NOT NULL THEN
      REVOKE ALL ON FUNCTION tsa.bank_question_ancestors(uuid) FROM PUBLIC;
      FOR grantee_role IN SELECT r.rolname FROM aclexplode(acl) a JOIN pg_roles r ON r.oid=a.grantee
        WHERE a.privilege_type='EXECUTE' AND r.rolname<>owner_name LOOP
        EXECUTE format('GRANT EXECUTE ON FUNCTION tsa.bank_question_ancestors(uuid) TO %I', grantee_role.rolname);
      END LOOP;
    END IF;
  ELSE
    INSERT INTO tsa_private.demo_question_ancestors_done (question_version_id)
      SELECT q.id FROM tsa.question_versions q
      JOIN tsa.question_workflow w ON w.question_version_id=q.id AND w.state='APPROVED'
      JOIN tsa_private.question_delivery_checks c ON c.question_version_id=q.id AND c.input_hash=q.content_hash
      WHERE NOT EXISTS (SELECT 1 FROM tsa_private.demo_question_ancestors_done d WHERE d.question_version_id=q.id)
      ON CONFLICT DO NOTHING;
    INSERT INTO tsa_private.demo_question_ancestors (question_version_id, ancestor_version_id)
      SELECT d.question_version_id, a.id FROM tsa_private.demo_question_ancestors_done d
      CROSS JOIN LATERAL tsa.bank_question_ancestors_uncached(d.question_version_id) a
      WHERE NOT EXISTS (
        SELECT 1 FROM tsa_private.demo_question_ancestors c
         WHERE c.question_version_id=d.question_version_id AND c.ancestor_version_id=a.id
      )
      ON CONFLICT DO NOTHING;
  END IF;
END $speedup$`;

const SOURCE_SIG = 'tsa.bank_question_sources(uuid)';
const SOURCE_UNCACHED = 'tsa.bank_question_sources_uncached(uuid)';
const ANCESTOR_SIG = 'tsa.bank_question_ancestors(uuid)';
const ANCESTOR_UNCACHED = 'tsa.bank_question_ancestors_uncached(uuid)';
const ACL_OF = (signature) => `(SELECT coalesce(array_agg(a.grantee::text||':'||a.privilege_type ORDER BY a.grantee::text,a.privilege_type),'{}')
  FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a WHERE p.oid='${signature}'::regprocedure)`;

async function verifyCache({ client, signature, uncached, table, doneTable, column, label }) {
  const differing = (await client.query(`SELECT count(*)::integer AS differing FROM tsa.question_versions q
    WHERE (SELECT coalesce(array_agg(id ORDER BY id),'{}') FROM ${signature.replace('(uuid)', '(q.id)')})
      IS DISTINCT FROM (SELECT coalesce(array_agg(id ORDER BY id),'{}') FROM ${uncached.replace('(uuid)', '(q.id)')})`)).rows[0].differing;
  if (differing !== 0) throw new Error(`Cached ${label} differ from the original for ${differing} versions`);

  const probe = (await client.query(`SELECT question_version_id AS id FROM ${table} LIMIT 1`)).rows[0]?.id;
  if (probe) {
    const kept = (await client.query(`SELECT ${column} FROM ${table} WHERE question_version_id=$1`, [probe])).rows;
    await client.query(`DELETE FROM ${doneTable} WHERE question_version_id=$1`, [probe]);
    await client.query(`DELETE FROM ${table} WHERE question_version_id=$1`, [probe]);
    const fallback = (await client.query(`SELECT count(*)::integer AS n FROM tsa.question_versions q WHERE q.id=$1
      AND (SELECT coalesce(array_agg(id ORDER BY id),'{}') FROM ${signature.replace('(uuid)', '(q.id)')})
        IS DISTINCT FROM (SELECT coalesce(array_agg(id ORDER BY id),'{}') FROM ${uncached.replace('(uuid)', '(q.id)')})`, [probe])).rows[0].n;
    if (fallback !== 0) throw new Error(`A question version missing from the ${label} cache does not fall back to the original`);
    await client.query(`INSERT INTO ${doneTable} VALUES($1)`, [probe]);
    for (const row of kept) await client.query(`INSERT INTO ${table} VALUES($1,$2)`, [probe, row[column]]);
  }
  const rights = (await client.query(`SELECT ${ACL_OF(signature)} AS cached, ${ACL_OF(uncached)} AS original`)).rows[0];
  if (JSON.stringify(rights.cached) !== JSON.stringify(rights.original)) {
    throw new Error(`The cached ${label} function has different execute rights than the original: ${JSON.stringify(rights)}`);
  }
}

/**
 * Apply disposable-copy speedups. Run once, with the migration owner pool, on a freshly restored demo copy.
 * Only APPROVED, delivery-checked versions enter the caches; empty databases and unapproved versions fall back
 * cleanly to the original functions, and execute rights are proved unchanged.
 */
export async function applyPublicDemoSpeedups(ownerPool) {
  return withTransaction(ownerPool, async (client) => {
    for (const signature of NESTLOOP_OFF) await client.query(`ALTER FUNCTION ${signature} SET enable_nestloop = off`);
    await client.query('CREATE INDEX IF NOT EXISTS demo_form_slots_question_idx ON tsa.form_slots (question_id)');
    await client.query(SOURCE_AND_ANCESTOR_CACHE_SQL);

    await verifyCache({
      client,
      signature: SOURCE_SIG,
      uncached: SOURCE_UNCACHED,
      table: 'tsa_private.demo_question_sources',
      doneTable: 'tsa_private.demo_question_sources_done',
      column: 'source_version_id',
      label: 'question sources',
    });
    await verifyCache({
      client,
      signature: ANCESTOR_SIG,
      uncached: ANCESTOR_UNCACHED,
      table: 'tsa_private.demo_question_ancestors',
      doneTable: 'tsa_private.demo_question_ancestors_done',
      column: 'ancestor_version_id',
      label: 'question ancestors',
    });

    const counts = (await client.query(`SELECT
      (SELECT count(*)::integer FROM tsa_private.demo_question_sources_done) AS versions,
      (SELECT count(*)::integer FROM tsa_private.demo_question_sources) AS rows,
      (SELECT count(*)::integer FROM tsa_private.demo_question_ancestors_done) AS ancestor_versions,
      (SELECT count(*)::integer FROM tsa_private.demo_question_ancestors) AS ancestor_rows`)).rows[0];
    return {
      sourceCache: { versions: counts.versions, rows: counts.rows },
      ancestorCache: { versions: counts.ancestor_versions, rows: counts.ancestor_rows },
      nestedLoopsOffFor: [...NESTLOOP_OFF],
    };
  });
}
