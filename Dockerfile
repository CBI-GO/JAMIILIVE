# The Jamii website for Google Cloud Run: builds the app, then serves it on $PORT with server.mjs.
# One setting, in Cloud Run > Variables: CONVEX_SITE_URL = https://<deployment>.convex.site. It can change without a new build.
FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack install && pnpm install --frozen-lockfile
COPY . .
RUN pnpm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY --from=build /app/dist ./dist
COPY server.mjs package.json ./
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
