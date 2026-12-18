// One-command university demo: database, server, staff and student URLs.
//   npm run demo:uni             published Bank items only (honest shortage report)
//   npm run demo:uni:rehearsal   explicit synthetic rehearsal inventory, labelled on every page
import { parseReuseWindow } from '../src/modules/assembly/reuse-window.mjs';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startUniDemo, UNI_DEMO_DEFAULT_PORT } from '../src/local/uni-demo.mjs';
import { PUBLIC_DEMO_DEFAULT_GUEST_POOL, PUBLIC_DEMO_DEFAULT_GUESTS_PER_HOUR } from '../src/local/track-b.mjs';
import { DEMO_SECTIONS } from '../src/local/uni-demo-seed.mjs';
import { isMainModule } from '../src/local/is-main-module.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECTION_NAMES = Object.freeze({ MATH: 'Mathematics', READING: 'Reading', SCIENCE: 'Science' });

function parsePort(value) {
  if (value === undefined || value === '') return UNI_DEMO_DEFAULT_PORT;
  if (!/^[1-9]\d{0,4}$/.test(value) || Number(value) > 65_535) throw new Error('DEMO_UNI_PORT must be an integer from 1 through 65535');
  return Number(value);
}

function parseBoundedInteger(name, value, fallback, maximum) {
  if (value === undefined || value === '') return fallback;
  if (!/^[1-9]\d{0,5}$/.test(value) || Number(value) > maximum) throw new Error(`${name} must be an integer from 1 through ${maximum}`);
  return Number(value);
}

function parseOptionalBoundedInteger(name, value, maximum) {
  if (value === undefined || value === '') return null;
  if (!/^[1-9]\d{0,5}$/.test(value) || Number(value) > maximum) throw new Error(`${name} must be an integer from 1 through ${maximum}`);
  return Number(value);
}

/**
 * Public mode settings from the environment, or null for the local demo.
 * DEMO_PUBLIC=true needs DEMO_PUBLIC_ORIGIN=https://<domain>; DEMO_GUEST_POOL and
 * DEMO_GUESTS_PER_HOUR tune the guest pool size and the per-address creation limit.
 */
export function parsePublicDemoEnvironment(env) {
  if (env.DEMO_PUBLIC !== undefined && !['true', 'false'].includes(env.DEMO_PUBLIC)) throw new Error('DEMO_PUBLIC must be true or false');
  if (env.DEMO_PUBLIC !== 'true') {
    if (env.DEMO_PUBLIC_ORIGIN) throw new Error('DEMO_PUBLIC_ORIGIN is only valid with DEMO_PUBLIC=true');
    return null;
  }
  const origin = env.DEMO_PUBLIC_ORIGIN;
  let parsed;
  try { parsed = new URL(origin); } catch { parsed = null; }
  if (!parsed || parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.pathname !== '/'
      || parsed.search || parsed.hash || parsed.origin !== origin) {
    throw new Error('DEMO_PUBLIC=true requires DEMO_PUBLIC_ORIGIN to be a canonical https origin, for example https://demo.example');
  }
  return { origin, guestPool: parseBoundedInteger('DEMO_GUEST_POOL', env.DEMO_GUEST_POOL, PUBLIC_DEMO_DEFAULT_GUEST_POOL, 9_999),
    guestsPerHour: parseBoundedInteger('DEMO_GUESTS_PER_HOUR', env.DEMO_GUESTS_PER_HOUR, PUBLIC_DEMO_DEFAULT_GUESTS_PER_HOUR, 10_000) };
}

/** Human-readable stock and URL summary printed once the demo is ready. */
export function formatDemoSummary(demo) {
  const { report, mode } = demo;
  const row = (label, values) => `  ${label.padEnd(26)}${DEMO_SECTIONS.map((section) => String(values[section]).padStart(12)).join('')}`;
  const simulation = report.fullSimulation;
  const lines = [
    '',
    'TSA Practice — university demo (unofficial practice, not affiliated with HUST, non-profit)',
    mode === 'REHEARSAL'
      ? 'Content mode: REHEARSAL — synthetic items written for rehearsal; every student page is labelled.'
      : 'Content mode: PUBLISHED — only owner-approved, published Bank items reach students.',
    ...(demo.sourceBackup ? [`Private Bank backup taken before start: ${demo.sourceBackup}`] : []),
    '',
    `  ${''.padEnd(26)}${DEMO_SECTIONS.map((section) => SECTION_NAMES[section].padStart(12)).join('')}`,
    row('Approved in the Bank', report.approved),
    row('Published', report.published),
    row('Deliverable in this demo', report.deliverable),
    row('One full simulation needs', simulation.required),
    '',
    `Full simulations without repeats per student: ${simulation.withoutRepeats > 0 ? 'at least ' : ''}${simulation.withoutRepeats}`,
    simulation.offered ? 'Full simulation: offered.'
      : `Full simulation: NOT offered — short by ${simulation.shortages.map((shortage) =>
        `${SECTION_NAMES[shortage.section]} ${shortage.required - shortage.available}`).join(', ') || 'a complete set in one taxonomy version'}.`,
    ...(simulation.splitAcrossTaxonomies ? ['  Published items are split across taxonomy versions; one simulation needs all three sections in one version.'] : []),
    `Section practice: ${report.sectionPractice.map((profile) =>
      `${SECTION_NAMES[profile.section]} ${profile.offered ? 'offered' : 'not offered'} (${profile.available}/${profile.required})`).join(' · ')}`,
    `Numeric practice: ${report.numericPractice.map((profile) =>
      `${SECTION_NAMES[profile.section]} ${profile.offered ? 'offered' : 'not offered'} (${profile.available}/${profile.required})`).join(' · ')}`,
    `Practice pool (ChatGPT originals, practice only): published ${DEMO_SECTIONS.map((section) => `${SECTION_NAMES[section]} ${report.practicePool.published[section]}`).join(' · ')}; `
      + `extra offerings ${report.offerings.filter((offering) => offering.practicePool).length}`,
    `Topic practice: ${report.topicPractice.available ? 'available for published topics' : 'no published items'}`,
    `Bank workflow: ${report.workflow.map((entry) => `${SECTION_NAMES[entry.section]} ${entry.state} ${entry.count}`).join(' · ') || 'no question versions'}`,
  ];
  const other = DEMO_SECTIONS.reduce((sum, section) => sum + report.otherProtocols[section] + report.incompleteBundles[section], 0);
  if (other > 0) lines.push(`Published but not deliverable in this demo (other interaction protocol or incomplete passage bundle): ${other}`);
  if (mode === 'PUBLISHED' && !report.topicPractice.available) {
    lines.push('Nothing is published yet, so students see an empty catalog. Synthetic items are never substituted.',
      'For a labelled synthetic run of show use: npm run demo:uni:rehearsal');
  }
  lines.push('',
    `Student practice:  ${demo.urls.student}`,
    `Numeric practice:  ${demo.urls.numeric}`,
    `Full simulation:   ${demo.urls.simulation}`,
    ...(demo.publicOrigin ? [`Reverse proxy target: ${demo.urls.listen} (forward the original Host header; health check: ${demo.urls.listen}/healthz)`,
      `Admin (AdminBao):  ${demo.urls.admin}   (${demo.liveAdminEnabled ? 'writable live admin + contributor accounts' : 'view only: the Bank this server serves, with keys; nothing can be changed'})`]
      : [`Admin (AdminBao):  ${demo.urls.admin}   (this computer only: full Bank, publication, coverage, AI studio, accounts)`]),
    '',
    'Student links open the React student app (npm run build:student). Topic practice is paused until it is rebuilt.',
    '',
    ...(demo.publicOrigin ? [demo.liveAdminEnabled
      ? 'PUBLIC MODE (live admin enabled): student app, candidate APIs, and multi-account admin workbench. Every visitor browser gets its own synthetic guest; staff paths answer 404.'
      : 'PUBLIC MODE: student app, candidate APIs and the view-only admin page. Every visitor browser gets its own synthetic guest; staff paths answer 404.']
      : ['Students click a card (Toán học, Đọc hiểu, Khoa học or Thi thử đầy đủ) and get their own guest; only the admin page asks for a password.']),
    `Keep this terminal running. Ctrl+C stops the server and database and deletes the demo copy${mode === 'PUBLISHED' ? '; the private Bank gets no schema or data change' : ''}.`,
    'Guide: docs/guides/ADMIN_PAGE.md',
    '');
  return lines.join('\n');
}

export async function startUniDemoFromEnvironment({ env = process.env, rehearsal = false, onLiveApply = null } = {}) {
  const port = parsePort(env.DEMO_UNI_PORT);
  const publicDemo = parsePublicDemoEnvironment(env);
  if (env.DEMO_LIVE_ADMIN_ENABLED !== undefined && !['true', 'false'].includes(env.DEMO_LIVE_ADMIN_ENABLED)) {
    throw new Error('DEMO_LIVE_ADMIN_ENABLED must be true or false');
  }
  if (env.DEMO_PAPERS_ENABLED !== undefined && !['true', 'false'].includes(env.DEMO_PAPERS_ENABLED)) {
    throw new Error('DEMO_PAPERS_ENABLED must be true or false');
  }
  if (env.DEMO_SHAPED_TESTS !== undefined && !['true', 'false'].includes(env.DEMO_SHAPED_TESTS)) {
    throw new Error('DEMO_SHAPED_TESTS must be true or false');
  }
  if (env.DEMO_PERSISTENT_SERVING_DB !== undefined && !['true', 'false'].includes(env.DEMO_PERSISTENT_SERVING_DB)) {
    throw new Error('DEMO_PERSISTENT_SERVING_DB must be true or false');
  }
  const liveAdminEnabled = publicDemo !== null && env.DEMO_LIVE_ADMIN_ENABLED === 'true';
  const enableDifficultyShaping = env.DEMO_SHAPED_TESTS !== 'false';
  const reuseWindowAttempts = parseReuseWindow(env.DEMO_REUSE_WINDOW);
  const offeringDays = parseBoundedInteger('DEMO_OFFERING_DAYS', env.DEMO_OFFERING_DAYS, 1, 30);
  const maxActiveDevices = parseOptionalBoundedInteger('DEMO_MAX_ACTIVE_DEVICES', env.DEMO_MAX_ACTIVE_DEVICES, 100_000);
  const sourceDataDirectory = env.TRACK_B_DATA_DIRECTORY ?? path.join(ROOT, '.local', 'track-b');
  let servingDbDirectory = env.DEMO_SERVING_DB_DIRECTORY || null;
  if (!servingDbDirectory && env.DEMO_PERSISTENT_SERVING_DB === 'true') {
    if (rehearsal) throw new Error('DEMO_PERSISTENT_SERVING_DB=true in rehearsal mode requires DEMO_SERVING_DB_DIRECTORY');
    servingDbDirectory = path.join(path.dirname(path.resolve(sourceDataDirectory)), 'serving-db');
  }
  const publicOptions = publicDemo ? { publicOrigin: publicDemo.origin, guestPool: publicDemo.guestPool, guestsPerHour: publicDemo.guestsPerHour, liveAdminEnabled, onLiveApply } : {};
  if (!rehearsal) {
    const localMarker = path.join(ROOT, '.local', 'bank-sync-enabled');
    if (!publicDemo && !env.TRACK_B_DATA_DIRECTORY && env.DEMO_BANK_SYNC === undefined && existsSync(localMarker)) {
      env = { ...env, DEMO_BANK_SYNC: 'true' };
    }
    if (!publicDemo && !env.TRACK_B_DATA_DIRECTORY && env.DEMO_BANK_SYNC === 'true'
        && !env.DEMO_ADMIN_PASSWORD && !env.DEMO_ADMIN_PASSWORD_HASH && existsSync(localMarker)) {
      const password = await readFile(path.join(ROOT, '.local', 'adminbao-password'), 'utf8');
      env = { ...env, DEMO_ADMIN_PASSWORD: password.trim() };
    }
    return startUniDemo({ mode: 'PUBLISHED', port, offeringDays, maxActiveDevices, enableDifficultyShaping, reuseWindowAttempts, ...publicOptions, sourceCredit: env.DEMO_UNI_SOURCE_CREDIT,
      sourceDataDirectory,
      servingDbDirectory,
      imageStoreDirectory: env.TSA_IMAGE_STORE_DIRECTORY ?? path.join(ROOT, '.local', 'track-b-images'),
      adminEnv: env });
  }
  // The fixture builder lives with the tests; it is loaded only for an explicit rehearsal.
  const { buildRehearsalSource, REHEARSAL_DEFAULT_NUMERIC, REHEARSAL_DEFAULT_INTERACTIONS } = await import('./uni-demo-rehearsal-source.mjs');
  const source = await buildRehearsalSource({ numeric: REHEARSAL_DEFAULT_NUMERIC, interactions: REHEARSAL_DEFAULT_INTERACTIONS,
    papers: env.DEMO_PAPERS_ENABLED === 'true' });
  try {
    return await startUniDemo({ mode: 'REHEARSAL', port, offeringDays, maxActiveDevices, enableDifficultyShaping, reuseWindowAttempts, ...publicOptions, sourceArchive: source, servingDbDirectory, adminEnv: env });
  } finally {
    await source.close();
  }
}

async function runWorker(rehearsal) {
  let demo, stopping = false, stopRequested = process.connected === false;
  const stop = async () => {
    stopRequested = true;
    if (!demo || stopping) return;
    stopping = true;
    try { await demo.close(); process.exitCode = 0; }
    catch (error) { process.stderr.write(`University demo shutdown was incomplete: ${error.message}\n`); process.exitCode = 1; }
    finally { if (process.connected) process.disconnect(); }
  };
  process.once('SIGINT', stop); process.once('SIGTERM', stop); process.once('disconnect', stop);
  try {
    process.stdout.write(rehearsal ? 'Building the synthetic rehearsal inventory and the demo database…\n'
      : 'Backing up the private Bank and building the demo database…\n');
    demo = await startUniDemoFromEnvironment({
      rehearsal,
      onLiveApply: () => {
        setTimeout(() => { void stop(); }, 150).unref?.();
        return { scheduled: true };
      },
    });
    if (stopRequested) { await stop(); return; }
    process.stdout.write(`${JSON.stringify({ event: 'ready', mode: demo.mode, urls: demo.urls,
      published: demo.report.published, fullSimulationsWithoutRepeats: demo.report.fullSimulation.withoutRepeats,
      clozeMatchingPractice: demo.report.clozeMatchingPractice,
      numericPractice: demo.report.numericPractice.map(({ section, offered, available }) => ({ section, offered, available })) })}\n`);
    process.stdout.write(formatDemoSummary(demo));
  } catch (error) {
    const message = error?.code === 'EADDRINUSE'
      ? 'The demo port is already in use. Stop the process that owns it (lsof -i :PORT) or set DEMO_UNI_PORT.'
      : error instanceof Error ? error.message : 'unknown startup failure';
    process.stderr.write(`University demo did not start: ${message}\n`);
    process.exitCode = 1;
    if (process.connected) process.disconnect();
  }
}

if (isMainModule(import.meta.url)) {
  const flags = process.argv.slice(2);
  const unknown = flags.filter((flag) => !['--rehearsal', '--demo-worker'].includes(flag));
  if (unknown.length) {
    process.stderr.write(`Unknown option: ${unknown.join(' ')}\nUsage: npm run demo:uni | npm run demo:uni:rehearsal\n`);
    process.exitCode = 1;
  } else if (flags.includes('--demo-worker')) {
    await runWorker(flags.includes('--rehearsal'));
  } else {
    // Keep the owned postmaster out of the terminal's Ctrl+C process group; the
    // worker receives the forwarded signal and closes HTTP, pools and database in order.
    const worker = spawn(process.execPath, [fileURLToPath(import.meta.url), ...flags, '--demo-worker'], {
      detached: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'], env: process.env,
    });
    worker.stdout.pipe(process.stdout); worker.stderr.pipe(process.stderr);
    let stopping = false;
    const stop = (signal) => {
      if (stopping) return;
      stopping = true;
      if (worker.exitCode === null && worker.signalCode === null) worker.kill(signal);
    };
    process.on('SIGINT', () => stop('SIGINT'));
    process.on('SIGTERM', () => stop('SIGTERM'));
    worker.once('error', (error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
    worker.once('close', (code, signal) => { process.exitCode = signal ? 1 : code ?? 1; });
  }
}
