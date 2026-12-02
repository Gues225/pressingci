# Builds the React client, compiles the server, then ships a runtime image
# that serves both from one process (see "Deployment" in CLAUDE.md —
# production runs on one origin, no CORS/cross-origin cookies).

FROM node:22-alpine AS client-build
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# Full toolchain stage: typescript, prisma generate, tests are irrelevant here.
FROM node:22-alpine AS server-build
# Alpine's base image ships without OpenSSL's shared libraries. Prisma's
# engine needs them to detect the libssl version at generate/runtime.
RUN apk add --no-cache openssl
WORKDIR /app/server
# Copy the Prisma schema before `npm ci` so its postinstall (`prisma generate`)
# has something to generate against.
COPY server/package.json server/package-lock.json ./
COPY server/prisma ./prisma
RUN npm ci
COPY server/ ./
RUN npm run build

FROM node:22-alpine AS runtime
RUN apk add --no-cache openssl su-exec
WORKDIR /app/server

# Production dependencies only: vitest, supertest, typescript and the type
# packages stay in the build stage. `prisma` and `tsx` are declared as
# runtime dependencies because the container migrates and seeds itself at
# startup.
COPY server/package.json server/package-lock.json ./
COPY server/prisma ./prisma
RUN npm ci --omit=dev

COPY --from=server-build /app/server/dist ./dist
# The seed imports PASSWORD_MIN_LENGTH from src/password.ts, so tsx needs that
# source file at runtime. It contains no secrets.
COPY server/src/password.ts ./src/password.ts
COPY --from=client-build /app/client/dist /app/client/dist

ENV NODE_ENV=production
EXPOSE 4000

# The process runs as the unprivileged `node` user. The single root step is
# `chown` on the mounted volume: Railway/Docker create named volumes owned by
# root, which would otherwise make SQLite fail to open /data/prod.db. su-exec
# drops privileges for everything that actually serves traffic.
RUN mkdir -p /data && chown -R node:node /app /data

# Apply pending migrations, then bootstrap the admin account if the operator
# supplied ADMIN_EMAIL/ADMIN_PASSWORD (seed.ts is idempotent and creates
# nothing in production without them), then start.
CMD ["sh", "-c", "chown -R node:node /data 2>/dev/null || true; exec su-exec node sh -c 'npx prisma migrate deploy && npm run seed && node dist/index.js'"]
