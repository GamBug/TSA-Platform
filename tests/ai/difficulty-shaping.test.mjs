import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDifficultyShapedManifest, difficultyTargets } from '../../src/modules/assembly/difficulty-shaping.mjs';

function makeStandaloneUnit(index, sectionId = 'math-section-test', sourceId = `src-${index % 5}`) {
  const id = `u-${String(index).padStart(4, '0')}`;
  return {
    id,
    sectionId,
    members: [{
      versionId: `v-${index}`,
      questionId: `q-${index}`,
      groupId: `g-${index}`,
      sourceIds: [sourceId],
      exposureCount: index % 3,
    }],
  };
}

function makeManifest(units, overrides = {}) {
  const sources = [...new Set(units.flatMap((u) => u.members.flatMap((m) => m.sourceIds)))];
  return {
    schemaVersion: 'assembly-manifest/4',
    algorithmVersion: 'assembly/1',
    blueprintVersionId: 'bp-1',
    blueprintHash: 'sha256:0',
    blueprint: {
      sections: [{ id: 'math-section-test', section: 'MATH', count: 40, durationSeconds: 3600 }],
      excludedQuestionIds: [],
      maxPerSource: null,
      quotas: [],
    },
    seed: 42,
    reuseMode: 'NEW_ONLY',
    bankRevision: '1',
    rightsVersions: sources.map((sourceId) => ({ sourceId, versionId: `rv-${sourceId}`, contentHash: 'sha256:1' })),
    historyQuestionIds: [],
    historyGroupIds: [],
    units,
    conflicts: [],
    limits: { maxNodes: 50000, maxUnits: 2000 },
    ...overrides,
  };
}

test('difficultyTargets computes 4:3:3 counts for 40 and 20 question sections', () => {
  assert.deepEqual(difficultyTargets(40), { EASY: 16, MEDIUM: 12, HARD: 12 });
  assert.deepEqual(difficultyTargets(20), { EASY: 8, MEDIUM: 6, HARD: 6 });
});

test('buildDifficultyShapedManifest narrows standalone Math section to exact 16:12:12 and projects rights/conflicts', () => {
  const units = [];
  const ratings = {};
  for (let i = 0; i < 90; i += 1) {
    units.push(makeStandaloneUnit(i, 'math-section-test', `src-${i}`));
    ratings[`v-${i}`] = i < 25 ? 'EASY' : i < 60 ? 'MEDIUM' : 'HARD';
  }
  const conflicts = [
    { leftUnitId: 'u-0000', rightUnitId: 'u-0001' },
    { leftUnitId: 'u-0080', rightUnitId: 'u-0081' },
  ];
  const manifest = makeManifest(units, { conflicts });
  const shaped = buildDifficultyShapedManifest(manifest, ratings);
  assert.ok(shaped, 'expected shaped manifest');
  assert.equal(shaped.manifest.units.length, 40);
  assert.deepEqual(shaped.sectionSummary['math-section-test'].actual, { EASY: 16, MEDIUM: 12, HARD: 12, UNRATED: 0 });
  assert.equal(shaped.sectionSummary['math-section-test'].distance, 0);
  // Every rightsVersion is referenced and every referenced source is pinned.
  const usedSources = new Set(shaped.manifest.units.flatMap((u) => u.members.flatMap((m) => m.sourceIds)));
  assert.deepEqual(new Set(shaped.manifest.rightsVersions.map((r) => r.sourceId)), usedSources);
  // No conflicting pair is chosen together.
  const chosenIds = new Set(shaped.manifest.units.map((u) => u.id));
  assert.equal(chosenIds.has('u-0000') && chosenIds.has('u-0001'), false);
  assert.equal(chosenIds.has('u-0080') && chosenIds.has('u-0081'), false);
  assert.equal(shaped.manifest.conflicts.length, 0);
});

test('buildDifficultyShapedManifest returns null when unseen stock cannot meet 4:3:3 so caller falls back', () => {
  const units = [];
  const ratings = {};
  for (let i = 0; i < 50; i += 1) {
    units.push(makeStandaloneUnit(i));
    ratings[`v-${i}`] = i < 10 ? 'EASY' : i < 30 ? 'MEDIUM' : 'HARD';
  }
  const manifest = makeManifest(units);
  assert.equal(buildDifficultyShapedManifest(manifest, ratings), null);
});

test('buildDifficultyShapedManifest shapes bundle-based Reading section to 8:6:6', () => {
  const units = [];
  const ratings = {};
  // Create 4 passage bundles of 10 questions each: 2 bundles with 4E/3M/3H and 2 skewed bundles with 8E/2M/0H.
  const mixes = [
    ['EASY', 'EASY', 'EASY', 'EASY', 'MEDIUM', 'MEDIUM', 'MEDIUM', 'HARD', 'HARD', 'HARD'],
    ['EASY', 'EASY', 'EASY', 'EASY', 'MEDIUM', 'MEDIUM', 'MEDIUM', 'HARD', 'HARD', 'HARD'],
    ['EASY', 'EASY', 'EASY', 'EASY', 'EASY', 'EASY', 'EASY', 'EASY', 'MEDIUM', 'MEDIUM'],
    ['EASY', 'EASY', 'EASY', 'EASY', 'EASY', 'EASY', 'EASY', 'EASY', 'MEDIUM', 'MEDIUM'],
  ];
  mixes.forEach((mix, bIdx) => {
    const members = mix.map((level, mIdx) => {
      const idx = bIdx * 10 + mIdx;
      ratings[`v-${idx}`] = level;
      return { versionId: `v-${idx}`, questionId: `q-${idx}`, groupId: `g-${idx}`, sourceIds: [`src-${bIdx}`], exposureCount: 0 };
    });
    units.push({ id: `bundle-${bIdx}`, sectionId: 'reading-section-test', members });
  });
  const manifest = makeManifest(units, {
    blueprint: {
      sections: [{ id: 'reading-section-test', section: 'READING', count: 20, durationSeconds: 1800 }],
      excludedQuestionIds: [],
      maxPerSource: null,
      quotas: [],
    },
  });
  const shaped = buildDifficultyShapedManifest(manifest, ratings);
  assert.ok(shaped, 'expected bundle-shaped manifest');
  assert.deepEqual(shaped.manifest.units.map((u) => u.id).sort(), ['bundle-0', 'bundle-1']);
  assert.deepEqual(shaped.sectionSummary['reading-section-test'].actual, { EASY: 8, MEDIUM: 6, HARD: 6, UNRATED: 0 });
  assert.equal(shaped.sectionSummary['reading-section-test'].distance, 0);
});

test('buildDifficultyShapedManifest shapes eligible sections independently while keeping full unseen pool for short sections', () => {
  const units = [];
  const ratings = {};
  // Math: 45 questions but only 5 EASY (cannot shape 16/12/12) -> falls back to full 45 unseen.
  for (let i = 0; i < 45; i += 1) {
    units.push(makeStandaloneUnit(i, 'math', `src-m-${i}`));
    ratings[`v-${i}`] = i < 5 ? 'EASY' : i < 25 ? 'MEDIUM' : 'HARD';
  }
  // Science: 60 questions with 20E/20M/20H -> shaped to exact 16/12/12.
  for (let i = 100; i < 160; i += 1) {
    units.push(makeStandaloneUnit(i, 'science', `src-s-${i}`));
    ratings[`v-${i}`] = i < 120 ? 'EASY' : i < 140 ? 'MEDIUM' : 'HARD';
  }
  const manifest = makeManifest(units, {
    blueprint: {
      sections: [
        { id: 'math', section: 'MATH', count: 40, durationSeconds: 3600 },
        { id: 'science', section: 'SCIENCE', count: 40, durationSeconds: 3600 },
      ],
      excludedQuestionIds: [],
      maxPerSource: null,
      quotas: [],
    },
  });
  const shaped = buildDifficultyShapedManifest(manifest, ratings);
  assert.ok(shaped);
  assert.equal(shaped.sectionSummary.math.fallback, true);
  assert.equal(shaped.sectionSummary.science.fallback, false);
  assert.deepEqual(shaped.sectionSummary.science.actual, { EASY: 16, MEDIUM: 12, HARD: 12, UNRATED: 0 });
  assert.equal(shaped.manifest.units.filter((u) => u.sectionId === 'math').length, 45);
  assert.equal(shaped.manifest.units.filter((u) => u.sectionId === 'science').length, 40);
});
