#!/usr/bin/env bash
# One-time preparation of a fresh Ubuntu 22.04/24.04 Contabo VPS. Run as root:
#   curl -fsSL https://raw.githubusercontent.com/ErhaRafiq/noramedlink/main/deploy/server-setup.sh | bash -s -- "<ssh public key of the deploy user>"
# (or copy this file to the server and run:  bash server-setup.sh "ssh-ed25519 AAAA... github-deploy")
# It installs Docker, creates a "deploy" user for GitHub Actions, opens only ports 22, 80 and 443,
# and sets a nightly database backup. It does not touch /opt/nora/.env.
set -euo pipefail

PUBKEY="${1:?pass the SSH public key of the deploy user as the first argument}"

apt-get update
apt-get install -y ca-certificates curl ufw fail2ban unattended-upgrades

# Docker (official script) and the compose plugin.
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh

# The user GitHub Actions logs in as. It can run Docker, nothing else.
id deploy >/dev/null 2>&1 || useradd --create-home --shell /bin/bash deploy
usermod -aG docker deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
grep -qxF "$PUBKEY" /home/deploy/.ssh/authorized_keys 2>/dev/null || echo "$PUBKEY" >> /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys

install -d -m 750 -o deploy -g deploy /opt/nora /opt/nora/backups

# Firewall: SSH, HTTP (certificate checks), HTTPS. The database is never published.
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

# A little swap helps the 4 GB plans survive the image pull and the OCR model load.
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

systemctl enable --now fail2ban unattended-upgrades

# Nightly backup at 02:30 (the deploy workflow copies backup.sh to /opt/nora).
cat > /etc/cron.d/nora-backup <<'CRON'
30 2 * * * deploy /opt/nora/backup.sh >> /opt/nora/backups/backup.log 2>&1
CRON

echo "Done. Next: create /opt/nora/.env (deploy/env.production.example), then run the deploy workflow."
