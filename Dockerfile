# syntax=docker/dockerfile:1

# An exact release: 22.23.4 and later fix CVE-2026-111497.
FROM node:22.24.0-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# ---- deps: exactly what package-lock.json pins ----------------------------
FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma/schema.prisma ./prisma/
RUN npm ci

# ---- builder ----------------------------------------------------------------
FROM deps AS builder
COPY . .
RUN npm run build

# ---- media: ffmpeg and a fixed, unprivileged user ---------------------------
# Both images below write to the same media volume, so they share a user id.
FROM base AS media
RUN apk add --no-cache ffmpeg \
  && addgroup -S -g 1001 nodejs \
  && adduser -S -u 1001 -G nodejs nextjs \
  && mkdir -p /data/media \
  && chown -R nextjs:nodejs /data
ENV MEDIA_ROOT=/data/media

# ---- migrate: one-shot database setup (docker-compose `migrate`) ------------
FROM media AS migrate
COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json ./
COPY prisma ./prisma
COPY scripts ./scripts
COPY assets ./assets
COPY src ./src
RUN npx prisma generate
USER nextjs
CMD ["npx", "tsx", "scripts/setup-db.ts"]

# ---- runner: the production image -------------------------------------------
FROM media AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# The standalone build holds only the dependencies the server uses.
COPY --from=builder --chown=nextjs /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
COPY --from=builder /app/scripts/http-timeouts.cjs ./scripts/http-timeouts.cjs

USER nextjs
EXPOSE 3000
VOLUME /data/media

HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=5 \
  CMD wget -qO /dev/null http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "--require", "./scripts/http-timeouts.cjs", "server.js"]
