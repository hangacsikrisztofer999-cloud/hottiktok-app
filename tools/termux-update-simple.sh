#!/data/data/com.termux/files/usr/bin/bash
# HóTikTok – egy parancsos frissítés
# Használat: bash ~/hotiktok/tools/termux-update-simple.sh
# Alapértelmezett URL: http://10.68.6.251:3100/hotiktok-phone.tar.gz
# Ha más gépről töltöd, add meg az URL-t: bash ... http://MASIK_IP:3100/hotiktok-phone.tar.gz

URL="${1:-http://10.68.6.251:3100/hotiktok-phone.tar.gz}"
APP_DIR="$HOME/hotiktok"

echo "=== HóTikTok frissítés ==="

# 1. Szerver leállítás
pkill -f "npm start" 2>/dev/null || true
sleep 2

# 2. Letöltés
echo "Letöltés: $URL"
curl -L -o "$HOME/update.tar.gz" "$URL" || { echo "HIBA: letöltés sikertelen"; exit 1; }

# 3. Kicsomagolás (adatok megőrzése)
echo "Kicsomagolás..."
mkdir -p "$APP_DIR/.backup"
cp -r "$APP_DIR/data" "$APP_DIR/.backup/data" 2>/dev/null || true
rm -rf "$APP_DIR.old"
mv "$APP_DIR" "$APP_DIR.old" 2>/dev/null || true
mkdir -p "$APP_DIR"
tar xzf "$HOME/update.tar.gz" -C "$APP_DIR" --strip-components=1
# Adatok visszaállítása (ne írja felül a felhasználói adatokat)
cp -r "$APP_DIR.old/data" "$APP_DIR/data" 2>/dev/null || true
rm -f "$HOME/update.tar.gz"

# 4. Szerver indítás
echo "Szerver indítása..."
cd "$APP_DIR"
nohup env NODE_ENV=production PORT=3100 HOST=0.0.0.0 npm start > "$HOME/hotiktok.log" 2>&1 &
sleep 5

if curl -s http://127.0.0.1:3100/ >/dev/null 2>&1; then
  echo "=== FRISSÍTÉS SIKERES! ==="
  rm -rf "$APP_DIR.old" "$APP_DIR/.backup"
else
  echo "FIGYELEM: a szerver nem válaszol. Log: cat ~/hotiktok.log"
fi
