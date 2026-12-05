#!/data/data/com.termux/files/usr/bin/bash
# HóTikTok – automatikus indítás telefon bekapcsolásakor
# Termux:Boot app szükséges: https://f-droid.org/packages/com.termux.boot/
termux-wake-lock
sleep 5
cd "$HOME/hotiktok" || exit 1

# Automatikus újraindítás, ha a szerver leáll
while true; do
  if ! pgrep -f "npm start" >/dev/null 2>&1; then
    nohup env NODE_ENV=production PORT=3100 HOST=0.0.0.0 npm start >> "$HOME/hotiktok.log" 2>&1 &
  fi
  sleep 30
done
