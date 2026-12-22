#!/usr/bin/env bash
# Resolve one already-pushed candidate, without ever accepting a moving ref in checkout.
set -euo pipefail
repo=${1:?Git repository required}
branch=${2:?Candidate branch required}
sha=${3:?Candidate SHA required}
if [[ ! $branch =~ ^sabi-[a-z0-9-]+-preflight$ ]] || [[ ! $sha =~ ^[a-f0-9]{40}$ ]]; then
  printf '%s\n' 'Expected a sabi-*-preflight branch and a full lowercase commit SHA.' >&2
  exit 1
fi
ref="refs/heads/$branch"
actual=$(git ls-remote --exit-code --refs -- "$repo" "$ref" | cut -f1)
if [[ "$actual" != "$sha" ]]; then
  printf '%s\n' 'Candidate branch no longer points to that commit. Dispatch the exact new head after review.' >&2
  exit 1
fi
printf 'Pinned %s to %s\n' "$branch" "$sha"
