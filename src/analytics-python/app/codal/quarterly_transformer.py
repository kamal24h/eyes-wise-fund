from __future__ import annotations

from dataclasses import dataclass
from typing import Optional


@dataclass
class CumulativePeriodReport:
    """نمایش یک گزارش تجمعی استانداردشده از کدال (واحد: میلیارد تومان)."""
    fiscal_year: int              # مثال: 1405
    period_months: int            # 3, 6, 9, 12
    period_label: str             # مثال: "تابستان 05" یا "زمستان 04"
    revenue: float = 0.0          # فروش (درآمدهای عملیاتی)
    cogs: float = 0.0             # بهای تمام شده درآمدهای عملیاتی (مقدار مثبت یا منفی؛ در نمایش کسر می‌شود)
    gross_profit: Optional[float] = None
    admin_selling_cost: float = 0.0
    other_op_income: float = 0.0
    operating_profit: Optional[float] = None
    financial_cost: float = 0.0
    non_op_income: float = 0.0
    profit_before_tax: Optional[float] = None
    tax: float = 0.0
    net_profit: Optional[float] = None
    capital: Optional[float] = None
    eps: Optional[float] = None


def _diff(curr: Optional[float], prev: Optional[float]) -> Optional[float]:
    if curr is None:
        return None
    if prev is None:
        return round(curr, 2)
    return round(curr - prev, 2)


def _calc_growth_pct(current: Optional[float], previous: Optional[float]) -> float:
    if current is None or previous is None or previous == 0:
        return 0.0
    return round(((current - previous) / abs(previous)) * 100.0, 1)


def deaccumulate_fiscal_year(reports: list[CumulativePeriodReport]) -> list[dict]:
    """
    گزارش‌های تجمعی یک سال مالی (3, 6, 9, 12 ماهه) را مرتب کرده
    و به اقلام خالص هر دوره/فصل تبدیل می‌کند.
    """
    sorted_reports = sorted(reports, key=lambda r: r.period_months)
    quarters: list[dict] = []
    prev_report: Optional[CumulativePeriodReport] = None

    for rep in sorted_reports:
        rev = _diff(rep.revenue, prev_report.revenue if prev_report else None) or 0.0
        raw_cogs = _diff(abs(rep.cogs), abs(prev_report.cogs) if prev_report else None) or 0.0

        gross = (
            _diff(rep.gross_profit, prev_report.gross_profit if prev_report else None)
            if rep.gross_profit is not None
            else round(rev - raw_cogs, 2)
        )

        admin_selling = _diff(
            abs(rep.admin_selling_cost),
            abs(prev_report.admin_selling_cost) if prev_report else None,
        ) or 0.0
        other_op = _diff(
            rep.other_op_income,
            prev_report.other_op_income if prev_report else None,
        ) or 0.0

        op_profit = (
            _diff(rep.operating_profit, prev_report.operating_profit if prev_report else None)
            if rep.operating_profit is not None
            else round(gross - admin_selling + other_op, 2)
        )

        fin_cost = _diff(
            abs(rep.financial_cost),
            abs(prev_report.financial_cost) if prev_report else None,
        ) or 0.0
        non_op = _diff(
            rep.non_op_income,
            prev_report.non_op_income if prev_report else None,
        ) or 0.0

        pbt = (
            _diff(rep.profit_before_tax, prev_report.profit_before_tax if prev_report else None)
            if rep.profit_before_tax is not None
            else round(op_profit - fin_cost + non_op, 2)
        )

        tax = _diff(
            abs(rep.tax),
            abs(prev_report.tax) if prev_report else None,
        ) or 0.0

        net_profit = (
            _diff(rep.net_profit, prev_report.net_profit if prev_report else None)
            if rep.net_profit is not None
            else round(pbt - tax, 2)
        )

        gross_margin_pct = round((gross / rev) * 100.0, 1) if rev != 0 else 0.0
        op_margin_pct = round((op_profit / rev) * 100.0, 1) if rev != 0 else 0.0
        net_margin_pct = round((net_profit / rev) * 100.0, 1) if rev != 0 else 0.0

        quarters.append(
            {
                "periodLabel": rep.period_label,
                "fiscalYear": rep.fiscal_year,
                "periodMonths": rep.period_months,
                "revenue": rev,
                "cogs": -abs(raw_cogs),
                "grossProfit": gross,
                "grossMarginPct": gross_margin_pct,
                "adminSellingCost": -abs(admin_selling),
                "otherOpIncome": other_op,
                "operatingProfit": op_profit,
                "opMarginPct": op_margin_pct,
                "financialCost": -abs(fin_cost),
                "nonOpIncome": non_op,
                "profitBeforeTax": pbt,
                "tax": -abs(tax),
                "netProfit": net_profit,
                "netMarginPct": net_margin_pct,
                "capital": rep.capital,
                "eps": rep.eps,
            }
        )
        prev_report = rep

    return quarters


def build_fundamental_payload(
    isin: str,
    ticker: str,
    company_name: str,
    market_name: str,
    sector_name: str,
    fiscal_year_end_label: str,
    quarterly_items: list[dict],
    product_mix: list[dict],
    pe_ttm: str = "—",
    market_cap_label: str = "—",
    retained_earnings_label: str = "—",
    inventory_months_label: str = "—",
    raw_material_months_label: str = "—",
) -> dict:
    """
    خروجی استاندارد فصلی و نموداری را برای مصرف توسط API و فرانت‌اند می‌سازد.
    quarterly_items باید از قدیمی‌ترین به جدیدترین مرتب شده باشند.
    """
    recent_slice = quarterly_items[-5:] if len(quarterly_items) >= 5 else quarterly_items
    newest_first = list(reversed(recent_slice))
    periods = [item["periodLabel"] for item in newest_first]

    def row_values(key: str) -> list[Optional[float]]:
        return [item.get(key) for item in newest_first]

    income_statement_rows = [
        {"label": "فروش (درآمدهای عملیاتی)", "isHighlight": True, "values": row_values("revenue")},
        {"label": "بهای تمام شده درآمدهای عملیاتی", "values": row_values("cogs")},
        {"label": "سود (زیان) ناخالص", "isHighlight": True, "values": row_values("grossProfit")},
        {"label": "حاشیه سود ناخالص", "isMargin": True, "values": row_values("grossMarginPct")},
        {"label": "هزینه‌های فروش، اداری و عمومی", "values": row_values("adminSellingCost")},
        {"label": "سایر درآمدهای عملیاتی", "values": row_values("otherOpIncome")},
        {"label": "سود (زیان) عملیاتی", "isHighlight": True, "values": row_values("operatingProfit")},
        {"label": "حاشیه سود عملیاتی", "isMargin": True, "values": row_values("opMarginPct")},
        {"label": "هزینه‌های مالی", "values": row_values("financialCost")},
        {"label": "سایر درآمدهای غیرعملیاتی", "values": row_values("nonOpIncome")},
        {"label": "سود (زیان) قبل از کسر مالیات", "values": row_values("profitBeforeTax")},
        {"label": "هزینه مالیات بر درآمد", "values": row_values("tax")},
        {"label": "سود (زیان) خالص نهایی", "isHighlight": True, "values": row_values("netProfit")},
        {"label": "حاشیه سود خالص", "isMargin": True, "values": row_values("netMarginPct")},
        {"label": "سرمایه", "values": row_values("capital")},
        {"label": "سود (زیان) هر سهم (EPS)", "values": row_values("eps")},
    ]

    latest = quarterly_items[-1] if quarterly_items else {}
    prev_q = quarterly_items[-2] if len(quarterly_items) >= 2 else {}
    last_4q_net = sum((x.get("netProfit") or 0.0) for x in quarterly_items[-4:]) if quarterly_items else 0.0
    prev_4q_net = (
        sum((x.get("netProfit") or 0.0) for x in quarterly_items[-8:-4])
        if len(quarterly_items) >= 8
        else 0.0
    )

    margins_8q = [x.get("grossMarginPct", 0.0) for x in quarterly_items[-8:] if x.get("grossMarginPct") is not None]
    gross_margin_avg_pct = round(sum(margins_8q) / len(margins_8q), 1) if margins_8q else 0.0

    chart_series = [
        {
            "period": item["periodLabel"],
            "grossProfit": item.get("grossProfit", 0.0),
            "operatingProfit": item.get("operatingProfit", 0.0),
            "netProfit": item.get("netProfit", 0.0),
            "grossMarginPct": item.get("grossMarginPct", 0.0),
        }
        for item in quarterly_items[-8:]
    ]

    return {
        "isin": isin,
        "ticker": ticker,
        "companyName": company_name,
        "marketName": market_name,
        "sectorName": sector_name,
        "fiscalYearEndLabel": fiscal_year_end_label,
        "lastReportLabel": latest.get("periodLabel", "—"),
        "peTtm": pe_ttm,
        "marketCapLabel": market_cap_label,
        "grossMarginRecentPct": latest.get("grossMarginPct", 0.0),
        "grossMarginAvgPct": gross_margin_avg_pct,
        "profitToMarketPct": "—",
        "pePeerLabel": "—",
        "profitGrowth12MPct": _calc_growth_pct(last_4q_net, prev_4q_net),
        "profitGrowthQuarterPct": _calc_growth_pct(latest.get("netProfit"), prev_q.get("netProfit")),
        "retainedEarningsLabel": retained_earnings_label,
        "cashFlowToNetProfitRatio": "—",
        "inventoryMonthsLabel": inventory_months_label,
        "rawMaterialMonthsLabel": raw_material_months_label,
        "importsWeightPct": "—",
        "periods": periods,
        "chartSeries": chart_series,
        "productMix": product_mix,
        "incomeStatementRows": income_statement_rows,
    }