FROM node:22-slim
# openssl is required by the Prisma CLI (migrate deploy)
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
COPY tests ./tests
RUN npx prisma generate && npm run build
COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh
ENV NODE_ENV=production PORT=4100
EXPOSE 4100
ENTRYPOINT ["./docker-entrypoint.sh"]
