# ==============================================================================
# BizzLab Tenant — Production Multi-Stage Dockerfile (Same-Origin Fullstack)
# Stage 1: Build React + Vite static bundle
# Stage 2: Build TypeScript Express API + prune production dependencies
# Stage 3: Minimal non-root runtime serving API + Web on same origin
# ==============================================================================

FROM node:22-alpine AS web-builder
WORKDIR /build

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html tsconfig.json tsconfig.app.json tsconfig.node.json vite.config.ts ./
COPY public ./public
COPY src ./src

RUN npm run build

# ------------------------------------------------------------------------------
FROM node:22-alpine AS server-builder
WORKDIR /build/server

# Toolchain untuk kompilasi native addon jika prebuild argon2 tidak tersedia
RUN apk add --no-cache python3 make g++

COPY server/package.json server/package-lock.json ./
RUN npm ci

COPY server/tsconfig.json server/tsconfig.build.json ./
COPY server/src ./src
COPY server/scripts ./scripts

RUN npm run build && npm prune --omit=dev

# ------------------------------------------------------------------------------
FROM node:22-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PORT=4001 \
    SERVE_WEB=true \
    WEB_DIST_DIR=/app/dist \
    PRIVATE_STORAGE_DIR=/app/storage/private

# Buat direktori storage privat dengan izin ketat milik user non-root `node`
RUN mkdir -p /app/storage/private /app/server \
    && chown -R node:node /app

COPY --from=web-builder --chown=node:node /build/dist /app/dist
COPY --from=server-builder --chown=node:node /build/server/package.json /app/server/package.json
COPY --from=server-builder --chown=node:node /build/server/node_modules /app/server/node_modules
COPY --from=server-builder --chown=node:node /build/server/dist /app/server/dist
COPY --from=server-builder --chown=node:node /build/server/scripts/create-indexes.js /app/server/scripts/create-indexes.js
COPY --chown=node:node deploy/docker-entrypoint.sh /app/docker-entrypoint.sh

RUN sed -i 's/\r$//' /app/docker-entrypoint.sh && chmod +x /app/docker-entrypoint.sh

USER node
WORKDIR /app/server

EXPOSE 4001

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4001) + '/health/ready').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

ENTRYPOINT ["/app/docker-entrypoint.sh"]
