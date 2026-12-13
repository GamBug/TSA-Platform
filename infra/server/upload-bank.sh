#!/usr/bin/env bash
# Replace the server's private Bank with the owner's local one. Runs on the owner's PC.
#   bash infra/server/upload-bank.sh            (SSH_TARGET defaults to `vps`)
# The server keeps the previous Bank in /var/lib/tsa/*.previous for rollback. The local Bank is only read.
set -euo pipefail

SSH_TARGET=${SSH_TARGET:-vps}
cd "$(git rev-parse --show-toplevel)"
BANK=${BANK_SOURCE:-.local/track-b}
IMAGES=${BANK_IMAGE_SOURCE:-.local/track-b-images}
ssh_options=(-o BatchMode=yes -o ConnectTimeout=5 -o ServerAliveInterval=10 -o ServerAliveCountMax=3)
[[ $SSH_TARGET =~ ^([a-zA-Z0-9_][a-zA-Z0-9_.-]*@)?[a-zA-Z0-9][a-zA-Z0-9.-]*$ ]] ||
  { echo 'Invalid SSH alias.' >&2; exit 1; }

[ -f "$BANK/.tsa-track-b-cluster" ] || { echo "No private Bank at $BANK" >&2; exit 1; }
[ -d "$IMAGES" ] || { echo "No image store at $IMAGES" >&2; exit 1; }
[ ! -e "$BANK/postmaster.pid" ] || { echo "The local Bank is open ($BANK/postmaster.pid). Stop demo:uni and the Bank server first." >&2; exit 1; }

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
ssh "${ssh_options[@]}" "$SSH_TARGET" 'bash -s' -- "$STAGE" "$stamp" <<'REMOTE'
set -euo pipefail
stage=$1 stamp=$2 root=/var/lib/tsa
lock=/var/tmp/tsa-bank-switch.lock
mkdir "$lock" || { echo 'A Bank switch is already running or left a lock.' >&2; rm -rf -- "$stage"; exit 1; }
names=(track-b track-b-images)
saved=() retired=() installed=()
running=false
switched=false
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
if systemctl is-active --quiet tsa-demo; then running=true; sudo -n systemctl stop tsa-demo; fi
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
