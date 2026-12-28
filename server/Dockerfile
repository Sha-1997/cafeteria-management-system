# Cafeteria Management API — Node.js + Express + TypeScript + Prisma
FROM public.ecr.aws/docker/library/node:20-slim AS build
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
RUN npm ci
COPY prisma ./prisma
COPY tsconfig.json ./
COPY src ./src
# Retry: Prisma engine download can hit flaky DNS on some networks.
RUN for i in 1 2 3 4 5 6 7 8 9 10; do npx prisma generate && break || sleep 5; done && npx tsc

FROM public.ecr.aws/docker/library/node:20-slim
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY prisma ./prisma
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=build /app/dist ./dist
EXPOSE 5000
# Apply schema to the database, then start the API.
# Wait for the database (first boot can be slow), then apply schema and start.
CMD ["sh", "-c", "for i in $(seq 1 60); do npx prisma db push --skip-generate && break || sleep 5; done && node dist/db/ensureSettings.js && node dist/index.js"]
