# کامودیتی | EyesWiseFund v11

پچ برای v10 است. اگر compose سفارشی دارید فقط سه متغیر IME را به environment سرویس analytics اضافه کنید. فایل .env و Volumeها را حفظ کنید.

```sh
docker compose build api analytics frontend
docker compose up -d --no-deps api
docker compose logs --tail=100 api
```

پس از اعمال Migration توسط API، `SELECT TOP 1 * FROM Commodity.Reports` باید بدون خطا باشد. سپس:

```sh
docker compose up -d --no-deps analytics frontend
docker compose exec analytics python -m unittest test_ime
docker compose exec analytics python -m app.ime physical --day 2025-05-10
docker compose exec analytics python -m app.ime contracts
```

Probe پیش‌فرض در SQL نمی‌نویسد. تاریخ CLI و API میلادی است. برای ثبت گزارش همان روز و آخرین فهرست، بعد از بررسی نمونه:

```sh
docker compose exec analytics python -m app.ime physical --day 2025-05-10 --commit
docker compose exec analytics python -m app.ime contracts --commit
```

صفحه `/commodity` و `GET /api/commodity/status` را بررسی کنید. چهار مسیر GET زیر `/api/commodity/` عبارتند از physical، contracts، quotes و cdc. فیلتر q، symbol، page و size (حداکثر ۲۰۰)؛ برای داده روزانه from و to مثل `physical?from=2025-05-10&to=2025-05-10&page=1&size=50`. قیمت و مقادیر اعشاری در details به صورت رشته هستند. ارزش بازار فیزیکی در هزار ریال مطابق عنوان گزارش رسمی است. رقابت فقط وقتی حجم مثبت و قیمت پایه معتبر باشد محاسبه می‌شود.

برای اجرای دوره‌ای در .env مقدار IME_ENABLED=true بگذارید و `docker compose up -d --no-deps --force-recreate analytics` بزنید. در شروع و هر ساعت پس از پایان چرخه، امروز و دو روز قبل به وقت تهران برای گزارش روزانه و آخرین snapshot برای سایر موارد دریافت می‌شود. این سرویس استریم لحظه‌ای نیست. داده‌های قبلی در پاسخ خالی حفظ می‌شوند؛ این موضوع در نمادهای متوقف یا روز تعطیل اهمیت دارد. وضعیت آخرین ثبت را با زمان فعلی مقایسه کنید. هر روز یا snapshot در تراکنش مستقل جایگزین می‌شود. برای backfill روز خاص از CLI استفاده کنید.

## مسیرهای نیازمند نمونه واقعی

تا زمان تایید، IME_QUOTES_JSON و IME_CDC_JSON را خالی بگذارید. هر متغیر آرایه JSON تک‌خطی از تنظیمات است. فقط قالب پیکربندی داخلی در ادامه آمده؛ نام فیلدهای مثال، API تاییدشده نیستند. مقدار param باید بدون URL encoding و tab برای هر تابلو یکتا باشد. path آرایه کلیدها برای رسیدن به لیست در JSON است. از کوکی یا توکن استفاده نکنید.

```text
IME_QUOTES_JSON='[{"tab":"TAB_NAME","param":"PARAM_VALUE","path":[],"fields":{"symbol":"SYMBOL_FIELD","bid":"BID_FIELD","bidVolume":"BID_VOLUME_FIELD","ask":"ASK_FIELD","askVolume":"ASK_VOLUME_FIELD"}}]'
IME_CDC_JSON='[{"id":2,"code":"GoldBar","body":{"ID_FIELD":2,"FROM_FIELD":"{iso}","TO_FIELD":"{iso}"},"path":[],"fields":{"date":"DATE_FIELD","price":"PRICE_FIELD","volume":"VOLUME_FIELD"}}]'
```

در body شناسه را دقیقاً مطابق درخواست اصلی و id و code بگذارید. {iso} تاریخ میلادی و {jalali} تاریخ شمسی با / است. پشتیبانی فعلی برای POST از نوع JSON تک‌روزه و ردیف‌های تخت است. اگر سرویس صفحه‌بندی، داده تو در تو یا فرم متفاوت داشت قبل از ثبت باید adapter اصلاح شود. در حالت IME_ENABLED=false پس از بازسازی کانتینر با تنظیمات واقعی، از `python -m app.ime quotes` یا `python -m app.ime cdc --day 2025-05-10` در analytics برای مشاهده اولین ردیف و کنترل نگاشت استفاده کنید. تا تایید نمونه --commit نزنید.
