# HóTikTok – telepítés valódi HTTPS címre (PWA)

A HóTikTok egy Node.js (Express) szerver, amely a React PWA klienst és az API-t együtt szolgálja ki,
SQLite adatbázissal (`node:sqlite`) és helyi fájlfeltöltésekkel. Telepítés után a kapott `https://…`
címről Androidon (Chrome/Edge) és iPhone-on (Safari) is telepíthető a kezdőképernyőre.

## Gyors ellenőrzés helyben

```bash
bun install          # vagy: npm install
npm run build        # kliens (PWA) build
NODE_ENV=production PORT=3000 npm run serve
# http://127.0.0.1:3000  és  http://127.0.0.1:3000/api/health
```

## 1) Render.com (ajánlott, állandó lemez)

1. Töltsd fel a projektet egy GitHub-tárolóba.
2. Render → **New → Blueprint**, válaszd a tárolót (a `render.yaml` automatikusan beáll mindent).
3. A telepítés végén kapsz egy `https://hotiktok-xxxx.onrender.com` címet.
4. A `starter` csomag kell az állandó lemezhez (az ingyenes csomagon a fájlrendszer újraindításkor törlődik).

## 2) Fly.io

```bash
fly launch --copy-config --no-deploy
fly volumes create hotiktok_data -s 3
fly deploy
```

A `fly.toml` már tartalmazza a HTTPS kényszerítést, az állandó kötetet és a health checket.

## 3) Saját szerver / VPS (Docker)

```bash
docker build -t hotiktok .
docker run -d --name hotiktok -p 80:3000 \
  -v /srv/hotiktok:/data \
  -e NODE_ENV=production \
  hotiktok
```

Tegyél elé HTTPS-t (Caddy vagy Nginx + Let's Encrypt). A PWA telepítéshez **kötelező a HTTPS**
(a `localhost` kivétel).

## Környezeti változók

| Változó | Jelentés |
| --- | --- |
| `PORT` | Figyelt port (alap: 3000) |
| `HOST` | Figyelt cím (alap: 0.0.0.0) |
| `DATA_DIR` | SQLite adatbázis és mentések könyvtára (állandó kötet!) |
| `UPLOADS_DIR` | Feltöltött videók/képek könyvtára (állandó kötet!) |
| `ADMIN_PASSCODE` | Opcionális admin belépő kód |
| `VAPID_*` | Web Push kulcsok (ha üres, a szerver generál és eltárol) |
| `BROWSERLESS_TOKEN` | Browserless API token (opcionalis, csak a `browserless:check` szkripthez) |

## Telepítés a telefonra

- **Android (Chrome/Edge):** menü → „Alkalmazás telepítése”, vagy az oldalsáv „Telepítés alkalmazásként” gombja.
- **iPhone/iPad (Safari):** Megosztás → „Hozzáadás a Főképernyőhöz”.
- Telepítés után teljes képernyőn, saját ikonnal indul, offline is megnyílik (gyorsítótárazott felület).

## Fontos

- A `data/` és `uploads/` mappák az éles üzem adatai – ezeket kösd állandó kötetre, különben
  újraindításkor elvesznek.
- Az adatbázis és a feltöltések a `DATA_DIR`/`UPLOADS_DIR` alá kerülnek, ha be van állítva.

## Browserless (felhos boengeszo ellenorzes)

A `scripts/browserless-check.mjs` egy Browserless felhos Chrome-ot nyit meg Puppeteerrel (CDP-n
keresztul), betolt egy nyilvanos oldalt, es kiirja a cimet. Igy ellenorizheto, hogy a token es a
halozat rendben van-e, illetve hogy az eles PWA valoban renderel a bongeszoben.

1. Regisztralj a https://browserless.io oldalon, majd masold ki az API tokent az
   [account dashboardrol](https://browserless.io/account/).
2. Tedd a `.env` fajlba (a `.env` git-ignoralt, tokent soha ne commitolj):

   ```
   BROWSERLESS_TOKEN="a-te-tokened"
   ```

3. Telepites es futtatas:

   ```bash
   npm install                            # vagy: bun install (a puppeteer-core csomaghoz kell)
   npm run browserless:check              # https://example.com - cim + H1
   npm run browserless:check https://<a-te-cimed>.onrender.com/   # a sajat PWA ellenorzese
   ```

- Alapertelmezett vegpont: `wss://production-ams.browserless.io` (Amszterdam). Londonhoz
  `production-lon`, US Westhez `production-sfo` a `scripts/browserless-check.mjs` elejen levo
  `BROWSERLESS_HOST` sorban.
- A token a kapcsolat URL-jeben utazik (`?token=...`), mert a WebSocket nem tud `Authorization`
  fejlecet kuldeni.
- Ha a token ures, a szkript 1-es kilepesi koddal all le, tehat CI-ben sem fut veletlenul.