#!/usr/bin/env bash
# Safe online WAL-compatible SQLite backup for Spark & Flux VPS hosts:
#   - tachos-kb.sqlite (Spark / TACHOS KB)
#   - tavern.db, orchestrator.db, health.db, invest.db (Flux / Main Server — strict 0600 permissions)
# Verifies PRAGMA quick_check on every snapshot, keeps 14-day local retention,
# and optionally encrypts (AES-256-CBC PBKDF2) + uploads off-box to Google Drive
# 02_PRIVATE_VAULTS/05_Encrypted_VPS_Backups when BACKUP_ENCRYPTION_KEY_FILE is configured.
set -euo pipefail

detect_role() {
  local role="${OPS_HOST_ROLE:-auto}"
  if [ "${role}" = "flux" ] || [ "${role}" = "spark" ] || [ "${role}" = "all" ]; then
    echo "${role}"
    return
  fi
  local orch_active=0
  local tachos_active=0
  local codey_active=0
  if systemctl is-active --quiet orchestrator.service; then orch_active=1; fi
  if systemctl is-active --quiet tachos-kb.service; then tachos_active=1; fi
  if systemctl is-active --quiet codey-engine.service; then codey_active=1; fi
  if [ "${orch_active}" -eq 1 ] && [ "${tachos_active}" -eq 0 ]; then
    echo "flux"
  elif [ "${orch_active}" -eq 0 ] && { [ "${tachos_active}" -eq 1 ] || [ "${codey_active}" -eq 1 ]; }; then
    echo "spark"
  else
    echo "all"
  fi
}

ROLE=$(detect_role)
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
HOST_TAG="${BACKUP_HOST_TAG:-$(hostname -s 2>/dev/null || echo vps)}"
DEST="/srv/ai/backups/${STAMP}"
KEY_FILE="${BACKUP_ENCRYPTION_KEY_FILE:-/srv/ai/env/backup-passphrase.key}"
SA_FILE="${GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE:-/srv/ai/env/gdrive-sa.json}"
UPLOADER="/srv/ai/scripts/upload-backup-drive.mjs"

mkdir -p "${DEST}"
chmod 700 "${DEST}"

BACKED_UP=0
backup_db() {
  local src="$1"
  local out_name="$2"
  if [ -f "${src}" ]; then
    sqlite3 "${src}" ".backup '${DEST}/${out_name}'"
    chmod 600 "${DEST}/${out_name}"
    local check
    check=$(sqlite3 "${DEST}/${out_name}" "PRAGMA quick_check;" 2>&1 || true)
    if [ "${check}" != "ok" ]; then
      echo "[ERROR] Backup integrity check failed for ${out_name}: ${check}" >&2
      exit 1
    fi
    BACKED_UP=$((BACKED_UP + 1))
  fi
}

if [ "${ROLE}" = "spark" ] || [ "${ROLE}" = "all" ]; then
  backup_db "/srv/ai/data/tachos-kb/tachos-kb.sqlite" "tachos-kb.sqlite"
fi

if [ "${ROLE}" = "flux" ] || [ "${ROLE}" = "all" ]; then
  backup_db "/srv/ai/data/codey-engine/tavern.db" "tavern.db"
  backup_db "/srv/ai/data/orchestrator/orchestrator.db" "orchestrator.db"
  backup_db "/srv/ai/data/orchestrator/health.db" "health.db"
  backup_db "/srv/ai/data/orchestrator/invest.db" "invest.db"
  cp -f /srv/ai/data/codey-engine/*.json "${DEST}/" 2>/dev/null || true
fi

chmod -R go-rwx "${DEST}"

if [ "${BACKED_UP}" -eq 0 ]; then
  echo "[WARN] No SQLite databases found under /srv/ai/data/; skipping archive." >&2
  rmdir "${DEST}" 2>/dev/null || true
  exit 0
fi

echo "[OK] Backup snapshot (${BACKED_UP} DBs verified) saved to ${DEST}"

# Optional AES-256-CBC PBKDF2 encryption + off-box upload to 05_Encrypted_VPS_Backups
if [ -s "${KEY_FILE}" ] && command -v openssl >/dev/null 2>&1; then
  ARCHIVE_ENC="/srv/ai/backups/${HOST_TAG}-${STAMP}.tar.gz.enc"
  tar -czf - -C "${DEST}" . \
    | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass "file:${KEY_FILE}" -out "${ARCHIVE_ENC}"
  chmod 600 "${ARCHIVE_ENC}"
  echo "[OK] Encrypted backup archive created: ${ARCHIVE_ENC}"

  if [ -f "${UPLOADER}" ] && { [ -n "${FLUX_DRIVE_BRIDGE_REFRESH_TOKEN:-}" ] || [ -s "${SA_FILE}" ]; }; then
    GOOGLE_DRIVE_SERVICE_ACCOUNT_FILE="${SA_FILE}" /usr/bin/node "${UPLOADER}" "${ARCHIVE_ENC}"
    echo "[OK] Encrypted archive uploaded to Google Drive 05_Encrypted_VPS_Backups"
  else
    echo "[INFO] Off-box Drive upload skipped (configure /srv/ai/env/flux-drive-bridge.env or ${SA_FILE} to enable automated Drive upload)."
  fi
else
  echo "[INFO] Local snapshot only (create ${KEY_FILE} with chmod 600 to enable encrypted Drive backups)."
fi

# 14-day retention for both snapshot dirs and encrypted archives
find /srv/ai/backups -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} +
find /srv/ai/backups -mindepth 1 -maxdepth 1 -type f -name '*.tar.gz.enc' -mtime +14 -delete
