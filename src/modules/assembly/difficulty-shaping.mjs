// Pure candidate subset selection for real-length section tests and full simulations: the 4:3:3 difficulty mix
// (ADR-012), topic caps and a preference for questions the candidate has never seen (ADR-016). Never mutates the
// captured manifest; returns null when no section can be narrowed so callers fall back to the full unshaped pool.

export const DIFFICULTY_LEVELS = Object.freeze(['EASY', 'MEDIUM', 'HARD']);
/** Topics per section in the handbook map (data/knowledge/tsa-knowledge-map.json). */
export const SECTION_TOPIC_COUNTS = Object.freeze({ MATH: 5, READING: 4, SCIENCE: 3 });
/** Most units (a passage counts once) of one subtopic in a section. */
export const SUBTOPIC_UNIT_CAP = 3;
const NO_CAPS = Object.freeze({ topic: Infinity, subtopic: Infinity });

/** A topic holds at most 1.5 times its even share of the section's questions; a subtopic at most 3 units. Pure. */
export function topicCaps(section, count) {
  const topics = SECTION_TOPIC_COUNTS[section];
  if (!topics || !Number.isSafeInteger(count) || count < 1) return null;
  return Object.freeze({ topic: Math.ceil((1.5 * count) / topics), subtopic: SUBTOPIC_UNIT_CAP });
}

/**
 * The caps to try in order: strict, a looser subtopic cap, the topic cap alone, then the subtopic caps alone (a section whose
 * labels cover too few topics for the topic cap still spreads its subtopics), then none.
 */
function capLevels(section, count, labelled) {
  const strict = labelled ? topicCaps(section, count) : null;
  if (!strict) return [NO_CAPS];
  return [strict, { topic: strict.topic, subtopic: strict.subtopic * 2 }, { topic: strict.topic, subtopic: Infinity },
    { topic: Infinity, subtopic: strict.subtopic }, { topic: Infinity, subtopic: strict.subtopic * 2 }, NO_CAPS];
}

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

function summarizeUnit(unit, ratingsByVersion, labelsByVersion = null, seen = null) {
  const counts = { EASY: 0, MEDIUM: 0, HARD: 0, UNRATED: 0 };
  let exposureSum = 0;
  let seenAt = 0;
  const groups = new Set();
  const sources = new Map();
  const topics = new Map();
  const subtopics = new Set();
  for (const member of unit.members) {
    const raw = ratingsByVersion?.[member.versionId] ?? null;
    if (raw === 'EASY' || raw === 'MEDIUM' || raw === 'HARD') counts[raw] += 1;
    else counts.UNRATED += 1;
    const label = labelsByVersion?.[member.versionId];
    if (typeof label?.topic === 'string' && typeof label?.subtopic === 'string') {
      topics.set(label.topic, (topics.get(label.topic) ?? 0) + 1);
      subtopics.add(label.subtopic);
    }
    for (const value of [seen?.questions?.[member.questionId], seen?.groups?.[member.groupId]]) {
      const time = Date.parse(value ?? '');
      if (Number.isFinite(time) && time > seenAt) seenAt = time;
    }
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
    topics,
    subtopics,
    seenAt,
  };
}

function canAddUnit(entry, chosenIds, usedGroups, sourceCounts, adjacency, maxPerSource, capState = null) {
  if (chosenIds.has(entry.id)) return false;
  if (capState) {
    for (const [topic, count] of entry.topics) if ((capState.topicCounts.get(topic) ?? 0) + count > capState.caps.topic) return false;
    for (const subtopic of entry.subtopics) if ((capState.subtopicCounts.get(subtopic) ?? 0) + 1 > capState.caps.subtopic) return false;
  }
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

function addUnitState(entry, chosen, chosenIds, usedGroups, sourceCounts, totals, capState = null) {
  chosen.push(entry);
  if (capState) {
    for (const [topic, count] of entry.topics) capState.topicCounts.set(topic, (capState.topicCounts.get(topic) ?? 0) + count);
    for (const subtopic of entry.subtopics) capState.subtopicCounts.set(subtopic, (capState.subtopicCounts.get(subtopic) ?? 0) + 1);
  }
  chosenIds.add(entry.id);
  for (const groupId of entry.groups) usedGroups.add(groupId);
  for (const [sourceId, delta] of entry.sources) sourceCounts.set(sourceId, (sourceCounts.get(sourceId) ?? 0) + delta);
  totals.EASY += entry.counts.EASY;
  totals.MEDIUM += entry.counts.MEDIUM;
  totals.HARD += entry.counts.HARD;
  totals.UNRATED += entry.counts.UNRATED;
  totals.size += entry.size;
}

/** Order units: never seen first, then seen longest ago, then lower exposure, with seeded random tie-breaking. */
function orderByExposureAndSeed(entries, rng) {
  return entries
    .map((entry) => ({ entry, tie: rng() }))
    .sort((a, b) => (a.entry.seenAt - b.entry.seenAt) || (a.entry.avgExposure - b.entry.avgExposure) || (a.tie - b.tie))
    .map((item) => item.entry);
}

/** A local copy of the cap counters, so a failed trial leaves the shared ones untouched. */
function copyCapState(capState) {
  return capState ? { caps: capState.caps, topicCounts: new Map(capState.topicCounts), subtopicCounts: new Map(capState.subtopicCounts) } : null;
}

/** Score penalty of a unit seen before: 0 when never seen, 8-12 by how recently it was seen. */
function seenPenalty(entries) {
  const seen = entries.filter((entry) => entry.seenAt > 0).map((entry) => entry.seenAt);
  if (seen.length === 0) return () => 0;
  const oldest = Math.min(...seen);
  const span = Math.max(...seen) - oldest || 1;
  return (entry) => (entry.seenAt > 0 ? 8 + (4 * (entry.seenAt - oldest)) / span : 0);
}

function l1Distance(totals, target) {
  return Math.abs(totals.EASY - target.EASY)
    + Math.abs(totals.MEDIUM - target.MEDIUM)
    + Math.abs(totals.HARD - target.HARD)
    + totals.UNRATED * 2;
}

/** Select an exact 4:3:3 subset for a standalone-only section, or null if unseen stock is short. */
function selectStandaloneSection(entries, target, { rng, adjacency, maxPerSource, chosenIds, usedGroups, sourceCounts, capState = null }) {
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
  const localCaps = copyCapState(capState);
  const totals = { EASY: 0, MEDIUM: 0, HARD: 0, UNRATED: 0, size: 0 };

  for (const level of order) {
    let need = target[level];
    const candidates = orderByExposureAndSeed(buckets[level], rng);
    for (const entry of candidates) {
      if (need === 0) break;
      if (!canAddUnit(entry, localIds, localGroups, localSources, adjacency, maxPerSource, localCaps)) continue;
      addUnitState(entry, localChosen, localIds, localGroups, localSources, totals, localCaps);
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
function selectBundleAwareSection(entries, count, target, { rng, adjacency, maxPerSource, chosenIds, usedGroups, sourceCounts, capState = null }) {
  const maxDistance = Math.max(4, Math.floor(count * 0.25));
  const penalty = seenPenalty(entries);
  let best = null;

  for (let trial = 0; trial < BUNDLE_TRIALS; trial += 1) {
    const localChosen = [];
    const localIds = new Set(chosenIds);
    const localGroups = new Set(usedGroups);
    const localSources = new Map(sourceCounts);
    const localCaps = copyCapState(capState);
    const totals = { EASY: 0, MEDIUM: 0, HARD: 0, UNRATED: 0, size: 0 };
    const jitter = trial === 0 ? 0 : 0.75;

    while (totals.size < count) {
      const remaining = count - totals.size;
      const feasible = [];
      for (const entry of entries) {
        if (entry.size > remaining) continue;
        if (!canAddUnit(entry, localIds, localGroups, localSources, adjacency, maxPerSource, localCaps)) continue;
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
        const score = (overshoot * 3) - (fitGain * 2) + (entry.avgExposure * 0.05) + penalty(entry) + (rng() * jitter * 4);
        feasible.push({ entry, score });
      }
      if (feasible.length === 0) break;
      feasible.sort((a, b) => a.score - b.score);
      // Sample from the top few candidates on exploration trials to escape local greedy traps on bundles.
      const pickIndex = trial === 0 ? 0 : Math.min(feasible.length - 1, Math.floor(rng() * Math.min(3, feasible.length)));
      addUnitState(feasible[pickIndex].entry, localChosen, localIds, localGroups, localSources, totals, localCaps);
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
 * Fill a section to exactly `count` questions under the caps, ignoring levels: never-seen and less exposed units first.
 * Used when the 4:3:3 mix is out of reach but topics or seen questions still matter. Null when it cannot fill the section.
 */
function selectFillSection(entries, count, { rng, adjacency, maxPerSource, chosenIds, usedGroups, sourceCounts, capState = null }) {
  const hasBundles = entries.some((entry) => entry.size > 1);
  const penalty = seenPenalty(entries);
  for (let trial = 0; trial < (hasBundles ? BUNDLE_TRIALS : 1); trial += 1) {
    const localChosen = [];
    const localIds = new Set(chosenIds);
    const localGroups = new Set(usedGroups);
    const localSources = new Map(sourceCounts);
    const localCaps = copyCapState(capState);
    const totals = { EASY: 0, MEDIUM: 0, HARD: 0, UNRATED: 0, size: 0 };
    if (!hasBundles) {
      for (const entry of orderByExposureAndSeed(entries, rng)) {
        if (totals.size === count) break;
        if (!canAddUnit(entry, localIds, localGroups, localSources, adjacency, maxPerSource, localCaps)) continue;
        addUnitState(entry, localChosen, localIds, localGroups, localSources, totals, localCaps);
      }
    } else {
      const jitter = trial === 0 ? 0 : 0.75;
      while (totals.size < count) {
        const remaining = count - totals.size;
        const feasible = [];
        for (const entry of entries) {
          if (entry.size > remaining) continue;
          if (!canAddUnit(entry, localIds, localGroups, localSources, adjacency, maxPerSource, localCaps)) continue;
          feasible.push({ entry, score: penalty(entry) + (entry.avgExposure * 0.05) + (rng() * jitter * 4) });
        }
        if (feasible.length === 0) break;
        feasible.sort((a, b) => a.score - b.score);
        const pickIndex = trial === 0 ? 0 : Math.min(feasible.length - 1, Math.floor(rng() * Math.min(3, feasible.length)));
        addUnitState(feasible[pickIndex].entry, localChosen, localIds, localGroups, localSources, totals, localCaps);
      }
    }
    if (totals.size === count) return { chosen: localChosen, totals, distance: null };
  }
  return null;
}

/**
 * Narrow a captured manifest section by section: the 4:3:3 levels when stock allows, the topic caps of `topicCaps`
 * whenever the section's stock carries topic labels (loosened step by step only when the strict caps cannot fill it),
 * and questions never seen (`seen`: { questions, groups } of last-seen times) before those seen longest ago. Keeps
 * exact projected `rightsVersions` and `conflicts`. Returns `{ manifest, sectionSummary }` or null when no section
 * can be narrowed (callers then use the full unshaped manifest). Pure.
 */
export function buildSpreadManifest(manifest, { ratings = null, labels = null, seen = null } = {}) {
  if (!manifest || !Array.isArray(manifest.units) || !manifest.blueprint?.sections?.length) return null;
  const ratingsByVersion = ratings && typeof ratings === 'object' ? ratings : {};
  const labelsByVersion = labels && typeof labels === 'object' ? labels : {};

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
    bucket.push(summarizeUnit(unit, ratingsByVersion, labelsByVersion, seen));
  }

  const keptIds = new Set();
  const chosenIds = new Set();
  const usedGroups = new Set();
  const sourceCounts = new Map();
  const topicCounts = new Map();
  const subtopicCounts = new Map();
  const sectionSummary = {};
  let shapedSectionCount = 0;

  for (const section of manifest.blueprint.sections) {
    const entries = unitsBySection.get(section.id) ?? [];
    const target = difficultyTargets(section.count);
    const rng = mulberry32((Number(manifest.seed) >>> 0) ^ hashString(section.id));
    const hasBundles = entries.some((entry) => entry.size > 1);
    const labelled = entries.some((entry) => entry.topics.size > 0);
    const spreadable = labelled || entries.some((entry) => entry.seenAt > 0);
    const context = { rng, adjacency, maxPerSource, chosenIds, usedGroups, sourceCounts };
    let picked = null;
    let caps = NO_CAPS;
    for (const level of capLevels(section.section, section.count, labelled)) {
      const capState = { caps: level, topicCounts, subtopicCounts };
      picked = hasBundles
        ? selectBundleAwareSection(entries, section.count, target, { ...context, capState })
        : selectStandaloneSection(entries, target, { ...context, capState });
      if (!picked && spreadable) picked = selectFillSection(entries, section.count, { ...context, capState });
      if (picked) { caps = level; break; }
    }
    if (!picked) {
      // Keep this section's full unseen pool so other sections can still be shaped without starving this section.
      for (const entry of entries) keptIds.add(entry.id);
      sectionSummary[section.id] = { target, actual: null, distance: null, fallback: true, caps: null };
      continue;
    }

    shapedSectionCount += 1;
    for (const entry of picked.chosen) {
      keptIds.add(entry.id);
      chosenIds.add(entry.id);
      for (const groupId of entry.groups) usedGroups.add(groupId);
      for (const [sourceId, delta] of entry.sources) sourceCounts.set(sourceId, (sourceCounts.get(sourceId) ?? 0) + delta);
      for (const [topic, count] of entry.topics) topicCounts.set(topic, (topicCounts.get(topic) ?? 0) + count);
      for (const subtopic of entry.subtopics) subtopicCounts.set(subtopic, (subtopicCounts.get(subtopic) ?? 0) + 1);
    }
    sectionSummary[section.id] = {
      target,
      actual: { EASY: picked.totals.EASY, MEDIUM: picked.totals.MEDIUM, HARD: picked.totals.HARD, UNRATED: picked.totals.UNRATED },
      distance: picked.distance,
      fallback: false,
      caps: caps === NO_CAPS ? null : { topic: Number.isFinite(caps.topic) ? caps.topic : null, subtopic: Number.isFinite(caps.subtopic) ? caps.subtopic : null },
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

/** The 4:3:3 shaping alone (no labels, no seen times); null without ratings. Pure. */
export function buildDifficultyShapedManifest(manifest, ratingsByVersion) {
  if (!ratingsByVersion || typeof ratingsByVersion !== 'object') return null;
  return buildSpreadManifest(manifest, { ratings: ratingsByVersion });
}
