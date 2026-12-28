# 发布助手镜像：Node + sharp + ffmpeg，在 NAS 的 Docker 里常驻。
#
# 国内网络默认走镜像源（清华的 apt、npmmirror），都可以用构建参数换掉：
#   BASE_IMAGE     基础镜像，Docker Hub 拉不动时换成能拉到的镜像站
#   NPM_REGISTRY   npm 源，留空字符串用官方源
#   DEBIAN_MIRROR  Debian 软件源，留空字符串用官方源
ARG BASE_IMAGE=node:22-bookworm-slim
FROM ${BASE_IMAGE}

ARG DEBIAN_MIRROR=https://mirrors.tuna.tsinghua.edu.cn
ARG NPM_REGISTRY=https://registry.npmmirror.com

# ffmpeg 用来给视频抽封面帧、转成浏览器能放的 H.264
RUN if [ -n "$DEBIAN_MIRROR" ]; then \
      find /etc/apt -type f \( -name '*.sources' -o -name 'sources.list' \) 2>/dev/null \
        | xargs -r sed -i "s#https\?://deb.debian.org#${DEBIAN_MIRROR}#g; s#https\?://security.debian.org#${DEBIAN_MIRROR}#g"; \
    fi \
  && apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json ./
RUN if [ -n "$NPM_REGISTRY" ]; then npm config set registry "$NPM_REGISTRY"; fi \
  && npm install --omit=dev --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

ENV NODE_ENV=production
CMD ["node", "dist/cli.js", "start", "--port", "8080"]
