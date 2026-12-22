import { createHash, randomUUID } from 'node:crypto';
import { withTransaction } from '../modules/database/pool.mjs';
import { LOCAL_SYNTHETIC_ACTORS } from '../modules/identity/local-synthetic.mjs';
import { LOCAL_SOURCE_TITLE } from './seed.mjs';

/**
 * Compute a deterministic fingerprint of the source Bank's published/workflow/rights/asset state.
 * Used on persistent serving-DB startup to skip unnecessary Bank syncs when nothing changed.
 */
export async function computeBankFingerprint(pool) {
  const { rows: [row] } = await pool.query(`
    SELECT jsonb_build_object(
      'migrations', COALESCE((SELECT jsonb_agg(version ORDER BY version) FROM tsa_meta.schema_migrations WHERE version <> '038_persistent_serving_guests.sql'), '[]'::jsonb),
      'bankState', (SELECT eligibility_revision FROM tsa.bank_state WHERE id = 1),
      'questions', COALESCE((SELECT jsonb_agg(jsonb_build_array(id, eligible_version_id) ORDER BY id) FROM tsa.questions), '[]'::jsonb),
      'workflow', COALESCE((SELECT jsonb_agg(jsonb_build_array(question_version_id, state, revision, approved_review_id) ORDER BY question_version_id) FROM tsa.question_workflow), '[]'::jsonb),
      'rights', COALESCE((SELECT jsonb_agg(jsonb_build_array(source_version_id, decision_id, revision) ORDER BY source_version_id) FROM tsa.source_rights), '[]'::jsonb),
      'images', COALESCE((SELECT jsonb_agg(jsonb_build_array(asset_code, status) ORDER BY asset_code) FROM tsa.image_assets), '[]'::jsonb),
      'inspections', COALESCE((SELECT jsonb_agg(asset_version_id ORDER BY asset_version_id) FROM tsa_private.asset_inspections), '[]'::jsonb),
      'bundles', COALESCE((SELECT jsonb_agg(id ORDER BY id) FROM tsa.bundles), '[]'::jsonb),
      'duplicates', COALESCE((SELECT jsonb_agg(jsonb_build_array(id, resolution) ORDER BY id) FROM tsa.duplicate_relations), '[]'::jsonb),
      'topicLabels', COALESCE((SELECT jsonb_agg(id ORDER BY id) FROM tsa.question_topic_labels), '[]'::jsonb),
      'originalPapers', jsonb_build_array(
        COALESCE((SELECT jsonb_agg(id ORDER BY id) FROM tsa.original_paper_slots), '[]'::jsonb),
        COALESCE((SELECT jsonb_agg(id ORDER BY id) FROM tsa.original_paper_offerings), '[]'::jsonb),
        COALESCE((SELECT jsonb_agg(offering_id ORDER BY offering_id) FROM tsa.original_paper_withdrawals), '[]'::jsonb),
        COALESCE((SELECT jsonb_agg(id ORDER BY id) FROM tsa.original_paper_full_tests), '[]'::jsonb),
        COALESCE((SELECT jsonb_agg(full_test_id ORDER BY full_test_id) FROM tsa.original_paper_full_test_withdrawals), '[]'::jsonb))
    )::text AS payload
  `);
  return `sha256:${createHash('sha256').update(row.payload).digest('hex')}`;
}

async function readRows(client, sql) {
  return (await client.query(sql)).rows;
}

async function insertMissingByPopulate(targetClient, table, rows, conflictColumns, { returningId = null } = {}) {
  if (!rows.length) return [];
  const conflict = conflictColumns.join(', ');
  const sql = returningId
    ? `INSERT INTO ${table}
       SELECT (jsonb_populate_record(NULL::${table}, r)).*
         FROM jsonb_array_elements($1::jsonb) AS r
       ON CONFLICT (${conflict}) DO NOTHING
       RETURNING ${returningId} AS id`
    : `INSERT INTO ${table}
       SELECT (jsonb_populate_record(NULL::${table}, r)).*
         FROM jsonb_array_elements($1::jsonb) AS r
       ON CONFLICT (${conflict}) DO NOTHING`;
  const result = await targetClient.query(sql, [JSON.stringify(rows)]);
  return returningId ? result.rows.map((row) => row.id) : [];
}

/**
 * Incrementally synchronize Bank content/workflow/rights deltas from `sourceOwnerPool`
 * into an existing persistent `servingOwnerPool` without altering any `question_versions`
 * or `forms`/`attempts`/`answers` rows already present on the serving DB.
 */
export async function syncBankIntoServingDb({ servingOwnerPool, sourceOwnerPool }) {
  const source = await withTransaction(sourceOwnerPool, async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    return {
      sources: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.sources t ORDER BY id'),
      sourceVersions: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.source_versions t ORDER BY source_id, version_no'),
      rightsDecisions: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.rights_decisions t ORDER BY created_at, id'),
      sourceRights: await readRows(client, 'SELECT * FROM tsa.source_rights ORDER BY source_version_id'),
      assetVersions: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.asset_versions t ORDER BY id'),
      assetInspections: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa_private.asset_inspections t ORDER BY asset_version_id'),
      imageAssets: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.image_assets t ORDER BY asset_code'),
      imageAssetRaw: await readRows(client, 'SELECT asset_code, status, retired_at FROM tsa.image_assets ORDER BY asset_code'),
      imageAssetVersions: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.image_asset_versions t ORDER BY asset_version_id'),
      imageAssetCounters: await readRows(client, 'SELECT area, last_number FROM tsa.image_asset_counters ORDER BY area'),
      taxonomyVersions: await readRows(client, 'SELECT to_jsonb(t) - \'creation_xid\' AS row FROM tsa.taxonomy_versions t ORDER BY created_at, id'),
      taxonomyNodes: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.taxonomy_nodes t ORDER BY taxonomy_version_id, code'),
      stimuli: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.stimuli t ORDER BY id'),
      stimulusVersions: await readRows(client, 'SELECT to_jsonb(t) - \'creation_xid\' AS row FROM tsa.stimulus_versions t ORDER BY created_at, id'),
      stimulusSources: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.stimulus_sources t ORDER BY stimulus_version_id, source_version_id'),
      stimulusAssets: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.stimulus_assets t ORDER BY stimulus_version_id, asset_version_id'),
      questions: await readRows(client, 'SELECT id, eligible_version_id, created_at FROM tsa.questions ORDER BY id'),
      questionVersions: await readRows(client, `
        SELECT (to_jsonb(t) - 'creation_xid')
          || jsonb_build_object('authored_created_at', COALESCE(t.authored_created_at, to_char(t.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))) AS row
          FROM tsa.question_versions t
         ORDER BY t.question_id, t.version_no`),
      questionSecrets: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa_private.question_secrets t ORDER BY question_version_id'),
      questionTaxonomy: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.question_taxonomy t ORDER BY question_version_id'),
      questionProvenance: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.question_provenance t ORDER BY question_version_id, ordinal'),
      questionAssets: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.question_assets t ORDER BY question_version_id, asset_version_id, purpose'),
      validationRuns: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.validation_runs t ORDER BY created_at, id'),
      topicLabels: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.question_topic_labels t ORDER BY created_at, id'),
      reviews: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.reviews t ORDER BY created_at, id'),
      deliveryChecks: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa_private.question_delivery_checks t ORDER BY question_version_id'),
      sourceDependencies: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa_private.question_source_dependencies t ORDER BY question_version_id, source_version_id'),
      questionWorkflow: await readRows(client, 'SELECT * FROM tsa.question_workflow ORDER BY question_version_id'),
      bundles: await readRows(client, 'SELECT to_jsonb(t) - \'creation_xid\' AS row FROM tsa.bundles t ORDER BY created_at, id'),
      bundleMembers: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.bundle_members t ORDER BY bundle_id, ordinal'),
      duplicateGroups: await readRows(client, 'SELECT id, reason, confirmed_by, merged_into_id, created_at FROM tsa.duplicate_groups ORDER BY created_at, id'),
      duplicateGroupMembers: await readRows(client, 'SELECT group_id, question_id FROM tsa.duplicate_group_members ORDER BY question_id'),
      duplicateRelations: await readRows(client, 'SELECT * FROM tsa.duplicate_relations ORDER BY created_at, id'),
      bankState: (await readRows(client, 'SELECT eligibility_revision FROM tsa.bank_state WHERE id = 1'))[0] ?? null,
      papers: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.original_papers t ORDER BY created_at, id'),
      paperSections: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.original_paper_sections t ORDER BY paper_id, section'),
      paperSlots: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.original_paper_slots t ORDER BY recorded_at, id'),
      paperOfferings: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.original_paper_offerings t ORDER BY published_at, id'),
      paperWithdrawals: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.original_paper_withdrawals t ORDER BY withdrawn_at, offering_id'),
      fullTests: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.original_paper_full_tests t ORDER BY created_at, id'),
      fullTestWithdrawals: await readRows(client, 'SELECT to_jsonb(t) AS row FROM tsa.original_paper_full_test_withdrawals t ORDER BY withdrawn_at, full_test_id'),
    };
  });

  const extract = (rows) => rows.map((entry) => entry.row);

  return withTransaction(servingOwnerPool, async (target) => {
    const targetSyntheticSources = new Set((await target.query(
      'SELECT id FROM tsa.sources WHERE title = $1 AND created_by = $2',
      [LOCAL_SOURCE_TITLE, LOCAL_SYNTHETIC_ACTORS.author.id],
    )).rows.map((r) => r.id));
    const skippedSourceIds = new Set();
    const skippedSourceVersionIds = new Set();
    if (targetSyntheticSources.size > 0) {
      const sourceSyntheticIds = extract(source.sources)
        .filter((s) => s.title === LOCAL_SOURCE_TITLE
          && s.created_by === LOCAL_SYNTHETIC_ACTORS.author.id
          && !targetSyntheticSources.has(s.id))
        .map((s) => s.id);
      if (sourceSyntheticIds.length > 0) {
        const candidateVersionIds = new Set(extract(source.sourceVersions)
          .filter((sv) => sourceSyntheticIds.includes(sv.source_id))
          .map((sv) => sv.id));
        const referenced = extract(source.sourceDependencies).some((d) => candidateVersionIds.has(d.source_version_id))
          || extract(source.stimulusSources).some((s) => candidateVersionIds.has(s.source_version_id))
          || extract(source.assetVersions).some((a) => candidateVersionIds.has(a.source_version_id));
        if (!referenced) {
          for (const id of sourceSyntheticIds) skippedSourceIds.add(id);
          for (const id of candidateVersionIds) skippedSourceVersionIds.add(id);
        }
      }
    }

    await insertMissingByPopulate(target, 'tsa.sources', extract(source.sources).filter((s) => !skippedSourceIds.has(s.id)), ['id']);
    await insertMissingByPopulate(target, 'tsa.source_versions', extract(source.sourceVersions).filter((sv) => !skippedSourceVersionIds.has(sv.id)), ['id']);
    await insertMissingByPopulate(target, 'tsa.rights_decisions', extract(source.rightsDecisions).filter((rd) => !skippedSourceVersionIds.has(rd.source_version_id)), ['id']);

    for (const sr of source.sourceRights) {
      if (skippedSourceVersionIds.has(sr.source_version_id)) continue;
      await target.query(
        `INSERT INTO tsa.source_rights (source_version_id, decision_id, revision, updated_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (source_version_id) DO UPDATE
           SET decision_id = EXCLUDED.decision_id,
               revision = EXCLUDED.revision,
               updated_at = EXCLUDED.updated_at
          WHERE tsa.source_rights.decision_id IS DISTINCT FROM EXCLUDED.decision_id
             OR tsa.source_rights.revision IS DISTINCT FROM EXCLUDED.revision`,
        [sr.source_version_id, sr.decision_id, sr.revision, sr.updated_at],
      );
    }

    await insertMissingByPopulate(target, 'tsa.asset_versions', extract(source.assetVersions), ['id']);
    // Images are delivered only once inspected (tsa.bank_asset_inspected), so the inspections travel with the assets.
    await insertMissingByPopulate(target, 'tsa_private.asset_inspections', extract(source.assetInspections), ['asset_version_id']);
    await insertMissingByPopulate(target, 'tsa.image_assets', extract(source.imageAssets), ['asset_code']);
    await insertMissingByPopulate(target, 'tsa.image_asset_versions', extract(source.imageAssetVersions), ['asset_version_id']);
    for (const c of source.imageAssetCounters) {
      await target.query(
        `INSERT INTO tsa.image_asset_counters (area, last_number) VALUES ($1, $2)
         ON CONFLICT (area) DO UPDATE SET last_number = GREATEST(tsa.image_asset_counters.last_number, EXCLUDED.last_number)`,
        [c.area, c.last_number],
      );
    }

    const newTaxIds = new Set(await insertMissingByPopulate(target, 'tsa.taxonomy_versions', extract(source.taxonomyVersions), ['id'], { returningId: 'id' }));
    if (newTaxIds.size > 0) {
      await insertMissingByPopulate(
        target,
        'tsa.taxonomy_nodes',
        extract(source.taxonomyNodes).filter((row) => newTaxIds.has(row.taxonomy_version_id)),
        ['taxonomy_version_id', 'code'],
      );
    }

    await insertMissingByPopulate(target, 'tsa.stimuli', extract(source.stimuli), ['id']);
    const newStimulusIds = new Set(await insertMissingByPopulate(target, 'tsa.stimulus_versions', extract(source.stimulusVersions), ['id'], { returningId: 'id' }));
    if (newStimulusIds.size > 0) {
      await insertMissingByPopulate(
        target,
        'tsa.stimulus_sources',
        extract(source.stimulusSources).filter((row) => newStimulusIds.has(row.stimulus_version_id)),
        ['stimulus_version_id', 'source_version_id'],
      );
      await insertMissingByPopulate(
        target,
        'tsa.stimulus_assets',
        extract(source.stimulusAssets).filter((row) => newStimulusIds.has(row.stimulus_version_id)),
        ['stimulus_version_id', 'asset_version_id'],
      );
    }

    for (const q of source.questions) {
      await target.query(
        'INSERT INTO tsa.questions (id, eligible_version_id, created_at) VALUES ($1, NULL, $2) ON CONFLICT (id) DO NOTHING',
        [q.id, q.created_at],
      );
    }

    const newVersionIds = new Set(await insertMissingByPopulate(
      target,
      'tsa.question_versions',
      extract(source.questionVersions),
      ['id'],
      { returningId: 'id' },
    ));
    if (newVersionIds.size > 0) {
      const onlyNew = (rows) => rows.filter((row) => newVersionIds.has(row.question_version_id));
      await insertMissingByPopulate(target, 'tsa_private.question_secrets', onlyNew(extract(source.questionSecrets)), ['question_version_id']);
      await insertMissingByPopulate(target, 'tsa.question_taxonomy', onlyNew(extract(source.questionTaxonomy)), ['question_version_id', 'node_code']);
      await insertMissingByPopulate(target, 'tsa.question_provenance', onlyNew(extract(source.questionProvenance)), ['question_version_id', 'ordinal']);
      await insertMissingByPopulate(target, 'tsa.question_assets', onlyNew(extract(source.questionAssets)), ['question_version_id', 'asset_version_id', 'purpose']);
    }

    await insertMissingByPopulate(target, 'tsa.validation_runs', extract(source.validationRuns), ['id']);
    await insertMissingByPopulate(target, 'tsa.question_topic_labels', extract(source.topicLabels), ['id']);
    await insertMissingByPopulate(target, 'tsa.reviews', extract(source.reviews), ['id']);
    await insertMissingByPopulate(target, 'tsa_private.question_delivery_checks', extract(source.deliveryChecks), ['question_version_id']);
    await insertMissingByPopulate(target, 'tsa_private.question_source_dependencies', extract(source.sourceDependencies), ['question_version_id', 'source_version_id']);

    for (const wf of source.questionWorkflow) {
      await target.query(
        `INSERT INTO tsa.question_workflow (question_version_id, state, revision, approved_review_id, quarantine_reason, updated_at)
         VALUES ($1, $2::tsa.workflow_state, $3, $4, $5, $6)
         ON CONFLICT (question_version_id) DO UPDATE
           SET state = EXCLUDED.state,
               revision = EXCLUDED.revision,
               approved_review_id = EXCLUDED.approved_review_id,
               quarantine_reason = EXCLUDED.quarantine_reason,
               updated_at = EXCLUDED.updated_at
          WHERE tsa.question_workflow.state IS DISTINCT FROM EXCLUDED.state
             OR tsa.question_workflow.revision IS DISTINCT FROM EXCLUDED.revision
             OR tsa.question_workflow.approved_review_id IS DISTINCT FROM EXCLUDED.approved_review_id
             OR tsa.question_workflow.quarantine_reason IS DISTINCT FROM EXCLUDED.quarantine_reason`,
        [wf.question_version_id, wf.state, wf.revision, wf.approved_review_id, wf.quarantine_reason, wf.updated_at],
      );
    }

    // Now that image_asset_references reflect updated workflow states, retire retired assets if needed.
    for (const img of source.imageAssetRaw) {
      if (img.status === 'RETIRED') {
        await target.query(
          `UPDATE tsa.image_assets SET status = 'RETIRED', retired_at = $2
            WHERE asset_code = $1 AND status = 'ACTIVE'`,
          [img.asset_code, img.retired_at],
        );
      }
    }

    const newBundleIds = new Set(await insertMissingByPopulate(target, 'tsa.bundles', extract(source.bundles), ['id'], { returningId: 'id' }));
    if (newBundleIds.size > 0) {
      await insertMissingByPopulate(
        target,
        'tsa.bundle_members',
        extract(source.bundleMembers).filter((row) => newBundleIds.has(row.bundle_id)),
        ['bundle_id', 'ordinal'],
      );
    }

    // Sync equivalence groups cleanly preserving monotonic triggers.
    for (const g of source.duplicateGroups) {
      await target.query(
        `INSERT INTO tsa.duplicate_groups (id, reason, confirmed_by, merged_into_id, created_at)
         VALUES ($1, $2, $3, NULL, $4)
         ON CONFLICT (id) DO NOTHING`,
        [g.id, g.reason, g.confirmed_by, g.created_at],
      );
    }
    for (const m of source.duplicateGroupMembers) {
      await target.query(
        `INSERT INTO tsa.duplicate_group_members (group_id, question_id)
         VALUES ($1, $2)
         ON CONFLICT (question_id) DO NOTHING`,
        [m.group_id, m.question_id],
      );
    }
    for (const g of source.duplicateGroups) {
      if (g.merged_into_id) {
        await target.query(
          `UPDATE tsa.duplicate_groups SET merged_into_id = $2
            WHERE id = $1 AND merged_into_id IS NULL`,
          [g.id, g.merged_into_id],
        );
      }
    }
    for (const m of source.duplicateGroupMembers) {
      await target.query(
        `UPDATE tsa.duplicate_group_members SET group_id = $2
          WHERE question_id = $1 AND group_id IS DISTINCT FROM $2`,
        [m.question_id, m.group_id],
      );
    }
    for (const rel of source.duplicateRelations) {
      await target.query(
        `INSERT INTO tsa.duplicate_relations (id, left_version_id, right_version_id, kind, evidence, resolution, detector_version, resolved_by, resolution_evidence, created_at)
         VALUES ($1, $2, $3, $4::tsa.duplicate_kind, $5::jsonb, 'OPEN', $6, NULL, NULL, $7)
         ON CONFLICT (id) DO NOTHING`,
        [rel.id, rel.left_version_id, rel.right_version_id, rel.kind, JSON.stringify(rel.evidence), rel.detector_version, rel.created_at],
      );
      if (rel.resolution !== 'OPEN') {
        await target.query(
          `UPDATE tsa.duplicate_relations
              SET resolution = $2::tsa.duplicate_resolution,
                  resolved_by = $3,
                  resolution_evidence = $4::jsonb
            WHERE id = $1 AND resolution = 'OPEN'`,
          [rel.id, rel.resolution, rel.resolved_by, JSON.stringify(rel.resolution_evidence)],
        );
      }
    }

    let eligibilityUpdates = 0;
    for (const q of source.questions) {
      const updated = await target.query(
        'UPDATE tsa.questions SET eligible_version_id = $2 WHERE id = $1 AND eligible_version_id IS DISTINCT FROM $2',
        [q.id, q.eligible_version_id],
      );
      eligibilityUpdates += updated.rowCount;
    }

    if (source.bankState) {
      await target.query(
        'UPDATE tsa.bank_state SET eligibility_revision = GREATEST(eligibility_revision, $1), updated_at = clock_timestamp() WHERE id = 1',
        [source.bankState.eligibility_revision],
      );
    }

    // Published pre-made papers travel last: their slots and offerings pin question versions synced above.
    await insertMissingByPopulate(target, 'tsa.original_papers', extract(source.papers), ['id']);
    await insertMissingByPopulate(target, 'tsa.original_paper_sections', extract(source.paperSections), ['paper_id', 'section']);
    await insertMissingByPopulate(target, 'tsa.original_paper_slots', extract(source.paperSlots), ['id']);
    const newOfferingIds = await insertMissingByPopulate(target, 'tsa.original_paper_offerings', extract(source.paperOfferings), ['id'], { returningId: 'id' });
    await insertMissingByPopulate(target, 'tsa.original_paper_withdrawals', extract(source.paperWithdrawals), ['offering_id']);
    await insertMissingByPopulate(target, 'tsa.original_paper_full_tests', extract(source.fullTests), ['id']);
    await insertMissingByPopulate(target, 'tsa.original_paper_full_test_withdrawals', extract(source.fullTestWithdrawals), ['full_test_id']);

    return {
      insertedQuestionVersions: newVersionIds.size,
      insertedPaperOfferings: newOfferingIds.length,
      insertedTaxonomyVersions: newTaxIds.size,
      insertedStimulusVersions: newStimulusIds.size,
      insertedBundles: newBundleIds.size,
      eligibilityUpdates,
    };
  });
}

export async function upsertServingDbState(ownerPool, { bankFingerprint = null, synced = false } = {}) {
  return withTransaction(ownerPool, async (client) => {
    const existing = (await client.query(
      'SELECT epoch_id AS "epochId", bank_fingerprint AS "bankFingerprint" FROM tsa_private.serving_db_state WHERE singleton FOR UPDATE',
    )).rows[0] ?? null;
    if (!existing) {
      const epochId = randomUUID();
      await client.query(
        `INSERT INTO tsa_private.serving_db_state (singleton, epoch_id, bank_fingerprint, last_synced_at, last_started_at)
         VALUES (true, $1::uuid, $2::text, CASE WHEN $2::text IS NOT NULL THEN clock_timestamp() ELSE NULL END, clock_timestamp())`,
        [epochId, bankFingerprint],
      );
      return { epochId, bankFingerprint, initialized: true };
    }
    await client.query(
      `UPDATE tsa_private.serving_db_state
          SET bank_fingerprint = COALESCE($1::text, bank_fingerprint),
              last_synced_at = CASE WHEN $2::boolean THEN clock_timestamp() ELSE last_synced_at END,
              last_started_at = clock_timestamp()
        WHERE singleton`,
      [bankFingerprint, synced],
    );
    return {
      epochId: existing.epochId,
      bankFingerprint: bankFingerprint ?? existing.bankFingerprint,
      initialized: false,
    };
  });
}
