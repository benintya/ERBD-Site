FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
COPY client/package.json client/
COPY server/package.json server/
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production PORT=3001 DATA_DIR=/data
RUN mkdir -p /data
VOLUME /data
EXPOSE 3001
CMD ["node", "server/src/index.js"]
