# src/analytics-python/app/codal/quarterly_transformer.py
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Optional


@dataclass
class RawReportRow:
    fiscal_year: int
    period_months: int
    is_audited: bool
    revenue: float
    gross_profit: float
    operating_profit: float
    net_profit: float
    eps: float
    total_assets: float
    total_liabilities: float
    shareholders_equity: float
    admin_selling_cost: float = 0.0
    financial_cost: float = 0.0
    tax: float = 0.0
    retained_earnings: Optional[float] = None


def _season_label(fiscal_year: int, period_months: int) -> str:
    yy = str(fiscal_year)[-2:]
    season_map = {
        3: "بهار",
        6: "تابستان",
        9: "پاییز",
        12: "زمستان",
    }
    season = season_map.get(period_months, f"{period_months}ماهه")
    return f"{season} {yy}"


def _diff_num(curr: float, prev: Optional[float]) -> float:
    if prev is None:
        return round(curr, 2)
    return round(curr - prev, 2)


def _growth_pct(current: float, previous: float) -> float:
    if previous == 0:
        return 0.0
    return round(((current - previous) / abs(previous)) * 100.0, 1)


def transform_rows_to_quarters(rows: list[RawReportRow]) -> list[dict[str, Any]]:
    """
    گزارش‌های ذخیره شده در [Fundamental].[FinancialReports] را گروهبندی می‌کند.
    در صورت وجود گزارش حسابرسی شده برای یک (سال مالی، دوره)، اولویت با حسابرسی شده است.
    سپس مقادیر تجمعی هر سال مالی (3, 6, 9, 12) را به مقدار خالص هر فصل تبدیل می‌کند.
    """
    best_by_fy_period: dict[tuple[int, int], RawReportRow] = {}
    for r in rows:
        key = (r.fiscal_year, r.period_months)
        existing = best_by_fy_period.get(key)
        if existing is None or (r.is_audited and not existing.is_audited):
            best_by_fy_period[key] = r

    by_year: dict[int, list[RawReportRow]] = {}
    for r in best_by_fy_period.values():
        by_year.setdefault(r.fiscal_year, []).append(r)

    quarterly_list: list[dict[str, Any]] = []

    for fy in sorted(by_year.keys()):
        year_rows = sorted(by_year[fy], key=lambda x: x.period_months)
        prev_row: Optional[RawReportRow] = None

        for cur in year_rows:
            rev = _diff_num(cur.revenue, prev_row.revenue if prev_row else None)
            gross = _diff_num(cur.gross_profit, prev_row.gross_profit if prev_row else None)
            op = _diff_num(cur.operating_profit, prev_row.operating_profit if prev_row else None)
            net = _diff_num(cur.net_profit, prev_row.net_profit if prev_row else None)

            # اگر بهای تمام شده مستقیم استخراج نشده بود، از اختلاف درآمد و سود ناخالص تخمین زده می‌شود
            cogs = round(gross - rev, 2)
            admin_selling = _diff_num(cur.admin_selling_cost, prev_row.admin_selling_cost if prev_row else None)
            fin_cost = _diff_num(cur.financial_cost, prev_row.financial_cost if prev_row else None)
            tax = _diff_num(cur.tax, prev_row.tax if prev_row else None)

            gross_margin = round((gross / rev) * 100.0, 1) if rev != 0 else 0.0
            op_margin = round((op / rev) * 100.0, 1) if rev != 0 else 0.0
            net_margin = round((net / rev) * 100.0, 1) if rev != 0 else 0.0

            quarterly_list.append(
                {
                    "periodLabel": _season_label(cur.fiscal_year, cur.period_months),
                    "fiscalYear": cur.fiscal_year,
                    "periodMonths": cur.period_months,
                    "isAudited": cur.is_audited,
                    "revenue": rev,
                    "cogs": cogs,
                    "grossProfit": gross,
                    "grossMarginPct": gross_margin,
                    "adminSellingCost": -abs(admin_selling) if admin_selling else 0.0,
                    "operatingProfit": op,
                    "opMarginPct": op_margin,
                    "financialCost": -abs(fin_cost) if fin_cost else 0.0,
                    "tax": -abs(tax) if tax else 0.0,
                    "netProfit": net,
                    "netMarginPct": net_margin,
                    "eps": round(cur.eps, 1),
                    "totalAssets": round(cur.total_assets, 1),
                    "totalLiabilities": round(cur.total_liabilities, 1),
                    "shareholdersEquity": round(cur.shareholders_equity, 1),
                    "retainedEarnings": cur.retained_earnings,
                }
            )
            prev_row = cur

    return quarterly_list


def build_symbol_fundamental_response(
    isin: str,
    ticker: str,
    company_name: str,
    quarters: list[dict[str, Any]],
    latest_price: Optional[float] = None,
    total_shares: Optional[float] = None,
) -> dict[str, Any]:
    recent_5 = list(reversed(quarters[-5:])) if quarters else []
    periods = [q["periodLabel"] for q in recent_5]

    def series_for(key: str) -> list[Optional[float]]:
        return [q.get(key) for q in recent_5]

    income_statement_rows = [
        {"label": "فروش (درآمدهای عملیاتی)", "isHighlight": True, "values": series_for("revenue")},
        {"label": "بهای تمام شده (تخمینی/گزارشی)", "values": series_for("cogs")},
        {"label": "سود (زیان) ناخالص", "isHighlight": True, "values": series_for("grossProfit")},
        {"label": "حاشیه سود ناخالص", "isMargin": True, "values": series_for("grossMarginPct")},
        {"label": "سود (زیان) عملیاتی", "isHighlight": True, "values": series_for("operatingProfit")},
        {"label": "حاشیه سود عملیاتی", "isMargin": True, "values": series_for("opMarginPct")},
        {"label": "سود (زیان) خالص", "isHighlight": True, "values": series_for("netProfit")},
        {"label": "حاشیه سود خالص", "isMargin": True, "values": series_for("netMarginPct")},
        {"label": "جمع دارایی‌ها", "values": series_for("totalAssets")},
        {"label": "جمع حقوق مالکانه", "values": series_for("shareholdersEquity")},
        {"label": "سود (زیان) هر سهم (EPS)", "values": series_for("eps")},
    ]

    latest_q = quarters[-1] if quarters else {}
    prev_q = quarters[-2] if len(quarters) >= 2 else {}

    last_4q_net = sum(q.get("netProfit", 0.0) for q in quarters[-4:])
    prev_4q_net = sum(q.get("netProfit", 0.0) for q in quarters[-8:-4]) if len(quarters) >= 8 else 0.0

    margins_8q = [q.get("grossMarginPct", 0.0) for q in quarters[-8:]]
    avg_gross_margin = round(sum(margins_8q) / len(margins_8q), 1) if margins_8q else 0.0

    # محاسبه ارزش بازار (همت) و P/E تقریبی در صورت وجود قیمت و تعداد سهام
    market_cap_label = "—"
    pe_ttm_label = "—"
    profit_to_market_pct = "—"

    if latest_price and total_shares and total_shares > 0:
        # اگر قیمت به ریال و میلیارد تومان محاسبه شود:
        market_cap_billion = (latest_price * total_shares) / 1e10
        market_cap_hemmat = market_cap_billion / 1000.0
        market_cap_label = f"{market_cap_hemmat:,.1f} همت"

        if last_4q_net > 0 and market_cap_billion > 0:
            pe_ttm_label = f"{(market_cap_billion / last_4q_net):.1f}"

        latest_net = latest_q.get("netProfit", 0.0)
        if latest_net > 0 and market_cap_billion > 0:
            profit_to_market_pct = f"{((latest_net / market_cap_billion) * 100):.1f}٪"

    # ترکیب محصولات بر اساس گزارش تفسیری/یادداشت کدال (در صورت نبود داده تفصیلی، ساختار آماده پر شدن برمی‌گردد)
    product_mix: list[dict[str, Any]] = []

    chart_series = [
        {
            "period": q["periodLabel"],
            "grossProfit": q.get("grossProfit", 0.0),
            "operatingProfit": q.get("operatingProfit", 0.0),
            "netProfit": q.get("netProfit", 0.0),
            "grossMarginPct": q.get("grossMarginPct", 0.0),
        }
        for q in quarters[-8:]
    ]

    latest_equity = latest_q.get("shareholdersEquity")
    retained_label = f"{latest_equity:,.1f} م.ت (حقوق مالکانه)" if latest_equity else "—"

    return {
        "isin": isin,
        "ticker": ticker,
        "companyName": company_name,
        "marketName": "بورس / فرابورس",
        "sectorName": "—",
        "fiscalYearEndLabel": "پایان سال مالی منتهی به اسفند",
        "lastReportLabel": latest_q.get("periodLabel", "—"),
        "peTtm": pe_ttm_label,
        "marketCapLabel": market_cap_label,
        "grossMarginRecentPct": latest_q.get("grossMarginPct", 0.0),
        "grossMarginAvgPct": avg_gross_margin,
        "profitToMarketPct": profit_to_market_pct,
        "pePeerLabel": "—",
        "profitGrowth12MPct": _growth_pct(last_4q_net, prev_4q_net),
        "profitGrowthQuarterPct": _growth_pct(
            latest_q.get("netProfit", 0.0),
            prev_q.get("netProfit", 0.0),
        ),
        "retainedEarningsLabel": retained_label,
        "cashFlowToNetProfitRatio": "—",
        "inventoryMonthsLabel": "—",
        "rawMaterialMonthsLabel": "—",
        "importsWeightPct": "—",
        "periods": periods,
        "chartSeries": chart_series,
        "productMix": product_mix,
        "incomeStatementRows": income_statement_rows,
    }