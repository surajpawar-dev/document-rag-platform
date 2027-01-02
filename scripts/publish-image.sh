#!/usr/bin/env bash
# Publishes a locally built image to GitHub's registry from CI, with a number that is never reused:
# <branch>-<run number>, such as dev-42. sha-<commit> and the branch name (always the newest) point
# at the same image. Only for main and the env branches; CI skips it on pull requests.
#
#   scripts/publish-image.sh groundly-ui:ci groundly-ui
#
# Needs REGISTRY_TOKEN (the workflow's GITHUB_TOKEN with packages: write) and the variables
# GitHub sets on every run.
set -euo pipefail

local_image="$1"
name="$2"
image="ghcr.io/${GITHUB_REPOSITORY_OWNER,,}/$name"

echo "$REGISTRY_TOKEN" | docker login ghcr.io --username "$GITHUB_ACTOR" --password-stdin
for tag in "$GITHUB_REF_NAME-$GITHUB_RUN_NUMBER" "sha-${GITHUB_SHA::7}" "$GITHUB_REF_NAME"; do
  docker tag "$local_image" "$image:$tag"
  docker push --quiet "$image:$tag"
done
echo "Published \`$image:$GITHUB_REF_NAME-$GITHUB_RUN_NUMBER\`" >> "$GITHUB_STEP_SUMMARY"
