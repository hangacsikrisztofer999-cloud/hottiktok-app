# HóTikTok – éles konténer (Node.js + SQLite + PWA)
FROM node:22-bookworm-slim AS build

WORKDIR /app
ENV NODE_ENV=development

# Függőségek telepítése a lockfile alapján
COPY package.json bun.lock ./
RUN npm install --legacy-peer-deps --no-audit --no-fund

# Forráskód és kliens build (cache-bust: 2026-12-06-v4)
COPY . .
RUN npm run build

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
COPY --from=build /app/server.ts ./server.ts
# cache-bust-server-ts-v2
COPY --from=build /app/server ./server
COPY --from=build /app/tsconfig.json ./tsconfig.json

# CA tanúsítványok a Turso TLS kapcsolathoz + állandó kötet az adatbázisnak és a feltöltéseknek
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
RUN mkdir -p /data/uploads && useradd -m hotiktok && chown -R hotiktok:hotiktok /app /data
USER hotiktok

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["npx", "tsx", "server.ts"]
# rebuild
# trigger
