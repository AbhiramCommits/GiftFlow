# syntax=docker/dockerfile:1

# ---- build stage: install everything and compile agent + api ----
FROM node:20-slim AS builder
WORKDIR /app

# Copy only manifests first so the dependency layer is cached.
COPY package.json package-lock.json ./
COPY packages/agent/package.json packages/agent/package.json
COPY packages/api/package.json packages/api/package.json
COPY packages/web/package.json packages/web/package.json
RUN npm ci

COPY tsconfig.base.json ./
COPY packages/agent packages/agent
COPY packages/api packages/api
RUN npm run build --workspace @giftflow/agent && npm run build --workspace @giftflow/api

# The container only runs the API; drop the web workspace and its deps.
RUN rm -rf packages/web

# Drop dev-only dependencies from node_modules before shipping it.
RUN npm prune --omit=dev

# ---- runtime stage: slim, non-root ----
FROM node:20-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/packages/agent/package.json ./packages/agent/package.json
COPY --from=builder /app/packages/agent/dist ./packages/agent/dist
COPY --from=builder /app/packages/api/package.json ./packages/api/package.json
COPY --from=builder /app/packages/api/dist ./packages/api/dist

ENV PORT=8080
EXPOSE 8080

USER node

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "packages/api/dist/server.js"]
