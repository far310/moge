ARG NODE_IMAGE=node:24-bookworm-slim
FROM ${NODE_IMAGE} AS base
WORKDIR /app
RUN npm install --global pnpm@9.11.0
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS dependencies
COPY package.json pnpm-lock.yaml ./
RUN --mount=type=cache,id=moge-pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir=/pnpm/store \
    --fetch-timeout=30000 --fetch-retries=2 --reporter=ndjson

FROM dependencies AS source
COPY . .
# Public wallet metadata is intentionally baked into the client bundle.
# Database, storage, AI and signing secrets are runtime variables only.
ARG NEXT_PUBLIC_REOWN_PROJECT_ID
ARG NEXT_PUBLIC_APP_ORIGIN
ENV NEXT_PUBLIC_REOWN_PROJECT_ID=$NEXT_PUBLIC_REOWN_PROJECT_ID
ENV NEXT_PUBLIC_APP_ORIGIN=$NEXT_PUBLIC_APP_ORIGIN
FROM source AS build
RUN pnpm build && rm -rf .next/cache

# 独立 Web 发布包包含 Next 服务、静态文件和运行时动态读取的模板 CSS。
FROM source AS web-build
RUN MOGE_WEB_PACKAGE=1 pnpm build \
    && cp -a public .next/standalone/ \
    && cp -a .next/static .next/standalone/.next/ \
    && cp --parents components/business/resume/styles/paper/templates/*.css .next/standalone/

# BuildKit 直接导出目录，只交付 Web 运行文件。
FROM scratch AS web-package
COPY --from=web-build /app/.next/standalone/ /

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app /app
USER node
EXPOSE 3000 1234
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0", "--port", "3000"]
