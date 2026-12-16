# --- web: build the React app -------------------------------------------
FROM node:22-slim AS web
WORKDIR /web
COPY web/package*.json ./
RUN npm ci
COPY web ./
RUN npm run build

# --- server: compile the API ----------------------------------------------
FROM node:22-slim AS server
WORKDIR /server
COPY server/package*.json ./
RUN npm ci
COPY server/tsconfig.json ./
COPY server/src ./src
RUN npm run build && npm prune --omit=dev

# --- runtime: one small image serving both --------------------------------
FROM node:22-slim
ENV NODE_ENV=production WEB_DIST=/app/web
WORKDIR /app
COPY --from=server /server/node_modules ./node_modules
COPY --from=server /server/dist ./dist
COPY server/package.json ./
COPY server/migrations ./migrations
COPY --from=web /web/dist ./web
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
