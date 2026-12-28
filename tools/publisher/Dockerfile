# 发布助手镜像：Node + sharp + ffmpeg，在 NAS 的 Docker 里常驻。
FROM node:22-bookworm-slim

# ffmpeg 用来给视频抽封面帧、转成浏览器能放的 H.264
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

ENV NODE_ENV=production
CMD ["node", "dist/cli.js", "start", "--port", "8080"]
