#!/usr/bin/env bash
# Pulls latest main, runs unit tests, restarts systemd services, and verifies loopback health.
set -euo pipefail
TARGET="${1:-all}"

deploy_tachos() {
  git -C /srv/ai/repos/tachos pull --ff-only origin main
  (cd /srv/ai/repos/tachos/kb && npm test)
  sudo systemctl restart tachos-kb.service
  sleep 1
  curl -fsS --max-time 8 http://127.0.0.1:3100/kb/api/v1/status | jq -e '.ok == true or .status == "ok"' >/dev/null
  echo "[OK] tachos-kb deployed & healthy"
}

deploy_codey() {
  git -C /srv/ai/repos/codey.info pull --ff-only origin main
  (cd /srv/ai/repos/codey.info/engine && npm test)
  sudo systemctl restart codey-engine.service
  sleep 1
  curl -fsS --max-time 8 http://127.0.0.1:4180/engine/api/v1/status | jq -e '.status == "ok"' >/dev/null
  echo "[OK] codey-engine deployed & healthy"
}

case "${TARGET}" in
  tachos) deploy_tachos ;;
  codey)  deploy_codey ;;
  all)    deploy_tachos && deploy_codey ;;
  *)      echo "Usage: $0 [tachos|codey|all]" >&2; exit 1 ;;
esac
