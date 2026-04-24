FROM node:lts-bullseye-slim AS base

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl dumb-init \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /usr/src/app

FROM base AS client-build

WORKDIR /usr/src/app

COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node client/package.json ./client/

RUN npm install --workspace client --no-audit --no-fund

WORKDIR /usr/src/app

COPY --chown=node:node client ./client

RUN npm run build --workspace client

FROM base AS runtime

EXPOSE 3000

WORKDIR /usr/src/app

COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node --from=client-build /usr/src/app/dist ./dist

RUN npm install --omit=dev --no-audit --no-fund

USER node

HEALTHCHECK CMD curl -fs http://localhost:3000/health || exit 1

ENTRYPOINT ["dumb-init", "node", "src/server.js"]
