FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3 python3-venv ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/requirements.txt ./backend/requirements.txt
RUN python3 -m venv /opt/ad-venv && /opt/ad-venv/bin/pip install --no-cache-dir -r backend/requirements.txt
COPY --chown=node:node package.json ./
COPY --chown=node:node frontend ./frontend
COPY --chown=node:node backend ./backend
COPY --chown=node:node shared ./shared
COPY --chown=node:node scripts ./scripts
RUN install -d -o node -g node /app/data
ENV HOST=0.0.0.0 PORT=3000 DATA_DIR=/app/data PYTHON_BIN=/opt/ad-venv/bin/python NEXT_TELEMETRY_DISABLED=1
USER node
RUN npm ci --prefix frontend && npm run build
EXPOSE 3000
CMD ["npm","start"]
