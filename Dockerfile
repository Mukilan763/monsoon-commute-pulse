# Stage 1: Build Rust Axum backend
FROM rust:1-slim AS rust-builder
WORKDIR /app/backend
COPY backend/Cargo.toml backend/Cargo.lock* ./
RUN mkdir src && echo "fn main() {}" > src/main.rs && cargo build --release && rm -rf src
COPY backend/src ./src
RUN touch src/main.rs && cargo build --release

# Stage 2: Build Next.js standalone frontend
FROM node:24-bookworm-slim AS node-builder
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 3: Combined runtime (Rust backend + Next.js standalone)
FROM node:24-bookworm-slim AS runner
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app/frontend
ENV NODE_ENV=production

COPY --from=rust-builder /app/backend/target/release/monsoon-commute-pulse-backend /usr/local/bin/monsoon-backend
COPY --from=node-builder /app/frontend/.next/standalone ./
COPY --from=node-builder /app/frontend/.next/static ./.next/static
COPY --from=node-builder /app/frontend/public ./public
COPY start.sh /app/start.sh

RUN sed -i 's/\r$//' /app/start.sh && chmod +x /app/start.sh

EXPOSE 3000
CMD ["/bin/sh", "/app/start.sh"]
