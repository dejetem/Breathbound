FROM node:22-bookworm-slim

WORKDIR /app

# Install minimal runtime dependencies for OpenCV/SmartSpectra on Debian 12
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    libgl1 \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

COPY package.json tsconfig.sidecar.json ./
RUN npm install @smartspectra/node-sdk typescript @types/node

COPY src/shared ./src/shared
COPY src/main/protocol.ts ./src/main/protocol.ts
COPY sidecar/server.ts ./sidecar/server.ts

RUN npx tsc -p tsconfig.sidecar.json

EXPOSE 47821

CMD ["node", "dist-sidecar/sidecar/server.js"]
