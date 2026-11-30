FROM node:22-bookworm-slim AS frontend
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
COPY shared/ ../shared/
RUN npm run build

FROM python:3.12-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 TZ=Asia/Shanghai
WORKDIR /app
RUN openssl version && test -s /etc/ssl/certs/ca-certificates.crt && test -s /usr/share/zoneinfo/Asia/Shanghai
RUN apt-get update && apt-get install -y --no-install-recommends fonts-wqy-zenhei && rm -rf /var/lib/apt/lists/*
COPY backend/requirements.txt /app/backend/requirements.txt
ARG PYTHON_PACKAGE_INDEX=https://pypi.org/simple
RUN pip install --disable-pip-version-check --no-cache-dir --index-url "$PYTHON_PACKAGE_INDEX" -r /app/backend/requirements.txt
COPY backend/ /app/backend/
COPY shared/ /app/shared/
COPY --from=frontend /app/frontend/out/ /app/frontend/out/
COPY --from=frontend /usr/local/bin/node /usr/local/bin/node
COPY --from=frontend /app/frontend/src/lib/catalogMatch.ts /app/frontend/src/lib/productText.ts /app/frontend/src/lib/
RUN node --version
RUN groupadd -g 10001 sales && useradd -u 10001 -g sales -M sales && install -d -m 0700 -o sales -g sales /var/lib/quotations
ARG SOURCE_REVISION=unknown
LABEL org.opencontainers.image.revision=$SOURCE_REVISION
USER 10001:10001
EXPOSE 8443
CMD ["python", "backend/container_entry.py"]
