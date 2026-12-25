# One image, two roles: `web` (dashboard) and `worker` (the AI team and video rendering).
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY . .
# These two are public values and are fixed into the build.
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
RUN BUILD_STANDALONE=1 NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY npx next build

FROM node:22-bookworm-slim AS web
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node", "server.js"]

# Ubuntu 24.04 supplies the FFmpeg version the renderer is tested with.
FROM ubuntu:24.04 AS worker
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg espeak-ng fontconfig ca-certificates && rm -rf /var/lib/apt/lists/* && useradd --create-home app
COPY --from=deps /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json ./
COPY src ./src
COPY scripts ./scripts
COPY supabase ./supabase
COPY assets ./assets
USER app
CMD ["node", "--import", "tsx", "src/worker/index.ts"]
