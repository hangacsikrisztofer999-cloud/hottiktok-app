#!/data/data/com.termux/files/usr/bin/bash
# HóTikTok Termux frissítő szkript
# Használat: bash ~/hotiktok/termux-update.sh <letöltési_url>
# Példa: bash ~/hotiktok/termux-update.sh https://example.trycloudflare.com/hotiktok-phone.tar.gz

set -e

URL="${1:-}"
if [ -z "$URL" ]; then
  echo "Használat: bash termux-update.sh <letöltési_url>"
  echo "Példa: bash termux-update.sh https://example.trycloudflare.com/hotiktok-phone.tar.gz"
  exit 1
fi

APP_DIR="$HOME/hotiktok"
TMP_FILE="$HOME/hotiktok-update.tar.gz"

echo "=== HóTikTok frissítés indítása ==="
echo "URL: $URL"

# 1. Régi szerver leállítása
echo "[1/4] Régi szerver leállítása..."
pkill -f "tsx server.ts" 2>/dev/null || true
pkill -f "npm start" 2>/dev/null || true
sleep 2

# Port ellenőrzés
if lsof -i :3100 >/dev/null 2>&1; then
  echo "FIGYELEM: A port 3100 még foglalt, várakozás..."
  sleep 3
fi

# 2. Új csomag letöltése
echo "[2/4] Új csomag letöltése..."
curl -L -o "$TMP_FILE" "$URL"
if [ ! -f "$TMP_FILE" ]; then
  echo "HIBA: A letöltés nem sikerült!"
  exit 1
fi
echo "Letöltve: $(du -h "$TMP_FILE" | cut -f1)"

# 3. Kicsomagolás
echo "[3/4] Kicsomagolás..."
cd "$HOME"
rm -rf "$APP_DIR.old"
mv "$APP_DIR" "$APP_DIR.old" 2>/dev/null || true
mkdir -p "$APP_DIR"
tar xzf "$TMP_FILE" -C "$APP_DIR" --strip-components=1 2>/dev/null || tar xzf "$TMP_FILE" -C "$APP_DIR"
rm -f "$TMP_FILE"

# 4. Szerver indítása
echo "[4/4] Szerver indítása..."
cd "$APP_DIR"
nohup env NODE_ENV=production PORT=3100 HOST=0.0.0.0 npm start > "$HOME/hotiktok.log" 2>&1 &
echo "Szerver PID: $!"
sleep 5

# Ellenőrzés
if curl -s http://127.0.0.1:3100/ >/dev/null 2>&1; then
  echo "=== FRISSÍTÉS SIKERES! Az app fut a 3100-as porton. ==="
  rm -rf "$APP_DIR.old"
else
  echo "FIGYELEM: A szerver még nem válaszol. Ellenőrizd a logot: cat ~/hotiktok.log"
fi