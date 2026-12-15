#!/usr/bin/env bash
# Replace the server's private Bank with the owner's local one. Runs on the owner's PC.
#   bash infra/server/upload-bank.sh [--force-overwrite-live]   (SSH_TARGET defaults to `vps`)
# The server keeps the previous Bank in /var/lib/tsa/*.previous for rollback. The local Bank is only read.
set -euo pipefail

force_overwrite=${FORCE_OVERWRITE_LIVE:-0}
for arg in "$@"; do
  case "$arg" in
    --force-overwrite-live) force_overwrite=1 ;;
    *) echo "Usage: bash infra/server/upload-bank.sh [--force-overwrite-live]" >&2; exit 2 ;;
  esac
done

SSH_TARGET=${SSH_TARGET:-vps}
cd "$(git rev-parse --show-toplevel)"
BANK=${BANK_SOURCE:-.local/track-b}
IMAGES=${BANK_IMAGE_SOURCE:-.local/track-b-images}
LOCAL_SYNC=${LOCAL_SYNC_FILE:-.local/live-bank-sync.json}
PROBE_TIMEOUT=${TSA_SSH_PROBE_TIMEOUT:-15}
DRAIN_TIMEOUT_MS=${TSA_MAINTENANCE_DRAIN_TIMEOUT_MS:-120000}
DRAIN_POLL_MS=${TSA_MAINTENANCE_DRAIN_POLL_MS:-250}
ssh_options=(-o BatchMode=yes -o ConnectTimeout=5 -o ServerAliveInterval=10 -o ServerAliveCountMax=3)
[[ $SSH_TARGET =~ ^([a-zA-Z0-9_][a-zA-Z0-9_.-]*@)?[a-zA-Z0-9][a-zA-Z0-9.-]*$ ]] ||
  { echo 'Invalid SSH alias.' >&2; exit 1; }
[[ $PROBE_TIMEOUT =~ ^[1-9][0-9]*$ ]] || { echo 'Invalid TSA_SSH_PROBE_TIMEOUT.' >&2; exit 1; }
[[ -z ${TSA_MAINTENANCE_TOKEN:-} || $TSA_MAINTENANCE_TOKEN =~ ^[A-Za-z0-9_-]{8,64}$ ]] ||
  { echo 'Invalid TSA_MAINTENANCE_TOKEN.' >&2; exit 1; }
[[ $DRAIN_TIMEOUT_MS =~ ^[1-9][0-9]*$ && $DRAIN_POLL_MS =~ ^[1-9][0-9]*$ ]] ||
  { echo 'Invalid maintenance drain timing.' >&2; exit 1; }

[ -f "$BANK/.tsa-track-b-cluster" ] || { echo "No private Bank at $BANK" >&2; exit 1; }
[ -d "$IMAGES" ] || { echo "No image store at $IMAGES" >&2; exit 1; }
[ ! -e "$BANK/postmaster.pid" ] || { echo "The local Bank is open ($BANK/postmaster.pid). Stop demo:uni and the Bank server first." >&2; exit 1; }

if [ "${DEMO_BANK_SYNC:-}" = "true" ] || { [ -z "${BANK_SOURCE:-}" ] && [ -e .local/bank-sync-enabled ]; }; then
  echo 'Shared Bank mode is enabled locally. Deploy code only.' >&2
  exit 1
fi

run_probe_ssh() {
  if command -v timeout >/dev/null 2>&1; then
    timeout "$PROBE_TIMEOUT" ssh "${ssh_options[@]}" "$SSH_TARGET" "$@"
  else
    ssh "${ssh_options[@]}" "$SSH_TARGET" "$@"
  fi
}

preflight_cmd=$(cat <<'PROBE'
sudo -n -u tsa sh -c '
  if [ -e /var/lib/tsa/bank-sync-enabled ]; then auth=shared; else auth=standalone; fi
  if [ -f /var/lib/tsa/track-b/.tsa-track-b-cluster ]; then tgt=ok; else tgt=missing; fi
  best_ts=0; best_name=""
  if [ -d /var/lib/tsa/track-b-backups ]; then
    for d in /var/lib/tsa/track-b-backups/before-start-* /var/lib/tsa/track-b-backups/shared-* /var/lib/tsa/track-b-backups/pre-*; do
      [ -d "$d" ] || continue
      if [ -s "$d/database.dump" ] || [ -f "$d/.tsa-track-b-cluster" ] || [ -f "$d/track-b/.tsa-track-b-cluster" ]; then
        ts=$(stat -c "%Y" "$d" 2>/dev/null || echo 0)
        if [ "$ts" -gt "$best_ts" ]; then best_ts=$ts; best_name=$(basename "$d"); fi
      fi
    done
  fi
  if [ -z "$best_name" ] && [ -f /var/lib/tsa/track-b.previous/.tsa-track-b-cluster ]; then
    best_ts=$(stat -c "%Y" /var/lib/tsa/track-b.previous 2>/dev/null || echo 0)
    best_name="track-b.previous"
  fi
  if [ -n "$best_name" ] && [ "$best_ts" -gt 0 ]; then bkp="$best_name $best_ts"; else bkp="NONE"; fi
  gen=$(tr -d "\r\n" < /var/lib/tsa/bank-generation.json 2>/dev/null || true)
  act=$(/opt/node/bin/node /opt/tsa-platform/current/scripts/bank-activity.mjs 2>/dev/null | tr -d "\r\n" || true)
  printf "AUTH=%s\nTARGET=%s\nBACKUP=%s\nGEN=%s\nACTIVITY=%s\n" "$auth" "$tgt" "$bkp" "$gen" "$act"
'
PROBE
)

set +e
preflight_out=$(run_probe_ssh "$preflight_cmd")
probe_status=$?
set -e
if [ "$probe_status" -eq 124 ]; then
  echo 'Remote preflight timed out.' >&2
  exit 124
elif [ "$probe_status" -ne 0 ]; then
  echo 'Remote preflight check failed.' >&2
  exit "$probe_status"
fi

PREFLIGHT_OUT="$preflight_out" node - "$LOCAL_SYNC" "$force_overwrite" <<'CHECK'
const fs = require('node:fs');
const [localSyncPath, forceFlag] = process.argv.slice(2);
const forced = forceFlag === '1' || forceFlag === 'true';
const raw = process.env.PREFLIGHT_OUT || '';
const map = new Map();
for (const line of raw.split(/\r?\n/)) {
  const idx = line.indexOf('=');
  if (idx > 0) map.set(line.slice(0, idx), line.slice(idx + 1));
}
const fail = (msg) => { process.stderr.write(`${msg}\n`); process.exit(1); };

const auth = map.get('AUTH');
if (auth === 'shared') fail('Shared Bank protected. Deploy code only.');
if (auth !== 'standalone') fail('Unknown remote Bank authority.');
if (map.get('TARGET') !== 'ok') fail('Wrong target: missing /var/lib/tsa/track-b/.tsa-track-b-cluster.');

const backup = (map.get('BACKUP') || '').trim();
if (!backup || backup === 'NONE' || !/^[A-Za-z0-9._-]+\s+\d+$/.test(backup)) {
  fail('Missing backup evidence on target (/var/lib/tsa/track-b-backups).');
}

const genRaw = (map.get('GEN') || '').trim();
let remoteGen = 0;
if (genRaw) {
  let parsed;
  try { parsed = JSON.parse(genRaw); } catch { fail('Remote bank-generation.json could not be parsed.'); }
  if (!parsed || typeof parsed !== 'object' || !Number.isSafeInteger(parsed.generation) || parsed.generation < 0) {
    fail('Remote bank-generation.json is invalid.');
  }
  remoteGen = parsed.generation;
}
let localGen = 0;
if (fs.existsSync(localSyncPath)) {
  let parsed;
  try { parsed = JSON.parse(fs.readFileSync(localSyncPath, 'utf8')); } catch { fail('Local live-bank-sync.json could not be parsed.'); }
  if (!parsed || typeof parsed !== 'object' || !Number.isSafeInteger(parsed.generation) || parsed.generation < 0) {
    fail('Local live-bank-sync.json is invalid.');
  }
  localGen = parsed.generation;
}
if (remoteGen > localGen && !forced) {
  fail(`Live Bank on the server has newer web edits (generation ${remoteGen} vs local synced ${localGen}). Run \`npm run bank:pull-live\` first or pass --force-overwrite-live.`);
}

const actRaw = (map.get('ACTIVITY') || '').trim();
if (!actRaw) fail('Live student activity counts are unavailable from the target (requires Task C maintenance signal).');
let act;
try { act = JSON.parse(actRaw); } catch { fail('Live student activity payload could not be parsed.'); }
if (!act || typeof act !== 'object' || Array.isArray(act) || act.available !== true) {
  fail(typeof act?.reason === 'string' && act.reason ? act.reason : 'Live student activity counts are unavailable on the target.');
}
const activeAttempts = act.activeAttempts;
const reservations = act.reservations;
const ungradedJobs = act.ungradedJobs ?? 0;
if (!Number.isSafeInteger(activeAttempts) || activeAttempts < 0
    || !Number.isSafeInteger(reservations) || reservations < 0
    || !Number.isSafeInteger(ungradedJobs) || ungradedJobs < 0) {
  fail('Live student activity counts must be non-negative integers.');
}
const measuredMs = typeof act.measuredAt === 'string' ? Date.parse(act.measuredAt) : Number.NaN;
const ageMs = Date.now() - measuredMs;
if (!Number.isFinite(measuredMs) || ageMs > 60_000 || ageMs < -30_000) {
  fail('Live student activity counts are stale or missing a valid timestamp.');
}
const total = activeAttempts + reservations + ungradedJobs;
if (total > 0) {
  fail(`Unsafe Bank upload blocked: ${activeAttempts} active attempt(s), ${reservations} reservation(s), and ${ungradedJobs} ungraded job(s) on target.`);
}
CHECK

stamp=$(date +%y%m%d-%H%M%S)
if [ -z "${BANK_SOURCE:-}" ]; then
  mkdir -p -m 700 .local/track-b-backups
  echo "Local safety copy: .local/track-b-backups/pre-upload-$stamp"
  cp -a -- "$BANK" ".local/track-b-backups/pre-upload-$stamp"
fi

STAGE=$(ssh "${ssh_options[@]}" "$SSH_TARGET" 'mktemp -d /var/tmp/tsa-incoming.XXXXXXXX')
[[ $STAGE =~ ^/var/tmp/tsa-incoming\.[a-zA-Z0-9]{8}$ ]] || { echo 'Invalid remote staging directory.' >&2; exit 1; }
trap 'ssh "${ssh_options[@]}" "$SSH_TARGET" rm -rf -- "$STAGE" || true' EXIT

echo "Uploading to $SSH_TARGET:$STAGE"
rsync -a -e "ssh ${ssh_options[*]}" --exclude postmaster.pid -- "$BANK/" "$SSH_TARGET:$STAGE/track-b/"
rsync -a -e "ssh ${ssh_options[*]}" -- "$IMAGES/" "$SSH_TARGET:$STAGE/track-b-images/"

# The remote process owns the stage from here, including recovery after a disconnect.
trap - EXIT
ssh "${ssh_options[@]}" "$SSH_TARGET" 'bash -s' -- "$STAGE" "$stamp" "${TSA_MAINTENANCE_TOKEN:-}" "$DRAIN_TIMEOUT_MS" "$DRAIN_POLL_MS" <<'REMOTE'
set -euo pipefail
stage=$1 stamp=$2 maint_token=${3:-} drain_timeout_ms=${4:-120000} drain_poll_ms=${5:-250} root=/var/lib/tsa
lock=/var/tmp/tsa-bank-switch.lock
mkdir "$lock" || { echo 'A Bank switch is already running or left a lock.' >&2; rm -rf -- "$stage"; exit 1; }
names=(track-b track-b-images)
saved=() retired=() installed=()
running=false
switched=false
own_lock_token=""
activity_script=/opt/tsa-platform/current/scripts/bank-activity.mjs
node_bin=/opt/node/bin/node
cleanup() {
  status=$?
  trap - EXIT
  restored=true
  if ! $switched; then
    set +e
    for name in "${installed[@]}"; do sudo -n mv "$root/$name" "$stage/$name" || restored=false; done
    for name in "${saved[@]}"; do sudo -n mv "$root/$name.previous" "$root/$name" || restored=false; done
    if $restored; then
      for name in "${retired[@]}"; do sudo -n mv "$stage/$name.older" "$root/$name.previous" || restored=false; done
    fi
    if $running && $restored; then sudo -n systemctl start tsa-demo || restored=false; fi
    if [ -n "$own_lock_token" ] && [ -f "$activity_script" ]; then
      sudo -n -u tsa "$node_bin" "$activity_script" cancel --token "$own_lock_token" --reason upload-aborted >/dev/null 2>&1 || true
      own_lock_token=""
    fi
    if ! $restored; then
      echo "Bank restoration is incomplete. Inspect $root and $stage before retrying." >&2
    fi
  fi
  if $restored; then sudo -n rm -rf -- "$stage" || true; fi
  rmdir "$lock" || true
  exit "$status"
}
trap cleanup EXIT
sudo -n -u tsa test ! -e "$root/bank-sync-enabled" || { echo 'Shared Bank protected. Deploy code only.' >&2; exit 1; }
trap 'exit 1' HUP INT TERM
sudo -n chown -R tsa:tsa "$stage/track-b" "$stage/track-b-images"
sudo -n chmod 700 "$stage/track-b"
if systemctl is-active --quiet tsa-demo; then
  [ -f "$activity_script" ] || { echo "Missing live activity signal ($activity_script); refusing unsafe Bank switch." >&2; exit 1; }
  if [ -n "$maint_token" ]; then
    if ! lock_out=$(sudo -n -u tsa "$node_bin" "$activity_script" lock --token "$maint_token"); then
      echo "Maintenance lock recheck failed before Bank switch: ${lock_out:-unavailable}" >&2
      exit 1
    fi
  else
    if ! begin_out=$(sudo -n -u tsa "$node_bin" "$activity_script" begin --owner upload-bank --reason upload-bank --timeout-ms "$drain_timeout_ms"); then
      echo "Could not enter maintenance mode before Bank switch: ${begin_out:-unavailable}" >&2
      exit 1
    fi
    own_lock_token=$(printf '%s' "$begin_out" | "$node_bin" -e 'let s="";process.stdin.on("data",d=>s+=d);process.stdin.on("end",()=>{try{const j=JSON.parse(s);if(j&&j.ok&&typeof j.lockToken==="string"&&/^[A-Za-z0-9_-]{8,64}$/.test(j.lockToken))process.stdout.write(j.lockToken);}catch{}})')
    if [ -z "$own_lock_token" ]; then
      echo "Maintenance begin returned invalid lock token; refusing Bank switch." >&2
      exit 1
    fi
    if ! drain_out=$(sudo -n -u tsa "$node_bin" "$activity_script" drain --token "$own_lock_token" --timeout-ms "$drain_timeout_ms" --poll-ms "$drain_poll_ms"); then
      echo "Maintenance drain failed or timed out before Bank switch: ${drain_out:-unavailable}" >&2
      own_lock_token=""
      exit 1
    fi
  fi
  running=true
  sudo -n systemctl stop tsa-demo
  own_lock_token=""
fi
for name in "${names[@]}"; do
  if sudo -n test -e "$root/$name.previous"; then
    sudo -n mv "$root/$name.previous" "$stage/$name.older"
    retired+=("$name")
  fi
  if sudo -n test -e "$root/$name"; then
    sudo -n mv "$root/$name" "$root/$name.previous"
    saved+=("$name")
  fi
  sudo -n mv "$stage/$name" "$root/$name"
  installed+=("$name")
done
if $running || [ -f /etc/systemd/system/tsa-demo.service ]; then sudo -n systemctl start tsa-demo; fi
switched=true
echo "Bank installed at $stamp. Previous copy kept in $root/*.previous"
REMOTE
