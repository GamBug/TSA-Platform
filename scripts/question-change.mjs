// Owner command: change the status or section of one question in the retained Bank (the admin page runs it).
//   npm run bank:question -- --version <uuid> --publish                    DRAFT or IN_REVIEW -> published
//   npm run bank:question -- --version <uuid> --withhold --reason "..."    any active state -> QUARANTINED (not served)
//   npm run bank:question -- --version <uuid> --restore                    QUARANTINED -> DRAFT (waits for --publish)
//   npm run bank:question -- --version <uuid> --section SCIENCE            a new version of the question in that section
//   npm run bank:question -- --taxonomy-version <uuid> --version <uuid>   a new version in the test pool (a passage moves whole)
//   npm run bank:question -- --taxonomy-version <uuid> --from-taxonomy <uuid> [--section MATH] [--types NUMERIC_RESPONSE,CLOZE]
//                                                                          every served question of a taxonomy that matches
//   npm run bank:question -- --carry-ratings                                moved versions get their parents' difficulty ratings
// Without --confirm it is a dry run that prints the plan and the confirmation phrase; nothing is written. Versions are
// immutable: a section move adds a version (it replaces a published one at once; a draft stays a draft for the normal
// Publish step), and the older version stays as history. Every approval repeats the owner publication checks.
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { access } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildRevisionDraft, loadCorrectionTarget, ownerApprove, ownerConfirmSingleton, retargetTaxonomy, ROUTE_PREFIX } from '../src/local/bank-correction.mjs';
import { backupLocalDatabase } from '../src/local/database-backup.mjs';
import { approveInTransaction, confirmSingletonInTransaction, OWNER_SECTIONS } from '../src/local/owner-publication.mjs';
import { findPracticePool } from '../src/local/practice-pool.mjs';
import { startPersistentPostgres } from '../src/local/postgres.mjs';
import { createTrackBRuntime } from '../src/local/track-b.mjs';
import { readStock } from '../src/local/uni-demo-seed.mjs';
import { appendDifficultyRating, readLatestRatings } from '../src/local/difficulty-store.mjs';
import { withTransaction } from '../src/modules/database/pool.mjs';
import { assertSingletonAllowed } from '../src/modules/bank/publication-gates.mjs';
import { createDraftRevision } from '../src/modules/bank/questions.mjs';
import { submitDraftForReview } from '../src/modules/bank/publication.mjs';
import { LOCAL_SYNTHETIC_ACTORS, LOCAL_SYNTHETIC_ISSUER } from '../src/modules/identity/local-synthetic.mjs';
import { openImageStore } from './image-library.mjs';
import { ownerPublish, session } from './owner-publish.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const QUESTION_ACTIONS = Object.freeze(['PUBLISH', 'WITHHOLD', 'RESTORE', 'MOVE']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ACTIVE = ['DRAFT', 'IN_REVIEW', 'APPROVED'];

/** The phrase the owner types to confirm one change, e.g. "WITHHOLD 1a2b3c4d" or "MOVE 1a2b3c4d TO SCIENCE". Pure. */
export function questionChangePhrase(action, versionId, section = null) {
  return `${action} ${versionId.slice(0, 8)}${action === 'MOVE' ? ` TO ${section}` : ''}`;
}

/** Why the change cannot be made to this version, or null. Pure. */
export function questionChangeProblem(action, version, section = null) {
  if (version.version_no !== version.latest_version_no) return 'This is an older version; change the latest version of the question';
  if (action === 'PUBLISH') {
    if (!['DRAFT', 'IN_REVIEW'].includes(version.state)) return `Only a DRAFT or IN_REVIEW version can be published; this one is ${version.state}`;
    if (version.stimulus_version_id) return 'A question with a shared passage is published with its passage: use Review drafts in the AI studio, or npm run bank:owner-publish';
  }
  if (action === 'WITHHOLD' && !ACTIVE.includes(version.state)) return `Only a DRAFT, IN_REVIEW or APPROVED version can be withheld; this one is ${version.state}`;
  if (action === 'RESTORE' && version.state !== 'QUARANTINED') return `Only a withheld (QUARANTINED) version can be restored; this one is ${version.state}`;
  if (action === 'MOVE') {
    if (!OWNER_SECTIONS.includes(section)) return 'Choose MATH, READING or SCIENCE';
    if (section === version.section) return `The question is already in ${section}`;
    if (!ACTIVE.includes(version.state)) return `A ${version.state} version cannot be moved; restore it first`;
    if (section === 'SCIENCE' && !version.stimulus_version_id) return 'Every SCIENCE question needs a reading passage; a question without one cannot move to SCIENCE';
  }
  return null;
}

const MOVE_NOTE = (from, to) => `Moved by the owner from the ${from} section to the ${to} section; content, key and explanation unchanged.`;

/**
 * Where a moved question goes: its own taxonomy version when that has the section; otherwise the taxonomy version that
 * already serves the most questions in the section. The ChatGPT practice pool and the real content never mix, so a
 * question moves inside the pool or between real-content taxonomies only. Returns { taxonomyVersionId, name, nodes }.
 */
async function moveTaxonomy(client, version, nodes, section) {
  if (nodes.some((node) => node.kind === 'DOMAIN' && node.code === section)) {
    return { taxonomyVersionId: version.taxonomy_version_id, name: null, nodes };
  }
  const pool = await findPracticePool(client);
  const candidate = (await client.query(`SELECT t.id, t.name,
      (SELECT count(*) FROM tsa.question_versions v JOIN tsa.questions q ON q.eligible_version_id=v.id
        WHERE v.taxonomy_version_id=t.id AND v.section::text=$1)::integer AS served
    FROM tsa.taxonomy_versions t JOIN tsa.taxonomy_nodes d ON d.taxonomy_version_id=t.id AND d.kind='DOMAIN' AND d.code=$1
    WHERE t.id IS DISTINCT FROM $2::uuid ORDER BY served DESC, t.name, t.id LIMIT 1`, [section, pool])).rows[0];
  if (!candidate) return { taxonomyVersionId: version.taxonomy_version_id, name: null, nodes };
  const targetNodes = (await client.query('SELECT id, code, kind, parent_id FROM tsa.taxonomy_nodes WHERE taxonomy_version_id=$1', [candidate.id])).rows;
  return { taxonomyVersionId: candidate.id, name: candidate.name, nodes: targetNodes };
}

/** Another question in the section whose content is identical (same normalized fingerprint), or null. */
async function identicalInSection(client, versionId, section) {
  return (await client.query(`SELECT o.id FROM tsa.question_versions v JOIN tsa.question_versions o
      ON o.normalized_fingerprint=v.normalized_fingerprint AND o.question_id<>v.question_id AND o.section::text=$2
    JOIN tsa.question_workflow w ON w.question_version_id=o.id
    WHERE v.id=$1 AND w.state::text IN ('DRAFT','IN_REVIEW','APPROVED') ORDER BY o.id LIMIT 1`, [versionId, section])).rows[0]?.id ?? null;
}

async function loadTarget(dataDirectory, versionId) {
  const database = await startPersistentPostgres(dataDirectory);
  try {
    return await withTransaction(database.ownerPool, (client) => loadCorrectionTarget(client, versionId));
  } finally { await database.stop(); }
}

async function versionHasImages(client, versionId) {
  return (await client.query(`SELECT EXISTS(SELECT 1 FROM tsa.question_assets WHERE question_version_id=$1)
    OR EXISTS(SELECT 1 FROM tsa.question_versions v JOIN tsa.stimulus_assets sa ON sa.stimulus_version_id=v.stimulus_version_id WHERE v.id=$1) AS images`,
  [versionId])).rows[0].images;
}

async function hasImages(dataDirectory, versionId) {
  const database = await startPersistentPostgres(dataDirectory);
  try {
    return await versionHasImages(database.ownerPool, versionId);
  } finally { await database.stop(); }
}

/** Run the runtime workflow routes as the local author or bank manager account. */
async function withRuntime(dataDirectory, schemaVersion, work) {
  const runtime = await createTrackBRuntime({ env: { NODE_ENV: 'development', LOCAL_SYNTHETIC_ONLY: 'true',
    ...(schemaVersion !== 'question/1' ? { LOCAL_STUDENT_ENABLED: 'true' } : {}),
    ...(schemaVersion === 'question/2' ? { LOCAL_NUMERIC_PRACTICE_ENABLED: 'true' } : {}),
    ...(schemaVersion === 'question/3' ? { LOCAL_CLOZE_MATCHING_ENABLED: 'true' } : {}) }, dataDirectory, port: 0 });
  try { return await work(runtime.origin); } finally { await runtime.close(); }
}

/** Confirm and approve an IN_REVIEW version on the owner connection; every publication check runs again. */
async function approve(dataDirectory, versionId, reason, imageStoreDirectory) {
  const imageStore = await hasImages(dataDirectory, versionId) ? await openImageStore(imageStoreDirectory) : null;
  const database = await startPersistentPostgres(dataDirectory);
  try {
    await ownerConfirmSingleton(database.ownerPool, versionId, { recordExisting: true });
    await ownerApprove(database.ownerPool, versionId, { reason, imageStore });
  } finally { await database.stop(); }
}

class MovePreview extends Error {
  constructor(plan) {
    super('Roll back move preview');
    this.plan = plan;
  }
}

async function moveQuestion({ dataDirectory, versionId, section, imageStoreDirectory, confirm, log }) {
  const phrase = questionChangePhrase('MOVE', versionId, section);
  const refused = (problem) => {
    log(`Cannot move: ${problem}.`);
    return { ok: false, problem, phrase: null };
  };
  const database = await startPersistentPostgres(dataDirectory);
  try {
    const move = (preview) => withTransaction(database.ownerPool, async (client) => {
      // Use the same guard as Bank authoring so the checks and the new version see one Bank state.
      await client.query('SELECT pg_advisory_xact_lock(1414742321, 1)');
      await client.query('SELECT id FROM tsa.bank_state WHERE id=1 FOR UPDATE');
      const target = await loadCorrectionTarget(client, versionId);
      const { version } = target;
      if (preview) log(`Question version ${versionId}: ${version.section}, ${version.state}${version.eligible_version_id === versionId ? ', served' : ''}`);
      const problem = questionChangeProblem('MOVE', version, section);
      if (problem) throw new Error(problem);
      const duplicate = await identicalInSection(client, versionId, section);
      if (duplicate) throw new Error(`An identical question is already in ${section} (version ${duplicate}); withhold this one instead of moving it`);
      if (version.state === 'APPROVED') await assertSingletonAllowed(client, { question_id: version.question_id });
      const taxonomy = await moveTaxonomy(client, version, target.nodes, section);
      const note = MOVE_NOTE(version.section, section);
      const draft = buildRevisionDraft(target, { changes: { section, taxonomy }, transformation: note });
      const { id: userId, subject } = LOCAL_SYNTHETIC_ACTORS.author;
      const author = await client.query(`SELECT 1 FROM tsa.users u JOIN tsa.user_roles r ON r.user_id=u.id
        WHERE u.id=$1 AND u.issuer=$2 AND u.subject=$3 AND u.disabled_at IS NULL AND r.role='AUTHOR'`, [userId, LOCAL_SYNTHETIC_ISSUER, subject]);
      if (author.rowCount !== 1) throw new Error('The local author account must be active');
      let imageStore = null;
      if (version.state !== 'DRAFT' && await versionHasImages(client, versionId)) {
        // Opening the library can initialize a missing directory; a move only reads existing images.
        await access(imageStoreDirectory);
        imageStore = await openImageStore(imageStoreDirectory);
      }
      const options = { enableNumericQuestions: version.schema_version === 'question/2', enableClozeMatching: version.schema_version === 'question/3' };
      const principal = { userId };
      await client.query('SET LOCAL ROLE tsa_bank');
      await client.query("SELECT set_config('tsa.bank_actor_id', $1, true)", [userId]);
      const { versionId: newVersionId } = await createDraftRevision(client, principal, version.question_id, { parentVersionId: versionId, draft }, options);
      if (version.state !== 'DRAFT') await submitDraftForReview(client, principal, newVersionId, 1, imageStore, options);
      await client.query('RESET ROLE');
      if (version.state === 'APPROVED') {
        await confirmSingletonInTransaction(client, newVersionId, { recordExisting: true });
        await approveInTransaction(client, newVersionId, { reason: `${note} Approved by the project owner on the local admin page.`, imageStore });
      }
      const state = version.state === 'APPROVED' ? 'It is approved and served instead of this one.'
        : `It stays ${version.state === 'IN_REVIEW' ? 'IN_REVIEW' : 'a DRAFT'} for Publish.`;
      const plan = `Add a new version in ${section}${taxonomy.name ? ` (taxonomy "${taxonomy.name}")` : ''}. ${state}`;
      // The publication checks depend on the proposed version's stored graph and workflow rows.
      // Roll back the whole rehearsal, including those rows, eligibility and audit events.
      if (preview) throw new MovePreview(plan);
      return { newVersionId, published: version.state === 'APPROVED' };
    });

    try {
      await move(true);
    } catch (error) {
      if (!(error instanceof MovePreview)) return refused(error.message);
      log(error.plan);
    }
    if (confirm === undefined) {
      log(`Dry run only. To apply, run again with --confirm "${phrase}".`);
      return { ok: true, phrase, applied: false };
    }
    if (confirm !== phrase) throw new Error(`Confirmation does not match. Expected exactly: "${phrase}"`);
    await backupLocalDatabase({ connectionConfig: database.connectionConfig, directory: `${dataDirectory}-backups` });
    let result;
    try { result = await move(false); } catch (error) { return refused(error.message); }
    log(`Moved to ${section} as version ${result.newVersionId}${result.published ? ', approved and served' : ''}.`);
    return { ok: true, phrase, applied: true, newVersionId: result.newVersionId };
  } finally { await database.stop(); }
}

const CARRY_ACTOR = 'owner-command:bank-question';

/**
 * Served versions made by a move (same content, interaction, key and explanation as their parent) that lost the parent's
 * difficulty rating, because ratings are bound to a version. Returns rows { versionId, contentHash, parentId, rating }.
 */
async function ratingsToCarry(client, versionIds = null) {
  const rows = (await client.query(`SELECT n.id, n.content_hash, p.id AS parent_id
      FROM tsa.questions q JOIN tsa.question_versions n ON n.id=q.eligible_version_id
      JOIN tsa.question_versions p ON p.id=n.parent_version_id
      JOIN tsa_private.question_secrets ns ON ns.question_version_id=n.id JOIN tsa_private.question_secrets ps ON ps.question_version_id=p.id
     WHERE n.content=p.content AND n.interaction=p.interaction AND ns.answer_key=ps.answer_key AND ns.explanation=ps.explanation
       AND n.stimulus_version_id IS NOT DISTINCT FROM p.stimulus_version_id
       AND ($1::uuid[] IS NULL OR n.id = ANY($1::uuid[]))`, [versionIds])).rows;
  if (!rows.length) return [];
  const own = await readLatestRatings(client, rows.map((row) => row.id));
  const parents = await readLatestRatings(client, rows.map((row) => row.parent_id));
  return rows.filter((row) => !own.has(row.id) && parents.has(row.parent_id))
    .map((row) => ({ versionId: row.id, contentHash: row.content_hash, parentId: row.parent_id, rating: parents.get(row.parent_id) }));
}

async function carryRatings(client, carries) {
  for (const { versionId, contentHash, parentId, rating } of carries) {
    await appendDifficultyRating(client, { versionId, contentHash, actor: CARRY_ACTOR, level: rating.level, confidence: rating.confidence,
      raters: rating.raters ?? [], decidedBy: rating.decidedBy, rubricVersion: rating.rubricVersion,
      note: `Carried over from version ${parentId}: the move kept content, key and explanation.` });
  }
}

/** The phrase that confirms carrying ratings, e.g. "CARRY 219 RATINGS". Pure. */
export const carryPhrase = (count) => `CARRY ${count} RATINGS`;

/** Repair for versions moved before the move carried ratings: copy each parent's latest rating to its moved version. */
export async function carryMovedRatings({ dataDirectory, confirm, log = (line) => process.stdout.write(`${line}\n`) }) {
  const database = await startPersistentPostgres(dataDirectory);
  try {
    const carries = await withTransaction(database.ownerPool, (client) => ratingsToCarry(client));
    const phrase = carryPhrase(carries.length);
    const levels = {};
    for (const { rating } of carries) levels[rating.level] = (levels[rating.level] ?? 0) + 1;
    log(`Moved versions without their parent's difficulty rating: ${carries.length} ${JSON.stringify(levels)}.`);
    if (!carries.length) return { ok: true, phrase: null, applied: 0 };
    if (confirm === undefined) { log(`Dry run only. To apply, run again with --confirm "${phrase}".`); return { ok: true, phrase, applied: 0 }; }
    if (confirm !== phrase) throw new Error(`Confirmation does not match. Expected exactly: "${phrase}"`);
    await backupLocalDatabase({ connectionConfig: database.connectionConfig, directory: `${dataDirectory}-backups` });
    const applied = await withTransaction(database.ownerPool, async (client) => {
      const now = await ratingsToCarry(client);
      if (now.length !== carries.length) throw new Error('The Bank changed since the dry run; run it again');
      await carryRatings(client, now);
      return now.length;
    });
    log(`Carried ${applied} rating(s).`);
    return { ok: true, phrase, applied };
  } finally { await database.stop(); }
}

/** The phrase the owner types to confirm a taxonomy move, e.g. "MOVE 194 TO d1cecc40". Pure. */
export function taxonomyMovePhrase(count, taxonomyVersionId) {
  return `MOVE ${count} TO ${taxonomyVersionId.slice(0, 8)}`;
}

const TAXONOMY_MOVE_NOTE = (from, to) => `Moved by the owner from taxonomy "${from}" into the test pool "${to}" (one test pool, owner decision D1 of 2026-12-06); content, key and explanation unchanged.`;

/** Served questions per section, counted as the demo plans its tests (typed questions included). */
async function servedStock(client) {
  const { versions } = await readStock(client);
  const counts = { MATH: 0, READING: 0, SCIENCE: 0 };
  for (const version of versions) counts[version.section] += 1;
  return counts;
}

/**
 * The units a taxonomy move takes: served standalone questions, and shared passages whose served bundle holds every
 * latest question of the passage. A passage member named alone brings its whole passage. Returns { units, skipped }.
 */
async function selectMoveUnits(client, { versionIds, fromTaxonomy, section, types, taxonomyVersionId }) {
  const served = (await client.query(`SELECT v.id, v.question_id, v.section::text AS section, v.interaction->>'type' AS type,
      v.stimulus_version_id, v.taxonomy_version_id, v.normalized_fingerprint AS fingerprint
    FROM tsa.questions q JOIN tsa.question_versions v ON v.id=q.eligible_version_id
    JOIN tsa.question_workflow w ON w.question_version_id=v.id AND w.state='APPROVED'
    WHERE NOT EXISTS (SELECT 1 FROM tsa.question_versions n WHERE n.question_id=v.question_id AND n.version_no>v.version_no)
      AND ($1::uuid[] IS NULL OR v.id = ANY($1::uuid[]) OR v.stimulus_version_id IN
        (SELECT stimulus_version_id FROM tsa.question_versions WHERE id = ANY($1::uuid[]) AND stimulus_version_id IS NOT NULL))
      AND ($2::uuid IS NULL OR v.taxonomy_version_id=$2) AND ($3::text IS NULL OR v.section::text=$3)
    ORDER BY v.section, v.id`, [versionIds ?? null, fromTaxonomy ?? null, section ?? null])).rows;
  const skipped = [];
  for (const id of versionIds ?? []) {
    if (!served.some((row) => row.id === id)) skipped.push({ versionIds: [id], problem: 'not the served latest version of its question' });
  }
  const units = [];
  const passages = new Map();
  for (const row of served) {
    if (row.taxonomy_version_id === taxonomyVersionId) {
      if (versionIds) skipped.push({ versionIds: [row.id], problem: 'already in the target taxonomy' });
      continue;
    }
    if (row.stimulus_version_id) passages.set(row.stimulus_version_id, [...(passages.get(row.stimulus_version_id) ?? []), row]);
    else if (!types || types.includes(row.type)) units.push({ section: row.section, members: [row] });
  }
  for (const [stimulusVersionId, rows] of passages) {
    const ids = rows.map((row) => row.id);
    // The served bundle: every member is a served version of this passage, and it holds every latest question of it.
    const bundle = (await client.query(`SELECT b.id, array_agg(bm.question_version_id ORDER BY bm.ordinal) AS members
      FROM tsa.bundles b JOIN tsa.bundle_members bm ON bm.bundle_id=b.id WHERE b.stimulus_version_id=$1
      GROUP BY b.id HAVING bool_and(bm.question_version_id = ANY($2::uuid[]))`, [stimulusVersionId, ids])).rows[0];
    const latest = (await client.query(`SELECT count(*)::integer AS n FROM tsa.question_versions v WHERE v.stimulus_version_id=$1
      AND NOT EXISTS (SELECT 1 FROM tsa.question_versions n WHERE n.question_id=v.question_id AND n.version_no>v.version_no)`, [stimulusVersionId])).rows[0].n;
    if (!bundle || bundle.members.length !== ids.length || latest !== ids.length) {
      skipped.push({ versionIds: ids, problem: 'the passage is not served whole, so it stays' });
      continue;
    }
    if (types && rows.some((row) => !types.includes(row.type))) continue;
    units.push({ section: rows[0].section, stimulusVersionId, members: bundle.members.map((id) => rows.find((row) => row.id === id)) });
  }
  return { units, skipped };
}

/**
 * Move served questions into another taxonomy version of the same section (the test pool) as new versions of the same
 * questions: no copy and no twin is created, the old versions stay as history, and a passage moves whole with a new
 * bundle. A question whose identical twin is already in the target is skipped and stays where it is. The run refuses to
 * commit unless the served stock per section is the same after the move. Without `confirm` it is a dry run.
 */
export async function moveToTaxonomy({ dataDirectory, taxonomyVersionId, versionIds = null, fromTaxonomy = null, section = null,
  types = null, imageStoreDirectory = process.env.TSA_IMAGE_STORE_DIRECTORY ?? path.join(ROOT, '.local', 'track-b-images'),
  confirm, log = (line) => process.stdout.write(`${line}\n`) }) {
  if (!UUID.test(taxonomyVersionId ?? '')) throw new TypeError('--taxonomy-version must be a taxonomy version UUID');
  if ((versionIds === null) === (fromTaxonomy === null)) throw new TypeError('Give either --version or --from-taxonomy');
  if (versionIds && versionIds.some((id) => !UUID.test(id))) throw new TypeError('--version must be a question version UUID');
  if (fromTaxonomy !== null && !UUID.test(fromTaxonomy)) throw new TypeError('--from-taxonomy must be a taxonomy version UUID');
  if (section !== null && !OWNER_SECTIONS.includes(section)) throw new TypeError('--section must be MATH, READING or SCIENCE');
  const database = await startPersistentPostgres(dataDirectory);
  try {
    const move = (preview) => withTransaction(database.ownerPool, async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(1414742321, 1)');
      await client.query('SELECT id FROM tsa.bank_state WHERE id=1 FOR UPDATE');
      const target = (await client.query('SELECT id, name FROM tsa.taxonomy_versions WHERE id=$1', [taxonomyVersionId])).rows[0];
      if (!target) throw new Error(`Taxonomy version ${taxonomyVersionId} does not exist`);
      const nodes = (await client.query('SELECT id, code, kind, parent_id FROM tsa.taxonomy_nodes WHERE taxonomy_version_id=$1', [target.id])).rows;
      const before = await servedStock(client);
      const { units, skipped } = await selectMoveUnits(client, { versionIds, fromTaxonomy, section, types, taxonomyVersionId: target.id });
      const { id: userId, subject } = LOCAL_SYNTHETIC_ACTORS.author;
      const author = await client.query(`SELECT 1 FROM tsa.users u JOIN tsa.user_roles r ON r.user_id=u.id
        WHERE u.id=$1 AND u.issuer=$2 AND u.subject=$3 AND u.disabled_at IS NULL AND r.role='AUTHOR'`, [userId, LOCAL_SYNTHETIC_ISSUER, subject]);
      if (author.rowCount !== 1) throw new Error('The local author account must be active');
      const principal = { userId };
      let imageStore = null;
      const images = async (versionId) => {
        if (!imageStore && await versionHasImages(client, versionId)) {
          await access(imageStoreDirectory);
          imageStore = await openImageStore(imageStoreDirectory);
        }
        return imageStore;
      };
      const fingerprints = new Set();
      const moved = [];
      let general = 0;
      for (const unit of units) {
        const twin = (await client.query(`SELECT o.id FROM tsa.question_versions o JOIN tsa.question_workflow w ON w.question_version_id=o.id
            WHERE o.taxonomy_version_id=$1 AND o.section::text=$2 AND o.normalized_fingerprint = ANY($3::text[])
              AND w.state::text IN ('DRAFT','IN_REVIEW','APPROVED') AND NOT (o.question_id = ANY($4::uuid[])) LIMIT 1`,
          [target.id, unit.section, unit.members.map((row) => row.fingerprint), unit.members.map((row) => row.question_id)])).rows[0];
        const ids = unit.members.map((row) => row.id);
        if (twin || unit.members.some((row) => fingerprints.has(row.fingerprint))) {
          skipped.push({ versionIds: ids, problem: `an identical question is already in the target (${twin?.id ?? 'in this move'})` });
          continue;
        }
        await client.query('SAVEPOINT move_unit');
        try {
          const created = [];
          for (const row of unit.members) {
            const parent = await loadCorrectionTarget(client, row.id);
            const fromName = (await client.query('SELECT name FROM tsa.taxonomy_versions WHERE id=$1', [parent.version.taxonomy_version_id])).rows[0].name;
            const note = TAXONOMY_MOVE_NOTE(fromName, target.name);
            await assertSingletonAllowed(client, { question_id: row.question_id });
            const taxonomy = { taxonomyVersionId: target.id, nodes };
            if (retargetTaxonomy(nodes, parent.version).general) general += 1;
            const draft = buildRevisionDraft(parent, { changes: { taxonomy }, keepPassage: Boolean(unit.stimulusVersionId), transformation: note });
            const options = { enableNumericQuestions: parent.version.schema_version === 'question/2', enableClozeMatching: parent.version.schema_version === 'question/3' };
            const store = await images(row.id);
            await client.query('SET LOCAL ROLE tsa_bank');
            await client.query("SELECT set_config('tsa.bank_actor_id', $1, true)", [userId]);
            const { versionId: newVersionId } = await createDraftRevision(client, principal, row.question_id, { parentVersionId: row.id, draft }, options);
            await submitDraftForReview(client, principal, newVersionId, 1, store, options);
            await client.query('RESET ROLE');
            await confirmSingletonInTransaction(client, newVersionId, { recordExisting: true });
            await approveInTransaction(client, newVersionId, { reason: `${note} Approved by the project owner with bank:question.`, imageStore: store });
            created.push(newVersionId);
          }
          // A rating is bound to its version; the moved versions keep their parents' ratings.
          await carryRatings(client, await ratingsToCarry(client, created));
          if (unit.stimulusVersionId) {
            const bundleId = randomUUID();
            await client.query('INSERT INTO tsa.bundles(id,stimulus_version_id,content_hash) VALUES($1,$2,$3)',
              [bundleId, unit.stimulusVersionId, `sha256:${createHash('sha256').update(JSON.stringify(created)).digest('hex')}`]);
            for (const [ordinal, id] of created.entries()) {
              await client.query('INSERT INTO tsa.bundle_members(bundle_id,question_version_id,ordinal) VALUES($1,$2,$3)', [bundleId, id, ordinal]);
            }
          }
          await client.query('RELEASE SAVEPOINT move_unit');
          for (const row of unit.members) fingerprints.add(row.fingerprint);
          moved.push({ ...unit, created });
        } catch (error) {
          await client.query('ROLLBACK TO SAVEPOINT move_unit');
          skipped.push({ versionIds: ids, problem: error.message });
        }
      }
      const after = await servedStock(client);
      const summary = { target, before, after, moved, skipped, general };
      if (preview) throw new MovePreview(summary);
      if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error(`Served stock changed (${JSON.stringify(before)} before, ${JSON.stringify(after)} after); nothing was written`);
      return summary;
    });
    const report = (summary) => {
      const byKind = new Map();
      for (const unit of summary.moved) {
        const key = `${unit.section} ${unit.stimulusVersionId ? 'passage' : unit.members[0].type}`;
        byKind.set(key, (byKind.get(key) ?? 0) + unit.members.length);
      }
      log(`Target: taxonomy "${summary.target.name}" (${summary.target.id}).`);
      log(`Questions to move: ${summary.moved.reduce((sum, unit) => sum + unit.members.length, 0)} (${summary.moved.filter((unit) => unit.stimulusVersionId).length} passage(s)).`);
      for (const [key, count] of [...byKind].sort()) log(`  ${key}: ${count}`);
      if (summary.general) log(`  ${summary.general} question(s) take the section's general skill (no skill with the same code in the target).`);
      for (const entry of summary.skipped) log(`Skipped ${entry.versionIds.join(', ')}: ${entry.problem}`);
      log(`Served stock per section before ${JSON.stringify(summary.before)}, after ${JSON.stringify(summary.after)}.`);
    };
    let summary;
    try { await move(true); } catch (error) {
      if (!(error instanceof MovePreview)) throw error;
      summary = error.plan;
    }
    report(summary);
    const count = summary.moved.reduce((sum, unit) => sum + unit.members.length, 0);
    const stockKept = JSON.stringify(summary.before) === JSON.stringify(summary.after);
    if (!stockKept) log('The move would change the served stock; it cannot be applied.');
    if (count === 0 || !stockKept) return { ok: count > 0 && stockKept, phrase: null, applied: false, summary };
    const phrase = taxonomyMovePhrase(count, summary.target.id);
    if (confirm === undefined) {
      log(`Dry run only. To apply, run again with --confirm "${phrase}".`);
      return { ok: true, phrase, applied: false, summary };
    }
    if (confirm !== phrase) throw new Error(`Confirmation does not match. Expected exactly: "${phrase}"`);
    await backupLocalDatabase({ connectionConfig: database.connectionConfig, directory: `${dataDirectory}-backups` });
    const applied = await move(false);
    const done = applied.moved.reduce((sum, unit) => sum + unit.members.length, 0);
    if (done !== count) log(`Note: ${done} question(s) moved, not ${count}; see the skipped list.`);
    log(`Moved ${done} question(s) into "${applied.target.name}". Served stock per section ${JSON.stringify(applied.after)}.`);
    return { ok: true, phrase, applied: true, summary: applied };
  } finally { await database.stop(); }
}

export async function changeQuestion({ dataDirectory, versionId, action, section = null, reason = null, confirm,
  imageStoreDirectory = process.env.TSA_IMAGE_STORE_DIRECTORY ?? path.join(ROOT, '.local', 'track-b-images'),
  log = (line) => process.stdout.write(`${line}\n`) }) {
  if (!UUID.test(versionId ?? '')) throw new TypeError('--version must be a question version UUID');
  if (!QUESTION_ACTIONS.includes(action)) throw new TypeError(`The action must be one of ${QUESTION_ACTIONS.join(', ')}`);
  if (action === 'WITHHOLD' && (typeof reason !== 'string' || reason.trim().length < 5)) throw new TypeError('Withholding needs a --reason of at least 5 characters');
  if (action === 'MOVE') return moveQuestion({ dataDirectory, versionId, section, imageStoreDirectory, confirm, log });
  const target = await loadTarget(dataDirectory, versionId);
  const { version } = target;
  const phrase = questionChangePhrase(action, versionId, section);
  const problem = questionChangeProblem(action, version, section);
  log(`Question version ${versionId}: ${version.section}, ${version.state}${version.eligible_version_id === versionId ? ', served' : ''}`);
  if (problem) { log(`Cannot ${action.toLowerCase()}: ${problem}.`); return { ok: false, problem, phrase: null }; }
  const plan = {
    PUBLISH: 'Approve and publish this question as the owner (rights, checks and approval as in Publish).',
    WITHHOLD: 'Withhold this question: it is no longer served, and tests already built with it are held.',
    RESTORE: 'Return this withheld question to DRAFT. It is not served until you publish it in a separate step.',
  }[action];
  log(plan);
  if (confirm === undefined) {
    log(`Dry run only. To apply, run again with --confirm "${phrase}".`);
    return { ok: true, phrase, applied: false };
  }
  if (confirm !== phrase) throw new Error(`Confirmation does not match. Expected exactly: "${phrase}"`);
  const backup = await startPersistentPostgres(dataDirectory);
  try { await backupLocalDatabase({ connectionConfig: backup.connectionConfig, directory: `${dataDirectory}-backups` }); }
  finally { await backup.stop(); }

  const prefix = ROUTE_PREFIX[version.schema_version];
  const key = (step) => `question-change-${action.toLowerCase()}-${versionId}-${version.revision}-${step}`;
  if (action === 'PUBLISH') {
    if (version.state === 'IN_REVIEW') {
      // A withheld question returned to DRAFT is already submitted: confirm it as a single question and approve it,
      // with the same publication checks as the original approval.
      await approve(dataDirectory, versionId, 'Published again by the project owner on the admin page after it was withheld and '
        + 'returned to draft. The owner is responsible for the stored key.', imageStoreDirectory);
      log(`Published ${versionId}.`);
      return { ok: true, phrase, applied: true };
    }
    const preview = await ownerPublish({ dataDirectory, versionIds: [versionId], imageStoreDirectory, log: () => {} });
    if (preview.phrase !== 'PUBLISH 1 ALL') throw new Error('This version is not a publishable practice-pool or corpus draft (its source is not one the owner publication accepts)');
    await ownerPublish({ dataDirectory, versionIds: [versionId], imageStoreDirectory, confirm: preview.phrase, log: () => {} });
    log(`Published ${versionId}.`);
    return { ok: true, phrase, applied: true };
  }
  if (action === 'WITHHOLD') {
    await withRuntime(dataDirectory, version.schema_version, async (origin) => {
      const manager = await session(origin, 'bankManager');
      await manager(`/api/${prefix}/question-versions/${versionId}/quarantine`,
        { expectedRevision: version.revision, reason: `Withheld by the owner on the admin page: ${reason.trim()}`.slice(0, 4_000) }, key('quarantine'));
    });
    log(`Withheld ${versionId}.`);
    return { ok: true, phrase, applied: true };
  }
  // QUARANTINED never goes straight to APPROVED: it returns to a draft (the Bank's IN_REVIEW) and waits for Publish.
  await withRuntime(dataDirectory, version.schema_version, async (origin) => {
    const author = await session(origin, 'author');
    await author(`/api/${prefix}/question-versions/${versionId}/submit-review`, { expectedRevision: version.revision }, key('submit'));
  });
  log(`Returned ${versionId} to DRAFT. Check it, then press Publish to serve it again.`);
  return { ok: true, phrase, applied: true };
}

export async function bulkChangeQuestions({
  dataDirectory,
  versionIds,
  action,
  reason = null,
  keepOneOfTwins = false,
  confirm,
  imageStoreDirectory = process.env.TSA_IMAGE_STORE_DIRECTORY ?? path.join(ROOT, '.local', 'track-b-images'),
  log = (line) => process.stdout.write(`${line}\n`),
}) {
  const uniqueIds = [...new Set(Array.isArray(versionIds) ? versionIds : [])];
  if (uniqueIds.length === 0 || !uniqueIds.every((id) => UUID.test(id ?? ''))) {
    throw new TypeError('--versions must contain one or more question version UUIDs');
  }
  if (!['PUBLISH', 'WITHHOLD', 'RESTORE'].includes(action)) {
    throw new TypeError('Bulk action must be PUBLISH, WITHHOLD, or RESTORE');
  }
  if (action === 'PUBLISH') {
    const result = await ownerPublish({ dataDirectory, versionIds: uniqueIds, keepOneOfTwins, confirm, imageStoreDirectory, log });
    return { ok: true, phrase: result.phrase, applied: confirm !== undefined, count: uniqueIds.length };
  }
  if (action === 'WITHHOLD' && (typeof reason !== 'string' || reason.trim().length < 5)) {
    throw new TypeError('Withholding needs a --reason of at least 5 characters');
  }

  const targets = [];
  const database = await startPersistentPostgres(dataDirectory);
  try {
    for (const versionId of uniqueIds) {
      const loaded = await withTransaction(database.ownerPool, (client) => loadCorrectionTarget(client, versionId));
      const problem = questionChangeProblem(action, loaded.version);
      if (problem) {
        const message = `Cannot ${action.toLowerCase()} ${versionId}: ${problem}.`;
        log(message);
        return { ok: false, problem: message, phrase: null, applied: false };
      }
      targets.push(loaded.version);
    }
  } finally {
    await database.stop();
  }

  const phrase = `${action} ${uniqueIds.length} QUESTIONS`;
  log(`Bulk ${action.toLowerCase()}: ${uniqueIds.length} question version(s) ready.`);
  if (confirm === undefined) {
    log(`Dry run only. To apply, run again with --confirm "${phrase}".`);
    return { ok: true, phrase, applied: false, count: uniqueIds.length };
  }
  if (confirm !== phrase) throw new Error(`Confirmation does not match. Expected exactly: "${phrase}"`);

  const backupDb = await startPersistentPostgres(dataDirectory);
  try { await backupLocalDatabase({ connectionConfig: backupDb.connectionConfig, directory: `${dataDirectory}-backups` }); }
  finally { await backupDb.stop(); }

  // Boot ONE runtime with all three protocols enabled so mixed question/1, question/2, question/3 batches succeed together.
  const runtime = await createTrackBRuntime({
    env: {
      NODE_ENV: 'development',
      LOCAL_SYNTHETIC_ONLY: 'true',
      LOCAL_STUDENT_ENABLED: 'true',
      LOCAL_NUMERIC_PRACTICE_ENABLED: 'true',
      LOCAL_CLOZE_MATCHING_ENABLED: 'true',
    },
    dataDirectory,
    port: 0,
  });
  try {
    const actor = await session(runtime.origin, action === 'WITHHOLD' ? 'bankManager' : 'author');
    for (const version of targets) {
      const prefix = ROUTE_PREFIX[version.schema_version];
      const key = `bulk-${action.toLowerCase()}-${version.id}-${version.revision}`;
      if (action === 'WITHHOLD') {
        await actor(`/api/${prefix}/question-versions/${version.id}/quarantine`, {
          expectedRevision: version.revision,
          reason: `Withheld by the owner on the admin page: ${reason.trim()}`.slice(0, 4_000),
        }, key);
      } else {
        await actor(`/api/${prefix}/question-versions/${version.id}/submit-review`, {
          expectedRevision: version.revision,
        }, key);
      }
    }
  } finally {
    await runtime.close();
  }
  log(`${action === 'WITHHOLD' ? 'Withheld' : 'Restored to DRAFT'} ${uniqueIds.length} question(s).`);
  return { ok: true, phrase, applied: true, count: uniqueIds.length };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2), options = {};
  const usage = 'Usage: npm run bank:question -- --version <uuid> (--publish | --withhold --reason "..." | --restore | --section MATH|READING|SCIENCE) [--confirm "<phrase>"]\n'
    + '       npm run bank:question -- --versions <uuid,uuid,...> (--publish [--keep-one-of-twins] | --withhold --reason "..." | --restore) [--confirm "<phrase>"]\n'
    + '       npm run bank:question -- --carry-ratings [--confirm "<phrase>"]\n'
    + '       npm run bank:question -- --taxonomy-version <uuid> (--version <uuid> | --from-taxonomy <uuid> [--section MATH|READING|SCIENCE] [--types TYPE,...]) [--confirm "<phrase>"]\n';
  for (let index = 0; index < args.length; index += 1) {
    const value = args[index], next = args[index + 1];
    if (value === '--publish') options.action = 'PUBLISH';
    else if (value === '--withhold') options.action = 'WITHHOLD';
    else if (value === '--restore') options.action = 'RESTORE';
    else if (value === '--keep-one-of-twins') options.keepOneOfTwins = true;
    else if (value === '--section' && typeof next === 'string') { options.action = 'MOVE'; options.section = next; index += 1; }
    else if (value === '--version' && typeof next === 'string') { options.versionId = next; index += 1; }
    else if (value === '--versions' && typeof next === 'string') { options.versionIds = next.split(',').filter(Boolean); index += 1; }
    else if (value === '--reason' && typeof next === 'string') { options.reason = next; index += 1; }
    else if (value === '--confirm' && typeof next === 'string') { options.confirm = next; index += 1; }
    else if (value === '--carry-ratings') options.carry = true;
    else if (value === '--taxonomy-version' && typeof next === 'string') { options.taxonomyVersionId = next; index += 1; }
    else if (value === '--from-taxonomy' && typeof next === 'string') { options.fromTaxonomy = next; index += 1; }
    else if (value === '--types' && typeof next === 'string') { options.types = next.split(',').map((type) => type.trim()).filter(Boolean); index += 1; }
    else { process.stderr.write(usage); process.exit(1); }
  }
  if (options.carry) {
    try {
      await carryMovedRatings({ dataDirectory: process.env.TRACK_B_DATA_DIRECTORY ?? path.join(ROOT, '.local', 'track-b'), confirm: options.confirm });
    } catch (error) {
      process.stderr.write(`Carrying ratings stopped: ${error.message}\n`);
      process.exitCode = 1;
    }
  } else if (options.versionIds) {
    try {
      const dataDirectory = process.env.TRACK_B_DATA_DIRECTORY ?? path.join(ROOT, '.local', 'track-b');
      const result = await bulkChangeQuestions({ ...options, dataDirectory });
      if (!result.ok) process.exitCode = 2;
    } catch (error) {
      process.stderr.write(`Bulk question change stopped: ${error.message}\nBackups taken before changes are in .local/track-b-backups/.\n`);
      process.exitCode = 1;
    }
  } else {
  const taxonomyMove = options.taxonomyVersionId !== undefined;
  if (taxonomyMove ? !['MOVE', undefined].includes(options.action) || (options.versionId === undefined) === (options.fromTaxonomy === undefined)
    : !options.action || !options.versionId || options.fromTaxonomy !== undefined || options.types !== undefined) { process.stderr.write(usage); process.exit(1); }
  try {
    const dataDirectory = process.env.TRACK_B_DATA_DIRECTORY ?? path.join(ROOT, '.local', 'track-b');
    const result = taxonomyMove
      ? await moveToTaxonomy({ dataDirectory, taxonomyVersionId: options.taxonomyVersionId, versionIds: options.versionId ? [options.versionId] : null,
        fromTaxonomy: options.fromTaxonomy ?? null, section: options.section ?? null, types: options.types ?? null, confirm: options.confirm })
      : await changeQuestion({ ...options, dataDirectory });
    if (!result.ok) process.exitCode = 2;
  } catch (error) {
    process.stderr.write(`Question change stopped: ${error.message}\nBackups taken before changes are in .local/track-b-backups/.\n`);
    process.exitCode = 1;
  }
  }
}
