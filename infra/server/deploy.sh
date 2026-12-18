#!/usr/bin/env bash
# Install one release on the server and switch the service to it. Runs ON the server.
# Normally started by release.sh: ssh vps 'bash -s' -- <release> <archive> <commit> < infra/server/deploy.sh
set -euo pipefail

RELEASE=${1:?release name}
ARCHIVE=${2:?path to the release tar.gz}
COMMIT=${3:-}
APP_ROOT=${TSA_APP_ROOT:-/opt/tsa-platform}
SERVICE_FILE=${TSA_SERVICE_FILE:-/etc/systemd/system/tsa-demo.service}
NODE_BIN=${TSA_NODE_BIN:-/opt/node/bin/node}
TARGET=$APP_ROOT/releases/$RELEASE
cd /
export PATH=${TSA_PATH:-/opt/node/bin:/usr/local/bin:/usr/bin:/bin}

[[ $RELEASE =~ ^[a-zA-Z0-9][a-zA-Z0-9._-]*$ ]] || { echo 'Invalid release name.' >&2; exit 1; }
[[ -z $COMMIT || $COMMIT =~ ^[a-f0-9]{40}$ ]] || { echo 'Invalid release commit.' >&2; exit 1; }
[[ -z ${TSA_MAINTENANCE_TOKEN:-} || $TSA_MAINTENANCE_TOKEN =~ ^[A-Za-z0-9_-]{8,64}$ ]] || { echo 'Invalid TSA_MAINTENANCE_TOKEN.' >&2; exit 1; }
DRAIN_TIMEOUT_MS=${TSA_MAINTENANCE_DRAIN_TIMEOUT_MS:-120000}
DRAIN_POLL_MS=${TSA_MAINTENANCE_DRAIN_POLL_MS:-250}
[[ $DRAIN_TIMEOUT_MS =~ ^[1-9][0-9]*$ && $DRAIN_POLL_MS =~ ^[1-9][0-9]*$ ]] || { echo 'Invalid maintenance drain timing.' >&2; exit 1; }
[ -x "$NODE_BIN" ] || { echo 'Run install.sh first.' >&2; exit 1; }
[ -f "$ARCHIVE" ] || { echo "Missing archive $ARCHIVE" >&2; exit 1; }

as_tsa() { sudo -n -u tsa env HOME=/var/lib/tsa PATH="$PATH" ${TSA_MAINTENANCE_SOCK:+TSA_MAINTENANCE_SOCK="$TSA_MAINTENANCE_SOCK"} "$@"; }

if [ -e "$TARGET" ]; then
  if [ -n "$COMMIT" ] && [ "$(cat "$TARGET/.tsa-release-commit" 2>/dev/null || true)" != "$COMMIT" ]; then
    echo 'That release directory already exists without the matching commit. Use a new release name.' >&2
    exit 1
  fi
  echo "Release $RELEASE already exists; reusing it."
else
  staging=$(sudo -n -u tsa mktemp -d "$APP_ROOT/releases/.build-$RELEASE.XXXXXX")
  trap 'sudo -n rm -rf -- "$staging"' EXIT
  # The archive is read by deploy and unpacked as tsa.
  sudo -n chmod 755 "$staging"
  sudo -n -u tsa tar -xzf - -C "$staging" < "$ARCHIVE"
  cd "$staging"
  as_tsa npm ci --ignore-scripts --no-audit --no-fund
  as_tsa npm run build
  as_tsa npm --prefix apps/candidate-web ci --ignore-scripts --no-audit --no-fund
  as_tsa npm run build:student
  if [ -n "$COMMIT" ]; then printf '%s\n' "$COMMIT" | sudo -n -u tsa tee .tsa-release-commit >/dev/null; fi
  cd "$APP_ROOT/releases"
  sudo -n mv -T -- "$staging" "$TARGET"
  trap - EXIT
fi

own_lock_token=""
release_own_lock() {
  if [ -n "$own_lock_token" ]; then
    as_tsa "$NODE_BIN" "$APP_ROOT/current/scripts/bank-activity.mjs" cancel --token "$own_lock_token" --reason deploy-aborted >/dev/null 2>&1 || true
    own_lock_token=""
  fi
}
trap release_own_lock EXIT

if [ -f "$SERVICE_FILE" ] && sudo -n systemctl is-active --quiet tsa-demo; then
  ACTIVITY_SCRIPT="$APP_ROOT/current/scripts/bank-activity.mjs"
  if [ ! -f "$ACTIVITY_SCRIPT" ]; then
    echo "Missing live activity signal ($ACTIVITY_SCRIPT); refusing unsafe restart." >&2
    exit 1
  fi
  if [ -n "${TSA_MAINTENANCE_TOKEN:-}" ]; then
    if ! lock_out=$(as_tsa "$NODE_BIN" "$ACTIVITY_SCRIPT" lock --token "$TSA_MAINTENANCE_TOKEN"); then
      echo "Maintenance lock recheck failed before restart: ${lock_out:-unavailable}" >&2
      exit 1
    fi
  else
    if ! begin_out=$(as_tsa "$NODE_BIN" "$ACTIVITY_SCRIPT" begin --owner deploy --reason deploy-release --timeout-ms "$DRAIN_TIMEOUT_MS"); then
      echo "Could not enter maintenance mode before restart: ${begin_out:-unavailable}" >&2
      exit 1
    fi
    own_lock_token=$(printf '%s' "$begin_out" | "$NODE_BIN" -e 'let s="";process.stdin.on("data",d=>s+=d);process.stdin.on("end",()=>{try{const j=JSON.parse(s);if(j&&j.ok&&typeof j.lockToken==="string"&&/^[A-Za-z0-9_-]{8,64}$/.test(j.lockToken))process.stdout.write(j.lockToken);}catch{}})')
    if [ -z "$own_lock_token" ]; then
      echo "Maintenance begin returned invalid lock token; refusing restart." >&2
      exit 1
    fi
    if ! drain_out=$(as_tsa "$NODE_BIN" "$ACTIVITY_SCRIPT" drain --token "$own_lock_token" --timeout-ms "$DRAIN_TIMEOUT_MS" --poll-ms "$DRAIN_POLL_MS"); then
      echo "Maintenance drain failed or timed out before restart: ${drain_out:-unavailable}" >&2
      own_lock_token=""
      exit 1
    fi
  fi
fi

# The persistent serving copy reads the shared Bank with the new code, so the Bank gets the new release's schema first.
# The script backs the Bank up before it applies anything; a failure leaves the release unswitched.
BANK_DIR=${TSA_BANK_DIR:-/var/lib/tsa/track-b}
if [ -f "$TARGET/scripts/bank-migrate.mjs" ] && sudo -n test -d "$BANK_DIR"; then
  if ! as_tsa "$NODE_BIN" "$TARGET/scripts/bank-migrate.mjs" --data-directory "$BANK_DIR"; then
    echo 'Bank migration failed; the release was not switched.' >&2
    exit 1
  fi
fi

previous=$(readlink -f "$APP_ROOT/current" 2>/dev/null || true)
sudo -n ln -sfn "$TARGET" "$APP_ROOT/current"
echo "current -> $TARGET (previous: ${previous:-none})"

if [ -f "$SERVICE_FILE" ]; then
  if ! sudo -n systemctl restart tsa-demo; then
    if [ -n "$previous" ] && [ "$previous" != "$TARGET" ]; then
      sudo -n ln -sfn "$previous" "$APP_ROOT/current"
      sudo -n systemctl restart tsa-demo || true
    fi
    exit 1
  fi
  own_lock_token=""
  echo 'Service restarted.'
else
  echo 'tsa-demo.service is not installed yet; see the runbook.'
fi

# Keep the three newest releases plus the one in use.
cd "$APP_ROOT/releases"
ls -1t | tail -n +4 | while read -r old; do
  if [ "$(readlink -f "$old")" != "$TARGET" ] && [ "$(readlink -f "$old")" != "$previous" ]; then
    sudo -n rm -rf -- "$old" || echo "Could not remove old release $old" >&2
  fi
done
rm -f "$ARCHIVE" || echo "Could not remove release archive $ARCHIVE" >&2
