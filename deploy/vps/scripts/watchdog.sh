#!/usr/bin/env bash
# Verifies loopback HTTP status endpoints and checks for failed AI systemd units.
set -euo pipefail

FAIL=0
if ! curl -fsS --max-time 8 http://127.0.0.1:3100/kb/api/v1/status >/dev/null; then
  echo "ALERT: tachos-kb loopback status check failed" >&2
  FAIL=1
fi
if ! curl -fsS --max-time 8 http://127.0.0.1:4180/engine/api/v1/status >/dev/null; then
  echo "ALERT: codey-engine loopback status check failed" >&2
  FAIL=1
fi

FAILED_UNITS=$(systemctl --failed --no-legend 'tachos-*' 'codey-*' 'ai-*' || true)
if [ -n "${FAILED_UNITS}" ]; then
  echo "ALERT: failed systemd units detected:" >&2
  echo "${FAILED_UNITS}" >&2
  FAIL=1
fi

exit "${FAIL}"
