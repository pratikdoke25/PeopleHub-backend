# syntax=docker/dockerfile:1

ARG NODE_VERSION=22

# ---------- base ----------
FROM node:${NODE_VERSION}-alpine AS base
WORKDIR /app

# ---------- deps: all dependencies (dev + prod) ----------
FROM base AS deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

# ---------- development: hot reload via `nest start --watch` ----------
FROM deps AS development
ENV NODE_ENV=development
COPY . .
EXPOSE 5000
CMD ["npm", "run", "dev"]

# ---------- build: compile TypeScript to dist/ ----------
FROM deps AS build
COPY . .
RUN npm run build

# ---------- prod-deps: runtime dependencies only ----------
FROM base AS prod-deps
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev

# ---------- production (default target) ----------
FROM base AS production
ENV NODE_ENV=production
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
# Includes the compiled TypeORM migrations, applied with: node dist/database/migrate.js
# and the admin script: node dist/scripts/create-admin.js
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
USER node
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-5000}/api/health" > /dev/null || exit 1
CMD ["node", "dist/main.js"]
