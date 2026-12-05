FROM node:22-bookworm-slim
ENV NODE_ENV=production DATA_DIR=/app/data PORT=10000
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY . .
RUN npm run check
EXPOSE 10000
CMD ["node", "index.js"]
