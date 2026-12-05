#!/data/data/com.termux/files/usr/bin/bash
# HóTikTok – telefonos szerver telepítő (Termux)
# Használat: bash termux-setup.sh
set -e

echo "== 1/5 Csomagok frissítése =="
pkg update -y && pkg upgrade -y

echo "== 2/5 Node.js telepítése =="
pkg install -y nodejs

echo "Node verzió: $(node -v)  (legalább 22.5 kell)"
node -e "require('node:sqlite'); console.log('node:sqlite: OK')" || echo "FIGYELEM: a node:sqlite nem elérhető, frissítsd a Node-ot (pkg install nodejs)"

echo "== 3/5 Tárhely engedély =="
termux-setup-storage || true

echo "== 4/5 Projekt könyvtár =="
if [ ! -d "$HOME/hotiktok" ]; then
  echo "A projekt még nincs a telefonon."
  echo "Másold ide a hotiktok-phone.zip fájlt (pl. Download mappába), majd futtasd:"
  echo "  cd ~ && unzip /sdcard/Download/hotiktok-phone.zip -d hotiktok"
  exit 1
fi
cd "$HOME/hotiktok"

echo "== 5/5 Függőségek telepítése és build =="
npm install --no-audit --no-fund
npm run build

echo
echo "KÉSZ. Indítás:"
echo "  cd ~/hotiktok && PORT=3100 HOST=0.0.0.0 npm start"
echo
echo "Utána a telefonon: Chrome -> http://localhost:3100"
echo "A Termuxot tartsd életben: termux-wake-lock"
