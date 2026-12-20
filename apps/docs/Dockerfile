# Fumadocs MDX uses node:module.registerHooks during the Next.js build.
FROM node:24-alpine AS docs-base
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate

FROM docs-base AS development-dependencies-env
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml .npmrc ./
COPY apps/docs/package.json ./apps/docs/
RUN pnpm install --frozen-lockfile --filter docs

FROM docs-base AS production-dependencies-env
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml .npmrc ./
COPY apps/docs/package.json ./apps/docs/
RUN pnpm install --frozen-lockfile --prod --filter docs

FROM docs-base AS build-env
ARG NEXT_PUBLIC_SITE_URL=https://www.velora-project-management.ir
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_TELEMETRY_DISABLED=1
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml .npmrc ./
COPY apps/docs ./apps/docs
COPY --from=development-dependencies-env /app/node_modules ./node_modules
COPY --from=development-dependencies-env /app/apps/docs/node_modules ./apps/docs/node_modules
RUN pnpm --filter docs run build

FROM docs-base AS runtime
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml .npmrc ./
COPY apps/docs/package.json apps/docs/next.config.mjs ./apps/docs/
COPY apps/docs/content ./apps/docs/content
COPY --from=production-dependencies-env /app/node_modules ./node_modules
COPY --from=production-dependencies-env /app/apps/docs/node_modules ./apps/docs/node_modules
COPY --from=build-env /app/apps/docs/.next ./apps/docs/.next
WORKDIR /app/apps/docs
EXPOSE 3000
CMD ["pnpm", "exec", "next", "start", "-H", "0.0.0.0", "-p", "3000"]
