# src/analytics-python/app/codal/normalizer.py
import re
from decimal import Decimal, InvalidOperation

# دیکشنری نگاشت کلیدواژه‌های کدال به ستون‌های جدول [Fundamental].[FinancialReports]
ACCOUNT_ALIASES: dict[str, list[str]] = {
    "revenue": ["درآمدهای عملیاتی", "فروش خالص", "درآمد حاصل از ارائه خدمات", "جمع درآمدهای عملیاتی"],
    "gross_profit": ["سود (زیان) ناخالص", "سود ناخالص"],
    "operating_profit": ["سود (زیان) عملیاتی", "سود عملیاتی"],
    "net_profit": ["سود (زیان) خالص", "سود خالص"],
    "eps": ["سود (زیان) پایه هر سهم", "سود پایه هر سهم (ریال)", "سود پایه هر سهم"],
    "total_assets": ["جمع دارایی‌ها", "جمع دارایی ها"],
    "total_liabilities": ["جمع بدهی‌ها", "جمع بدهی ها"],
    "shareholders_equity": ["جمع حقوق مالکانه", "جمع حقوق صاحبان سهام"],
    "admin_selling_cost": ["هزینه‌های فروش، اداری و عمومی", "هزینه های فروش، اداری و عمومی"],
    "financial_cost": ["هزینه‌های مالی", "هزینه های مالی"],
    "tax": ["هزینه مالیات بر درآمد", "مالیات بر درآمد"],
    "retained_earnings": ["سود (زیان) انباشته", "سود انباشته"],
}

PERSIAN_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "0123456789" * 2)


def parse_codal_number(raw_text: str) -> Decimal:
    """تبدیل رشته عددی کدال (مثل '(۱۲,۴۵۰)') به مقدار عددی استاندارد"""
    if not raw_text:
        return Decimal("0")

    cleaned = raw_text.translate(PERSIAN_DIGITS).strip()
    is_negative = "(" in cleaned and ")" in cleaned

    # حذف پرانتز، کاما و کاراکترهای غیرعددی
    cleaned = re.sub(r"[^\d.-]", "", cleaned)
    if not cleaned or cleaned in ("-", "."):
        return Decimal("0")

    try:
        val = Decimal(cleaned)
        return -abs(val) if is_negative else val
    except InvalidOperation:
        return Decimal("0")


def normalize_account_name(title: str) -> str | None:
    """تطبیق عنوان ردیف کدال با نام فیلد استاندارد."""
    normalized_title = " ".join(
        title.replace("ي", "ی")
        .replace("ى", "ی")
        .replace("ك", "ک")
        .replace("\u200c", " ")
        .split()
    )

    for field_key, aliases in ACCOUNT_ALIASES.items():
        for alias in aliases:
            if alias in normalized_title:
                return field_key
    return None