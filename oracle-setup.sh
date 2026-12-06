#!/usr/bin/env bash
# HóTikTok – Oracle Cloud Always Free VM beállító szkript
# Futtasd root-ként vagy sudo-val az Ubuntu 22.04/24.04 ARM VM-en
set -euo pipefail

APP_DIR="/opt/hotiktok"
APP_USER="hotiktok"
REPO_URL="https://github.com/hangacsikrisztofer999-cloud/hottiktok-app.git"
DOMAIN="${1:-}"  # Opcionális: domain név (pl. hotiktok.example.com)

echo "=== 1. Rendszer frissítés ==="
apt-get update -qq
apt-get upgrade -y -qq
apt-get install -y -qq curl git build-essential

echo "=== 2. Node.js 22 telepítése ==="
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get install -y -qq nodejs
node --version
npm --version

echo "=== 3. PM2 telepítése ==="
npm install -g pm2 --silent
pm2 --version

echo "=== 4. Nginx telepítése ==="
apt-get install -y -qq nginx
systemctl enable nginx

echo "=== 5. Certbot (Let's Encrypt) telepítése ==="
apt-get install -y -qq certbot python3-certbot-nginx

echo "=== 6. App felhasználó létrehozása ==="
if ! id "$APP_USER" &>/dev/null; then
  useradd -m -s /bin/bash "$APP_USER"
fi

echo "=== 7. App könyvtár és clone ==="
mkdir -p "$APP_DIR"
chown "$APP_USER:$APP_USER" "$APP_DIR"
sudo -u "$APP_USER" git clone "$REPO_URL" "$APP_DIR" 2>/dev/null || (cd "$APP_DIR" && sudo -u "$APP_USER" git pull)

echo "=== 8. Függőségek telepítése és build ==="
cd "$APP_DIR"
sudo -u "$APP_USER" npm install --legacy-peer-deps --no-audit --no-fund
sudo -u "$APP_USER" npm run build

echo "=== 9. Adatkönyvtár létrehozása ==="
mkdir -p /data/uploads
chown -R "$APP_USER:$APP_USER" /data

echo "=== 10. .env fájl létrehozása ==="
cat > "$APP_DIR/.env" <<'ENVEOF'
NODE_ENV=production
PORT=3000
HOST=0.0.0.0
DATA_DIR=/data
UPLOADS_DIR=/data/uploads
ENVEOF
chown "$APP_USER:$APP_USER" "$APP_DIR/.env"

echo "=== 11. PM2 indítás ==="
sudo -u "$APP_USER" pm2 start "npx tsx server.ts" --name hotiktok --cwd "$APP_DIR" --env production
sudo -u "$APP_USER" pm2 save
env PATH=$PATH:/usr/bin pm2 startup systemd -u "$APP_USER" --hp /home/$APP_USER 2>/dev/null || true

echo "=== 12. Nginx konfiguráció ==="
cat > /etc/nginx/sites-available/hotiktok <<NGINXEOF
server {
    listen 80;
    server_name ${DOMAIN:-_};

    client_max_body_size 100M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 86400;
    }
}
NGINXEOF
ln -sf /etc/nginx/sites-available/hotiktok /etc/nginx/sites-enabled/hotiktok
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

echo "=== 13. Firewall (iptables) ==="
iptables -I INPUT -p tcp --dport 80 -j ACCEPT 2>/dev/null || true
iptables -I INPUT -p tcp --dport 443 -j ACCEPT 2>/dev/null || true
iptables -I INPUT -p tcp --dport 22 -j ACCEPT 2>/dev/null || true
# Oracle Cloud iptables persistence
if command -v netfilter-persistent &>/dev/null; then
  netfilter-persistent save 2>/dev/null || true
fi

echo ""
echo "============================================"
echo "  HóTikTok telepítés kész!"
echo "============================================"
echo ""
echo "Az app fut: http://$(curl -s ifconfig.me 2>/dev/null || echo 'VM_IP'):80"
echo ""
if [ -n "$DOMAIN" ]; then
  echo "SSL tanúsítvány beszerzése: sudo certbot --nginx -d $DOMAIN"
else
  echo "SSL-hez állíts be egy domain nevet, majd futtasd:"
  echo "  sudo certbot --nginx -d yourdomain.com"
fi
echo ""
echo "PM2 állapot: sudo -u $APP_USER pm2 status"
echo "Naplók: sudo -u $APP_USER pm2 logs hotiktok"
echo "Újraindítás: sudo -u $APP_USER pm2 restart hotiktok"
echo "Frissítés: cd $APP_DIR && sudo -u $APP_USER git pull && sudo -u $APP_USER npm run build && sudo -u $APP_USER pm2 restart hotiktok"
ENVEOF
chmod +x "$0"