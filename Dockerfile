# Madar HMS — the clinic app itself. It is always reached through the gate,
# which is the only container published to the host.
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

FROM node:20-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && npm run build

FROM node:20-alpine AS run
WORKDIR /app
ENV NODE_ENV=production
RUN apk add --no-cache openssl
COPY --from=build /app ./
EXPOSE 3000
# migrations run at boot so a fresh database is ready on first start
CMD ["sh", "-c", "npx prisma migrate deploy && npm start"]
