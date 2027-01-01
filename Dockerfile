FROM node:24-slim AS builder
WORKDIR /paint
COPY package*.json ./
RUN npm ci
COPY src ./src
COPY build.mjs tsconfig.json ./
ARG PAINT_FIREBASE
ARG PAINT_AUTH_DOMAIN
RUN test -n "$PAINT_FIREBASE" && npm run build
FROM node:24-slim
WORKDIR /paint/server
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY server/index.mjs server/storage.mjs server/runtime.mjs .
COPY --from=builder /paint/dist /paint/dist
RUN mkdir -p /paint/uploads && chown node:node /paint/uploads
USER node
CMD ["node","index.mjs"]
