FROM node:20-alpine AS development-dependencies-env
WORKDIR /app
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml .npmrc ./
COPY apps/docs/package.json ./apps/docs/
RUN corepack enable && corepack prepare pnpm@9 --activate \
  && pnpm install --frozen-lockfile --filter docs

FROM node:20-alpine AS production-dependencies-env
WORKDIR /app
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml .npmrc ./
COPY apps/docs/package.json ./apps/docs/
RUN corepack enable && corepack prepare pnpm@9 --activate \
  && pnpm install --frozen-lockfile --prod --filter docs

FROM node:20-alpine AS build-env
WORKDIR /app
ARG NEXT_PUBLIC_SITE_URL=https://www.toop-e-ghelgheli-2.ir
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_TELEMETRY_DISABLED=1
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml .npmrc ./
COPY apps/docs ./apps/docs
COPY --from=development-dependencies-env /app/node_modules ./node_modules
COPY --from=development-dependencies-env /app/apps/docs/node_modules ./apps/docs/node_modules
RUN corepack enable && corepack prepare pnpm@9 --activate \
  && pnpm --filter docs run build

FROM node:20-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml .npmrc ./
COPY apps/docs/package.json apps/docs/next.config.mjs ./apps/docs/
COPY apps/docs/content ./apps/docs/content
COPY --from=production-dependencies-env /app/node_modules ./node_modules
COPY --from=production-dependencies-env /app/apps/docs/node_modules ./apps/docs/node_modules
COPY --from=build-env /app/apps/docs/.next ./apps/docs/.next
RUN corepack enable && corepack prepare pnpm@9 --activate
WORKDIR /app/apps/docs
EXPOSE 3000
CMD ["pnpm", "exec", "next", "start", "-H", "0.0.0.0", "-p", "3000"]
