#!/usr/bin/env bash
# Trigger HostArmada cPanel Git Update + Deploy for tachos.co.uk directly from the Option A VPS (82.38.198.37).
# Never touches /forum/ or phpBB MySQL — delegates strictly to the allowlisted .cpanel.yml tasks.
# Required env vars (in /srv/ai/env/tachos-kb.env):
#   CPANEL_HOST=fra1.hostarmada.net
#   CPANEL_USER=tachosco
#   CPANEL_API_TOKEN=...
#   CPANEL_REPO_ROOT=/home/tachosco/repositories/tachos

set -euo pipefail

CPANEL_HOST="${CPANEL_HOST:-fra1.hostarmada.net}"
CPANEL_USER="${CPANEL_USER:-tachosco}"
CPANEL_REPO_ROOT="${CPANEL_REPO_ROOT:-/home/tachosco/repositories/tachos}"

if [ -z "${CPANEL_API_TOKEN:-}" ]; then
  echo "ERROR: CPANEL_API_TOKEN is not set." >&2
  exit 1
fi

echo "[1/2] Updating HostArmada Git repository from origin/main..."
curl -fsS \
  -H "Authorization: cpanel ${CPANEL_USER}:${CPANEL_API_TOKEN}" \
  --get \
  --data-urlencode "repository_root=${CPANEL_REPO_ROOT}" \
  --data-urlencode "branch=main" \
  "https://${CPANEL_HOST}:2083/execute/VersionControl/update" | head -c 500
echo ""

echo "[2/2] Triggering .cpanel.yml HEAD deployment..."
curl -fsS \
  -H "Authorization: cpanel ${CPANEL_USER}:${CPANEL_API_TOKEN}" \
  --get \
  --data-urlencode "repository_root=${CPANEL_REPO_ROOT}" \
  "https://${CPANEL_HOST}:2083/execute/VersionControlDeployment/create" | head -c 500
echo ""
echo "HostArmada deployment triggered successfully."
