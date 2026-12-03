# Strike web app (Next.js) — built from the pnpm monorepo.
FROM node:22-bookworm-slim AS build
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV CI=true
RUN corepack enable
WORKDIR /repo

# Workspace manifests first (better layer caching).
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY packages/strike-sdk/package.json packages/strike-sdk/package.json
COPY app/package.json app/package.json
COPY keeper/package.json keeper/package.json
COPY tests/package.json tests/package.json
COPY scripts/package.json scripts/package.json
RUN pnpm install --frozen-lockfile

COPY packages/strike-sdk packages/strike-sdk
COPY app app

# NEXT_PUBLIC_* is inlined at build time.
ARG NEXT_PUBLIC_RPC_URL=https://api.devnet.solana.com
ARG NEXT_PUBLIC_GITHUB_URL=https://github.com/invincibleadm-stack/strike
ARG NEXT_PUBLIC_SOLANA_CLUSTER=devnet
ENV NEXT_PUBLIC_RPC_URL=$NEXT_PUBLIC_RPC_URL
ENV NEXT_PUBLIC_GITHUB_URL=$NEXT_PUBLIC_GITHUB_URL
ENV NEXT_PUBLIC_SOLANA_CLUSTER=$NEXT_PUBLIC_SOLANA_CLUSTER
ENV NEXT_TELEMETRY_DISABLED=1

RUN pnpm --filter @strike/app build

FROM node:22-bookworm-slim AS run
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV CI=true
RUN corepack enable
WORKDIR /repo
COPY --from=build /repo ./
# Serve as the unprivileged `node` user. We keep the build's node_modules:
# `pnpm prune --prod` breaks the pnpm workspace's app binaries (`next: not found`).
RUN chown -R node:node /repo
USER node
WORKDIR /repo/app
EXPOSE 3000
CMD ["pnpm", "start", "--hostname", "0.0.0.0", "--port", "3000"]