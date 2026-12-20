FROM node:22-alpine AS deps
WORKDIR /app

# اطمینان از نصب تمام پکیج‌ها از جمله devDependencies (مثل next و typescript)
ENV NODE_ENV=development

# پیکربندی mirror npm لیارا
ARG NPM_REGISTRY=https://package-mirror.liara.ir/repository/npm/

COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then \
      npm ci --registry="${NPM_REGISTRY}" --replace-registry-host=registry.npmjs.org; \
    else \
      npm install --registry="${NPM_REGISTRY}"; \
    fi

FROM node:22-alpine AS builder
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .

ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

# استفاده از فلگ --turbopack برای هماهنگی با @tailwindcss/turbopack در package.json
RUN ./node_modules/.bin/next build --turbopack
# بیلد Next.js - بدون turbopack برای stability بیشتر در production
# Turbopack هنوز experimental است و ممکن است مشاکل ایجاد کند
# RUN NODE_OPTIONS="--max-old-space-size=3072" ./node_modules/.bin/next build

FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["node", "server.js"]