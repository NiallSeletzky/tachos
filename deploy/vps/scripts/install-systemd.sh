#!/usr/bin/env bash
# Installs Caddyfile, /srv/ai/scripts/*, and all tachos + codey.info systemd units/timers.
# Run as root after /srv/ai/env/tachos-kb.env and /srv/ai/env/codey-engine.env exist.
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root: sudo bash install-systemd.sh" >&2
  exit 1
fi

TACHOS_VPS="/srv/ai/repos/tachos/deploy/vps"
CODEY_VPS="/srv/ai/repos/codey.info/deploy/vps"
ORCH_DEPLOY="/srv/ai/repos/orchestrator/deploy"

echo "==> Installing ops scripts to /srv/ai/scripts/"
install -m 750 -o aiops -g aiops "${TACHOS_VPS}/scripts/deploy.sh" /srv/ai/scripts/deploy.sh
install -m 750 -o aiops -g aiops "${TACHOS_VPS}/scripts/backup-sqlite.sh" /srv/ai/scripts/backup-sqlite.sh
install -m 750 -o aiops -g aiops "${TACHOS_VPS}/scripts/upload-backup-drive.mjs" /srv/ai/scripts/upload-backup-drive.mjs
install -m 750 -o aiops -g aiops "${TACHOS_VPS}/scripts/watchdog.sh" /srv/ai/scripts/watchdog.sh
install -m 750 -o aiops -g aiops "${TACHOS_VPS}/scripts/deploy-hostarmada.sh" /srv/ai/scripts/deploy-hostarmada.sh

echo "==> Installing systemd services & timers"
install -m 644 "${TACHOS_VPS}"/systemd/*.service /etc/systemd/system/
install -m 644 "${TACHOS_VPS}"/systemd/*.timer /etc/systemd/system/
if [ -d "${CODEY_VPS}/systemd" ]; then
  install -m 644 "${CODEY_VPS}"/systemd/*.service /etc/systemd/system/
  install -m 644 "${CODEY_VPS}"/systemd/*.timer /etc/systemd/system/
fi
if [ -d "${ORCH_DEPLOY}" ]; then
  install -m 644 "${ORCH_DEPLOY}"/*.service /etc/systemd/system/
  install -m 644 "${ORCH_DEPLOY}"/*.timer /etc/systemd/system/
fi

echo "==> Ensuring aiops has read-only journald access (systemd-journal group)"
if getent group systemd-journal >/dev/null 2>&1; then
  usermod -aG systemd-journal aiops || true
fi

if [ -f "${TACHOS_VPS}/sudoers/aiops-vps-ops" ]; then
  echo "==> Installing & validating scoped sudoers allowlist (/etc/sudoers.d/aiops-vps-ops)"
  TMP_SUDOERS="$(mktemp)"
  install -m 440 -o root -g root "${TACHOS_VPS}/sudoers/aiops-vps-ops" "${TMP_SUDOERS}"
  visudo -cf "${TMP_SUDOERS}"
  install -m 440 -o root -g root "${TMP_SUDOERS}" /etc/sudoers.d/aiops-vps-ops
  rm -f "${TMP_SUDOERS}"
fi

if [ "${1:-}" = "--install-caddyfile" ] || [ ! -f /etc/caddy/Caddyfile ]; then
  echo "==> Installing & validating Caddyfile"
  install -m 644 "${TACHOS_VPS}/Caddyfile" /etc/caddy/Caddyfile
  caddy validate --config /etc/caddy/Caddyfile
  if systemctl is-active --quiet caddy; then
    systemctl reload caddy
  fi
else
  echo "==> Preserving existing /etc/caddy/Caddyfile (pass --install-caddyfile to overwrite)"
fi

systemctl daemon-reload
echo ""
echo "Installed cleanly. When DNS + HostArmada Imunify360 whitelist + .env files are ready, enable with:"
echo "  sudo systemctl enable --now caddy tachos-kb.service codey-engine.service ai-ops.service"
echo "  sudo systemctl enable --now tachos-specialists-answer.timer tachos-specialists-dev.timer tachos-news-wire.timer tachos-cross-reply.timer tachos-weekly-digest.timer tachos-curator.timer tachos-linkedin.timer codey-phpbb-fleet.timer codey-visitors.timer codey-tavern-tick.timer ai-sqlite-backup.timer ai-watchdog.timer"
