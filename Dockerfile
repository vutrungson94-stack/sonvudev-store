# SonVuDev Store — multi-stage, cùng đường build với Render (render.yaml).
#
# Trước đây image copy source public/ rồi chạy `node src/server.js`: đó là bản
# chưa minify, không có asset-manifest hash — đúng thứ Lighthouse chụp phạt trong
# khi render.yaml đã chạy artifact. Giờ Docker cũng build artifact rồi chạy nó,
# nên "deploy bằng Docker" và "deploy bằng Render" phục vụ cùng một bytes.
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# esbuild (devDependency) cần để minify ở bước build — giữ --include=dev như
# render.yaml:49. Runner chỉ cài runtime deps ở giai đoạn cuối.
RUN --mount=type=cache,target=/root/.npm npm ci --include=dev --ignore-scripts

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
# The build context intentionally has no .git (.dockerignore), so the deploy
# command passes the commit it is shipping: `fly deploy --build-arg
# GIT_COMMIT=$(git rev-parse HEAD)`. /api/health reports it, and the CI
# deployed-site gate refuses to certify a release it cannot identify.
ARG GIT_COMMIT=""
ENV NODE_ENV=production
ENV GIT_COMMIT=$GIT_COMMIT
RUN addgroup -S app && adduser -S app -G app
# Chỉ artifact được đưa vào image: cùng thứ render.yaml startCommand dùng.
# Runtime deps are installed from the artifact lockfile BEFORE the artifact
# copy: the copy changes on every commit, so installing after it re-ran
# `npm ci` on every deploy (~50s on the VM). With the manifests copied first,
# an unchanged lockfile hits the layer cache and only the copy reruns. The
# npm cache mount covers the cases the layer cache misses (lockfile changed,
# prune evicted the layer): repeat deploys reuse ~/.npm instead of
# re-downloading 96 packages (~55s -> ~10s on the VM, run #518 log). Mounts
# need BuildKit: the VM guard exports DOCKER_BUILDKIT=1 since V4 (gcp-prune
# maintain, installed 2026-12-07 on Docker 20.10.24) — without it a mount
# fails the whole build (run #520, where the mounts landed a day early).
COPY --from=build /app/publish-output/node/package.json /app/package.json
COPY --from=build /app/publish-output/node/package-lock.json /app/package-lock.json
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --ignore-scripts
COPY --from=build --chown=app:app /app/publish-output/node/ ./
# Không có Supabase → tiến trình ghi data/*.json và logs/*.log dưới /app; tạo
# sẵn và trao quyền cho user app để không chết EACCES ở lần ghi đầu tiên.
# .dockerignore vẫn giữ dữ liệu thật ngoài image.
RUN mkdir -p /app/data /app/logs && chown -R app:app /app/data /app/logs
# Khi không có Supabase có thể mount volume: docker run -v sonvudev-data:/app/data ...
USER app
EXPOSE 3000
# Probe the container itself on loopback: with no argument the script fetches
# APP_URL (the public apex), which hairpins through Cloudflare to whichever
# origin the balancer picks and — without an owner token in that path's
# response — scored five owner-only fields as missing, pinning every healthy
# container at `unhealthy`. The token header comes from the container env.
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node scripts/health-check.mjs http://127.0.0.1:${PORT:-3000} || exit 1
CMD ["npm", "start"]
