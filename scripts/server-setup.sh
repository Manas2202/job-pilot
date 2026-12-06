#!/usr/bin/env bash
# One-time setup for a fresh Ubuntu 24.04 server. Run from the repo folder:  bash scripts/server-setup.sh
# Installs Docker, adds 2 GB swap, a basic firewall, and fixes data/ ownership.
set -euo pipefail

if ! command -v docker >/dev/null; then
  echo "==> Installing Docker"
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER" || true
fi

if ! swapon --show | grep -q /swapfile; then
  echo "==> Adding 2 GB swap (Chromium needs headroom on a 2 GB server)"
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

if [ -f /etc/iptables/rules.v4 ]; then
  # Oracle Cloud Ubuntu images: iptables blocks everything except SSH, even after the
  # VCN security list allows it. Open 80/443 here too, and don't enable ufw on top.
  if ! sudo iptables -C INPUT -p tcp -m multiport --dports 80,443 -j ACCEPT 2>/dev/null; then
    echo "==> Opening ports 80/443 in iptables (Oracle Cloud image)"
    sudo iptables -I INPUT 6 -p tcp -m multiport --dports 80,443 -j ACCEPT
    sudo netfilter-persistent save
  fi
elif command -v ufw >/dev/null; then
  echo "==> Firewall: allow SSH, HTTP, HTTPS only"
  sudo ufw allow OpenSSH >/dev/null
  sudo ufw allow 80/tcp >/dev/null
  sudo ufw allow 443/tcp >/dev/null
  sudo ufw --force enable >/dev/null
fi

echo "==> data/ must be writable by the container user (uid 1000)"
mkdir -p data/output
sudo chown -R 1000:1000 data

for f in .env data/fact-bank.json data/targets.json data/answers.json; do
  [ -f "$f" ] || echo "    MISSING: $f"
done
echo "==> Done. Next: bash scripts/deploy.sh"
