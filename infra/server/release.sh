#!/usr/bin/env bash
# Build a release archive from a committed ref and deploy it. Runs on the owner's PC.
#   bash infra/server/release.sh <git tag or commit>      (SSH_TARGET defaults to `vps`)
set -euo pipefail

REF=${1:?git tag or commit to deploy}
SSH_TARGET=${SSH_TARGET:-vps}
cd "$(git rev-parse --show-toplevel)"
commit=$(git rev-parse --verify --end-of-options "$REF^{commit}")
release=$(git describe --tags --always "$commit" | tr '/' '-')
if git show-ref --verify --quiet "refs/tags/$REF"; then release=$REF; fi
[[ $SSH_TARGET =~ ^([a-zA-Z0-9_][a-zA-Z0-9_.-]*@)?[a-zA-Z0-9][a-zA-Z0-9.-]*$ && $release =~ ^[a-zA-Z0-9][a-zA-Z0-9._-]*$ ]] ||
  { echo 'Invalid SSH alias or release name.' >&2; exit 1; }
archive=$(mktemp --suffix=.tar.gz)
trap 'rm -f "$archive"' EXIT

echo "Packing $release ($commit)"
git archive --format=tar.gz -o "$archive" "$commit"
remote=/var/tmp/tsa-release-$release.tar.gz
scp -q -o BatchMode=yes "$archive" "$SSH_TARGET:$remote"
if [ -n "${TSA_MAINTENANCE_TOKEN:-}" ]; then
  [[ $TSA_MAINTENANCE_TOKEN =~ ^[A-Za-z0-9_-]{8,64}$ ]] || { echo 'Invalid TSA_MAINTENANCE_TOKEN.' >&2; exit 1; }
  ssh -o BatchMode=yes "$SSH_TARGET" "TSA_MAINTENANCE_TOKEN='$TSA_MAINTENANCE_TOKEN' bash -s" -- "$release" "$remote" "$commit" < infra/server/deploy.sh
else
  ssh -o BatchMode=yes "$SSH_TARGET" 'bash -s' -- "$release" "$remote" "$commit" < infra/server/deploy.sh
fi
