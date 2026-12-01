BoursePlatform/
├── docker-compose.yml                  # اجرای محلی SQL Server, Redis, RabbitMQ
├── src/
│   ├── backend-dotnet/                 # هسته اصلی کسب‌وکار، API و Real-Time (ASP.NET Core)
│   │   ├── Bourse.Domain/              # موجودیت‌ها (Entities)، Value Objects و Enums
│   │   ├── Bourse.Application/         # منطق برنامه، DTOها، اینترفیس‌ها و CQRS (MediatR)
│   │   ├── Bourse.Infrastructure/      # SQL Server (EF Core + Dapper/BulkCopy) و Redis
│   │   ├── Bourse.RealTime/            # SignalR Hubs، Redis Listeners و Throttling
│   │   └── Bourse.Api/                 # کنترلرها، احراز هویت (JWT)، تنظیمات و Endpointها
│   │
│   ├── analytics-python/               # موتور خزش، پردازش استریم و هوش مصنوعی (Python)
│   │   ├── app/
│   │   │   ├── ingestion/              # اسکرپرها و دریافت دیتای خام از منابع بورس
│   │   │   ├── stream_processor/       # مصرف‌کننده Redis Streams و محاسبه شاخص‌های لحظه‌ای
│   │   │   ├── analytics/              # الگوریتم‌های تحلیل تکنیکال، فیلترنویسی و بک‌تست
│   │   │   ├── api/                    # سرویس FastAPI برای کوئری‌های تحلیلی سنگین
│   │   │   └── core/                   # تنظیمات اتصال به Redis، قراردادهای MessagePack
│   │   └── requirements.txt
│   │
│   └── frontend-nextjs/                # رابط کاربری، نمودارها و پنل تحلیلی (Next.js)
│       ├── src/
│       │   ├── app/                    # صفحات (App Router با SSR/ISR برای SEO نمادها)
│       │   ├── components/
│       │   │   ├── charts/             # کامپوننت‌های TradingView Lightweight Charts
│       │   │   ├── market/             # تابلو معاملات، نقشه بازار (Heatmap) و دیده‌بان
│       │   │   └── ui/                 # کامپوننت‌های پایه رابط کاربری
│       │   ├── services/
│       │   │   ├── api/                # کلاینت ارتباط با REST API (دات‌نت و پایتون)
│       │   │   └── signalr/            # مدیریت اتصال WebSocket با پروتکل MessagePack
│       │   └── store/                  # مدیریت وضعیت زنده قیمت‌ها (Zustand)
│       └── package.json