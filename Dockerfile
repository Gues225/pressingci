# Builds the React client, then bundles it with the Express server into a
# single image that serves both from one process (see "Deployment" in
# CLAUDE.md — production runs on one origin, no CORS/cross-origin cookies).

FROM node:22-alpine AS client-build
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

FROM node:22-alpine
# Alpine's base image ships without OpenSSL's shared libraries. Prisma's
# engine needs them to detect the libssl version at generate/runtime —
# without this it warns, falls back to a guessed version, and can fail
# to start entirely ("Please manually install OpenSSL...").
RUN apk add --no-cache openssl
WORKDIR /app/server
# Copy the Prisma schema before `npm ci` so its postinstall (`prisma generate`)
# has something to generate against.
COPY server/package.json server/package-lock.json ./
COPY server/prisma ./prisma
RUN npm ci
COPY server/ ./
RUN npm run build
COPY --from=client-build /app/client/dist /app/client/dist

ENV NODE_ENV=production
EXPOSE 4000

# Apply any pending migrations, then seed the admin account/demo articles if
# they're missing (seed.ts checks before creating, safe to run every start —
# this is what actually creates the first login on a brand-new volume), then start.
CMD ["sh", "-c", "npx prisma migrate deploy && npm run seed && node dist/index.js"]
