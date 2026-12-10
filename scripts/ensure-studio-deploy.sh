#!/usr/bin/env bash
set -euo pipefail

# GITHUB_TOKEN pushes do not trigger push workflows. Check for a run at the
# exact pushed SHA so a later sync can recover an interrupted dispatch.
if [[ "$(git log -1 --format=%s)" != "Sync published studio articles" ]] ||
   [[ "$(git log -1 --format=%ae)" != "41898282+github-actions[bot]@users.noreply.github.com" ]]; then
  exit 0
fi
sha="$(git rev-parse HEAD)"
remote_sha="$(git ls-remote --exit-code origin "refs/heads/$BRANCH" | cut -f1)"
if [[ "$remote_sha" != "$sha" ]]; then
  exit 0
fi
runs="$(gh api --method GET "repos/$GITHUB_REPOSITORY/actions/workflows/deploy.yml/runs" \
  -f "head_sha=$sha" -f "branch=$BRANCH" -F per_page=1 --jq '.total_count')"
if [[ "$runs" == 0 ]]; then
  gh workflow run deploy.yml --ref "$BRANCH"
elif [[ ! "$runs" =~ ^[1-9][0-9]*$ ]]; then
  echo "Could not determine whether this commit has a Pages build." >&2
  exit 1
fi
