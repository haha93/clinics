# Build from the repository root: docker build -f backend/api/Dockerfile -t clinic-api .

FROM node:24-slim AS build
WORKDIR /repo
RUN corepack enable

# Dependencies are their own layer, so a code change does not reinstall them.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY backend/contracts/package.json backend/contracts/
COPY backend/api/package.json backend/api/
RUN pnpm install --frozen-lockfile

COPY backend/contracts backend/contracts
COPY backend/api backend/api
RUN pnpm --filter @clinic/contracts build && pnpm --filter @clinic/api build

# Collect this app with its production dependencies only, at the locked versions.
# The setting copies @clinic/contracts in. It is set here because local
# development needs the package linked instead.
RUN pnpm --config.inject-workspace-packages=true --filter @clinic/api deploy --prod /out

# No shell or package manager, and it runs as a non-root user.
FROM gcr.io/distroless/nodejs24-debian13:nonroot
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /out/package.json ./
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/dist ./dist
EXPOSE 4000
CMD ["dist/main.js"]
