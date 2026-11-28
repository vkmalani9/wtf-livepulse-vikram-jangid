# syntax=docker/dockerfile:1.7
# Build context is the repository root so the workspace contracts package resolves.

FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/config/package.json packages/config/
COPY packages/contracts/package.json packages/contracts/
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --workspace @livepulse/frontend --no-audit --no-fund
COPY packages/contracts/src ./packages/contracts/src
COPY frontend ./frontend
RUN npm run build --workspace @livepulse/frontend

FROM nginx:1.27-alpine AS runtime
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html
EXPOSE 80
