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

# Unprivileged nginx runs as uid 101 and keeps its pid and temp files under /tmp, so the
# container can run with a read-only root filesystem and no capabilities. Docker allows
# unprivileged processes to bind port 80 inside the container.
FROM nginxinc/nginx-unprivileged:1.31-alpine AS runtime
# Pull Alpine security fixes published after the base image was built, then drop back to the
# unprivileged user the image is designed to run as.
USER root
RUN apk upgrade --no-cache
USER 101
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY frontend/nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html
EXPOSE 80
