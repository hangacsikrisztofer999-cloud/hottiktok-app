# HóTikTok – éles konténer (Node.js + SQLite + PWA)
FROM node:22-bookworm-slim AS build

WORKDIR /app
ENV NODE_ENV=development

# Függőségek telepítése a lockfile alapján
COPY package.json bun.lock ./
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ ca-certificates && rm -rf /var/lib/apt/lists/*
RUN npm install --legacy-peer-deps --no-audit --no-fund

# Forráskód és kliens build (cache-bust: 2026-12-06-v4)
COPY . .
# A kliens bundle-t éles (production) módban kell fordítani, különben a React
# fejlesztői build-je kerül a csomagba, ami jóval nagyobb és lassabb.
RUN NODE_ENV=production npm run build
RUN npx esbuild server.ts --bundle --platform=node --target=node22 --format=cjs --outfile=dist-server/server.cjs --external:libsql --external:@vitejs/devtools/config --external:vite --external:rolldown --external:lightningcss --external:pg --external:deasync

# Éles futtatás
FROM node:22-bookworm-slim AS runtime

WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    DATA_DIR=/data \
    UPLOADS_DIR=/data/uploads

COPY --from=build /app/package.json /app/bun.lock ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/public ./public
COPY --from=build /app/dist-server ./dist-server

# CA tanúsítványok a Turso TLS kapcsolathoz + állandó kötet az adatbázisnak és a feltöltéseknek
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /data/uploads && useradd -m hotiktok && chown -R hotiktok:hotiktok /app /data
USER hotiktok

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist-server/server.cjs"]
# rebuild
# trigger
