#!/usr/bin/env bash
# Install one release on the server and switch the service to it. Runs ON the server.
# Normally started by release.sh: ssh vps 'bash -s' -- <release> <archive> <commit> < infra/server/deploy.sh
set -euo pipefail

RELEASE=${1:?release name}
ARCHIVE=${2:?path to the release tar.gz}
COMMIT=${3:-}
APP_ROOT=/opt/tsa-platform
TARGET=$APP_ROOT/releases/$RELEASE
cd /
export PATH=/opt/node/bin:/usr/local/bin:/usr/bin:/bin

[[ $RELEASE =~ ^[a-zA-Z0-9][a-zA-Z0-9._-]*$ ]] || { echo 'Invalid release name.' >&2; exit 1; }
[[ -z $COMMIT || $COMMIT =~ ^[a-f0-9]{40}$ ]] || { echo 'Invalid release commit.' >&2; exit 1; }
[ -x /opt/node/bin/node ] || { echo 'Run install.sh first.' >&2; exit 1; }
[ -f "$ARCHIVE" ] || { echo "Missing archive $ARCHIVE" >&2; exit 1; }

as_tsa() { sudo -n -u tsa env HOME=/var/lib/tsa PATH="$PATH" "$@"; }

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

previous=$(readlink -f "$APP_ROOT/current" 2>/dev/null || true)
sudo -n ln -sfn "$TARGET" "$APP_ROOT/current"
echo "current -> $TARGET (previous: ${previous:-none})"

if [ -f /etc/systemd/system/tsa-demo.service ]; then
  if ! sudo -n systemctl restart tsa-demo; then
    if [ -n "$previous" ] && [ "$previous" != "$TARGET" ]; then
      sudo -n ln -sfn "$previous" "$APP_ROOT/current"
      sudo -n systemctl restart tsa-demo
    fi
    exit 1
  fi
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
