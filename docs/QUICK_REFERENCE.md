# Eyes Wise Fund - Docker Quick Reference Card

## 🚀 شروع سریع (۳۰ ثانیه)

```bash
./quick-start.sh
# یا دستی:
cp .env.example .env
docker compose -f docker-compose-production.yml up -d
```

---

## 🌐 URLs و Ports

| سرویس | URL | Port | بیان |
|------|-----|------|------|
| **Frontend** | http://localhost:3000 | 3000 | Next.js UI |
| **API** | http://localhost:5000 | 5000 | ASP.NET Core REST |
| **Analytics** | http://localhost:8000 | 8000 | FastAPI + TSETMC |
| **SQL Server** | localhost | 1433 | Database |
| **Redis** | localhost | 6379 | Cache & Streams |

---

## 📋 دستورات ضروری

### ✅ وضعیت و بررسی
```bash
# وضعیت تمام سرویس‌ها
docker compose -f docker-compose-production.yml ps

# مشاهده Logs (Real-time)
docker compose -f docker-compose-production.yml logs -f

# Logs یک سرویس خاص
docker compose -f docker-compose-production.yml logs -f api

# آمار منابع
docker stats

# Health Check Analytics
curl http://localhost:8000/health | jq
```

### ⚙️ کنترل سرویس‌ها
```bash
# راه‌اندازی
docker compose -f docker-compose-production.yml up -d

# متوقف کردن
docker compose -f docker-compose-production.yml down

# متوقف کردن + حذف data
docker compose -f docker-compose-production.yml down -v

# Restart همه
docker compose -f docker-compose-production.yml restart

# Restart یک سرویس
docker compose -f docker-compose-production.yml restart api

# Rebuild و restart
docker compose -f docker-compose-production.yml up -d --build api
```

### 🔧 Debug و Troubleshooting
```bash
# ورود به Container
docker exec -it eyeswise-api /bin/bash
docker exec -it eyeswise-analytics /bin/bash

# تست اتصالات
docker exec eyeswise-redis redis-cli ping
docker exec eyeswise-sqlserver /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -P "PASSWORD" -Q "SELECT 1"

# جستجوی خطا
docker compose -f docker-compose-production.yml logs | grep -i error

# نمایش تمام containers
docker ps -a
```

### 🧹 تمیزکاری
```bash
# حذف containers متوقف‌شده
docker container prune -f

# حذف images
docker rmi eyeswise-frontend eyeswise-api eyeswise-analytics

# تمیزکاری کامل
docker system prune -a -f
```

---

## 🎯 تست سریع

### تست اتصال‌های اولیه
```bash
# ۱. بررسی تمام services در حال اجرا هستند
docker compose -f docker-compose-production.yml ps

# ۲. تست Analytics
curl http://localhost:8000/health

# ۳. تست API (اگر ready شده باشد)
curl http://localhost:5000/health

# ۴. تست Frontend
curl -I http://localhost:3000
```

### تست Database
```bash
# اتصال مستقیم
docker exec -it eyeswise-sqlserver /opt/mssql-tools18/bin/sqlcmd \
  -S localhost -U sa -P "PASSWORD" -C

# درون sqlcmd:
USE EyesWiseFund;
SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES;
GO
EXIT
```

### تست Redis
```bash
docker exec eyeswise-redis redis-cli -a "PASSWORD" INFO
docker exec eyeswise-redis redis-cli -a "PASSWORD" KEYS "*"
```

---

## 🔒 متغیرهای محیط اساسی

```env
# SQL Server
MSSQL_SA_PASSWORD=YourSecurePassword123!
DB_NAME=EyesWiseFund

# Redis
REDIS_PASSWORD=YourRedisPassword456!

# Admin
ADMIN_EMAIL=admin@eyeswise.local
ADMIN_PASSWORD=AdminPassword123!

# API & Frontend
CORS_ALLOWED_ORIGINS=http://localhost:3000
NEXT_PUBLIC_API_URL=http://localhost:5000
```

---

## ⚠️ خطاهای متداول و حل

| خطا | علت | حل |
|------|------|------|
| Connection refused | سرویس شروع نشده | صبر کنید 1-2 دقیقه |
| Port already in use | port قبلاً استفاده شده | `docker ps` و `stop` کنید |
| Out of memory | منابع ناکافی | Docker Settings > 4GB+ RAM |
| Database error | Migrations ناموفق | `down -v` و دوباره شروع |
| Unhealthy status | سرویس مشکل دارد | `logs` را بررسی کنید |

---

## 📊 معماری سرویس‌ها

```
┌─────────────────────────────────────────────────┐
│          Frontend (Next.js)                     │
│         http://localhost:3000                   │
└──────────────────┬──────────────────────────────┘
                   │
┌──────────────────▼──────────────────────────────┐
│          API (ASP.NET Core)                     │
│         http://localhost:5000                   │
│      ┌──────────────────────────┐               │
│      │    SignalR Hub           │               │
│      └──────────────────────────┘               │
└──────┬───────────────────────────────┬──────────┘
       │                               │
   ┌───▼────┐                    ┌─────▼─────┐
   │  SQL   │                    │   Redis   │
   │ Server │                    │           │
   └────────┘                    └───────────┘
       │
┌──────▼────────────────────────────────────────┐
│      Analytics (FastAPI + Python)             │
│         http://localhost:8000                  │
│  • TSETMC Real-time Data                      │
│  • CODAL News Feed                            │
│  • Technical Analysis                         │
└───────────────────────────────────────────────┘
```

---

## 🔄 جریان Deploy

```
1. git clone / git pull
2. cp .env.example .env
3. تنظیم .env
4. ./quick-start.sh
5. صبر کنید 2-3 دقیقه
6. بازدید http://localhost:3000
7. بررسی logs اگر مشکلی باشد
```

---

## 📚 منابع

| فایل | توضیح |
|------|--------|
| `FINAL_SUMMARY.md` | خلاصه کامل پروژه |
| `TESTING_AND_DEPLOYMENT_GUIDE.md` | راهنمای تفصیلی (10 مرحله) |
| `DOCKER_ISSUES_REPORT.md` | توضیح ۷ مشکل |
| `HEALTH_CHECK_IMPLEMENTATION.py` | کد Health Check |
| `docker-compose-production.yml` | تنظیمات Production |
| `.env.example` | متغیرهای محیط |

---

## 💡 نکات مهم

✓ **Port binding** فقط بر روی `127.0.0.1` - برای امنیت  
✓ **Health Checks** برای reliability خودکار  
✓ **Resource Limits** تنظیم‌شده برای stability  
✓ **Logging** تمام سرویس‌ها برای debugging  
✓ **Restart Policy** `unless-stopped` برای recovery خودکار  

---

## 🆘 اگر مشکل دارید

```bash
# مرحله ۱: Logs را ببینید
docker compose -f docker-compose-production.yml logs

# مرحله ۲: Health Check
curl http://localhost:8000/health

# مرحله ۳: Reset و دوباره شروع
docker compose -f docker-compose-production.yml down -v
docker compose -f docker-compose-production.yml up -d

# مرحله ۴: بررسی منابع
docker stats
```

---

**Version:** 1.0  
**Updated:** ۲۲ آذر ۱۴۰۵  
**Status:** ✅ Production Ready
