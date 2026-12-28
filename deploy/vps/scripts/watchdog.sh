#!/usr/bin/env bash
# Self-healing role-aware VPS watchdog & self-test script for Spark (public edge) and Flux (private hub).
# Checks loopback + public HTTPS status for services assigned to this host, auto-restarts once,
# checks SQLite integrity across present databases, disk usage, and failed systemd units.
set -euo pipefail

SELF_TEST="${1:-}"
FAIL=0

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

check_and_heal() {
  local name="$1"
  local url="$2"
  local unit="$3"
  if curl -fsS --max-time 8 "${url}" >/dev/null 2>&1; then
    return 0
  fi
  echo "WARN: ${name} health check failed (${url}) — attempting self-heal restart of ${unit}" >&2
  sudo -n /usr/bin/systemctl restart "${unit}" 2>/dev/null || true
  sleep 2
  if curl -fsS --max-time 8 "${url}" >/dev/null 2>&1; then
    echo "RECOVERED: ${name} healthy after restarting ${unit}"
    return 0
  fi
  echo "ALERT: ${name} still unhealthy after restart (${url})" >&2
  FAIL=1
}

if [ "${ROLE}" = "spark" ] || [ "${ROLE}" = "all" ]; then
  check_and_heal "tachos-kb (loopback)" "http://127.0.0.1:3100/kb/api/v1/status" "tachos-kb.service"

  if ! curl -fsS --max-time 10 "https://ai.tachos.co.uk/kb/api/v1/status" >/dev/null 2>&1; then
    echo "ALERT: public HTTPS check failed for https://ai.tachos.co.uk/kb/api/v1/status" >&2
    FAIL=1
  fi
fi

if [ "${ROLE}" = "flux" ] || [ "${ROLE}" = "all" ]; then
  check_and_heal "orchestrator (loopback)" "http://127.0.0.1:3200/api/v1/ping" "orchestrator.service"
  if ! curl -fsS --max-time 10 "https://hub.tachos.co.uk/api/v1/ping" >/dev/null 2>&1; then
    echo "ALERT: public HTTPS check failed for https://hub.tachos.co.uk/api/v1/ping" >&2
    FAIL=1
  fi

  check_and_heal "codey-engine (loopback)" "http://127.0.0.1:4180/engine/api/v1/status" "codey-engine.service"
  if ! curl -fsS --max-time 10 "https://ai.codey.info/engine/api/v1/status" >/dev/null 2>&1; then
    echo "ALERT: public HTTPS check failed for https://ai.codey.info/engine/api/v1/status" >&2
    FAIL=1
  fi
fi

# SQLite quick integrity check across databases owned by this host role
DB_LIST=()
if [ "${ROLE}" = "spark" ] || [ "${ROLE}" = "all" ]; then
  DB_LIST+=(/srv/ai/data/tachos-kb/tachos-kb.sqlite)
fi
if [ "${ROLE}" = "flux" ] || [ "${ROLE}" = "all" ]; then
  DB_LIST+=(
    /srv/ai/data/codey-engine/tavern.db
    /srv/ai/data/orchestrator/orchestrator.db
    /srv/ai/data/orchestrator/health.db
    /srv/ai/data/orchestrator/invest.db
  )
fi

for db in "${DB_LIST[@]}"; do
  if [ -f "${db}" ]; then
    RES=$(sqlite3 "${db}" "PRAGMA quick_check;" 2>&1 || true)
    if [ "${RES}" != "ok" ]; then
      echo "ALERT: SQLite quick_check failed for ${db}: ${RES}" >&2
      FAIL=1
    fi
  fi
done

# Disk usage guardrail (>85% warns)
DISK_PCT=$(df -P / | awk 'NR==2 {gsub("%",""); print $5}')
if [ "${DISK_PCT:-0}" -ge 85 ]; then
  echo "ALERT: root disk usage is at ${DISK_PCT}%" >&2
  FAIL=1
fi

FAILED_UNITS=$(systemctl list-units --failed --no-legend --plain 'tachos-*' 'codey-*' 'orchestrator-*' 'ai-*' || true)
if [ -n "${FAILED_UNITS}" ]; then
  echo "ALERT: failed systemd units detected:" >&2
  echo "${FAILED_UNITS}" >&2
  FAIL=1
fi

if [ "${SELF_TEST}" = "--self-test" ]; then
  echo "=== Self-Test Summary (role=${ROLE}) ==="
  echo "Disk usage: ${DISK_PCT}%"
  systemctl list-timers --all 'tachos-*' 'codey-*' 'orchestrator-*' 'ai-*' --no-pager || true
fi

exit "${FAIL}"
