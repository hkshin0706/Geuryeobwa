#!/usr/bin/env bash
# EC2(Ubuntu 24.04)에서 한 번 실행: Node.js, PM2, Nginx 설치 및 앱 실행
# 사용법: 프로젝트 폴더(~/geuryeobwa)에서  bash deploy/setup.sh
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
echo "==> 앱 경로: $APP_DIR"

echo "==> 패키지 업데이트"
sudo apt-get update -y

echo "==> Node.js 22 설치"
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
node -v

echo "==> Nginx, PM2 설치"
sudo apt-get install -y nginx
sudo npm install -g pm2

echo "==> 의존성 설치"
cd "$APP_DIR"
npm install --omit=dev

echo "==> 관리자 비밀번호 준비 (.env 사용, 없으면 새로 생성)"
if [ ! -f "$APP_DIR/.env" ] || ! grep -q '^ADMIN_PASSWORD=' "$APP_DIR/.env"; then
  echo "ADMIN_PASSWORD=$(openssl rand -hex 8)" >> "$APP_DIR/.env"
fi
chmod 600 "$APP_DIR/.env"
ADMIN_PASSWORD="$(grep '^ADMIN_PASSWORD=' "$APP_DIR/.env" | head -n1 | cut -d= -f2-)"

echo "==> PM2로 앱 실행 (재부팅 시 자동 시작)"
pm2 delete geuryeobwa >/dev/null 2>&1 || true
pm2 start server.js --name geuryeobwa --update-env
pm2 save
sudo env PATH="$PATH" pm2 startup systemd -u "$USER" --hp "$HOME" | tail -n 1 | bash || true

echo "==> Nginx 설정"
sudo cp "$APP_DIR/deploy/nginx.conf" /etc/nginx/sites-available/geuryeobwa
sudo ln -sf /etc/nginx/sites-available/geuryeobwa /etc/nginx/sites-enabled/geuryeobwa
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl restart nginx
sudo systemctl enable nginx

echo "==> 완료! 브라우저에서 http://<탄력적IP> 로 접속하세요"
echo "    관리자: http://<탄력적IP>/admin  (admin / $ADMIN_PASSWORD)"
curl -s http://localhost/health && echo
