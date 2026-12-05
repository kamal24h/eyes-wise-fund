برای استقرار کامل و یکپارچه پلتفرم **EyesWiseFund** در محیط عملیاتی (Production-Ready)، تمام سرویس‌ها را پشت یک درگاه واحد (**Nginx Reverse Proxy**) قرار می‌دهیم. این کار علاوه بر حذف مشکلات CORS و پنهان کردن پورت‌های داخلی دیتابیس و بک‌اند، امکان **Load Balancing** روی چند نمونه (Replica) از سرور ASP.NET Core و مدیریت پایدار اتصال‌های طولانی‌مدت **WebSocket (SignalR)** را فراهم می‌کند.

---

### ۱. ساختار فایل‌های استقرار در ریشه پروژه

```text
eyes-wise-fund/
├── docker-compose.yml
├── .env
└── deploy/
    └── nginx/
        └── nginx.conf

```

---

### ۲. فایل تنظیمات Nginx (`deploy/nginx/nginx.conf`)

نکات کلیدی در این کانفیگ:

* **پشتیبانی کامل از WebSocket و MessagePack:** تنظیم هدرهای `Upgrade` و `Connection` و افزایش `proxy_read_timeout` به ۲۴ ساعت (`86400s`) برای مسیر `/hubs/` تا اتصال SignalR هنگام بیکاری موقت کاربر قطع نشود.
* **توزیع بار (Load Balancing):** تعریف `upstream backend_api` با الگوریتم `ip_hash` (یا تکیه بر Redis Backplane) برای توزیع ترافیک بین سرورهای دات‌نت.
* **فشرده‌سازی Gzip:** کاهش حجم پاسخ‌های JSON و فایل‌های استاتیک Next.js.

---

### ۳. فایل متغیرهای محیطی (`.env`)

قبل از اجرای Docker Compose، این فایل را در ریشه پروژه بسازید تا رمزها و کلیدهای امنیتی در کد سخت‌کد (Hardcode) نشوند:

---

### ۴. فایل `docker-compose.yml` نهایی و یکپارچه

این فایل ترتیب بالا آمدن سرویس‌ها (`depends_on` با `healthcheck`)، شبکه‌بندی ایزوله (`eyeswise_net`)، و حجم‌های ماندگار (`volumes`) برای دیتابیس و ردیس را مدیریت می‌کند:

---

### ۵. دستورات اجرا و مقیاس‌دهی (Scaling)

* **اجرای کل پلتفرم با یک دستور:**
```bash
docker compose up -d --build

```

پس از بالا آمدن کانتینرها، کل پلتفرم روی آدرس `http://localhost` (پورت ۸۰) در دسترس است؛ صفحات از Next.js، درخواست‌های `/api/...` از ASP.NET Core و اتصال باینری `/hubs/market` از SignalR سرویس‌دهی می‌شوند.
* **افزایش تعداد سرورهای API برای هندل کردن ترافیک سنگین (Horizontal Scaling):**
به لطف پیکربندی **Redis Backplane** و **Nginx Upstream**، می‌توانید بدون تغییر در کد، تعداد کانتینرهای بک‌اند را به ۳ نمونه افزایش دهید:
```bash
docker compose up -d --scale api=3

```


ایمیل (Email): admin@eyeswisefund.ir

رمز عبور (Password): Admin@123456