import {isReadingExperimentCandidate,parseReadingExperimentConfig,parseShortPracticeConfig,parseTopicPracticeConfig} from './practice-profiles.mjs';
import { randomBytes } from 'node:crypto';
import { SimulationCreationReceiptV3Schema } from '../../../packages/contracts/dist/student-v3.js';
import {
  parseAssemblyManifest,
  runAssemblyReference,
  CreateAttemptSchema,
  CreationReceiptSchema,
  ErrorHttpStatusByCode,
  IdempotencyKeySchema,
} from '../../../packages/contracts/dist/internal.js';
import { buildSpreadManifest } from './difficulty-shaping.mjs';
import { assertReuseWindow, reuseWindowSetting } from './reuse-window.mjs';
import { buildAllocationPlan } from './snapshot-builder.mjs';
import { captureStandaloneManifest } from './candidate-stock.mjs';
import { parseClozeMatchingConfig, parseNumericPracticeConfig, parsePracticeManifest, runPracticeAssembly } from './versioned-contracts.mjs';
import { withTransaction } from '../database/pool.mjs';
import { BankCommandError, jsonDigest, reject, requireActor } from '../bank/common.mjs';

const ROUTE_ONLY_STATUS = Object.freeze({ NOT_FOUND: 404, FORM_NOT_OPEN: 409, FORM_UNAVAILABLE: 410 });
const MAX_REPLAN_ATTEMPTS = 3;
const DEFAULT_LIMITS = Object.freeze({ maxNodes: 50_000, maxUnits: 2_000 });

function parseJsonRecord(value) {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return null; }
  }
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

function safeAlternatives(value) {
  if (!Array.isArray(value)) return [];
  const alternatives = [];
  for (const option of value) {
    if (!option || typeof option !== 'object' || Array.isArray(option)) continue;
    if (option.kind === 'WAIT_FOR_PUBLICATION') {
      alternatives.push({ kind: 'WAIT_FOR_PUBLICATION' });
    } else if (option.kind === 'REVIEW_MODE'
        && typeof option.blueprintVersionId === 'string' && option.requiresRepeatConsent === true) {
      alternatives.push({ kind: 'REVIEW_MODE', blueprintVersionId: option.blueprintVersionId, requiresRepeatConsent: true });
    } else if (option.kind === 'SHORTER_PROFILE'
        && typeof option.blueprintVersionId === 'string' && typeof option.name === 'string') {
      alternatives.push({ kind: 'SHORTER_PROFILE', blueprintVersionId: option.blueprintVersionId, name: option.name });
    }
  }
  return alternatives;
}

function safeSectionDeficits(value) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((deficit) => {
    if (!deficit || typeof deficit.sectionId !== 'string'
        || !Number.isSafeInteger(deficit.missingCount) || deficit.missingCount < 1) return [];
    return [{ sectionId: deficit.sectionId, missingCount: deficit.missingCount }];
  });
}

function sectionDeficitsForFailure(code, manifest) {
  if (!manifest || !['INSUFFICIENT_ELIGIBLE_INVENTORY', 'INSUFFICIENT_UNSEEN_INVENTORY'].includes(code)) return [];
  const excludedQuestions = new Set(manifest.blueprint.excludedQuestionIds);
  const historyQuestions = new Set(manifest.historyQuestionIds);
  const historyGroups = new Set(manifest.historyGroupIds);
  const groupsBySection = new Map(manifest.blueprint.sections.map((section) => [section.id, new Set()]));

  for (const unit of manifest.units) {
    const sectionGroups = groupsBySection.get(unit.sectionId);
    if (!sectionGroups) continue;
    // The reference solver excludes a whole unit when any member is excluded or
    // already seen. Count canonical groups only after applying those same filters.
    if (unit.members.some((member) => excludedQuestions.has(member.questionId)
      || (code === 'INSUFFICIENT_UNSEEN_INVENTORY'
        && (historyQuestions.has(member.questionId) || historyGroups.has(member.groupId))))) continue;
    for (const member of unit.members) sectionGroups.add(member.groupId);
  }

  return manifest.blueprint.sections.flatMap((section) => {
    const missingCount = section.count - (groupsBySection.get(section.id)?.size ?? 0);
    return missingCount > 0 ? [{ sectionId: section.id, missingCount }] : [];
  });
}

function errorDetails(code, result, blueprintVersionId, reuseMode = 'NEW_ONLY') {
  const source = parseJsonRecord(result?.details) ?? result ?? {};
  if (code === 'CONCURRENT_ATTEMPT_EXISTS') {
    return typeof source.attemptId === 'string' ? { existingAttemptId: source.attemptId }
      : typeof source.existingAttemptId === 'string' ? { existingAttemptId: source.existingAttemptId } : {};
  }
  if (code === 'INSUFFICIENT_ELIGIBLE_INVENTORY' || code === 'INSUFFICIENT_UNSEEN_INVENTORY') {
    return {
      blueprintVersionId,
      reuseMode,
      sectionDeficits: safeSectionDeficits(source.sectionDeficits),
      alternatives: safeAlternatives(source.alternatives),
    };
  }
  if (code === 'SEARCH_EXHAUSTED') {
    return { blueprintVersionId, reuseMode };
  }
  return {};
}

function failCommand(code, result, blueprintVersionId, reuseMode = 'NEW_ONLY') {
  const status = ErrorHttpStatusByCode[code] ?? ROUTE_ONLY_STATUS[code];
  if (!status) reject(503, 'TEMPORARILY_UNAVAILABLE');
  const error = new BankCommandError(status, code);
  const details = errorDetails(code, result, blueprintVersionId, reuseMode);
  if (Object.keys(details).length) error.details = details;
  throw error;
}

function success(receipt, replayed) {
  const parsed = CreationReceiptSchema.safeParse(receipt);
  if (!parsed.success) reject(503, 'TEMPORARILY_UNAVAILABLE');
  return { status: 201, body: parsed.data, replayed };
}

function randomSeed() {
  return randomBytes(4).readUInt32BE(0);
}

function isReadingExperimentUnit(unit) {
  if (!unit || unit.members?.length !== 10) return false;
  const counts={M1:0,M2:0,M3:0};
  for(const member of unit.members){
    if(!Object.hasOwn(counts,member.cognitiveLevel))return false;
    counts[member.cognitiveLevel]+=1;
  }
  return counts.M1===4&&counts.M2===3&&counts.M3===3;
}

function restrictReadingExperimentUnits(captured) {
  const units=captured.manifest.units.filter(isReadingExperimentUnit);
  const unitIds=new Set(units.map(unit=>unit.id));
  const sourceIds=new Set(units.flatMap(unit=>unit.members.flatMap(member=>member.sourceIds)));
  const manifest={...captured.manifest,units,
    rightsVersions:captured.manifest.rightsVersions.filter(rights=>sourceIds.has(rights.sourceId)),
    conflicts:captured.manifest.conflicts.filter(edge=>unitIds.has(edge.leftUnitId)&&unitIds.has(edge.rightUnitId))};
  const parsed=parseAssemblyManifest(manifest);
  return {...captured,...parsed,result:runAssemblyReference(parsed.manifest)};
}

function isRetryableTransactionConflict(error) {
  return error?.code === '40001' || error?.code === '40P01';
}

function isActiveAttemptConstraint(error) {
  return error?.code === '23505' && error?.constraint === 'uq_one_active_attempt_per_user';
}

function isPostgresError(error) {
  return typeof error?.code === 'string' && /^[0-9A-Z]{5}$/.test(error.code);
}

function mapPostgresError(error) {
  if (error.code === '42501') reject(403, 'FORBIDDEN');
  if (error.code === '22023') reject(422, 'VALIDATION_ERROR');
  if (error.code === '0A000') reject(422, 'UNSUPPORTED_TYPE');
  reject(503, 'TEMPORARILY_UNAVAILABLE');
}

function statusResult(value) {
  const result = parseJsonRecord(value);
  if (!result || typeof result.status !== 'string') reject(503, 'TEMPORARILY_UNAVAILABLE');
  return result;
}

function isDifficultyShapableBlueprint(blueprint) {
  if (!blueprint || typeof blueprint !== 'object') return false;
  if (blueprint.profileKind === 'FULL_SIMULATION') return true;
  if (blueprint.profileKind !== 'INDEPENDENT_PRACTICE' || !Array.isArray(blueprint.sections) || blueprint.sections.length !== 1) return false;
  if (!Array.isArray(blueprint.quotas) || blueprint.quotas.length !== 0) return false;
  const sec = blueprint.sections[0];
  return (sec.section === 'MATH' && sec.id === 'math-section-test' && sec.count === 40 && sec.durationSeconds === 3600)
    || (sec.section === 'READING' && sec.id === 'reading-section-test' && sec.count === 20 && sec.durationSeconds === 1800)
    || (sec.section === 'SCIENCE' && sec.id === 'science-section-test' && sec.count === 40 && sec.durationSeconds === 3600);
}

export function createAllocationService({ examPool, identityService, limits = DEFAULT_LIMITS, enableReviewPractice = false, enableFixedPractice = false, enableShortPractice = false, enableReadingExperiment = false, enableTopicPractice = false, enableNumericPractice = false, enableFullSimulation = false, enableMixedSimulation = false, enableClozeMatching = false, enableDifficultyShaping = false, reuseWindowAttempts = null } = {}) {
  if (!examPool || typeof examPool.connect !== 'function') throw new TypeError('examPool is required');
  assertReuseWindow(reuseWindowAttempts);
  if (!identityService || typeof identityService.mayPerform !== 'function') throw new TypeError('identityService is required');
  if (typeof enableShortPractice !== 'boolean') throw new TypeError('Short practice opt-in must be boolean');
  if (typeof enableReadingExperiment !== 'boolean') throw new TypeError('Reading experiment opt-in must be boolean');
  if (typeof enableFixedPractice !== 'boolean') throw new TypeError('Fixed practice opt-in must be boolean');
  if (typeof enableReviewPractice !== 'boolean') throw new TypeError('Review practice opt-in must be boolean');
  if (typeof enableClozeMatching !== 'boolean') throw new TypeError('Cloze/matching opt-in must be boolean');
  if (typeof enableDifficultyShaping !== 'boolean') throw new TypeError('Difficulty shaping opt-in must be boolean');
  const success = (receipt, replayed) => { const parsed=(enableFullSimulation ? SimulationCreationReceiptV3Schema : CreationReceiptSchema).safeParse(receipt); if (!parsed.success) reject(503,'TEMPORARILY_UNAVAILABLE'); return {status:201,body:parsed.data,replayed}; };
  const fixedLimits = Object.freeze({ ...limits });

  async function runCheck(principal, key, requestHash, blueprintVersionId) {
    return withTransaction(examPool, async (client) => {
      await client.query("SELECT set_config('tsa.local_user_id',$1,true)", [principal.userId]);
      const result = await client.query(
        'SELECT tsa.assembly_creation_check($1,$2,$3) AS result', [key, requestHash, blueprintVersionId]);
      return statusResult(result.rows[0]?.result);
    }, { role: 'tsa_exam', enableNumericPractice, enableFullSimulation, enableMixedSimulation, enableClozeMatching });
  }

  async function runReceipt(principal, key, requestHash) {
    return withTransaction(examPool, async (client) => {
      await client.query("SELECT set_config('tsa.local_user_id',$1,true)", [principal.userId]);
      const result = await client.query('SELECT tsa.assembly_receipt($1,$2) AS result', [key, requestHash]);
      const value = result.rows[0]?.result;
      return value === null || value === undefined ? null : statusResult(value);
    }, { role: 'tsa_exam', enableNumericPractice, enableFullSimulation, enableMixedSimulation, enableClozeMatching });
  }

  async function runCommit(principal, key, requestHash, plan, { difficultyShaped = false, reuseWindow = null } = {}) {
    return withTransaction(examPool, async (client) => {
      await client.query("SELECT set_config('tsa.local_user_id',$1,true)", [principal.userId]);
      await client.query("SELECT set_config('tsa.reuse_window_attempts',$1,true)", [reuseWindowSetting(plan.manifest.reuseMode, reuseWindow)]);
      await client.query("SELECT set_config('tsa.enable_short_practice',$1,true)",[String(enableShortPractice && plan.manifest.reuseMode==='NEW_ONLY' && Boolean(parseShortPracticeConfig(plan.manifest.blueprint)))]);
      await client.query("SELECT set_config('tsa.enable_reading_experiment',$1,true)",[String(enableReadingExperiment && plan.manifest.reuseMode==='NEW_ONLY' && Boolean(parseReadingExperimentConfig(plan.manifest.blueprint)))]);
      await client.query("SELECT set_config('tsa.enable_difficulty_shaping',$1,true)", [String(enableDifficultyShaping && difficultyShaped && plan.manifest.reuseMode === 'NEW_ONLY' && plan.result?.status === 'SUCCESS')]);
      await client.query("SELECT set_config('tsa.enable_topic_practice',$1,true),set_config('tsa.topic_practice_profile_id',$2,true)",
        [String(enableTopicPractice), enableTopicPractice ? plan.manifest.blueprintVersionId : '']);
      const result = await client.query(
        enableFullSimulation ? 'SELECT tsa.assembly_commit_simulation($1,$2,$3::jsonb) AS result' : 'SELECT tsa.assembly_commit_personal($1,$2,$3::jsonb) AS result',
        [key, requestHash, JSON.stringify(plan)]);
      return statusResult(result.rows[0]?.result);
    }, { role: 'tsa_exam', enableNumericPractice, enableFullSimulation, enableMixedSimulation, enableClozeMatching });
  }

  async function tryShapeCaptured(principal, captured) {
    if (!enableDifficultyShaping || captured.manifest.reuseMode !== 'NEW_ONLY' || !isDifficultyShapableBlueprint(captured.manifest.blueprint)) {
      return null;
    }
    const versionIds = [...new Set(captured.manifest.units.flatMap((unit) => unit.members.map((member) => member.versionId)))];
    if (versionIds.length === 0) return null;
    const inputs = await withTransaction(examPool, async (client) => {
      await client.query("SELECT set_config('tsa.local_user_id',$1,true)", [principal.userId]);
      return (await client.query(
        'SELECT tsa.assembly_difficulty_ratings($1::uuid[]) AS ratings, tsa.assembly_topic_labels($1::uuid[]) AS labels, tsa.assembly_seen_questions() AS seen',
        [versionIds])).rows[0] ?? {};
    }, { role: 'tsa_exam', enableNumericPractice, enableFullSimulation, enableMixedSimulation, enableClozeMatching });
    const shaped = buildSpreadManifest(captured.manifest, { ratings: inputs.ratings ?? {}, labels: inputs.labels ?? {}, seen: inputs.seen ?? null });
    if (!shaped) return null;
    const protocolFlags = { enableNumericPractice, enableFullSimulation, enableMixedSimulation, enableClozeMatching };
    try {
      const parsed = parsePracticeManifest(shaped.manifest, protocolFlags);
      const result = runPracticeAssembly(parsed.manifest, protocolFlags);
      if (result.status !== 'SUCCESS') return null;
      return { ...captured, ...parsed, result };
    } catch {
      return null;
    }
  }

  async function handlePreflight(result, blueprintVersionId, reuseMode = 'NEW_ONLY') {
    if (result.status === 'REPLAY') return success(result.receipt, true);
    if (result.status === 'ACTIVE') failCommand('CONCURRENT_ATTEMPT_EXISTS', result, blueprintVersionId, reuseMode);
    if (result.status === 'ERROR') failCommand(result.code, result, blueprintVersionId, reuseMode);
    if (result.status !== 'READY') reject(503, 'TEMPORARILY_UNAVAILABLE');
    return null;
  }

  async function createInternal(principal, key, input) {
    requireActor(identityService, principal, 'candidate.attempt.read');
    if (!IdempotencyKeySchema.safeParse(key).success) reject(422, 'VALIDATION_ERROR');
    const parsedRequest = CreateAttemptSchema.safeParse(input);
    if (!parsedRequest.success) reject(422, 'VALIDATION_ERROR');
    const request = parsedRequest.data;
    if ((enableFullSimulation || enableClozeMatching) && (request.mode === 'PUBLISHED_FIXED' || request.reuseMode === 'REVIEW_ALLOWED')) reject(422,'VALIDATION_ERROR');
    const requestHash = jsonDigest(request);
    const prior = await runReceipt(principal, key, requestHash);
    if (prior) {
      if (prior.status === 'REPLAY') return success(prior.receipt, true);
      if (prior.status === 'ERROR') failCommand(prior.code, prior);
      reject(503, 'TEMPORARILY_UNAVAILABLE');
    }
    if (request.mode === 'PUBLISHED_FIXED' && enableFixedPractice) {
      for (let attempt = 0; attempt < MAX_REPLAN_ATTEMPTS; attempt += 1) {
        try {
          // Commit stale-attempt finalization independently of the later fixed
          // assignment, matching the existing global H1 allocation contract.
          const checked = await handlePreflight(await runCheck(principal, key, requestHash, null));
          if (checked) return checked;
          const committed = await withTransaction(examPool, async client => {
            await client.query("SELECT set_config('tsa.local_user_id',$1,true)", [principal.userId]);
            return statusResult((await client.query('SELECT tsa.exam_fixed_attempt_create($1,$2,$3::jsonb) AS result',
              [key, requestHash, JSON.stringify(request)])).rows[0]?.result);
          }, {role:'tsa_exam'});
          if (committed.status === 'CREATED') return success(committed.receipt, false);
          if (committed.status === 'RECONCILE') continue;
          const replay = await handlePreflight(committed);
          if (replay) return replay;
          reject(503, 'TEMPORARILY_UNAVAILABLE');
        } catch (error) {
          if (isActiveAttemptConstraint(error)) {
            const replay = await handlePreflight(await runCheck(principal,key,requestHash,null));
            if (replay) return replay;
            continue;
          }
          if (isRetryableTransactionConflict(error)) continue;
          throw error;
        }
      }
      reject(409, 'CONCURRENT_MODIFICATION');
    }
    if (request.mode === 'PUBLISHED_FIXED' || (request.reuseMode === 'REVIEW_ALLOWED' && !enableReviewPractice)) {
      // H1 and retained receipts apply globally, including modes whose actual
      // allocation path is not implemented by this standalone NEW_ONLY slice.
      for (let attempt = 0; attempt < MAX_REPLAN_ATTEMPTS; attempt += 1) {
        let checked;
        try { checked = await runCheck(principal, key, requestHash, null); }
        catch (error) {
          if (isRetryableTransactionConflict(error)) continue;
          throw error;
        }
        const replay = await handlePreflight(checked);
        if (replay) return replay;
        reject(503, 'TEMPORARILY_UNAVAILABLE');
      }
      reject(409, 'CONCURRENT_MODIFICATION');
    }
    const blueprintVersionId = request.blueprintVersionId;
    const reuseMode = request.reuseMode ?? 'NEW_ONLY';
    // The reuse window shrinks one attempt at a time (3, 2, 1, 0) while unseen stock is short; each step is a fresh plan.
    let reuseWindow = reuseMode === 'NEW_ONLY' ? reuseWindowAttempts : null;
    let windowSteps = 0;

    for (let attempt = 0; attempt < MAX_REPLAN_ATTEMPTS + windowSteps; attempt += 1) {
      let preflight;
      try {
        preflight = await runCheck(principal, key, requestHash, blueprintVersionId);
      } catch (error) {
        if (isRetryableTransactionConflict(error)) continue;
        throw error;
      }
      const preflightResult = await handlePreflight(preflight, blueprintVersionId, reuseMode);
      if (preflightResult) return preflightResult;

      let committed;
      let plan;
      try {
        let captured = await captureStandaloneManifest({
          examPool,
          identityService,
          principal,
          blueprintVersionId,
          seed: randomSeed(),
          reuseMode,
          reuseWindow,
          limits: fixedLimits,
          enableTopicPractice,
          enableNumericPractice, enableFullSimulation, enableMixedSimulation, enableClozeMatching,
        });
        const numericProfile = captured.manifest.schemaVersion === 'assembly-manifest/2';
        if (numericProfile && (!enableNumericPractice || !parseNumericPracticeConfig(captured.manifest.blueprint) || reuseMode !== 'NEW_ONLY')) reject(422, 'UNSUPPORTED_TYPE');
        const clozeMatchingProfile = captured.manifest.schemaVersion === 'assembly-manifest/4';
        if (clozeMatchingProfile && (!enableClozeMatching || !parseClozeMatchingConfig(captured.manifest.blueprint) || reuseMode !== 'NEW_ONLY')) reject(422, 'UNSUPPORTED_TYPE');
        if (enableClozeMatching && !clozeMatchingProfile) reject(422, 'UNSUPPORTED_TYPE');
        if (clozeMatchingProfile) {
          const supported = await withTransaction(examPool, async client => {
            await client.query("SELECT set_config('tsa.local_user_id',$1,true)", [principal.userId]);
            return (await client.query('SELECT tsa.exam_cloze_matching_profile_supported($1) AS supported', [blueprintVersionId])).rows[0]?.supported === true;
          }, { role: 'tsa_exam', enableClozeMatching: true });
          if (!supported) reject(422, 'UNSUPPORTED_TYPE');
        }
        const topicProfile = enableTopicPractice && parseTopicPracticeConfig(captured.manifest.blueprint);
        if (!topicProfile && parseShortPracticeConfig(captured.manifest.blueprint) && (!enableShortPractice || reuseMode!=='NEW_ONLY')) reject(422,'UNSUPPORTED_TYPE');
        const readingCandidate=!numericProfile && !clozeMatchingProfile && !topicProfile && isReadingExperimentCandidate(captured.manifest.blueprint);
        const readingExperiment=readingCandidate?parseReadingExperimentConfig(captured.manifest.blueprint):null;
        if(readingCandidate&&(!readingExperiment||!enableReadingExperiment||reuseMode!=='NEW_ONLY'))reject(422,'UNSUPPORTED_TYPE');
        if(readingExperiment){
          const supported=await withTransaction(examPool,async client=>{
            await client.query("SELECT set_config('tsa.local_user_id',$1,true)",[principal.userId]);
            await client.query("SELECT set_config('tsa.enable_reading_experiment','true',true)");
            return (await client.query('SELECT tsa.exam_reading_experiment_profile_supported($1) AS supported',[blueprintVersionId])).rows[0]?.supported===true;
          },{role:'tsa_exam',enableNumericPractice,enableClozeMatching});
          if(!supported)reject(422,'UNSUPPORTED_TYPE');
          captured=restrictReadingExperimentUnits(captured);
        }
        let difficultyShaped = false;
        if (!readingExperiment && enableDifficultyShaping && attempt - windowSteps < MAX_REPLAN_ATTEMPTS - 1) {
          const shapedCaptured = await tryShapeCaptured(principal, captured);
          if (shapedCaptured) {
            captured = shapedCaptured;
            difficultyShaped = true;
          }
        }
        plan = await buildAllocationPlan(examPool, principal, captured, { enableNumericPractice, enableFullSimulation, enableMixedSimulation, enableClozeMatching });
        if (reuseMode === 'REVIEW_ALLOWED') plan.acknowledgeRepeats = request.acknowledgeRepeats;
        if (reuseWindow !== null && reuseWindow > 0 && plan.result?.status === 'FAILURE' && plan.result.code === 'INSUFFICIENT_UNSEEN_INVENTORY') {
          reuseWindow -= 1;
          windowSteps += 1;
          continue;
        }
        committed = await runCommit(principal, key, requestHash, plan, { difficultyShaped, reuseWindow });
      } catch (error) {
        if (isRetryableTransactionConflict(error)) continue;
        if (!isActiveAttemptConstraint(error) && error?.code !== '23514') throw error;
        let afterConflict;
        try {
          afterConflict = await runCheck(principal, key, requestHash, blueprintVersionId);
        } catch (checkError) {
          if (isRetryableTransactionConflict(checkError)) continue;
          throw checkError;
        }
        const checked = await handlePreflight(afterConflict, blueprintVersionId, reuseMode);
        if (checked) return checked;
        if (error?.code === '23514') reject(503, 'TEMPORARILY_UNAVAILABLE');
        continue;
      }
      if (committed.status === 'CREATED') return success(committed.receipt, false);
      if (committed.status === 'REPLAY') return success(committed.receipt, true);
      if (committed.status === 'ACTIVE') failCommand('CONCURRENT_ATTEMPT_EXISTS', committed, blueprintVersionId, reuseMode);
      if (committed.status === 'FAILURE') {
        const shortAlternatives=enableShortPractice&&reuseMode==='NEW_ONLY'
          && plan.manifest.schemaVersion !== 'assembly-manifest/2'
          && plan.manifest.schemaVersion !== 'assembly-manifest/4'
          && !parseShortPracticeConfig(plan.manifest.blueprint)
          && !parseReadingExperimentConfig(plan.manifest.blueprint)
          && ['INSUFFICIENT_UNSEEN_INVENTORY','INSUFFICIENT_ELIGIBLE_INVENTORY'].includes(committed.code)
          ?await withTransaction(examPool,async client=>{
            await client.query("SELECT set_config('tsa.local_user_id',$1,true)",[principal.userId]);
            return (await client.query('SELECT tsa.exam_short_practice_alternatives($1) AS result',[blueprintVersionId])).rows[0]?.result??[];
          },{role:'tsa_exam'}):[];
        failCommand(committed.code, {
          ...committed,
          sectionDeficits: sectionDeficitsForFailure(committed.code, plan.manifest),
          alternatives: [...(enableReviewPractice && reuseMode === 'NEW_ONLY' && committed.code === 'INSUFFICIENT_UNSEEN_INVENTORY'
            && !parseShortPracticeConfig(plan.manifest.blueprint)
            && !parseReadingExperimentConfig(plan.manifest.blueprint)
            ? [{ kind: 'REVIEW_MODE', blueprintVersionId, requiresRepeatConsent: true }] : []),...safeAlternatives(shortAlternatives)],
        }, blueprintVersionId, reuseMode);
      }
      if (committed.status === 'ERROR') failCommand(committed.code, committed, blueprintVersionId, reuseMode);
      if (committed.status === 'STALE') continue;
      if (committed.status === 'RECONCILE') {
        let reconciled;
        try {
          reconciled = await runCheck(principal, key, requestHash, blueprintVersionId);
        } catch (error) {
          if (isRetryableTransactionConflict(error)) continue;
          throw error;
        }
        const reconciledResult = await handlePreflight(reconciled, blueprintVersionId, reuseMode);
        if (reconciledResult) return reconciledResult;
        continue;
      }
      reject(503, 'TEMPORARILY_UNAVAILABLE');
    }
    reject(409, 'CONCURRENT_MODIFICATION');
  }

  async function create(principal, key, input) {
    try {
      return await createInternal(principal, key, input);
    } catch (error) {
      if (isPostgresError(error)) mapPostgresError(error);
      throw error;
    }
  }

  return Object.freeze({ create });
}
