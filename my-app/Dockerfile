# ── deps: exact install from the lockfile ─────────────────────────────────────
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ── build: production build, then drop dev dependencies ───────────────────────
FROM node:20-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

# ── runtime: `next start` only ────────────────────────────────────────────────
# Service URLs are NOT baked in: the /api/proxy route reads INTERNAL_BACKEND_URL,
# INTERNAL_VISUALIZE_URL, INTERNAL_STOCK_ALCHEMIST_URL (and INTERNAL_SERVICE_TOKEN)
# from the container environment at request time.
FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/package.json /app/next.config.mjs /app/load-gotti-env.mjs ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/.next ./.next
USER node
EXPOSE 3000
CMD ["npm", "start"]
