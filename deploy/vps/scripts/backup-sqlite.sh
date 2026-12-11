#!/usr/bin/env bash
# Safe online SQLite backup for tachos-kb & codey-engine with 14-day retention.
set -euo pipefail

STAMP=$(date -u +%Y%m%dT%H%M%SZ)
DEST="/srv/ai/backups/${STAMP}"
mkdir -p "${DEST}"

if [ -f /srv/ai/data/tachos-kb/tachos-kb.sqlite ]; then
  sqlite3 /srv/ai/data/tachos-kb/tachos-kb.sqlite ".backup '${DEST}/tachos-kb.sqlite'"
fi
if [ -f /srv/ai/data/codey-engine/tavern.db ]; then
  sqlite3 /srv/ai/data/codey-engine/tavern.db ".backup '${DEST}/tavern.db'"
fi
cp -f /srv/ai/data/codey-engine/*.json "${DEST}/" 2>/dev/null || true

chmod -R go-rwx "${DEST}"
find /srv/ai/backups -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} +
echo "[OK] Backup snapshot saved to ${DEST}"
