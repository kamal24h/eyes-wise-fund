برای پروژه **EyesWiseFund** پیشنهاد می‌کنم بازبینی بخش کدال را به‌صورت یک **بازطراحی تدریجی معماری (Incremental Refactoring)** انجام دهیم، نه بازنویسی کامل از صفر؛ به‌گونه‌ای که APIهای فعلی مورد استفاده Backend و Frontend بدون تغییر باقی بمانند.

هدف نهایی باید ساخت یک **Codal Data Platform** در داخل سرویس Analytics باشد، نه صرفاً یک سرویس دانلود گزارش‌های کدال.

در حال حاضر سورس پروژه در محیط کاری من موجود نیست؛ بنابراین هنوز نمی‌توانم مشکلات واقعی پیاده‌سازی فعلی را ارزیابی یا اصلاح کنم. اما معماری هدف و برنامه بازبینی را به شکل زیر پیشنهاد می‌کنم.

---

# ۱. اصول اصلی بازطراحی

در تمام مراحل توسعه این موارد را به‌عنوان الزامات اصلی حفظ می‌کنیم:

- حفظ تمامی APIهای فعلی.
- حفظ ساختار Response و Requestهای مورد استفاده Backend و Frontend.
- عدم تغییر رفتار فعلی مصرف‌کنندگان API.
- حفظ اطلاعات موجود در SQL Server.
- عدم حذف جداول و ستون‌های فعلی بدون Migration کنترل‌شده.
- حفظ `httpx.AsyncClient` و `curl_cffi` در صورت مناسب بودن پیاده‌سازی فعلی.
- پشتیبانی از Redis برای مدیریت عملیات توزیع‌شده.
- جلوگیری از دانلود و پردازش تکراری.
- قابلیت بازیابی عملیات پس از توقف سرویس.
- قابلیت توسعه برای تمام نمادهای بازار سرمایه.
- امکان پردازش مجدد گزارش‌ها بدون دانلود مجدد.
- قابلیت ردیابی منشأ هر عدد استخراج‌شده.

**اصل مهم این است که معماری داخلی تغییر کند، اما قرارداد بیرونی سرویس ثابت بماند.**

# ۲. معماری هدف EyesWiseFund Codal

```text
┌───────────────────────────────────────────┐
│              EyesWise Frontend            │
└─────────────────────┬─────────────────────┘
                      │
┌─────────────────────▼─────────────────────┐
│              EyesWise Backend             │
└─────────────────────┬─────────────────────┘
                      │ Existing APIs
┌─────────────────────▼─────────────────────┐
│          Analytics Python Service         │
│                                           │
│       Existing Codal API / Facade         │
└──────────┬───────────────────┬────────────┘
           │                   │
           ▼                   ▼
    Query Service         Sync Service
           │                   │
           │             Job Scheduler
           │                   │
           │                   ▼
           │           Codal Discovery
           │                   │
           │                   ▼
           │              Job Queue
           │                   │
           │                   ▼
           │           Report Downloader
           │                   │
           │                   ▼
           │             Raw Storage
           │                   │
           │                   ▼
           │             Report Parser
           │                   │
           │                   ▼
           │              Normalizer
           │                   │
           │                   ▼
           │              Validator
           │                   │
           ▼                   ▼
┌───────────────────────────────────────────┐
│                SQL Server                 │
│    Metadata / Raw / Structured / History  │
└───────────────────────────────────────────┘
                      │
┌─────────────────────▼─────────────────────┐
│                   Redis                   │
│ Cache / Locks / Rate Limit / Queue        │
└───────────────────────────────────────────┘
```

در این معماری، دریافت اطلاعات از کدال از ارائه اطلاعات به Frontend جدا می‌شود.

در حالت مطلوب، وقتی کاربر صفحه تحلیل بنیادی یک نماد را باز می‌کند، سرویس نباید برای هر درخواست مستقیماً به سایت کدال مراجعه کند؛ بلکه اطلاعات قبلاً جمع‌آوری، پردازش و ذخیره شده‌اند.

البته اگر API فعلی رفتار دریافت لحظه‌ای دارد، در مرحله مهاجرت باید همان رفتار را با یک لایه سازگاری حفظ کنیم.

---

# ۳. ساختار پیشنهادی فایل‌های پروژه

ساختار زیر معماری هدف است و پس از بررسی سورس فعلی، آن را با ساختار موجود پروژه تطبیق می‌دهیم.

```text
src/
└── analytics-python/
    └── app/
        └── codal/
            │
            ├── __init__.py
            ├── config.py
            ├── constants.py
            ├── exceptions.py
            │
            ├── api/
            │   ├── routes.py
            │   ├── schemas.py
            │   └── dependencies.py
            │
            ├── clients/
            │   ├── http_client.py
            │   ├── search_client.py
            │   ├── download_client.py
            │   └── response_validator.py
            │
            ├── discovery/
            │   ├── service.py
            │   ├── filters.py
            │   ├── pagination.py
            │   └── classifier.py
            │
            ├── downloader/
            │   ├── service.py
            │   ├── html_downloader.py
            │   ├── excel_downloader.py
            │   └── pdf_downloader.py
            │
            ├── parsers/
            │   ├── base.py
            │   ├── registry.py
            │   ├── html_parser.py
            │   ├── excel_parser.py
            │   ├── dynamic_parser.py
            │   │
            │   ├── monthly/
            │   │   ├── production.py
            │   │   ├── service.py
            │   │   ├── investment.py
            │   │   ├── banking.py
            │   │   └── insurance.py
            │   │
            │   └── financial/
            │       ├── balance_sheet.py
            │       ├── income_statement.py
            │       ├── cash_flow.py
            │       └── equity_changes.py
            │
            ├── normalization/
            │   ├── numbers.py
            │   ├── dates.py
            │   ├── symbols.py
            │   ├── units.py
            │   ├── financial_items.py
            │   └── products.py
            │
            ├── validation/
            │   ├── financial_validator.py
            │   ├── monthly_validator.py
            │   └── quality_checker.py
            │
            ├── repositories/
            │   ├── report_repository.py
            │   ├── content_repository.py
            │   ├── financial_repository.py
            │   ├── monthly_repository.py
            │   └── sync_repository.py
            │
            ├── services/
            │   ├── query_service.py
            │   ├── sync_service.py
            │   ├── ingestion_service.py
            │   └── reprocessing_service.py
            │
            ├── infrastructure/
            │   ├── cache.py
            │   ├── rate_limiter.py
            │   ├── distributed_lock.py
            │   ├── retry_policy.py
            │   ├── circuit_breaker.py
            │   └── queue.py
            │
            ├── workers/
            │   ├── discovery_worker.py
            │   ├── download_worker.py
            │   ├── parsing_worker.py
            │   ├── retry_worker.py
            │   └── backfill_worker.py
            │
            ├── models/
            │   ├── report.py
            │   ├── financial.py
            │   ├── monthly.py
            │   └── sync.py
            │
            ├── monitoring/
            │   ├── metrics.py
            │   └── health.py
            │
            └── tests/
```

لازم نیست در اولین مرحله تمام این فایل‌ها ایجاد شوند. اگر برخی مسئولیت‌ها در پروژه فعلی به‌خوبی پیاده‌سازی شده باشند، همان‌ها را حفظ و تکمیل می‌کنیم.

---

# ۴. بازطراحی CodalHttpClient

به‌نظر من `CodalHttpClient` باید صرفاً مسئول ارتباط HTTP باشد، نه تصمیم‌گیری درباره نوع گزارش، ذخیره‌سازی یا پردازش مالی.

### مسئولیت‌های HttpClient

| قابلیت | معماری پیشنهادی |
|---|---|
| HTTP Client | Async و Connection Pool |
| Transport | httpx و curl_cffi |
| Rate Limiting | متمرکز و قابل تنظیم |
| Distributed Lock | Redis در حالت چند Worker |
| Retry | Exponential Backoff + Jitter |
| Retry-After | پشتیبانی از ثانیه و تاریخ HTTP |
| CAPTCHA | توقف درخواست و ثبت وضعیت |
| Circuit Breaker | جلوگیری از تکرار درخواست هنگام اختلال |
| Timeout | مستقل برای Search و Download |
| Response Validation | بررسی محتوا، نوع و ساختار پاسخ |
| Logging | ساختاریافته و قابل ردیابی |
| Configuration | قابل تنظیم از طریق Environment |

### سیاست مدیریت خطاها

| وضعیت | رفتار پیشنهادی |
|---|---|
| `200` و پاسخ معتبر | ادامه پردازش |
| `200` و HTML به‌جای JSON | تشخیص نوع خطا و توقف پردازش پاسخ |
| `400` | ثبت خطای پارامترها، بدون Retry خودکار |
| `401` | توقف و بررسی دسترسی |
| `403` | توقف و بررسی محدودیت دسترسی |
| `404` | ثبت عدم وجود گزارش یا فایل |
| `429` | رعایت Retry-After و توقف مشترک |
| `500` | Retry محدود |
| `502 / 503 / 504` | Retry با Backoff |
| Timeout | Retry کنترل‌شده |
| CAPTCHA | تعلیق دریافت و ارسال هشدار |
| JSON نامعتبر | ثبت نمونه پاسخ و خطای قرارداد |
| Excel نامعتبر | بررسی مسیر جایگزین HTML |

وجود `403` یا `429` الزاماً به معنای CAPTCHA نیست و باید این وضعیت‌ها مستقل از یکدیگر تشخیص داده شوند.

### تنظیمات پیشنهادی اولیه

مقادیر زیر صرفاً نقطه شروع محافظه‌کارانه برای تنظیمات داخلی هستند، نه محدودیت رسمی کدال.

```env
CODAL_ENABLED=true

CODAL_SEARCH_TIMEOUT_SECONDS=30
CODAL_DOWNLOAD_TIMEOUT_SECONDS=90

CODAL_MAX_CONCURRENCY=1
CODAL_MIN_REQUEST_INTERVAL_SECONDS=5

CODAL_MAX_RETRIES=3
CODAL_BACKOFF_BASE_SECONDS=5
CODAL_BACKOFF_MAX_SECONDS=300

CODAL_CIRCUIT_BREAKER_ENABLED=true
CODAL_CIRCUIT_FAILURE_THRESHOLD=5
CODAL_CIRCUIT_COOLDOWN_SECONDS=300

CODAL_REDIS_RATE_LIMIT_ENABLED=true
CODAL_DISTRIBUTED_LOCK_ENABLED=true

CODAL_SEARCH_CACHE_TTL_SECONDS=300

CODAL_STORE_RAW_HTML=true
CODAL_STORE_RAW_EXCEL=true
CODAL_STORE_RAW_PDF=false

CODAL_DISCOVERY_INTERVAL_MINUTES=30
CODAL_BACKFILL_ENABLED=false
```

در نسخه چند Worker، محدودیت نرخ باید بین تمام Workerها مشترک باشد. همچنین اگر Redis برای کنترل نرخ ضروری است و از دسترس خارج شود، نباید تمام Workerها بدون محدودیت شروع به ارسال درخواست کنند.

---

# ۵. طراحی Pipeline دریافت گزارش

## مرحله اول: Discovery

این مرحله فقط مسئول شناسایی اطلاعیه‌ها است.

```text
Search API
    ↓
Validate Response
    ↓
Read Pagination
    ↓
Classify Reports
    ↓
Detect New Reports
    ↓
Detect Amendments
    ↓
Save Metadata
    ↓
Enqueue Download
```

آدرس پیشنهادی برای بررسی و تطبیق با پیاده‌سازی فعلی:

```text
https://search.codal.ir/api/search/v2/q
```

پارامترهایی مانند `LetterType` و مقادیر ۶ و ۵۸ باید پیش از استفاده نهایی با پاسخ واقعی فعلی کدال اعتبارسنجی شوند. بهتر است این مقادیر به‌صورت ثابت در بخش‌های مختلف کد پراکنده نباشند.

### یک بهبود مهم برای تمام نمادها

برای دریافت گزارش‌های جدید تمام بازار، بهتر است در صورت پشتیبانی API، به‌جای جستجوی جداگانه برای تک‌تک نمادها، از جستجوی عمومی اطلاعیه‌های جدید استفاده کنیم.

```text
New Market Reports
        ↓
Filter Supported Report Types
        ↓
Resolve Symbol / Issuer
        ↓
Check Existing Reports
        ↓
Queue New Reports
```

جستجوی اختصاصی نماد را برای این موارد نگه داریم:

- دریافت تاریخچه اولیه.
- تکمیل گزارش‌های ناقص.
- بازیابی گزارش‌های ازدست‌رفته.
- همگام‌سازی دستی یک نماد.
- بررسی مغایرت اطلاعات.

همچنین برای جلوگیری از ازدست‌رفتن گزارش‌های دیرهنگام، Discovery باید بازه زمانی هم‌پوشان داشته باشد و صرفاً به آخرین تاریخ موفق متکی نباشد.

## مرحله دوم: Downloader

اولویت پیشنهادی دریافت محتوا:

1. HTML و داده‌های ساختاریافته موجود در صفحه.
2. Excel در صورت وجود و نیاز.
3. PDF برای آرشیو یا شرایط خاص.

نکته مهم این است که Parser نباید برای پردازش یک گزارش مستقیماً درخواست HTTP ارسال کند.

```python
# معماری پیشنهادی

content = await downloader.download(report)

await content_repository.save(content)

parsed_report = parser.parse(content)
```

با این طراحی، اگر Parser را در آینده اصلاح کنیم، نیازی به دانلود مجدد هزاران گزارش نخواهیم داشت.

## مرحله سوم: Parser & Normalizer

این مرحله باید کاملاً مستقل از ارتباط شبکه باشد.

```text
Raw Content
    ↓
Format Detection
    ↓
Parser Registry
    ↓
Table Extraction
    ↓
Value Normalization
    ↓
Financial Mapping
    ↓
Data Validation
    ↓
Transactional Persistence
```

برای انتخاب Parser بهتر است از الگوی `Strategy + Registry` استفاده کنیم.

```python
class BaseReportParser(ABC):

    @abstractmethod
    def supports(self, report, content) -> bool:
        ...

    @abstractmethod
    def parse(self, report, content):
        ...
```

در نتیجه اضافه کردن پشتیبانی از یک نوع گزارش جدید، نیازی به تغییر کل Pipeline نخواهد داشت.

---

# ۶. معماری پیشنهادی SQL Server

پیشنهاد می‌کنم ساختار داده‌ها را در چهار دسته اصلی قرار دهیم:

- Metadata
- Raw Data
- Structured Data
- Operational Data

## ۶.۱. جدول CodalReports

جدول اصلی شناسنامه گزارش‌ها.

| ستون | کاربرد |
|---|---|
| `Id` | شناسه داخلی |
| `TracingNo` | شناسه رهگیری کدال |
| `IssuerId` | شناسه ناشر |
| `SymbolId` | ارتباط با نماد داخلی پروژه |
| `Symbol` | نماد منتشرشده |
| `CompanyName` | نام شرکت |
| `Title` | عنوان گزارش |
| `LetterCode` | کد اطلاعیه |
| `LetterType` | نوع اطلاعیه |
| `ReportType` | طبقه‌بندی داخلی |
| `PeriodLength` | طول دوره |
| `PeriodEndDate` | پایان دوره |
| `FiscalYearEnd` | پایان سال مالی |
| `PublishDateTime` | زمان انتشار |
| `SentDateTime` | زمان ارسال |
| `ReportUrl` | آدرس گزارش |
| `ExcelUrl` | آدرس Excel |
| `PdfUrl` | آدرس PDF |
| `HasExcel` | وضعیت Excel |
| `HasPdf` | وضعیت PDF |
| `IsAudited` | حسابرسی شده |
| `IsConsolidated` | تلفیقی |
| `IsAmendment` | اصلاحیه |
| `PreviousReportId` | ارتباط با نسخه قبلی |
| `ProcessingStatus` | وضعیت پردازش |
| `CreatedAt` | زمان ثبت |
| `UpdatedAt` | زمان به‌روزرسانی |

برای تاریخ‌ها پیشنهاد می‌کنم هم مقدار اصلی منتشرشده و هم تاریخ استاندارد قابل جستجو را در صورت نیاز نگهداری کنیم.

---

## ۶.۲. جدول CodalReportContents

این جدول یکی از مهم‌ترین بخش‌های معماری جدید است.

| ستون | کاربرد |
|---|---|
| `Id` | شناسه |
| `ReportId` | ارتباط با گزارش |
| `ContentType` | HTML / Excel / PDF / JSON |
| `ContentHash` | SHA-256 |
| `Content` | محتوای خام |
| `StoragePath` | مسیر ذخیره‌سازی خارجی در صورت نیاز |
| `ContentLength` | حجم فایل |
| `MimeType` | نوع محتوا |
| `Encoding` | کدگذاری |
| `SourceUrl` | آدرس منبع |
| `DownloadedAt` | زمان دانلود |
| `Version` | نسخه محتوا |

برای محتوای حجیم، بعد از بررسی زیرساخت پروژه می‌توانیم بین `VARBINARY(MAX)` در SQL Server و Object Storage تصمیم بگیریم.

مزیت اصلی نگهداری داده خام:

- پردازش مجدد بدون مراجعه به کدال.
- امکان مقایسه نسخه‌ها.
- رفع اشکال Parser.
- امکان ممیزی داده‌های مالی.
- شناسایی تغییر محتوای گزارش.

---

## ۶.۳. جدول CodalFinancialStatements

اطلاعات کلی هر صورت مالی:

```text
Id
ReportId
StatementType
PeriodEndDate
PeriodLength
FiscalYear
IsAudited
IsConsolidated
Currency
AmountScale
ParserVersion
ValidationStatus
CreatedAt
UpdatedAt
```

انواع صورت مالی:

```text
BalanceSheet
IncomeStatement
ComprehensiveIncome
CashFlow
ChangesInEquity
```

## ۶.۴. جدول CodalFinancialItems

پیشنهاد می‌کنم ردیف‌های صورت مالی را در ساختار انعطاف‌پذیر ذخیره کنیم، نه اینکه برای هر قلم مالی یک ستون ثابت ایجاد کنیم.

```text
Id
FinancialStatementId
FinancialItemDefinitionId

OriginalTitle
NormalizedTitle
ItemCode

ParentItemId
RowOrder
HierarchyLevel

Value
ValuePeriodEndDate
ValuePeriodLength
ColumnType
IsRestated

Unit
AmountScale

SourceSheet
SourceRow
SourceColumn

CreatedAt
```

برای ستون‌های مقایسه‌ای هر گزارش نیز باید دوره واقعی همان مقدار ذخیره شود؛ زیرا همه صورت‌های مالی الزاماً ستون‌های مقایسه‌ای یکسانی ندارند.

---

## ۶.۵. جدول CodalFinancialItemDefinitions

این جدول را به پیشنهاد اولیه اضافه می‌کنم؛ چون برای تحلیل بنیادی EyesWiseFund بسیار مهم است.

هدف، استانداردسازی عناوین متفاوت اقلام مالی است.

| عنوان اصلی | کد استاندارد پیشنهادی |
|---|---|
| درآمدهای عملیاتی | `OPERATING_REVENUE` |
| بهای تمام‌شده درآمدهای عملیاتی | `COST_OF_REVENUE` |
| سود ناخالص | `GROSS_PROFIT` |
| سود عملیاتی | `OPERATING_PROFIT` |
| سود خالص | `NET_PROFIT` |
| جمع دارایی‌ها | `TOTAL_ASSETS` |
| جمع بدهی‌ها | `TOTAL_LIABILITIES` |
| حقوق مالکانه | `TOTAL_EQUITY` |
| سود پایه هر سهم | `BASIC_EPS` |
| جریان نقد عملیاتی | `OPERATING_CASH_FLOW` |

در کنار آن، یک جدول برای نگهداری نام‌های جایگزین:

```text
CodalFinancialItemAliases
```

زیرا در گزارش‌های کدال ممکن است یک مفهوم مالی با عنوان‌های مختلفی ارائه شود.

Mapping باید بر اساس نوع صورت مالی، صنعت و مفهوم حسابداری نیز انجام شود، نه صرفاً شباهت متن.

---

## ۶.۶. جدول CodalMonthlyReports

```text
Id
ReportId
SymbolId

PeriodStartDate
PeriodEndDate
FiscalYear

MonthlyReportType
IndustryType

TotalMonthlySales
TotalCumulativeSales

Currency
AmountScale

ParserVersion
ValidationStatus

CreatedAt
UpdatedAt
```

## ۶.۷. جدول CodalMonthlyReportItems

برای شرکت‌های تولیدی، ذخیره‌سازی در سطح محصول ضروری است.

```text
Id
MonthlyReportId

ProductId
OriginalProductName
NormalizedProductName

ProductCategory
SalesMarket
Unit

MonthlyProductionQuantity
MonthlySalesQuantity
MonthlySalesRate
MonthlySalesAmount

CumulativeProductionQuantity
CumulativeSalesQuantity
CumulativeSalesRate
CumulativeSalesAmount

PreviousYearSalesAmount

SourceSheet
SourceRow

CreatedAt
UpdatedAt
```

باید فروش داخلی و صادراتی نیز در صورت تفکیک در گزارش، قابل شناسایی باشند.

اما برای بانک، بیمه، لیزینگ و شرکت سرمایه‌گذاری نباید به‌اجبار از همین ساختار محصول استفاده کنیم؛ هرکدام مدل تخصصی خود را نیاز دارند.

---

## ۶.۸. جداول عملیاتی

علاوه بر جداول فوق، این جداول را نیز در معماری هدف در نظر می‌گیرم:

| جدول | مسئولیت |
|---|---|
| `CodalSyncHistory` | تاریخچه عملیات همگام‌سازی |
| `CodalSyncCheckpoints` | آخرین نقطه دریافت موفق |
| `CodalProcessingJobs` | وضعیت Jobها |
| `CodalProcessingErrors` | جزئیات خطاها |
| `CodalParserRuns` | تاریخچه اجرای Parser |
| `CodalValidationResults` | نتایج اعتبارسنجی |
| `CodalReportRelations` | ارتباط گزارش‌ها و اصلاحیه‌ها |
| `CodalProductMappings` | استانداردسازی نام محصولات |
| `CodalOutbox` | ارسال قابل بازیابی Jobها پس از ثبت تراکنش |

این‌ها پیشنهاد اولیه هستند و اگر در دیتابیس فعلی معادل مناسبی داشته باشند، جدول تکراری ایجاد نمی‌کنیم.

---

# ۷. مدیریت وضعیت گزارش‌ها

یکی از مهم‌ترین تغییرات، تبدیل فرایند دریافت به یک **State Machine** مشخص است.

```text
DISCOVERED
     │
     ▼
DOWNLOAD_PENDING
     │
     ▼
DOWNLOADING
     │
     ▼
DOWNLOADED
     │
     ▼
PARSE_PENDING
     │
     ▼
PARSING
     │
     ▼
PARSED
     │
     ▼
VALIDATING
     │
     ▼
COMPLETED
```

و در وضعیت‌های خطا:

```text
DOWNLOAD_FAILED
PARSE_FAILED
VALIDATION_FAILED
RETRY_PENDING
BLOCKED
UNSUPPORTED_FORMAT
MANUAL_REVIEW
DEAD_LETTER
```

برای مثال، اگر دانلود انجام شده اما Parser با خطا مواجه شود، گزارش نباید دوباره دانلود شود؛ فقط مرحله Parsing باید مجدداً اجرا شود.

همچنین Jobهایی که هنگام خاموش شدن سرویس در حالت `DOWNLOADING` یا `PARSING` باقی مانده‌اند، باید بعد از انقضای Lease قابلیت بازیابی داشته باشند.

---

# ۸. مدیریت Cache و جلوگیری از پردازش تکراری

پیشنهاد می‌کنم Redis چهار مسئولیت اصلی داشته باشد:

### Cache

```text
codal:search:{query_hash}
codal:report:{tracing_no}
codal:monthly:{symbol}:{period}
codal:financial:{symbol}:{period}
```

### Distributed Lock

```text
codal:lock:discovery
codal:lock:download:{report_id}
codal:lock:parse:{report_id}
codal:lock:sync:{symbol}
```

### Rate Limiter

```text
codal:ratelimit:global
codal:ratelimit:search
codal:ratelimit:download
codal:blocked_until
```

### Queue

```text
codal:queue:discovery
codal:queue:download
codal:queue:parse
codal:queue:retry
codal:queue:backfill
codal:queue:dead_letter
```

انتخاب دقیق Redis Streams، Celery، ARQ یا ابزار دیگر را باید بر اساس زیرساخت فعلی پروژه انجام دهیم.

**Redis نباید تنها مرجع تشخیص تکراری بودن گزارش‌ها باشد.** تضمین نهایی عدم ثبت تکراری باید توسط Unique Constraint، تراکنش و عملیات Idempotent در SQL Server انجام شود.

---

# ۹. مدیریت اصلاحیه‌ها و نسخه‌بندی

این بخش برای صحت تحلیل بنیادی بسیار حیاتی است.

فرض کنیم یک شرکت ابتدا صورت مالی منتشر می‌کند و چند روز بعد اصلاحیه آن را ارائه می‌دهد.

```text
Original Report
TracingNo: A
      │
      ▼
Amendment Report
TracingNo: B
      │
      ▼
Second Amendment
TracingNo: C
```

نباید نسخه‌های قبلی را حذف یا روی آن‌ها بازنویسی کنیم.

پیشنهاد من نگهداری موارد زیر است:

```text
ReportGroupId
PreviousReportId
RevisionNumber
IsLatestRevision
IsAmendment
PublishedAt
SupersededAt
```

همچنین اگر محتوای یک گزارش با همان `TracingNo` تغییر کرد، آن را با `ContentHash` تشخیص دهیم و نسخه جدید محتوا را نگهداری کنیم.

### چرا این موضوع برای EyesWiseFund مهم است؟

چون برای Backtesting باید بتوانیم پاسخ این سؤال را بدهیم:

> در یک تاریخ مشخص، چه اطلاعات مالی واقعاً برای سرمایه‌گذار قابل دسترس بوده است؟

اگر همیشه آخرین اصلاحیه را به تاریخ گذشته اعمال کنیم، نتیجه تحلیل تاریخی دچار **Look-ahead Bias** می‌شود.

بنابراین معماری داده باید از دو حالت پشتیبانی کند:

- `Latest Available Data`
- `Point-in-Time Data`

این موضوع برای توسعه موتور تحلیل بنیادی و استراتژی‌های سرمایه‌گذاری آینده بسیار ارزشمند است.

---

# ۱۰. استانداردسازی داده‌های مالی

پیشنهاد می‌کنم یک لایه مستقل برای Normalization داشته باشیم که شامل موارد زیر باشد:

### استانداردسازی متن

- تبدیل حروف عربی `ي` و `ك` به فارسی.
- مدیریت نیم‌فاصله.
- حذف فاصله‌های اضافی.
- استانداردسازی نام محصولات.
- حفظ متن اصلی در کنار متن استاندارد.

### استانداردسازی اعداد

```text
۱٬۲۵۰٬۰۰۰    → 1250000
١٢٥٠٠٠٠      → 1250000
(1,250)      → -1250
```

مقادیر خالی، خط تیره و صفر نباید بدون بررسی معنایی یکسان در نظر گرفته شوند.

برای محاسبات مالی نیز از `Decimal` در Python و `DECIMAL` در SQL Server استفاده می‌کنیم، نه `float`.

### استانداردسازی واحدها

```text
ریال
هزار ریال
میلیون ریال
میلیارد ریال

کیلوگرم
تن
متر
لیتر
عدد
```

هر مقدار باید واحد اصلی و ضریب تبدیل مشخص داشته باشد.

### استانداردسازی تاریخ

- تاریخ شمسی اصلی گزارش.
- تاریخ میلادی استاندارد.
- پایان دوره مالی.
- طول دوره مالی.
- سال مالی شرکت.
- تاریخ و زمان واقعی انتشار.

---

# ۱۱. اعتبارسنجی داده‌های استخراج‌شده

صرف موفقیت Parser به معنای صحیح بودن داده مالی نیست.

برای مثال، در صورت وضعیت مالی:

```text
Total Assets ≈ Total Liabilities + Total Equity
```

در صورت سود و زیان:

```text
Gross Profit ≈ Revenue - Cost of Revenue
```

در گزارش ماهانه تولیدی:

```text
Sales Amount ≈ Sales Quantity × Sales Rate
```

البته کنترل‌ها باید با توجه به واحد، علامت اقلام، گرد کردن، نوع گزارش و ساختار صنعت اجرا شوند.

وضعیت اعتبارسنجی:

```text
PASSED
PASSED_WITH_WARNINGS
FAILED
NOT_APPLICABLE
NEEDS_REVIEW
```

هیچ مقدار مالی نامعتبر یا مشکوکی نباید بدون ثبت هشدار به‌عنوان داده قطعی وارد خروجی تحلیل بنیادی شود.

---

# ۱۲. استراتژی زمان‌بندی Workerها

```component
{"type":"timeline","title":"برنامه پیشنهادی همگام‌سازی کدال","items":[{"time":"هر ۳۰ تا ۶۰ دقیقه","title":"Discovery Worker","text":"کشف اطلاعیه‌های جدید بازار و ثبت متادیتا"},{"time":"پس از کشف گزارش","title":"Download Worker","text":"دریافت محتوای گزارش جدید با رعایت محدودیت نرخ سراسری"},{"time":"پس از دانلود","title":"Parsing Worker","text":"استخراج جداول مالی و اطلاعات ماهانه از محتوای ذخیره‌شده"},{"time":"پس از پردازش","title":"Validation Worker","text":"کنترل کیفیت، استانداردسازی و ثبت اطلاعات نهایی"},{"time":"روزانه","title":"Reconciliation Job","text":"بررسی گزارش‌های ناقص، اصلاحیه‌ها و مغایرت‌های اطلاعات"},{"time":"طبق Backoff","title":"Retry Worker","text":"اجرای مجدد خطاهای موقت و قابل بازیابی"},{"time":"مستقل و کم‌اولویت","title":"Historical Backfill","text":"دریافت تدریجی تاریخچه گزارش‌های نمادها بدون اختلال در دریافت گزارش‌های جدید"}]}
```

اولویت اجرای Jobها:

```text
P1 → New Announcements
P2 → Amendments
P3 → Failed Downloads
P4 → Missing Reports
P5 → Historical Backfill
P6 → Parser Reprocessing
```

البته بازپردازش محتوای محلی می‌تواند صف و منابع مستقل داشته باشد تا بدون مصرف ظرفیت ارتباط با کدال انجام شود.

---

# ۱۳. حفظ APIهای فعلی Backend و Frontend

این بخش را در بازبینی پروژه به‌عنوان اولویت اصلی در نظر می‌گیرم.

به‌جای تغییر مستقیم Endpointها، یک لایه سازگاری ایجاد می‌کنیم.

```text
Existing Frontend
        │
Existing Backend
        │
Existing API Routes
        │
Compatibility Facade
        │
New Codal Services
        │
New Repository Layer
        │
SQL Server / Redis
```

مثلاً اگر اکنون پروژه متدی مانند این داشته باشد:

```python
async def get_monthly_reports(
    symbol: str,
    page: int = 1
):
    ...
```

امضای متد و ساختار خروجی آن را حفظ می‌کنیم؛ فقط نحوه تأمین اطلاعات در داخل آن تغییر می‌کند.

قبل از هر Refactoring باید موارد زیر از APIهای فعلی استخراج شوند:

- Route و HTTP Method.
- Query Parameterها.
- Request Schema.
- Response Schema.
- نام و نوع فیلدها.
- Pagination.
- ترتیب اطلاعات.
- مقادیر Nullable.
- HTTP Status Codeها.
- رفتار هنگام خطا.
- Authentication و Authorization.
- وابستگی Backend و Frontend به هر Endpoint.

سپس برای آن‌ها **Contract Test** ایجاد می‌کنیم تا تغییر معماری موجب شکستن APIها نشود.

---

# ۱۴. برنامه اجرایی بازبینی پروژه

پیشنهاد می‌کنم کار را در فازهای زیر انجام دهیم.

### فاز صفر — بررسی کامل وضعیت موجود

بدون تغییر کد:

- بررسی معماری فعلی.
- استخراج Dependencyها.
- بررسی جریان دریافت تا ذخیره‌سازی.
- بررسی APIهای عمومی.
- بررسی SQL Server.
- بررسی Redis.
- بررسی Workerها.
- شناسایی Bottleneckها.
- شناسایی مشکلات هم‌زمانی و پردازش تکراری.
- بررسی کیفیت داده‌های مالی فعلی.

### فاز اول — تثبیت قراردادهای فعلی

- تهیه API Inventory.
- ایجاد Contract Test.
- ایجاد نمونه پاسخ‌های مرجع.
- ایجاد Fixture از گزارش‌های واقعی.
- ثبت رفتار فعلی سرویس.

### فاز دوم — مقاوم‌سازی HTTP Client

- Retry Policy.
- Retry-After.
- Rate Limiter.
- Circuit Breaker.
- Response Validation.
- مدیریت Timeout.
- Logging.

### فاز سوم — اصلاح Persistence Layer

- بررسی Entityها و Repositoryها.
- ایجاد Migrationهای افزایشی.
- ذخیره Raw Content.
- Deduplication.
- نسخه‌بندی گزارش‌ها.
- ثبت وضعیت پردازش.

### فاز چهارم — تفکیک Pipeline

- Discovery.
- Downloader.
- Parser.
- Normalizer.
- Validator.

### فاز پنجم — اصلاح Worker و Queue

- Distributed Lock.
- Job State Management.
- Retry Queue.
- Recovery.
- Historical Backfill.

### فاز ششم — تکمیل داده‌های بنیادی

- گزارش‌های ماهانه.
- ترازنامه.
- سود و زیان.
- جریان وجوه نقد.
- تغییرات حقوق مالکانه.
- گزارش‌های تلفیقی و حسابرسی‌شده.
- استانداردسازی اقلام مالی.

### فاز هفتم — تست و استقرار تدریجی

- Unit Test.
- Integration Test.
- Contract Test.
- Regression Test.
- تست توقف و بازیابی Worker.
- مقایسه خروجی نسخه قدیم و جدید.
- اجرای Shadow Mode.
- امکان Rollback.

---

# ۱۵. فایل‌هایی که برای شروع بررسی نیاز دارم

**ترجیح من این است که به‌جای ارسال سه فایل، کل بخش مرتبط با کدال را به‌صورت ZIP ارسال کنی** تا بتوانم وابستگی‌های واقعی پروژه را بررسی کنم.

اولویت اول:

```text
src/analytics-python/app/codal/
```

این پوشه را به‌صورت کامل ارسال کن، نه فقط `sync_worker.py` و `http_client.py`.

اولویت دوم، زیرساخت سرویس Python:

```text
src/analytics-python/app/main.py
src/analytics-python/app/core/
src/analytics-python/app/db/
src/analytics-python/app/models/
src/analytics-python/app/repositories/
src/analytics-python/app/services/
src/analytics-python/app/api/
```

در صورت وجود:

```text
src/analytics-python/requirements.txt
src/analytics-python/pyproject.toml
src/analytics-python/alembic/
src/analytics-python/migrations/
src/analytics-python/tests/

docker-compose.yml
.env.example
```

اولویت سوم، برای اطمینان از حفظ APIها:

- Controllerهای مرتبط با Codal در Backend.
- سرویس‌های ارتباط Backend با Analytics Python.
- DTOهای مرتبط با کدال.
- Entityها و Configurationهای دیتابیس کدال.
- Migrationهای SQL Server.
- سرویس‌های فراخوانی Codal در Frontend.
- Typeها و Interfaceهای مرتبط در Frontend.
- فایل OpenAPI یا Swagger در صورت وجود.

اگر امکانش را داری، بهترین گزینه ارسال کل سورس پروژه EyesWiseFund بدون فایل‌های حجیم و اطلاعات محرمانه است.

نیازی به ارسال این موارد نیست:

```text
.git/
.venv/
venv/
node_modules/
bin/
obj/
__pycache__/
dist/
build/
.env
```

همچنین Password، Connection String واقعی، Token و API Keyها را حذف کن.

---

# ۱۶. خروجی مورد انتظار از بازبینی

پس از دریافت سورس، ابتدا یک گزارش فنی از وضعیت واقعی پروژه تهیه می‌کنم و بعد سراغ تغییر کد می‌رویم.

خروجی بازبینی شامل این موارد خواهد بود:

| خروجی | توضیح |
|---|---|
| `CODAL_CURRENT_ARCHITECTURE.md` | مستند معماری فعلی |
| `CODAL_AUDIT_REPORT.md` | مشکلات و ریسک‌های موجود با ارجاع به فایل و کد |
| `CODAL_API_CONTRACTS.md` | قرارداد تمام APIهای فعلی |
| `CODAL_TARGET_ARCHITECTURE.md` | معماری هدف متناسب با پروژه |
| `CODAL_DATABASE_DESIGN.md` | طراحی دیتابیس و Migrationها |
| `CODAL_REFACTORING_PLAN.md` | برنامه تغییرات فایل‌به‌فایل |
| `CODAL_TEST_PLAN.md` | سناریوهای تست و پذیرش |
| `CODAL_DEPLOYMENT.md` | استقرار، مانیتورینگ و Rollback |

سپس تغییرات اجرایی را مرحله‌به‌مرحله روی خود سورس انجام می‌دهیم.

---

**جمع‌بندی نظر من برای EyesWiseFund:**

ارزش اصلی این پروژه در دانلود اطلاعات کدال نیست؛ در ساخت یک پایگاه داده مالی تاریخی، استاندارد، قابل اعتماد و قابل تحلیل است.

معماری باید در نهایت امکان توسعه این قابلیت‌ها را فراهم کند:

- تحلیل بنیادی خودکار شرکت‌ها.
- محاسبه EPS و TTM.
- تحلیل رشد درآمد ماهانه.
- تحلیل تغییرات مقدار و نرخ فروش.
- محاسبه حاشیه سود.
- تحلیل جریان نقد عملیاتی.
- مقایسه شرکت‌های هم‌صنعت.
- تشخیص تغییرات بااهمیت گزارش‌ها.
- تحلیل اصلاحیه‌ها.
- امتیازدهی بنیادی نمادها.
- Backtesting بدون نشت اطلاعات آینده.
- تولید سیگنال‌های بنیادی.

**در قدم اول فایل ZIP سورس پروژه یا حداقل پوشه کامل `src/analytics-python/` را ارسال کن.** ابتدا معماری موجود را دقیق بررسی می‌کنم و مشخص می‌کنم کدام بخش‌ها باید حفظ، اصلاح، تفکیک یا جایگزین شوند. تا قبل از این بررسی، بازنویسی `CodalHttpClient` یا تغییر جداول و APIهای فعلی را شروع نمی‌کنیم.