FROM node:24-bookworm-slim AS ui
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --ignore-scripts --no-fund --no-audit
COPY frontend/index.html frontend/vite.config.js ./
COPY frontend/src/ ./src/
RUN npm run build

FROM node:24-bookworm-slim AS app
WORKDIR /app/backend
ENV NODE_ENV=production
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-fund --no-audit && npm cache clean --force
COPY backend/ai.js backend/app.js backend/config.js backend/media.js backend/photos.js backend/previews.js backend/server.js backend/session.js ./
COPY --from=ui /build/dist /app/frontend/dist
USER node
EXPOSE 3001
CMD ["node", "server.js"]
