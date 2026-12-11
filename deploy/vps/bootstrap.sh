#!/usr/bin/env bash
# Turnkey Option A bootstrap for the dedicated AI VPS (82.38.198.37).
# Run once as root on a fresh Ubuntu 24.04 / Debian 12 VPS.
# IMPORTANT: Preserves provider /32 on-link IPv4 networking (never touches netplan/interfaces).
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root: sudo bash bootstrap.sh" >&2
  exit 1
fi

SSH_PUBKEY="${AIOPS_SSH_PUBKEY:-}"
if [ -z "${SSH_PUBKEY}" ]; then
  echo "WARNING: AIOPS_SSH_PUBKEY is not set; add your SSH public key to /home/aiops/.ssh/authorized_keys before disabling password auth."
fi

echo "==> 1/7 Inspecting host & active route"
uname -a
free -h
df -h /
ip route

echo "==> 2/7 Installing OS updates & base tools"
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get upgrade -y
apt-get install -y curl git jq sqlite3 ufw fail2ban unattended-upgrades ca-certificates gnupg

echo "==> 3/7 Creating non-root service user 'aiops'"
id -u aiops >/dev/null 2>&1 || adduser --disabled-password --gecos "AI Operations" aiops
usermod -aG sudo aiops
install -d -m 700 -o aiops -g aiops /home/aiops/.ssh
if [ -n "${SSH_PUBKEY}" ]; then
  printf '%s\n' "${SSH_PUBKEY}" > /home/aiops/.ssh/authorized_keys
  chown aiops:aiops /home/aiops/.ssh/authorized_keys
  chmod 600 /home/aiops/.ssh/authorized_keys
fi

echo "==> 4/7 Ensuring 2 GB swapfile"
if ! swapon --show | grep -q '/swapfile'; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "==> 5/7 Configuring UFW firewall (22, 80, 443) & Fail2ban"
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
systemctl enable --now fail2ban

echo "==> 6/7 Installing Node.js 22 LTS & Caddy"
if ! command -v node >/dev/null 2>&1 || [ "$(node -p 'Number(process.versions.node.split(".")[0])')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
node -v

if ! command -v caddy >/dev/null 2>&1; then
  apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update
  apt-get install -y caddy
fi

echo "==> 7/7 Creating /srv/ai layout & cloning repos"
install -d -o aiops -g aiops /srv/ai/repos /srv/ai/data/tachos-kb /srv/ai/data/codey-engine /srv/ai/env /srv/ai/scripts /srv/ai/backups
chmod 700 /srv/ai/env

if [ ! -d /srv/ai/repos/tachos/.git ]; then
  sudo -u aiops git clone https://github.com/NiallSeletzky/tachos.git /srv/ai/repos/tachos
fi
if [ ! -d /srv/ai/repos/codey.info/.git ]; then
  sudo -u aiops git clone https://github.com/NiallSeletzky/codey.info.git /srv/ai/repos/codey.info
fi

echo ""
echo "Bootstrap complete. Next steps:"
echo "  1. Verify SSH key login as 'aiops' in a second terminal, then harden sshd."
echo "  2. Create /srv/ai/env/tachos-kb.env and /srv/ai/env/codey-engine.env (chmod 600, owner aiops)."
echo "  3. Run: sudo bash /srv/ai/repos/tachos/deploy/vps/scripts/install-systemd.sh"
