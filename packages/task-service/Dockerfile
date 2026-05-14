FROM node:22-alpine AS base
WORKDIR /app

# Install dependencies
COPY package.json package-lock.json ./
COPY packages/task-service/package.json ./packages/task-service/
COPY packages/shared/package.json ./packages/shared/
RUN npm ci --workspace=packages/task-service --workspace=packages/shared --include-workspace-root

# Generate Prisma client
COPY prisma ./prisma
RUN npx prisma generate

# Build shared first, then task-service
COPY packages/shared ./packages/shared
COPY tsconfig.base.json ./
RUN npm run build -w packages/shared

COPY packages/task-service ./packages/task-service
RUN npm run build -w packages/task-service

# Runtime image
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

RUN mkdir -p /app/data

COPY --from=base /app/node_modules ./node_modules
COPY --from=base /app/packages/shared/dist ./packages/shared/dist
COPY --from=base /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=base /app/packages/task-service/dist ./packages/task-service/dist
COPY --from=base /app/packages/task-service/package.json ./packages/task-service/package.json
COPY --from=base /app/package.json ./
COPY prisma ./prisma

CMD ["sh", "-c", "npx prisma db push --skip-generate && node packages/task-service/dist/index.js"]
