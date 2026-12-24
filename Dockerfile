FROM docker.m.daocloud.io/library/node@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS tools
ARG DEBIAN_MIRROR=mirrors.tuna.tsinghua.edu.cn
RUN sed -i "s/deb.debian.org/$DEBIAN_MIRROR/g" /etc/apt/sources.list.d/debian.sources \
    && apt-get -o Acquire::Retries=2 update \
    && apt-get install -y --no-install-recommends ca-certificates chromium fonts-noto-cjk \
    && rm -rf /var/lib/apt/lists/*
RUN npm install --global pnpm@11.25.0 --no-audit --no-fund
ENV PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium
WORKDIR /web

FROM tools AS verified
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build
ARG CI_RUN=local
RUN echo "Browser suite: $CI_RUN" && pnpm test --workers=1

FROM docker.m.daocloud.io/library/nginx@sha256:83cc137be6094da4a311e2882a048eb15d463ff06250f4c05dd611d27468bdce
ARG VCS_REF
LABEL org.opencontainers.image.source="https://github.com/FDU-Campus-Resource-Service-Platform/PlatformView" \
      org.opencontainers.image.revision="${VCS_REF}"
COPY --from=verified /web/dist/ /usr/share/nginx/html/
