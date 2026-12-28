# Stage 1: Build TypeScript & Prisma Client
FROM node:22-bookworm-slim AS builder

WORKDIR /app

RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* ./
COPY prisma ./prisma/

RUN npm install --no-audit --no-fund
RUN npx prisma generate

COPY tsconfig.json ./
COPY src ./src/

RUN npm run build
RUN npm prune --omit=dev

# Stage 2: Production runtime with FFmpeg + yt-dlp
FROM node:22-bookworm-slim AS runner

WORKDIR /app

ENV NODE_ENV=production

RUN apt-get update -y \
  && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    python3-pip \
    curl \
    openssl \
    ca-certificates \
  && pip3 install --no-cache-dir --break-system-packages yt-dlp \
  && rm -rf /var/lib/apt/lists/* \
  && useradd -m -u 1001 cadence

COPY --from=builder --chown=cadence:cadence /app/node_modules ./node_modules
COPY --from=builder --chown=cadence:cadence /app/dist ./dist
COPY --from=builder --chown=cadence:cadence /app/prisma ./prisma
COPY --from=builder --chown=cadence:cadence /app/package.json ./package.json

USER cadence

CMD ["sh", "-c", "npx prisma migrate deploy && node dist/index.js"]
