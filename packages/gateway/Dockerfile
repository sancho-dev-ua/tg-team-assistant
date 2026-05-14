FROM node:22-alpine AS base
WORKDIR /app

# Install dependencies
COPY package.json package-lock.json ./
COPY packages/gateway/package.json ./packages/gateway/
COPY packages/shared/package.json ./packages/shared/
RUN npm ci --workspace=packages/gateway --workspace=packages/shared --include-workspace-root

# Build shared first, then gateway
COPY packages/shared ./packages/shared
COPY tsconfig.base.json ./
RUN npm run build -w packages/shared

COPY packages/gateway ./packages/gateway
RUN npm run build -w packages/gateway

# Runtime image
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY --from=base /app/node_modules ./node_modules
COPY --from=base /app/packages/shared/dist ./packages/shared/dist
COPY --from=base /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=base /app/packages/gateway/dist ./packages/gateway/dist
COPY --from=base /app/packages/gateway/package.json ./packages/gateway/package.json
COPY --from=base /app/package.json ./

CMD ["node", "packages/gateway/dist/index.js"]
