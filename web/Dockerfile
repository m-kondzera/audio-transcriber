# Build context is web/ (see docker-compose.yml). Secrets never enter the
# image: .env* is dockerignored and all runtime config comes from compose env.

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# postinstall runs `prisma generate`, which needs the schema.
COPY prisma ./prisma
RUN npm ci

# `builder` is also the compose `web-migrate` target: it has the prisma CLI +
# schema, so `npx prisma migrate deploy` runs here at stack startup instead of
# inside the build (the build has no DB to reach).
FROM node:24-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && npx next build

FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/public ./public
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
# The built-in `node` user is uid 1000 — matching `user: "1000:1000"` on the
# api service and the storage-init chown, so both sides can write the volume.
USER node
ENV PORT=3000 HOSTNAME=0.0.0.0
EXPOSE 3000
CMD ["node", "server.js"]
