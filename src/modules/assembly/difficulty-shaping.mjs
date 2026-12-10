// Pure 4:3:3 difficulty-shaped candidate subset selection for real-length section tests and full simulations
// (ADR-012, EXAM-102). Never mutates the original captured manifest; returns null whenever unseen stock cannot
// produce a valid shaped subset so callers fall back automatically to the full unshaped pool.

export const DIFFICULTY_LEVELS = Object.freeze(['EASY', 'MEDIUM', 'HARD']);

const BUNDLE_TRIALS = 240;

/** Target 40% EASY : 30% MEDIUM : 30% HARD counts for a section of `count` questions. Pure. */
export function difficultyTargets(count) {
  if (!Number.isSafeInteger(count) || count < 1) throw new RangeError('Section count must be a positive integer');
  const easy = Math.round(count * 0.4);
  const medium = Math.round(count * 0.3);
  const hard = count - easy - medium;
  return Object.freeze({ EASY: easy, MEDIUM: medium, HARD: hard });
}

/** Deterministic PRNG (Mulberry32) seeded from the manifest seed + section salt. */
function mulberry32(seed) {
  let state = (Number(seed) >>> 0) || 1;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function hashString(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function buildAdjacency(conflicts) {
  const map = new Map();
  for (const edge of conflicts ?? []) {
    if (!map.has(edge.leftUnitId)) map.set(edge.leftUnitId, new Set());
    if (!map.has(edge.rightUnitId)) map.set(edge.rightUnitId, new Set());
    map.get(edge.leftUnitId).add(edge.rightUnitId);
    map.get(edge.rightUnitId).add(edge.leftUnitId);
  }
  return map;
}

function summarizeUnit(unit, ratingsByVersion) {
  const counts = { EASY: 0, MEDIUM: 0, HARD: 0, UNRATED: 0 };
  let exposureSum = 0;
  const groups = new Set();
  const sources = new Map();
  for (const member of unit.members) {
    const raw = ratingsByVersion?.[member.versionId] ?? null;
    if (raw === 'EASY' || raw === 'MEDIUM' || raw === 'HARD') counts[raw] += 1;
    else counts.UNRATED += 1;
    exposureSum += Number(member.exposureCount ?? 0);
    groups.add(member.groupId);
    for (const sourceId of member.sourceIds ?? []) {
      sources.set(sourceId, (sources.get(sourceId) ?? 0) + 1);
    }
  }
  return {
    unit,
    id: unit.id,
    size: unit.members.length,
    counts,
    avgExposure: unit.members.length ? exposureSum / unit.members.length : 0,
    groups,
    sources,
  };
}

function canAddUnit(entry, chosenIds, usedGroups, sourceCounts, adjacency, maxPerSource) {
  if (chosenIds.has(entry.id)) return false;
  const neighbors = adjacency.get(entry.id);
  if (neighbors) {
    for (const id of chosenIds) {
      if (neighbors.has(id)) return false;
    }
  }
  for (const groupId of entry.groups) {
    if (usedGroups.has(groupId)) return false;
  }
  if (maxPerSource !== null && maxPerSource !== undefined) {
    for (const [sourceId, delta] of entry.sources) {
      if ((sourceCounts.get(sourceId) ?? 0) + delta > maxPerSource) return false;
    }
  }
  return true;
}

function addUnitState(entry, chosen, chosenIds, usedGroups, sourceCounts, totals) {
  chosen.push(entry);
  chosenIds.add(entry.id);
  for (const groupId of entry.groups) usedGroups.add(groupId);
  for (const [sourceId, delta] of entry.sources) sourceCounts.set(sourceId, (sourceCounts.get(sourceId) ?? 0) + delta);
  totals.EASY += entry.counts.EASY;
  totals.MEDIUM += entry.counts.MEDIUM;
  totals.HARD += entry.counts.HARD;
  totals.UNRATED += entry.counts.UNRATED;
  totals.size += entry.size;
}

/** Order units preferring lower exposure first, with seeded random tie-breaking. */
function orderByExposureAndSeed(entries, rng) {
  return entries
    .map((entry) => ({ entry, tie: rng() }))
    .sort((a, b) => (a.entry.avgExposure - b.entry.avgExposure) || (a.tie - b.tie))
    .map((item) => item.entry);
}

function l1Distance(totals, target) {
  return Math.abs(totals.EASY - target.EASY)
    + Math.abs(totals.MEDIUM - target.MEDIUM)
    + Math.abs(totals.HARD - target.HARD)
    + totals.UNRATED * 2;
}

/** Select an exact 4:3:3 subset for a standalone-only section, or null if unseen stock is short. */
function selectStandaloneSection(entries, target, { rng, adjacency, maxPerSource, chosenIds, usedGroups, sourceCounts }) {
  const buckets = { EASY: [], MEDIUM: [], HARD: [] };
  for (const entry of entries) {
    if (entry.counts.EASY === 1) buckets.EASY.push(entry);
    else if (entry.counts.MEDIUM === 1) buckets.MEDIUM.push(entry);
    else if (entry.counts.HARD === 1) buckets.HARD.push(entry);
  }
  if (buckets.EASY.length < target.EASY || buckets.MEDIUM.length < target.MEDIUM || buckets.HARD.length < target.HARD) {
    return null;
  }
  // Pick scarcest levels first so conflict/group exclusions rarely starve a tight bucket.
  const order = [...DIFFICULTY_LEVELS].sort((a, b) => (buckets[a].length - target[a]) - (buckets[b].length - target[b]));
  const localChosen = [];
  const localIds = new Set(chosenIds);
  const localGroups = new Set(usedGroups);
  const localSources = new Map(sourceCounts);
  const totals = { EASY: 0, MEDIUM: 0, HARD: 0, UNRATED: 0, size: 0 };

  for (const level of order) {
    let need = target[level];
    const candidates = orderByExposureAndSeed(buckets[level], rng);
    for (const entry of candidates) {
      if (need === 0) break;
      if (!canAddUnit(entry, localIds, localGroups, localSources, adjacency, maxPerSource)) continue;
      addUnitState(entry, localChosen, localIds, localGroups, localSources, totals);
      need -= 1;
    }
    if (need > 0) return null;
  }
  return { chosen: localChosen, totals, distance: 0 };
}

/**
 * Select a 4:3:3-shaped subset for a section that contains multi-question passage bundles (and possibly standalones).
 * Tries bounded deterministic randomized greedy trials and accepts exact 4:3:3 or the closest combination within
 * `maxDistance`; returns null when unseen stock cannot reach a valid shaped combination.
 */
function selectBundleAwareSection(entries, count, target, { rng, adjacency, maxPerSource, chosenIds, usedGroups, sourceCounts }) {
  const maxDistance = Math.max(4, Math.floor(count * 0.25));
  let best = null;

  for (let trial = 0; trial < BUNDLE_TRIALS; trial += 1) {
    const localChosen = [];
    const localIds = new Set(chosenIds);
    const localGroups = new Set(usedGroups);
    const localSources = new Map(sourceCounts);
    const totals = { EASY: 0, MEDIUM: 0, HARD: 0, UNRATED: 0, size: 0 };
    const jitter = trial === 0 ? 0 : 0.75;

    while (totals.size < count) {
      const remaining = count - totals.size;
      const feasible = [];
      for (const entry of entries) {
        if (entry.size > remaining) continue;
        if (!canAddUnit(entry, localIds, localGroups, localSources, adjacency, maxPerSource)) continue;
        // Prefer units that reduce L1 distance toward the remaining target shape without overshooting badly.
        const remE = Math.max(0, target.EASY - totals.EASY);
        const remM = Math.max(0, target.MEDIUM - totals.MEDIUM);
        const remH = Math.max(0, target.HARD - totals.HARD);
        const overshoot = Math.max(0, entry.counts.EASY - remE)
          + Math.max(0, entry.counts.MEDIUM - remM)
          + Math.max(0, entry.counts.HARD - remH)
          + entry.counts.UNRATED * 2;
        const fitGain = Math.min(entry.counts.EASY, remE)
          + Math.min(entry.counts.MEDIUM, remM)
          + Math.min(entry.counts.HARD, remH);
        const score = (overshoot * 3) - (fitGain * 2) + (entry.avgExposure * 0.05) + (rng() * jitter * 4);
        feasible.push({ entry, score });
      }
      if (feasible.length === 0) break;
      feasible.sort((a, b) => a.score - b.score);
      // Sample from the top few candidates on exploration trials to escape local greedy traps on bundles.
      const pickIndex = trial === 0 ? 0 : Math.min(feasible.length - 1, Math.floor(rng() * Math.min(3, feasible.length)));
      addUnitState(feasible[pickIndex].entry, localChosen, localIds, localGroups, localSources, totals);
    }

    if (totals.size !== count) continue;
    const distance = l1Distance(totals, target);
    if (!best || distance < best.distance) {
      best = { chosen: localChosen, totals, distance };
      if (distance === 0) break;
    }
  }

  if (!best || best.distance > maxDistance) return null;
  return best;
}

/**
 * Narrow a captured assembly manifest to a 4:3:3 difficulty-shaped subset of units, keeping exact projected
 * `rightsVersions` and `conflicts`. Returns `{ manifest, sectionSummary }` or `null` when stock cannot satisfy
 * shaping (callers then fall back to the full unshaped manifest). Pure.
 */
export function buildDifficultyShapedManifest(manifest, ratingsByVersion) {
  if (!manifest || !Array.isArray(manifest.units) || !manifest.blueprint?.sections?.length) return null;
  if (!ratingsByVersion || typeof ratingsByVersion !== 'object') return null;

  const excludedQuestions = new Set(manifest.blueprint.excludedQuestionIds ?? []);
  const historyQuestions = new Set(manifest.historyQuestionIds ?? []);
  const historyGroups = new Set(manifest.historyGroupIds ?? []);
  const isReviewAllowed = manifest.reuseMode === 'REVIEW_ALLOWED';
  const adjacency = buildAdjacency(manifest.conflicts);
  const maxPerSource = manifest.blueprint.maxPerSource ?? null;

  const unitsBySection = new Map(manifest.blueprint.sections.map((section) => [section.id, []]));
  for (const unit of manifest.units) {
    const bucket = unitsBySection.get(unit.sectionId);
    if (!bucket) continue;
    const blocked = unit.members.some((member) => excludedQuestions.has(member.questionId)
      || (!isReviewAllowed && (historyQuestions.has(member.questionId) || historyGroups.has(member.groupId))));
    if (blocked) continue;
    bucket.push(summarizeUnit(unit, ratingsByVersion));
  }

  const keptIds = new Set();
  const chosenIds = new Set();
  const usedGroups = new Set();
  const sourceCounts = new Map();
  const sectionSummary = {};
  let shapedSectionCount = 0;

  for (const section of manifest.blueprint.sections) {
    const entries = unitsBySection.get(section.id) ?? [];
    const target = difficultyTargets(section.count);
    const rng = mulberry32((Number(manifest.seed) >>> 0) ^ hashString(section.id));
    const hasBundles = entries.some((entry) => entry.size > 1);
    const picked = hasBundles
      ? selectBundleAwareSection(entries, section.count, target, { rng, adjacency, maxPerSource, chosenIds, usedGroups, sourceCounts })
      : selectStandaloneSection(entries, target, { rng, adjacency, maxPerSource, chosenIds, usedGroups, sourceCounts });
    if (!picked) {
      // Keep this section's full unseen pool so other sections can still be shaped without starving this section.
      for (const entry of entries) keptIds.add(entry.id);
      sectionSummary[section.id] = { target, actual: null, distance: null, fallback: true };
      continue;
    }

    shapedSectionCount += 1;
    for (const entry of picked.chosen) {
      keptIds.add(entry.id);
      chosenIds.add(entry.id);
      for (const groupId of entry.groups) usedGroups.add(groupId);
      for (const [sourceId, delta] of entry.sources) sourceCounts.set(sourceId, (sourceCounts.get(sourceId) ?? 0) + delta);
    }
    sectionSummary[section.id] = {
      target,
      actual: { EASY: picked.totals.EASY, MEDIUM: picked.totals.MEDIUM, HARD: picked.totals.HARD, UNRATED: picked.totals.UNRATED },
      distance: picked.distance,
      fallback: false,
    };
  }

  if (shapedSectionCount === 0) return null;

  const units = manifest.units.filter((unit) => keptIds.has(unit.id));
  const referencedSources = new Set(units.flatMap((unit) => unit.members.flatMap((member) => member.sourceIds ?? [])));
  const rightsVersions = manifest.rightsVersions.filter((rights) => referencedSources.has(rights.sourceId));
  const conflicts = manifest.conflicts.filter((edge) => keptIds.has(edge.leftUnitId) && keptIds.has(edge.rightUnitId));

  return {
    manifest: { ...manifest, units, rightsVersions, conflicts },
    sectionSummary,
  };
}
