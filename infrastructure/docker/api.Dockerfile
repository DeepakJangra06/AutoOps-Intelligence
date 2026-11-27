# syntax=docker/dockerfile:1

# -----------------------------------------------------------------------------
# Stage 1: Install Dependencies
# -----------------------------------------------------------------------------
FROM node:20-alpine AS deps

WORKDIR /app

COPY package.json package-lock.json* ./
COPY apps/api/package.json apps/api/
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/config/package.json packages/config/

RUN npm install --workspace=@autoops/api --include-workspace-root=true

# -----------------------------------------------------------------------------
# Stage 2: Build Application & Generate Prisma Client
# -----------------------------------------------------------------------------
FROM node:20-alpine AS builder

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules
COPY package.json package-lock.json* ./
COPY packages/shared-types ./packages/shared-types
COPY packages/config ./packages/config
COPY apps/api ./apps/api

# Generate Prisma client and compile TypeScript
RUN npx prisma generate --schema=apps/api/prisma/schema.prisma
RUN npm run build -w @autoops/api

# -----------------------------------------------------------------------------
# Stage 3: Production Runner (Non-Root)
# -----------------------------------------------------------------------------
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000

# Install dumb-init or keep lightweight
RUN apk add --no-cache dumb-init
RUN mkdir -p /app/evaluation/results && chown -R node:node /app/evaluation

# Copy built code and dependencies with node user ownership
COPY --chown=node:node --from=builder /app/node_modules ./node_modules
COPY --chown=node:node --from=builder /app/apps/api/node_modules ./apps/api/node_modules
COPY --chown=node:node --from=builder /app/package.json ./package.json
COPY --chown=node:node --from=builder /app/packages/shared-types ./packages/shared-types
COPY --chown=node:node --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --chown=node:node --from=builder /app/apps/api/dist ./apps/api/dist
COPY --chown=node:node --from=builder /app/apps/api/prisma ./apps/api/prisma

USER node

EXPOSE 4000

# Health check against /health endpoint
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:4000/health').then(r => { if (!r.ok) process.exit(1); }).catch(() => process.exit(1));"

ENTRYPOINT ["/usr/bin/dumb-init", "--"]
CMD ["node", "apps/api/dist/index.js"]
