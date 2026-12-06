
FROM node:22-bookworm-slim

WORKDIR /app

# Install Git and certificates
RUN apt-get update && \
    apt-get install -y --no-install-recommends git ca-certificates && \
    rm -rf /var/lib/apt/lists/*

# Install dependencies
COPY package*.json ./

RUN npm install --omit=dev --no-audit --no-fund

# Copy project files
COPY . .

# Check JavaScript syntax
RUN npm run check

ENV NODE_ENV=production

EXPOSE 3000

CMD ["npm", "start"]
