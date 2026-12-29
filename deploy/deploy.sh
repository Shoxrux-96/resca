#!/usr/bin/env bash
# Serverda, loyiha papkasidan ishga tushiriladi: bash deploy/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."

[ -s backend/.env ] || { echo "backend/.env yo'q: backend/.env.example dan nusxa olib to'ldiring"; exit 1; }
grep -Eq '^JWT_SECRET=[^$[:space:]]{32,}' backend/.env || { echo "backend/.env da JWT_SECRET yo'q yoki qisqa: openssl rand -hex 32"; exit 1; }

echo ">>> Konteynerlar qurilmoqda..."
sudo docker compose -f docker-compose.prod.yml up -d --build

if ! sudo test -d /etc/letsencrypt/live/resca.uz; then
  echo ">>> SSL sertifikat olinmoqda..."
  sudo apt-get update && sudo apt-get install -y nginx certbot python3-certbot-nginx
  sudo certbot certonly --nginx -d resca.uz -d www.resca.uz --non-interactive --agree-tos -m admin@resca.uz
fi

echo ">>> Nginx sozlanmoqda..."
sudo cp deploy/nginx-resca.uz.conf /etc/nginx/sites-available/resca.uz
sudo ln -sf /etc/nginx/sites-available/resca.uz /etc/nginx/sites-enabled/resca.uz
sudo nginx -t
sudo systemctl reload nginx

echo ">>> Tekshirilmoqda..."
for _ in $(seq 30); do
  curl -fs -o /dev/null http://127.0.0.1:8001/openapi.json && break
  sleep 2
done
curl -s -o /dev/null -w "Sayt: %{http_code}\n" https://resca.uz/
curl -s -o /dev/null -w "API: %{http_code}\n" https://resca.uz/api/public/images/0/x   # 404 = ishlayapti
