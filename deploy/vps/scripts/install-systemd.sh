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

echo "==> Installing ops scripts to /srv/ai/scripts/"
install -m 750 -o aiops -g aiops "${TACHOS_VPS}/scripts/deploy.sh" /srv/ai/scripts/deploy.sh
install -m 750 -o aiops -g aiops "${TACHOS_VPS}/scripts/backup-sqlite.sh" /srv/ai/scripts/backup-sqlite.sh
install -m 750 -o aiops -g aiops "${TACHOS_VPS}/scripts/watchdog.sh" /srv/ai/scripts/watchdog.sh
install -m 750 -o aiops -g aiops "${TACHOS_VPS}/scripts/deploy-hostarmada.sh" /srv/ai/scripts/deploy-hostarmada.sh

echo "==> Installing systemd services & timers"
install -m 644 "${TACHOS_VPS}"/systemd/*.service /etc/systemd/system/
install -m 644 "${TACHOS_VPS}"/systemd/*.timer /etc/systemd/system/
if [ -d "${CODEY_VPS}/systemd" ]; then
  install -m 644 "${CODEY_VPS}"/systemd/*.service /etc/systemd/system/
  install -m 644 "${CODEY_VPS}"/systemd/*.timer /etc/systemd/system/
fi

echo "==> Installing & validating Caddyfile"
install -m 644 "${TACHOS_VPS}/Caddyfile" /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile

systemctl daemon-reload
echo ""
echo "Installed cleanly. When DNS + HostArmada Imunify360 whitelist + .env files are ready, enable with:"
echo "  sudo systemctl enable --now caddy tachos-kb.service codey-engine.service"
echo "  sudo systemctl enable --now tachos-specialists-answer.timer tachos-specialists-dev.timer tachos-news-wire.timer tachos-cross-reply.timer tachos-weekly-digest.timer tachos-curator.timer tachos-linkedin.timer codey-phpbb-fleet.timer codey-visitors.timer codey-tavern-tick.timer ai-sqlite-backup.timer ai-watchdog.timer"
