# syntax=docker/dockerfile:1.7
# Build context is the repository root so the workspace contracts package resolves.

FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/config/package.json packages/config/
COPY packages/contracts/package.json packages/contracts/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --omit=dev --workspace @livepulse/backend --no-audit --no-fund \
 && mkdir -p backend/node_modules packages/contracts/node_modules

FROM node:20-alpine AS runtime
ENV NODE_ENV=production
# Pull Alpine security fixes published after the base image was built; npm is not needed at
# runtime, so it is removed along with its bundled dependency tree.
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=deps --chown=node:node /app/packages/contracts/node_modules ./packages/contracts/node_modules
COPY --from=deps --chown=node:node /app/backend/node_modules ./backend/node_modules
COPY --chown=node:node packages/contracts/package.json ./packages/contracts/package.json
COPY --chown=node:node packages/contracts/src ./packages/contracts/src
COPY --chown=node:node backend/package.json ./backend/package.json
COPY --chown=node:node backend/src ./backend/src
USER node
WORKDIR /app/backend
EXPOSE 3001
CMD ["node", "src/app.js"]
